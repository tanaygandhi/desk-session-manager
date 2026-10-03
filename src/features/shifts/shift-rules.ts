import { formatMoney } from "@/lib/currency";

/**
 * Shift button and cash count (QA round 3, items 7 and 8; 2026-10-03).
 * The dashboard button said "Start shift" while a shift had been open for 20
 * hours, and ending a shift had no place to record the cash counted.
 */

/** A shift open this long was most likely left running overnight. */
export const LONG_SHIFT_HOURS = 12;

export function shiftOpenHours(startedAt: number, now: number): number {
  return Math.max(0, Math.floor((now - startedAt) / 3_600_000));
}

/** The dashboard's shift button: what it says, and whether to warn. */
export function shiftPill(startedAt: number | null, now: number): { label: string; long: boolean } {
  if (startedAt == null) return { label: "Start shift", long: false };
  const hours = shiftOpenHours(startedAt, now);
  return hours >= LONG_SHIFT_HOURS
    ? { label: `Shift open ${hours}h`, long: true }
    : { label: "Shift on", long: false };
}

/** The counted-cash field: blank is fine (not counted); otherwise 0 or more, paise at most. */
export function parseCashCount(raw: string): { value: number | null; error: string | null } {
  const t = raw.trim();
  if (!t) return { value: null, error: null };
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0)
    return { value: null, error: "Enter the cash counted, 0 or more" };
  if (Math.abs(Math.round(n * 100) - n * 100) > 1e-6) {
    return { value: null, error: "Cash counted can have at most 2 decimals" };
  }
  return { value: n, error: null };
}

/** "₹50 short" / "₹20.50 over" / "Matches the bills". */
export function cashDifferenceText(diff: number, cur: string): string {
  const d = Math.round(diff * 100) / 100;
  if (d === 0) return "Matches the bills";
  return `${formatMoney(Math.abs(d), cur)} ${d < 0 ? "short" : "over"}`;
}
