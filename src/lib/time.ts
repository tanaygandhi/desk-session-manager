/**
 * Single source of truth for time in this app: everything is India Standard
 * Time (Asia/Kolkata, fixed UTC+5:30, no DST) regardless of the timezone the
 * browser or server happens to be running in.
 *
 * Timestamps are stored as UTC instants in Postgres (timestamptz). Anything
 * shown to a person, or any decision keyed on "which day/hour is it", must go
 * through here instead of `toLocaleString()` / `getDay()` / `getHours()` --
 * those silently use the *device's* timezone, which is how an invoice ends up
 * reading UTC or the wrong day on a machine that isn't set to India.
 *
 * `supabase/functions/stop-session/billing.ts` (`istDayOfWeek`) applies the
 * same rule on the server; `time.test.ts` keeps the two agreeing.
 */

export const APP_TIME_ZONE = "Asia/Kolkata";
const IST_OFFSET_MS = 330 * 60 * 1000; // +05:30
const DAY_MS = 24 * 60 * 60 * 1000;
const LOCALE = "en-IN";

export type DateInput = Date | number | string;

function toMs(d: DateInput): number {
  return d instanceof Date ? d.getTime() : new Date(d).getTime();
}

export interface IstFields {
  year: number;
  /** 1-12 */
  month: number;
  day: number;
  /** 0-23 */
  hour: number;
  minute: number;
  second: number;
  /** 0 Sunday - 6 Saturday */
  dow: number;
}

/** Calendar/clock fields of an instant as read on a clock in India. */
export function istFields(d: DateInput): IstFields {
  const s = new Date(toMs(d) + IST_OFFSET_MS);
  return {
    year: s.getUTCFullYear(),
    month: s.getUTCMonth() + 1,
    day: s.getUTCDate(),
    hour: s.getUTCHours(),
    minute: s.getUTCMinutes(),
    second: s.getUTCSeconds(),
    dow: s.getUTCDay(),
  };
}

export const istDayOfWeek = (d: DateInput): number => istFields(d).dow;
export const istHour = (d: DateInput): number => istFields(d).hour;

/** "YYYY-MM-DD" for the IST calendar day the instant falls on. */
export function istDateKey(d: DateInput): string {
  const f = istFields(d);
  return `${f.year}-${String(f.month).padStart(2, "0")}-${String(f.day).padStart(2, "0")}`;
}

/** The instant of 00:00 IST on the IST day containing `d` (default: now). */
export function istStartOfDay(d: DateInput = Date.now()): Date {
  const f = istFields(d);
  return new Date(Date.UTC(f.year, f.month - 1, f.day) - IST_OFFSET_MS);
}

/**
 * A plain local `Date` whose *local* getters (getFullYear/getMonth/getDate/
 * getHours...) read India's wall clock right now. Only for feeding existing
 * calendar arithmetic (addDays, toISODate). It is NOT a real instant -- never
 * send it to the server or format it with a timezone.
 */
export function istWallClockNow(): Date {
  const f = istFields(Date.now());
  return new Date(f.year, f.month - 1, f.day, f.hour, f.minute, f.second);
}

const DATE_OPTS: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };
const TIME_OPTS: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit", hour12: true };

function fmt(d: DateInput, opts: Intl.DateTimeFormatOptions): string {
  const t = toMs(d);
  if (!Number.isFinite(t)) return "—";
  return new Intl.DateTimeFormat(LOCALE, { timeZone: APP_TIME_ZONE, ...opts }).format(t);
}

/** e.g. "20 Sep 2026" */
export const formatDate = (d: DateInput, opts: Intl.DateTimeFormatOptions = {}) =>
  fmt(d, { ...DATE_OPTS, ...opts });

/** e.g. "9:09 pm" */
export const formatTime = (d: DateInput, opts: Intl.DateTimeFormatOptions = {}) =>
  fmt(d, { ...TIME_OPTS, ...opts });

/** e.g. "20 Sep 2026, 9:09 pm" */
export const formatDateTime = (d: DateInput, opts: Intl.DateTimeFormatOptions = {}) =>
  fmt(d, { ...DATE_OPTS, ...TIME_OPTS, ...opts });

/** Whole days between two instants' IST calendar days (b - a). */
export function istDaysBetween(a: DateInput, b: DateInput): number {
  return Math.round((istStartOfDay(b).getTime() - istStartOfDay(a).getTime()) / DAY_MS);
}

/** The instant of 00:00 IST on a given IST calendar day (month is 0-11; day may overflow). */
export function istMidnightUtc(year: number, month0: number, day: number): Date {
  return new Date(Date.UTC(year, month0, day) - IST_OFFSET_MS);
}
