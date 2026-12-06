import { supabase } from "@/lib/supabase";
import { activeBranchId } from "@/features/branches/active-branch";
import {
  BILL_SELECT,
  BILL_STATUSES,
  monthRange,
  toSheetBill,
  type SheetBill,
} from "./sheet-format";

/**
 * Data for the analytics sheet. Google is only ever spoken to by the
 * analytics-sheet edge function; the app reads the connection's status and
 * the venue's bills (for Download CSV) straight from the database.
 */

export interface SheetConnection {
  spreadsheetId: string;
  name: string | null;
  googleEmail: string | null;
  connectedAt: string;
  lastTestedAt: string | null;
  lastTestOk: boolean | null;
  lastTestMessage: string | null;
  lastFilledAt: string | null;
  lastFillMessage: string | null;
  /** "2026-12": the month the monthly prompt was last answered (or the sheet connected). */
  promptMonth: string | null;
}

export interface GoogleSetup {
  configured: boolean;
  clientId?: string;
  apiKey?: string;
  appId?: string;
}

export interface TestResult {
  ok: boolean;
  message: string;
  title: string;
  month: string | null;
  dayTabs: number;
}

export interface FillResult {
  month: string;
  days: number;
  written: number;
  kept: number;
  skipped: { tab: string; overflow: number }[];
  message: string;
}

/** The venue's connected sheet, or null. Owners and managers only (RLS). */
export async function fetchSheetConnection(): Promise<SheetConnection | null> {
  const { data, error } = await supabase
    .from("analytics_sheets" as never)
    .select(
      "spreadsheet_id, spreadsheet_name, google_email, connected_at, last_tested_at, last_test_ok, last_test_message, last_filled_at, last_fill_summary, prompt_month",
    )
    .maybeSingle();
  if (error) throw error;
  const r = data as Record<string, unknown> | null;
  if (!r) return null;
  const fill = r.last_fill_summary as { message?: string } | null;
  return {
    spreadsheetId: String(r.spreadsheet_id),
    name: (r.spreadsheet_name as string | null) ?? null,
    googleEmail: (r.google_email as string | null) ?? null,
    connectedAt: String(r.connected_at),
    lastTestedAt: (r.last_tested_at as string | null) ?? null,
    lastTestOk: (r.last_test_ok as boolean | null) ?? null,
    lastTestMessage: (r.last_test_message as string | null) ?? null,
    lastFilledAt: (r.last_filled_at as string | null) ?? null,
    lastFillMessage: fill?.message ?? null,
    promptMonth: (r.prompt_month as string | null) ?? null,
  };
}

/** The edge function's error message, from a non-2xx reply. */
async function errorMessage(error: unknown): Promise<string> {
  const ctx = (error as { context?: Response })?.context;
  if (ctx && typeof ctx.json === "function") {
    const body = await ctx.json().catch(() => null);
    if (body?.error) return String(body.error);
  }
  return (error as Error)?.message ?? "Something went wrong.";
}

async function call<T>(action: string, extra: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.functions.invoke("analytics-sheet", {
    body: { action, branch_id: activeBranchId() ?? undefined, ...extra },
  });
  if (error) throw new Error(await errorMessage(error));
  if (data?.error) throw new Error(String(data.error));
  return data as T;
}

export const sheetApi = {
  setup: () => call<GoogleSetup>("config"),
  exchange: (code: string) =>
    call<{ accessToken: string; email: string | null }>("exchange", { code }),
  pickerToken: () => call<{ accessToken: string }>("token"),
  select: (spreadsheetId: string, name: string) =>
    call<{ test: TestResult }>("select", { spreadsheetId, name }),
  test: () => call<{ test: TestResult }>("test"),
  fill: () => call<{ fill: FillResult }>("fill"),
  disconnect: () => call<{ disconnected: boolean }>("disconnect"),
};

/** The monthly "connect a new sheet?" answer, for the whole venue this month. */
export async function answerMonthlyPrompt(connectNew: boolean): Promise<void> {
  const { error } = await supabase.rpc(
    "answer_analytics_sheet_prompt" as never,
    {
      p_connect_new: connectNew,
    } as never,
  );
  if (error) throw error;
}

/** The venue's name, for the CSV's file name. */
export async function fetchVenueName(tenantId: string): Promise<string> {
  const { data } = await supabase.from("tenants").select("name").eq("id", tenantId).maybeSingle();
  return (data as { name?: string } | null)?.name ?? "";
}

/** A month's paid bills ("2026-12"), for Download CSV. */
export async function fetchMonthBills(month: string): Promise<SheetBill[]> {
  const { from, to } = monthRange(month);
  const bills: SheetBill[] = [];
  const PAGE = 1000;
  for (let start = 0; ; start += PAGE) {
    const { data, error } = await supabase
      .from("invoices")
      .select(BILL_SELECT)
      .in("status", BILL_STATUSES as never)
      .gte("issued_at", from)
      .lt("issued_at", to)
      .order("issued_at", { ascending: true })
      .range(start, start + PAGE - 1);
    if (error) throw error;
    const rows = (data ?? []) as unknown as Record<string, unknown>[];
    bills.push(...rows.map(toSheetBill));
    if (rows.length < PAGE) return bills;
  }
}
