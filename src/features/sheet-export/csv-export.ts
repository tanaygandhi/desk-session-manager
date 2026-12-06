import { toCsv } from "@/lib/csv";
import { dayTabName, entriesForDay, istDateKey, type SheetBill } from "./sheet-format";

/**
 * Download CSV: the month's day tabs stacked into one file, in the sheet's
 * columns with a Date column in front, a "Day total" row after each day
 * (with the sheet's Cash + UPI check) and a month total at the end.
 */

export const CSV_HEADERS = [
  "Date",
  "Sr No.",
  "Gaming Entry",
  "Food & Snacks",
  "Gaming (₹)",
  "Food (₹)",
  "Total (₹)",
  "Cash (₹)",
  "UPI (₹)",
  "Notes",
];

const n = (v: number | "") => (v === "" ? 0 : v);
const round2 = (v: number) => Math.round(v * 100) / 100;

interface Totals {
  gaming: number;
  food: number;
  total: number;
  cash: number;
  upi: number;
}

function check(t: Totals): string {
  const gap = round2(t.total - t.cash - t.upi);
  return gap === 0
    ? "Cash + UPI matches the total"
    : `Cash + UPI differs from the total by ₹${gap.toLocaleString("en-IN")}`;
}

function totalsRow(date: string, label: string, t: Totals): (string | number)[] {
  return [date, "", label, "", t.gaming, t.food, t.total, t.cash, t.upi, check(t)];
}

/** The CSV rows (header first) for a month's bills. */
export function monthCsvRows(bills: SheetBill[]): (string | number)[][] {
  const days = [...new Set(bills.map((b) => istDateKey(b.issuedAt)))].sort();
  const rows: (string | number)[][] = [CSV_HEADERS];
  const month: Totals = { gaming: 0, food: 0, total: 0, cash: 0, upi: 0 };
  for (const date of days) {
    const tab = dayTabName(date);
    const day: Totals = { gaming: 0, food: 0, total: 0, cash: 0, upi: 0 };
    entriesForDay(bills, date).forEach((e, i) => {
      const total = round2(n(e.gaming) + n(e.food));
      rows.push([
        tab,
        i + 1,
        e.gamingEntry,
        e.foodEntry,
        e.gaming,
        e.food,
        total,
        e.cash,
        e.upi,
        e.notes,
      ]);
      day.gaming += n(e.gaming);
      day.food += n(e.food);
      day.total += total;
      day.cash += n(e.cash);
      day.upi += n(e.upi);
    });
    for (const k of Object.keys(day) as (keyof Totals)[]) {
      day[k] = round2(day[k]);
      month[k] = round2(month[k] + day[k]);
    }
    rows.push(totalsRow(tab, "Day total", day));
  }
  if (days.length > 0) rows.push(totalsRow("", "Month total", month));
  return rows;
}

export function monthCsv(bills: SheetBill[]): string {
  return toCsv(monthCsvRows(bills));
}

/** "wagmi-gaming-lounge-sales-2026-12.csv" */
export function csvFileName(venue: string, month: string): string {
  const slug = venue
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${slug || "byob"}-sales-${month}.csv`;
}
