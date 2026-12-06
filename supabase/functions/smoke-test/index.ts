// Smoke test of the LIVE system, run hourly by pg_cron (smoke-test-hourly)
// and on demand after a deploy: SELECT public.run_smoke_test();
//
// What it proves, the way a real visitor would hit it (anon key, public REST):
//   schema        no duplicate public_* functions, nothing unexpected callable
//                 without login, RLS on everywhere           (Incident #5)
//   zero-checkouts no venue closing most checkouts at ₹0/free (Incident #2)
//   customer-stats every customer's visits / spend still match their billed
//                 sessions                                    (Incident #15)
//   booking       on Test Cafe: venue info, availability, captcha, then a real
//                 booking with the current client's arguments AND with the
//                 older published client's (no p_tnc_accepted), and the
//                 captcha-less inner function refusing anon   (Incident #5)
// Test Cafe's booking link and the bookings it makes are put back / removed
// afterwards. Every run is stored in smoke_runs; failures (and recovery) are
// emailed via Resend when RESEND_API_KEY and ALERT_EMAIL are set.
//
// verify_jwt is off: the cron caller has no user JWT, so it presents
// x-smoke-token (app_secrets.smoke_token, service-role readable only).
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.7";

import { solveChallenge, type Challenge } from "../../../src/features/public-booking/challenge.ts";
import { timingSafeEqual } from "../razorpay-webhook/signature.ts";
import {
  alertEmail,
  customerDriftProblems,
  decideAlert,
  isPermissionDenied,
  istDatePlus,
  randomBookingCode,
  schemaProblems,
  zeroCheckoutProblems,
  type CustomerDriftVenue,
  type SchemaChecks,
  type StepResult,
  type ZeroCheckoutVenue,
} from "./checks.ts";

const TEST_CAFE = "c1f5ed15-9c76-4d9b-b8ba-01233e180b63";
const SMOKE_SLUG = "smoketestcafe";
const SMOKE_NOTE = "smoke-test";
const SMOKE_PHONES = ["9000000901", "9000000902"];

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });

