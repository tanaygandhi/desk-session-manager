/**
 * analytics-sheet: a venue's Google Sheet for monthly sales.
 *
 * POST { action, branch_id?, ... } with the staff member's sign-in.
 *
 *   config      -> { configured, clientId, apiKey, appId } for the sign-in popup and picker
 *   exchange    { code } -> signs in to Google, keeps the refresh token; { accessToken, email }
 *   token       -> { accessToken } for the file picker, from the kept sign-in
 *   select      { spreadsheetId, name } -> connects that sheet and tests it
 *   test        -> checks the connected sheet
 *   fill        -> writes this month's bills into the sheet's day tabs
 *   disconnect  -> forgets the sheet and the Google sign-in
 *
 * Owners and managers only. The refresh token never leaves the server
 * (analytics_sheet_tokens has no grants for the app). Layout rules live in
 * ./sheet-format.ts, a copy of src/features/sheet-export/sheet-format.ts.
 */
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.39.7";
import {
  accessToken,
  emailFromIdToken,
  exchangeCode,
  GoogleError,
  googleConfig,
  revoke,
  type GoogleConfig,
} from "./google.ts";
import { fillSheet, testSheet } from "./sheet-ops.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SPREADSHEET_ID = /^[A-Za-z0-9_-]{20,100}$/;

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

interface Caller {
  userId: string;
  tenantId: string;
}

/** The signed-in owner or manager, in the branch their tab is in. */
async function owner(req: Request, branchId: unknown): Promise<Caller> {
  const headers: Record<string, string> = { Authorization: req.headers.get("Authorization") ?? "" };
  if (typeof branchId === "string" && UUID.test(branchId)) headers["x-byob-branch"] = branchId;
  const user = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers },
  });
  const [{ data: auth }, { data: tenantId }, { data: role }] = await Promise.all([
    user.auth.getUser(),
    user.rpc("get_my_tenant_id"),
    user.rpc("get_my_role"),
  ]);
  if (!auth?.user || !tenantId) throw new HttpError(401, "Sign in again to continue.");
  if (role !== "owner" && role !== "manager") {
    throw new HttpError(403, "Only owners and managers can connect the analytics sheet.");
  }
  return { userId: auth.user.id, tenantId: String(tenantId) };
}

const istMonth = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 7);

async function storedRefreshToken(admin: SupabaseClient, tenantId: string): Promise<string> {
  const { data } = await admin
    .from("analytics_sheet_tokens")
    .select("refresh_token")
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (!data?.refresh_token) throw new HttpError(409, "Sign in with Google first.");
  return data.refresh_token as string;
}

async function connectedSheetId(admin: SupabaseClient, tenantId: string): Promise<string> {
  const { data } = await admin
    .from("analytics_sheets")
    .select("spreadsheet_id")
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (!data?.spreadsheet_id) throw new HttpError(409, "No sheet is connected yet.");
  return data.spreadsheet_id as string;
}

async function audit(admin: SupabaseClient, c: Caller, action: string, metadata: unknown) {
  await admin.from("audit_log").insert({
    tenant_id: c.tenantId,
    actor_type: "user",
    action: `analytics_sheet.${action}`,
    resource_type: "tenant",
    resource_id: c.tenantId,
    metadata: { by: c.userId, ...(metadata as object) },
  });
}

/** Test the connected sheet and remember how it went. */
async function runTest(admin: SupabaseClient, cfg: GoogleConfig, c: Caller) {
  const sheetId = await connectedSheetId(admin, c.tenantId);
  const token = await accessToken(cfg, await storedRefreshToken(admin, c.tenantId));
  const result = await testSheet(token, sheetId);
  await admin
    .from("analytics_sheets")
    .update({
      last_tested_at: new Date().toISOString(),
      last_test_ok: result.ok,
      last_test_message: result.message,
      ...(result.title ? { spreadsheet_name: result.title } : {}),
    })
    .eq("tenant_id", c.tenantId);
  return result;
}

