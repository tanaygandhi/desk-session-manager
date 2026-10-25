export type PresetKey = "1d" | "7d" | "mtd" | "30d" | "90d";
export type RangeKey = PresetKey | "custom";

export const PRESET_OPTIONS: { key: PresetKey; label: string }[] = [
  { key: "1d", label: "Today" },
  { key: "7d", label: "7 Days" },
  { key: "mtd", label: "This Month" },
  { key: "30d", label: "30 Days" },
  { key: "90d", label: "90 Days" },
];

export const RANGE_LABEL: Record<PresetKey, string> = {
  "1d": "today",
  "7d": "the last 7 days",
  mtd: "this month",
  "30d": "the last 30 days",
  "90d": "the last 90 days",
};

/**
 * A period to report on: a preset, or custom days picked on the calendar
 * (`from`/`to` are plain local Dates holding India's calendar fields, like
 * `istWallClockNow()`; both days included).
 */
export type Period = { key: PresetKey } | { key: "custom"; from: Date; to: Date };

/**
 * The calendar days a period covers, as plain local Dates holding India's
 * calendar fields (feed it `istWallClockNow()`; see lib/time).
 */
export interface RangeWindow {
  /** First day, inclusive. */
  start: Date;
  /** Last day, inclusive. */
  end: Date;
  /** Days from start to end, both included. */
  days: number;
  /** The period the change badges compare against. */
  priorStart: Date;
  priorEnd: Date;
}

const DAY_MS = 864e5;

const day = (d: Date, offset = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset);

/** Whole calendar days from a to b (b - a), ignoring the time of day. */
export const daysBetween = (a: Date, b: Date) =>
  Math.round(
    (Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) -
      Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) /
      DAY_MS,
  );

/** Longest custom period: a year, so a query stays a few thousand rows. */
export const MAX_CUSTOM_DAYS = 366;

/**
 * "This month" runs from the 1st to today, so on the 25th it is 25 days, the
 * 25th included. It compares with the same days of last month (1-25 Sep),
 * cut short when last month has fewer (31 Mar compares with 1-28 Feb).
 * Fixed ranges and custom days compare with the same number of days just
 * before. Custom days are put in order, kept out of the future and capped at
 * MAX_CUSTOM_DAYS (counting back from the last day).
 */
export function rangeWindow(period: Period | PresetKey, today: Date): RangeWindow {
  const p: Period = typeof period === "string" ? { key: period } : period;
  const end = day(today);
  if (p.key === "custom") {
    let [a, b] = [day(p.from), day(p.to)];
    if (b < a) [a, b] = [b, a];
    if (b > end) b = end;
    if (a > b) a = b;
    if (daysBetween(a, b) >= MAX_CUSTOM_DAYS) a = day(b, -(MAX_CUSTOM_DAYS - 1));
    const days = daysBetween(a, b) + 1;
    return { start: a, end: b, days, priorStart: day(a, -days), priorEnd: day(a, -1) };
  }
  if (p.key === "mtd") {
    const start = new Date(end.getFullYear(), end.getMonth(), 1);
    const lastMonthDays = new Date(end.getFullYear(), end.getMonth(), 0).getDate();
    return {
      start,
      end,
      days: end.getDate(),
      priorStart: new Date(end.getFullYear(), end.getMonth() - 1, 1),
      priorEnd: new Date(
        end.getFullYear(),
        end.getMonth() - 1,
        Math.min(end.getDate(), lastMonthDays),
      ),
    };
  }
  const days = p.key === "1d" ? 1 : p.key === "7d" ? 7 : p.key === "30d" ? 30 : 90;
  const start = day(end, -(days - 1));
  return { start, end, days, priorStart: day(start, -days), priorEnd: day(start, -1) };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * Days as people write them: "18 Oct", "12–18 Oct", "28 Sep – 4 Oct", with
 * the year added when it isn't this year ("30 Dec 2025 – 2 Jan 2026").
 */
export function formatDays(start: Date, end: Date, today: Date): string {
  const yr = (d: Date) => (d.getFullYear() !== today.getFullYear() ? ` ${d.getFullYear()}` : "");
  const one = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()]}${yr(d)}`;
  if (daysBetween(start, end) === 0) return one(start);
  if (start.getFullYear() === end.getFullYear() && start.getMonth() === end.getMonth())
    return `${start.getDate()}–${one(end)}`;
  if (start.getFullYear() === end.getFullYear() && !yr(end))
    return `${start.getDate()} ${MONTHS[start.getMonth()]} – ${one(end)}`;
  return `${one(start)} – ${one(end)}`;
}

/** In a sentence: "today", "this month", "the last 7 days", "12–18 Oct". */
export function periodLabel(period: Period, today: Date): string {
  if (period.key !== "custom") return RANGE_LABEL[period.key];
  const w = rangeWindow(period, today);
  if (daysBetween(w.end, day(today)) === 0 && w.days === 1) return "today";
  return formatDays(w.start, w.end, today);
}

/** After a verb: "today", "this month", "in the last 7 days", "12–18 Oct". */
export function inPeriod(period: Period, today: Date): string {
  const label = periodLabel(period, today);
  return period.key === "7d" || period.key === "30d" || period.key === "90d"
    ? `in ${label}`
    : label;
}

/** A chart title's period: "Last 7 Days", "This Month (1–25 Oct)", "9 Oct (hourly)". */
export function periodTitle(period: Period, today: Date): string {
  const w = rangeWindow(period, today);
  switch (period.key) {
    case "1d":
      return "Today (hourly)";
    case "mtd":
      return `This Month (${formatDays(w.start, w.end, today)})`;
    case "7d":
      return "Last 7 Days";
    case "30d":
      return "Last 30 Days";
    case "90d":
      return "Last 90 Days";
    default: {
      const label = periodLabel(period, today);
      return w.days === 1 ? `${label.charAt(0).toUpperCase()}${label.slice(1)} (hourly)` : label;
    }
  }
}

export interface DayRange {
  from: Date;
  to: Date;
}

/** Quick picks for Compare, counted back from today. */
export function quickPicks(today: Date): { label: string; range: DayRange }[] {
  const t = day(today);
  const firstThis = new Date(t.getFullYear(), t.getMonth(), 1);
  return [
    { label: "Today", range: { from: t, to: t } },
    { label: "Yesterday", range: { from: day(t, -1), to: day(t, -1) } },
    { label: "Last 7 days", range: { from: day(t, -6), to: t } },
    { label: "This month", range: { from: firstThis, to: t } },
    {
      label: "Last month",
      range: {
        from: new Date(t.getFullYear(), t.getMonth() - 1, 1),
        to: new Date(t.getFullYear(), t.getMonth(), 0),
      },
    },
    { label: "Last 30 days", range: { from: day(t, -29), to: t } },
  ];
}