/** Calls a public RPC exactly as the booking page does: anon key, no session. */
async function anonRpc(fn: string, args: Record<string, unknown>) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: {
      apikey: ANON_KEY,
      Authorization: `Bearer ${ANON_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(args),
  });
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}

function expectOk(label: string, r: { status: number; body: unknown }) {
  const b = r.body as { ok?: boolean; error?: string; code?: string; message?: string } | null;
  if (r.status !== 200 || !b || b.ok !== true)
    throw new Error(
      `${label}: HTTP ${r.status} ${b?.error ?? b?.code ?? ""} ${b?.message ?? ""}`.trim(),
    );
  return b as Record<string, unknown>;
}

async function solvedCaptcha() {
  const r = await anonRpc("public_booking_challenge", {});
  if (r.status !== 200 || !r.body) throw new Error(`challenge: HTTP ${r.status}`);
  const solved = await solveChallenge(r.body as Challenge);
  if (!solved) throw new Error("challenge: could not solve");
  return solved;
}

serve(async (req) => {
  const db = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const { data: tok } = await db
    .from("app_secrets")
    .select("value")
    .eq("name", "smoke_token")
    .maybeSingle();
  if (!tok?.value || !timingSafeEqual(req.headers.get("x-smoke-token") ?? "", tok.value))
    return json({ ok: false, error: "unauthorized" }, 401);

  const t0 = Date.now();
  const steps: StepResult[] = [];
  const step = async (name: string, fn: () => Promise<unknown>) => {
    const t = Date.now();
    try {
      const detail = await fn();
      steps.push({
        name,
        ok: true,
        ms: Date.now() - t,
        ...(detail === undefined ? {} : { detail }),
      });
    } catch (e) {
      steps.push({
        name,
        ok: false,
        ms: Date.now() - t,
        detail: e instanceof Error ? e.message : String(e),
      });
    }
  };

  await step("schema", async () => {
    const { data, error } = await db.rpc("smoke_schema_checks");
    if (error) throw new Error(error.message);
    const problems = schemaProblems(data as SchemaChecks);
    if (problems.length) throw new Error(problems.join("; "));
  });

  await step("zero-checkouts", async () => {
    const { data, error } = await db.rpc("smoke_zero_checkouts");
    if (error) throw new Error(error.message);
    const problems = zeroCheckoutProblems((data ?? []) as ZeroCheckoutVenue[]);
    if (problems.length) throw new Error(problems.join("; "));
  });

  await step("customer-stats", async () => {
    const { data, error } = await db.rpc("smoke_customer_stats_drift");
    if (error) throw new Error(error.message);
    const problems = customerDriftProblems((data ?? []) as CustomerDriftVenue[]);
    if (problems.length) throw new Error(problems.join("; "));
  });

  // --- booking, for real, on Test Cafe -------------------------------------
  const { data: before } = await db
    .from("tenants")
    .select("booking_enabled, booking_slug, booking_code")
    .eq("id", TEST_CAFE)
    .single();
  const created: string[] = [];
  try {
    await step("booking", async () => {
      let slug = before?.booking_slug as string | null;
      let code = before?.booking_code as string | null;
      if (!slug || !code) {
        slug = SMOKE_SLUG;
        for (let i = 0; ; i++) {
          code = randomBookingCode();
          const { error } = await db
            .from("tenants")
            .update({ booking_enabled: true, booking_slug: slug, booking_code: code })
            .eq("id", TEST_CAFE);
          if (!error) break;
          if (i >= 4) throw new Error(`setup: ${error.message}`);
        }
      } else if (!before?.booking_enabled) {
        await db.from("tenants").update({ booking_enabled: true }).eq("id", TEST_CAFE);
      }

      expectOk("info", await anonRpc("public_booking_info", { p_slug: slug, p_code: code }));

      const date = istDatePlus(new Date(), 10);
      const avail = expectOk(
        "availability",
        await anonRpc("public_booking_availability", {
          p_slug: slug,
          p_code: code,
          p_date: date,
          p_start: "11:00",
          p_duration: 60,
        }),
      );
      const station = (avail.stations as { id: string; available: boolean }[]).find(
        (s) => s.available,
      );
      if (!station) throw new Error(`availability: no free station on ${date} 11:00`);

      const base = {
        p_slug: slug,
        p_code: code,
        p_station_id: station.id,
        p_date: date,
        p_duration: 60,
        p_name: "Smoke Test",
        p_party_size: 1,
        p_notes: SMOKE_NOTE,
        p_hp: null,
      };

      // The current client's call shape.
      const a = expectOk(
        "create (current client)",
        await anonRpc("public_create_booking_v2", {
          ...base,
          p_start: "11:00",
          p_phone: SMOKE_PHONES[0],
          p_captcha: await solvedCaptcha(),
          p_tnc_accepted: false,
        }),
      );
      created.push(a.booking_id as string);

      // The published site may lag the DB: the older call shape must still resolve.
      const b = expectOk(
        "create (older client, no p_tnc_accepted)",
        await anonRpc("public_create_booking_v2", {
          ...base,
          p_start: "14:00",
          p_phone: SMOKE_PHONES[1],
          p_captcha: await solvedCaptcha(),
        }),
      );
      if (typeof b.booking_id === "string") created.push(b.booking_id);

      // The captcha-less inner function must refuse anon outright.
      const bypass = await anonRpc("public_create_booking", {
        ...base,
        p_start: "17:00",
        p_phone: SMOKE_PHONES[1],
        p_tnc_accepted: false,
      });
      if (!isPermissionDenied(bypass.status, bypass.body))
        throw new Error(
          `captcha bypass not refused: HTTP ${bypass.status} ${JSON.stringify(bypass.body)}`,
        );

      return { date, station: station.id, bookings: created.length };
    });
  } finally {
    // Always tidy up, even if a check above threw: remove smoke bookings (these
    // and any left by a crashed earlier run) and put Test Cafe's link back.
    const { data: leftovers } = await db
      .from("bookings")
      .select("id")
      .eq("tenant_id", TEST_CAFE)
      .eq("notes", SMOKE_NOTE);
    const ids = [...new Set([...created, ...(leftovers ?? []).map((r) => r.id as string)])];
    if (ids.length) {
      await db.from("audit_log").delete().in("resource_id", ids);
      await db.from("bookings").delete().in("id", ids);
    }
    if (before)
      await db
        .from("tenants")
        .update({
          booking_enabled: before.booking_enabled,
          booking_slug: before.booking_slug,
          booking_code: before.booking_code,
        })
        .eq("id", TEST_CAFE);
  }

  // --- record + alert --------------------------------------------------------
  const ok = steps.every((s) => s.ok);
  const { data: prev } = await db
    .from("smoke_runs")
    .select("ok")
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { data: lastAlert } = await db
    .from("smoke_runs")
    .select("alerted_at")
    .not("alerted_at", "is", null)
    .order("alerted_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { data: run } = await db
    .from("smoke_runs")
    .insert({ ok, steps, duration_ms: Date.now() - t0 })
    .select("id")
    .single();

  const kind = decideAlert(
    prev ? (prev.ok as boolean) : null,
    ok,
    lastAlert?.alerted_at ? new Date(lastAlert.alerted_at as string) : null,
    new Date(),
  );
  let alert: string | null = null;
  if (kind) {
    const key = Deno.env.get("RESEND_API_KEY");
    const to = Deno.env.get("ALERT_EMAIL");
    if (!key || !to) alert = `${kind}: email not configured (RESEND_API_KEY / ALERT_EMAIL)`;
    else {
      const { subject, text } = alertEmail(kind, steps);
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: Deno.env.get("ALERT_FROM") ?? "BYOB Alerts <onboarding@resend.dev>",
          to: [to],
          subject,
          text,
        }),
      });
      alert = res.ok ? `${kind}: emailed` : `${kind}: email failed HTTP ${res.status}`;
      if (res.ok && run)
        await db
          .from("smoke_runs")
          .update({ alerted_at: new Date().toISOString() })
          .eq("id", run.id);
    }
  }
  if (!ok) console.error("smoke test failed", JSON.stringify(steps));

  return json({ ok, steps, alert });
});
