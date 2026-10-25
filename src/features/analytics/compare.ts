/**
 * Analytics Compare (2026-10-25): two periods side by side. The rules for
 * lining up their bars and working out the change live here.
 */

export interface TrendPoint {
  label: string;
  revenue: number;
}

export interface PairedPoint {
  /** Axis label: A's day ("12 Oct"), or "Day 8" past A's last day. */
  label: string;
  a: number | null;
  b: number | null;
  aLabel: string | null;
  bLabel: string | null;
}

/**
 * Day 1 of A next to day 1 of B, and so on (hour by hour when both are one
 * day). The shorter period's missing days are null, not zero, so a 25-day
 * month next to a 30-day one doesn't look like 5 empty days.
 */
export function pairTrends(a: TrendPoint[], b: TrendPoint[]): PairedPoint[] {
  return Array.from({ length: Math.max(a.length, b.length) }, (_, i) => ({
    label: a[i]?.label ?? `Day ${i + 1}`,
    a: a[i] ? a[i].revenue : null,
    b: b[i] ? b[i].revenue : null,
    aLabel: a[i]?.label ?? null,
    bLabel: b[i]?.label ?? null,
  }));
}

/** % change from B to A; null when B is 0 (no base to compare with). */
export function changeAB(a: number, b: number): number | null {
  if (!Number.isFinite(a) || !Number.isFinite(b) || b === 0) return null;
  return ((a - b) / b) * 100;
}

/** The same days of the month before: 1-25 Oct -> 1-25 Sep, cut short at its end. */
export function sameDaysLastMonth(from: Date, to: Date): { from: Date; to: Date } {
  const shift = (d: Date) => {
    const last = new Date(d.getFullYear(), d.getMonth(), 0).getDate();
    return new Date(d.getFullYear(), d.getMonth() - 1, Math.min(d.getDate(), last));
  };
  return { from: shift(from), to: shift(to) };
}
