/**
 * Pure decisions for the smoke test -- no Deno APIs, so Vitest can import it
 * (see stop-session/billing.ts for the same pattern). I/O lives in index.ts.
 */

export interface StepResult {
  name: string;
  ok: boolean;
  ms: number;
  detail?: unknown;
}

export interface SchemaChecks {
  duplicate_functions: string[];
  unexpected_anon_functions: string[];
  tables_without_rls: string[];
}

/** Human-readable problems; empty means the schema passed. */
export function schemaProblems(s: SchemaChecks): string[] {
  const out: string[] = [];
  if (s.duplicate_functions?.length)
    out.push(`duplicate functions (PostgREST can't choose): ${s.duplicate_functions.join(", ")}`);
  if (s.unexpected_anon_functions?.length)
    out.push(`callable without login: ${s.unexpected_anon_functions.join(", ")}`);
  if (s.tables_without_rls?.length) out.push(`RLS off: ${s.tables_without_rls.join(", ")}`);
  return out;
}

export interface ZeroCheckoutVenue {
  tenant: string;
  completed: number;
  zero_or_free: number;
}

export function zeroCheckoutProblems(rows: ZeroCheckoutVenue[]): string[] {
  return rows.map(
    (r) => `${r.tenant}: ${r.zero_or_free} of ${r.completed} checkouts in 24h were ₹0/free`,
  );
}

export interface CustomerDriftVenue {
  tenant: string;
  /** Customers whose visits or spend don't match their billed sessions. */
  customers: number;
  /** Their stored visits minus billed sessions (negative = under-counted). */
  visits_diff: number;
  /** Their stored spend minus billed totals, in rupees. */
  spent_diff: number;
}

/** Customers' visits / spend that no longer match billed sessions (Incident #15). */
export function customerDriftProblems(rows: CustomerDriftVenue[]): string[] {
  const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
  return rows.map(
    (r) =>
      `${r.tenant}: ${r.customers} customer${r.customers === 1 ? "" : "s"} off from billed sessions ` +
      `(visits ${signed(Number(r.visits_diff))}, spend ₹${signed(Number(r.spent_diff))})`,
  );
}

/** YYYY-MM-DD for `now` + `days`, on the India wall calendar. */
export function istDatePlus(now: Date, days: number): string {
  const ist = new Date(now.getTime() + 5.5 * 3600_000 + days * 86_400_000);
  return ist.toISOString().slice(0, 10);
}

const CODE_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** A booking code in the format tenants.booking_code allows (^[0-9A-Z]{4}$). */
export function randomBookingCode(rand: () => number = Math.random): string {
  let s = "";
  for (let i = 0; i < 4; i++) s += CODE_CHARS[Math.floor(rand() * CODE_CHARS.length) % 36];
  return s;
}

/** PostgREST's "permission denied" for an RPC: HTTP 401/403 with code 42501. */
export function isPermissionDenied(status: number, body: unknown): boolean {
  return (
    (status === 401 || status === 403) &&
    typeof body === "object" &&
    body !== null &&
    (body as { code?: unknown }).code === "42501"
  );
}

export type AlertKind = "failure" | "recovery" | "reminder";

export const REMINDER_AFTER_MS = 12 * 3600_000;

/**
 * Email on the first failure, on recovery, and again every 12h while still
 * failing -- not on every hourly run.
 */
export function decideAlert(
  prevOk: boolean | null,
  nowOk: boolean,
  lastAlertAt: Date | null,
  now: Date,
): AlertKind | null {
  if (nowOk) return prevOk === false ? "recovery" : null;
  if (prevOk !== false) return "failure";
  if (!lastAlertAt || now.getTime() - lastAlertAt.getTime() >= REMINDER_AFTER_MS) return "reminder";
  return null;
}

export function alertEmail(
  kind: AlertKind,
  steps: StepResult[],
): { subject: string; text: string } {
  const failed = steps.filter((s) => !s.ok);
  const subject =
    kind === "recovery"
      ? "BYOB smoke test: back to passing"
      : `BYOB smoke test ${kind === "reminder" ? "still failing" : "FAILED"}: ${failed
          .map((s) => s.name)
          .join(", ")}`;
  const lines = steps.map((s) => {
    const d =
      s.detail === undefined
        ? ""
        : ` -- ${typeof s.detail === "string" ? s.detail : JSON.stringify(s.detail)}`;
    return `${s.ok ? "PASS" : "FAIL"}  ${s.name} (${s.ms} ms)${d}`;
  });
  return {
    subject,
    text: [
      kind === "recovery"
        ? "All checks pass again."
        : "One or more checks against the live system failed.",
      "",
      ...lines,
      "",
      "History: SELECT * FROM smoke_runs ORDER BY started_at DESC;",
      "Run again: SELECT public.run_smoke_test();",
    ].join("\n"),
  };
}
