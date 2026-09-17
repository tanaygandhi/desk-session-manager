import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.7";
import { SignJWT } from "https://deno.land/x/jose@v5.2.0/index.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface PinRequest {
  tenant_slug: string;
  pin: string;
}

function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? "unknown";
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const body: PinRequest = await req.json();
    const { tenant_slug, pin } = body;

    if (!tenant_slug || !pin) {
      return new Response(JSON.stringify({ error: "tenant_slug and pin are required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!/^\d{4}$/.test(pin)) {
      return new Response(JSON.stringify({ error: "PIN must be 4 digits" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const ip = clientIp(req);

    // Rate limit by (tenant_slug, ip) before doing any PIN verification work.
    // This is the actual brute-force guard -- it replaces the old behavior of
    // locking out every active staff member on 5 failures, which meant anyone
    // who knew a tenant's login slug could lock the whole staff out on a whim.
    const { data: allowed, error: rateErr } = await supabase.rpc("check_pin_rate_limit", {
      p_tenant_slug: tenant_slug,
      p_ip: ip,
    });

    if (rateErr) {
      return new Response(JSON.stringify({ error: "Authentication failed" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!allowed) {
      return new Response(
        JSON.stringify({ error: "Too many attempts. Please wait a few minutes and try again." }),
        { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const { data: staffResult, error: verifyErr } = await supabase.rpc("verify_staff_pin", {
      p_tenant_slug: tenant_slug,
      p_pin: pin,
    });

    if (verifyErr) {
      return new Response(JSON.stringify({ error: "Authentication failed" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!staffResult || staffResult.length === 0) {
      await supabase.rpc("record_failed_pin", { p_tenant_slug: tenant_slug, p_ip: ip });

      const { data: tenant } = await supabase
        .from("tenants")
        .select("id")
        .eq("slug", tenant_slug)
        .single();

      if (tenant) {
        await supabase.from("audit_log").insert({
          tenant_id: tenant.id,
          actor_type: "staff",
          action: "auth.pin_failed",
          metadata: { tenant_slug, ip },
        });
      }

      return new Response(JSON.stringify({ error: "Invalid PIN" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const staff = staffResult[0];

    // Ensure a matching (synthetic) Supabase Auth user exists so the SDK's
    // setSession() -- which validates the JWT's `sub` claim against auth.users
    // via GoTrue -- succeeds. Staff never sign in with this account directly;
    // it exists purely so `sub` resolves to a real user. Idempotent: every
    // login after the first just finds it already exists and skips ahead.
    try {
      const { error: createErr } = await supabase.auth.admin.createUser({
        id: staff.staff_id,
        email: `staff-${staff.staff_id}@internal.byob`,
        email_confirm: true,
        password: crypto.randomUUID() + crypto.randomUUID(),
        user_metadata: { staff_pin_account: true, staff_name: staff.staff_name },
      });
      if (createErr && !/already been registered|already exists/i.test(createErr.message)) {
        throw createErr;
      }
      if (!createErr) {
        // Freshly created: reconcile the profile row handle_new_user just
        // inserted with this staff member's real tenant/role.
        await supabase
          .from("profiles")
          .update({
            tenant_id: staff.tenant_id,
            role: staff.staff_role,
            display_name: staff.staff_name,
          })
          .eq("id", staff.staff_id);
      }
    } catch (err) {
      return new Response(
        JSON.stringify({ error: "Could not initialize staff session: " + (err as Error).message }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const jwtSecret = Deno.env.get("JWT_SIGNING_SECRET")!;
    const secret = new TextEncoder().encode(jwtSecret);

    const now = Math.floor(Date.now() / 1000);
    const accessToken = await new SignJWT({
      sub: staff.staff_id,
      role: "authenticated",
      tenant_id: staff.tenant_id,
      staff_id: staff.staff_id,
      staff_role: staff.staff_role,
      staff_name: staff.staff_name,
    })
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setIssuedAt(now)
      .setExpirationTime(now + 8 * 60 * 60)
      .setIssuer("supabase")
      .setAudience("authenticated")
      .sign(secret);

    const refreshToken = await new SignJWT({
      sub: staff.staff_id,
      type: "refresh",
      tenant_id: staff.tenant_id,
    })
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setIssuedAt(now)
      .setExpirationTime(now + 24 * 60 * 60)
      .setIssuer("supabase")
      .sign(secret);

    await supabase.from("audit_log").insert({
      tenant_id: staff.tenant_id,
      actor_id: staff.staff_id,
      actor_type: "staff",
      action: "auth.pin_success",
      metadata: { staff_name: staff.staff_name, role: staff.staff_role },
    });

    return new Response(
      JSON.stringify({
        access_token: accessToken,
        refresh_token: refreshToken,
        staff: {
          id: staff.staff_id,
          name: staff.staff_name,
          role: staff.staff_role,
          tenant_id: staff.tenant_id,
        },
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
