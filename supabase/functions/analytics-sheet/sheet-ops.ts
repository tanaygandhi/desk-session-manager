/**
 * Test and Fill for a connected sheet. The rules for what goes where are in
 * ./sheet-format.ts (shared with the app); this file only reads the venue's
 * bills, reads the sheet, and writes.
 */
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.39.7";
import { canEdit, readRanges, spreadsheetTabs, writeRanges } from "./google.ts";
import {
  BILL_SELECT,
  BILL_STATUSES,
  dayWrites,
  entriesForDay,
  istDateKey,
  monthLabel,
  monthRange,
  planDay,
  sheetMonth,
  toSheetBill,
  type ExistingRow,
  type RangeWrite,
  type SheetBill,
} from "./sheet-format.ts";

export interface TestResult {
  ok: boolean;
  message: string;
  title: string;
  /** "2026-12", when the sheet has day tabs. */
  month: string | null;
  dayTabs: number;
}

/** Can BYOB open the sheet, edit it, and does it have DD.MM.YY day tabs? */
export async function testSheet(token: string, spreadsheetId: string): Promise<TestResult> {
  const { title, tabs } = await spreadsheetTabs(token, spreadsheetId);
  const month = sheetMonth(tabs);
  const editable = await canEdit(token, spreadsheetId);
  const base = { title, month: month?.month ?? null, dayTabs: month?.days.length ?? 0 };
  if (!editable) {
    return {
      ...base,
      ok: false,
      message: `"${title}" opens, but this Google account can only view it. Ask its owner for edit access, or pick a copy you own.`,
    };
  }
  if (!month) {
    return {
      ...base,
      ok: false,
      message: `"${title}" has no day tabs. Day tabs are named like 06.12.26, one for each day of the month.`,
    };
  }
  return {
    ...base,
    ok: true,
    message: `Connected to "${title}": ${month.days.length} day tabs for ${monthLabel(month.month)}.`,
  };
}

export interface FillResult {
  month: string;
  /** Day tabs filled (up to today). */
  days: number;
  /** Bills written. */
  written: number;
  /** Rows typed by hand, left as they were. */
  kept: number;
  /** Day tabs left alone because their bills don't fit in 50 rows. */
  skipped: { tab: string; overflow: number }[];
  message: string;
}

async function loadBills(
  admin: SupabaseClient,
  tenantId: string,
  month: string,
): Promise<SheetBill[]> {
  const { from, to } = monthRange(month);
  const bills: SheetBill[] = [];
  const PAGE = 1000;
  for (let start = 0; ; start += PAGE) {
    const { data, error } = await admin
      .from("invoices")
      .select(BILL_SELECT)
      .eq("tenant_id", tenantId)
      .in("status", BILL_STATUSES)
      .gte("issued_at", from)
      .lt("issued_at", to)
      .order("issued_at", { ascending: true })
      .range(start, start + PAGE - 1);
    if (error) throw new Error(`Couldn't load bills: ${error.message}`);
    bills.push(...(data ?? []).map((r) => toSheetBill(r as Record<string, unknown>)));
    if ((data ?? []).length < PAGE) return bills;
  }
}

/**
 * Writes the month's bills into the sheet's day tabs, from the 1st up to
 * today. Safe to run again: it replaces only rows BYOB wrote before.
 */
export async function fillSheet(
  admin: SupabaseClient,
  tenantId: string,
  token: string,
  spreadsheetId: string,
  now: Date = new Date(),
): Promise<FillResult> {
  const { title, tabs } = await spreadsheetTabs(token, spreadsheetId);
  const month = sheetMonth(tabs);
  if (!month) throw new Error(`"${title}" has no day tabs (named like 06.12.26).`);

  const today = istDateKey(now.toISOString());
  const days = month.days.filter((d) => d.date <= today);
  const bills = await loadBills(admin, tenantId, month.month);

  const existing = await readRanges(
    token,
    spreadsheetId,
    days.map((d) => `'${d.tab.replace(/'/g, "''")}'!C3:J52`),
  );

  const writes: RangeWrite[] = [];
  const skipped: FillResult["skipped"] = [];
  let written = 0;
  let kept = 0;
  days.forEach((d, i) => {
    const plan = planDay((existing[i] ?? []) as ExistingRow[], entriesForDay(bills, d.date));
    if (plan.overflow > 0) {
      skipped.push({ tab: d.tab, overflow: plan.overflow });
      return;
    }
    written += plan.written;
    kept += plan.kept;
    writes.push(...dayWrites(d.tab, plan));
  });
  await writeRanges(token, spreadsheetId, writes);

  const label = monthLabel(month.month);
  const skippedNote =
    skipped.length > 0
      ? ` Not filled: ${skipped.map((s) => `${s.tab} (${s.overflow} more bills than the tab's 50 rows)`).join(", ")}.`
      : "";
  return {
    month: month.month,
    days: days.length,
    written,
    kept,
    skipped,
    message:
      `Filled ${days.length} ${days.length === 1 ? "day" : "days"} of ${label}: ${written} ${written === 1 ? "bill" : "bills"}` +
      (kept > 0 ? `, ${kept} hand-typed ${kept === 1 ? "row" : "rows"} kept.` : ".") +
      skippedNote,
  };
}
