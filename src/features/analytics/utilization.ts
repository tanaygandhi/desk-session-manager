/**
 * Station utilization for a period (QA round 3: "0% with a -70.4% badge").
 * daily_metrics.avg_occupancy_rate is a 0-1 fraction; the tile averaged the
 * daily fractions and rounded to a whole percent, so a quiet venue at 0.14%
 * read "0%" while its change badge (from the unrounded numbers) said -70.4%.
 * Now: occupied minutes over available minutes for the whole period (busy
 * and quiet days weigh by their hours), shown to one decimal below 10%.
 */
type Row = Record<string, unknown>;

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** Percent of station time in use over these days, 0-100. */
export function utilizationPercent(rows: Row[]): number {
  let occupied = 0;
  let available = 0;
  let rateSum = 0;
  let rateCount = 0;
  for (const r of rows) {
    occupied += num(r["total_occupied_minutes"]);
    available += num(r["total_available_minutes"]);
    if (r["avg_occupancy_rate"] != null) {
      rateSum += num(r["avg_occupancy_rate"]);
      rateCount += 1;
    }
  }
  if (available > 0) return (occupied / available) * 100;
  // Older rows without minutes: the stored daily fraction.
  return rateCount > 0 ? (rateSum / rateCount) * 100 : 0;
}

/** "12%", "3.6%", "0.1%", "0%". */
export function formatUtilization(percent: number): string {
  if (percent <= 0) return "0%";
  if (percent < 10) return `${Math.max(0.1, Math.round(percent * 10) / 10)}%`;
  return `${Math.round(percent)}%`;
}
