export type RangeKey = "1d" | "7d" | "mtd" | "30d" | "90d";

export const RANGE_OPTIONS: { key: RangeKey; label: string }[] = [
  { key: "1d", label: "Today" },
  { key: "7d", label: "7 Days" },
  { key: "mtd", label: "This Month" },
  { key: "30d", label: "30 Days" },
  { key: "90d", label: "90 Days" },
];

export const RANGE_LABEL: Record<RangeKey, string> = {
  "1d": "today",
  "7d": "the last 7 days",
  mtd: "this month",
  "30d": "the last 30 days",
  "90d": "the last 90 days",
};

/**
 * The calendar days a range covers, as plain local Dates holding India's
 * calendar fields (feed it `istWallClockNow()`; see lib/time).
 */
export interface RangeWindow {
  /** First day, inclusive. */
  start: Date;
  /** Last day, inclusive: today. */
  end: Date;
  /** Days from start to end, both included. */
  days: number;
  /** The period the change badges compare against. */
  priorStart: Date;
  priorEnd: Date;
}

const day = (d: Date, offset = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset);

/**
 * "This month" runs from the 1st to today, so on the 25th it is 25 days, the
 * 25th included. It compares with the same days of last month (1-25 Sep),
 * cut short when last month has fewer (31 Mar compares with 1-28 Feb).
 * The fixed ranges compare with the same number of days just before.
 */
export function rangeWindow(range: RangeKey, today: Date): RangeWindow {
  const end = day(today);
  if (range === "mtd") {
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
  const days = range === "1d" ? 1 : range === "7d" ? 7 : range === "30d" ? 30 : 90;
  const start = day(end, -(days - 1));
  return { start, end, days, priorStart: day(start, -days), priorEnd: day(start, -1) };
}
