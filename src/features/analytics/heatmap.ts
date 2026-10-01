/**
 * Heatmap + peak-hours shaping (audit L13).
 *
 * The heatmap used to be fixed to 10AM-11PM, so venues open past midnight
 * (WAGMI) never saw those hours. Now hours run as a venue day, 6AM to 5AM:
 * anything before 6AM belongs to the previous day's night (Friday 1AM is
 * "Friday night", not Saturday morning). The 10AM-11PM block is always shown;
 * it widens to cover any hour with activity in the period.
 */

/** Hours before this count toward the previous day's night. */
export const DAY_START_HOUR = 6;

/** All 24 hours in venue-day order: 6AM ... 11PM, 12AM ... 5AM. */
export const VENUE_DAY_HOURS = Array.from({ length: 24 }, (_, i) => (DAY_START_HOUR + i) % 24);

/** Always shown, even with no activity. */
const CORE_FIRST = 10;
const CORE_LAST = 23;

export interface HourlyMetric {
  /** Postgres EXTRACT(dow), India time: 0 = Sunday. */
  dow: number;
  /** 0-23, India time. */
  hour: number;
  sessions: number;
  occupiedMinutes: number;
  availableMinutes: number;
}

export interface HourlyShape {
  /** Columns, in venue-day order. */
  hours: number[];
  /** 7 rows (Mon-Sun) x hours.length, average occupancy 0-100. */
  heatmap: number[][];
  hasHeatmap: boolean;
  /** Average sessions per hour, one entry per column. */
  peakHours: { hour: string; sessions: number }[];
  hasPeakHours: boolean;
}

/** "10AM" / "12AM" / "1PM". */
export function hourLabel(h: number) {
  const suffix = h >= 12 ? "PM" : "AM";
  const base = h % 12 === 0 ? 12 : h % 12;
  return `${base}${suffix}`;
}

/** True for the after-midnight hours that belong to the previous day's night. */
export const isLateNight = (hour: number) => hour < DAY_START_HOUR;

/** Mon-first row (0 = Mon ... 6 = Sun), moving late-night hours to the night before. */
export function heatRow(dow: number, hour: number) {
  const d = (((Math.trunc(dow) - (isLateNight(hour) ? 1 : 0)) % 7) + 7) % 7;
  return d === 0 ? 6 : d - 1;
}

/** Columns to show: the core 10AM-11PM block, widened to every active hour. */
export function visibleHours(rows: HourlyMetric[]) {
  let first = VENUE_DAY_HOURS.indexOf(CORE_FIRST);
  let last = VENUE_DAY_HOURS.indexOf(CORE_LAST);
  for (const r of rows) {
    if (!(r.sessions > 0 || r.occupiedMinutes > 0)) continue;
    const i = VENUE_DAY_HOURS.indexOf(r.hour);
    if (i === -1) continue;
    first = Math.min(first, i);
    last = Math.max(last, i);
  }
  return VENUE_DAY_HOURS.slice(first, last + 1);
}

export function shapeHourly(rows: HourlyMetric[]): HourlyShape {
  const hours = visibleHours(rows);
  const heatSum = Array.from({ length: 7 }, () => hours.map(() => 0));
  const heatCount = Array.from({ length: 7 }, () => hours.map(() => 0));
  const peakSum = hours.map(() => 0);
  const peakCount = hours.map(() => 0);

  for (const r of rows) {
    const hi = hours.indexOf(r.hour);
    if (hi === -1) continue;
    if (Number.isFinite(r.dow)) {
      const di = heatRow(r.dow, r.hour);
      const occupancy = r.availableMinutes > 0 ? (r.occupiedMinutes / r.availableMinutes) * 100 : 0;
      heatSum[di][hi] += Math.max(0, Math.min(100, occupancy));
      heatCount[di][hi] += 1;
    }
    peakSum[hi] += r.sessions;
    peakCount[hi] += 1;
  }

  const heatmap = heatSum.map((row, di) =>
    row.map((sum, hi) => (heatCount[di][hi] > 0 ? Math.round(sum / heatCount[di][hi]) : 0)),
  );
  const peakHours = hours.map((h, hi) => ({
    hour: hourLabel(h),
    sessions: peakCount[hi] > 0 ? Math.round((peakSum[hi] / peakCount[hi]) * 10) / 10 : 0,
  }));

  return {
    hours,
    heatmap,
    hasHeatmap: heatCount.some((row) => row.some((c) => c > 0)),
    peakHours,
    hasPeakHours: peakHours.some((p) => p.sessions > 0),
  };
}

/** "10AM – 11PM" for the card subtitles. */
export function hoursRangeLabel(hours: number[]) {
  if (hours.length === 0) return "";
  return `${hourLabel(hours[0])} – ${hourLabel(hours[hours.length - 1])}`;
}