async function handle(req: Request): Promise<Response> {
  const body = await req.json().catch(() => ({}));
  const action = String(body?.action ?? "");
  const cfg = googleConfig();

  if (action === "config") {
    return reply(
      200,
      cfg
        ? { configured: true, clientId: cfg.clientId, apiKey: cfg.apiKey, appId: cfg.appId }
        : { configured: false },
    );
  }
  if (!cfg) throw new HttpError(503, "Google Sheets isn't set up for BYOB yet.");

  const c = await owner(req, body.branch_id);
  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  switch (action) {
    case "exchange": {
      if (typeof body.code !== "string" || !body.code)
        throw new HttpError(400, "Missing sign-in code.");
      const t = await exchangeCode(cfg, body.code);
      const email = emailFromIdToken(t.id_token);
      if (t.refresh_token) {
        await admin.from("analytics_sheet_tokens").upsert({
          tenant_id: c.tenantId,
          refresh_token: t.refresh_token,
          google_email: email,
          updated_at: new Date().toISOString(),
        });
      } else {
        // Google sends a refresh token only the first time an account allows
        // BYOB; after that the kept one is reused.
        await storedRefreshToken(admin, c.tenantId).catch(() => {
          throw new HttpError(
            409,
            "Google didn't give BYOB lasting access. Remove BYOB at myaccount.google.com/permissions, then connect again.",
          );
        });
      }
      await audit(admin, c, "google_sign_in", { email });
      return reply(200, { accessToken: t.access_token, email });
    }

    case "token": {
      const token = await accessToken(cfg, await storedRefreshToken(admin, c.tenantId));
      return reply(200, { accessToken: token });
    }

    case "select": {
      const id = String(body.spreadsheetId ?? "");
      if (!SPREADSHEET_ID.test(id)) throw new HttpError(400, "That isn't a Google Sheet.");
      const { data: tok } = await admin
        .from("analytics_sheet_tokens")
        .select("google_email")
        .eq("tenant_id", c.tenantId)
        .maybeSingle();
      await admin.from("analytics_sheets").upsert({
        tenant_id: c.tenantId,
        spreadsheet_id: id,
        spreadsheet_name: typeof body.name === "string" ? body.name.slice(0, 200) : null,
        google_email: tok?.google_email ?? null,
        connected_by: c.userId,
        connected_at: new Date().toISOString(),
        last_tested_at: null,
        last_test_ok: null,
        last_test_message: null,
        last_filled_at: null,
        last_fill_summary: null,
        // Connecting counts as this month's answer to the monthly prompt.
        prompt_month: istMonth(),
      });
      await audit(admin, c, "connect", { spreadsheet_id: id });
      return reply(200, { test: await runTest(admin, cfg, c) });
    }

    case "test":
      return reply(200, { test: await runTest(admin, cfg, c) });

    case "fill": {
      const sheetId = await connectedSheetId(admin, c.tenantId);
      const token = await accessToken(cfg, await storedRefreshToken(admin, c.tenantId));
      const result = await fillSheet(admin, c.tenantId, token, sheetId);
      await admin
        .from("analytics_sheets")
        .update({ last_filled_at: new Date().toISOString(), last_fill_summary: result })
        .eq("tenant_id", c.tenantId);
      await audit(admin, c, "fill", {
        month: result.month,
        written: result.written,
        kept: result.kept,
      });
      return reply(200, { fill: result });
    }

    case "disconnect": {
      const { data } = await admin
        .from("analytics_sheet_tokens")
        .select("refresh_token")
        .eq("tenant_id", c.tenantId)
        .maybeSingle();
      if (data?.refresh_token) await revoke(data.refresh_token as string);
      await admin.from("analytics_sheet_tokens").delete().eq("tenant_id", c.tenantId);
      await admin.from("analytics_sheets").delete().eq("tenant_id", c.tenantId);
      await audit(admin, c, "disconnect", {});
      return reply(200, { disconnected: true });
    }

    default:
      throw new HttpError(400, `Unknown action "${action}".`);
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    return await handle(req);
  } catch (err) {
    if (err instanceof HttpError) return reply(err.status, { error: err.message });
    if (err instanceof GoogleError) {
      return reply(err.status, { error: err.message, signInLost: err.signInLost });
    }
    return reply(500, { error: (err as Error)?.message ?? "Something went wrong." });
  }
});
