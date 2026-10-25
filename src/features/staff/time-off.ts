/**
 * Staff time off (2026-10-25): who is off when, fixed week-offs and the days
 * the venue is closed. No payroll -- days, not money. Dates are India-time
 * calendar days as "YYYY-MM-DD" keys (lib/time istDateKey).
 */

export type TimeOffKind = "leave" | "sick" | "holiday" | "other";

export const KIND_OPTIONS: { key: TimeOffKind; label: string }[] = [
  { key: "leave", label: "Leave" },
  { key: "sick", label: "Sick" },
  { key: "holiday", label: "Holiday" },
  { key: "other", label: "Other" },
];

export const KIND_LABEL: Record<TimeOffKind, string> = {
  leave: "Leave",
  sick: "Sick",
  holiday: "Holiday",
  other: "Off",
};

/** For a sentence: "Aarav is on leave today". */
export function offPhrase(kind: TimeOffKind | "week_off"): string {
  switch (kind) {
    case "leave":
      return "on leave";
    case "sick":
      return "off sick";
    case "holiday":
      return "on holiday";
    case "week_off":
      return "on their week-off";
    default:
      return "off";
  }
}

export interface TimeOff {
  id: string;
  staffId: string;
  kind: TimeOffKind;
  /** First day off, inclusive. */
  from: string;
  /** Last day off, inclusive. */
  to: string;
  note: string | null;
}

export interface Closure {
  id: string;
  date: string;
  reason: string | null;
}

export interface StaffMember {
  id: string;
  name: string;
  /** 0 = Sunday ... 6 = Saturday. */
  weekOffDays: number[];
}

export type DayStatus =
  | { type: "closed"; reason: string | null }
  | { type: "off"; kind: TimeOffKind; note: string | null; entryId: string }
  | { type: "week_off" }
  | { type: "in" };

/** Short weekday names, Sunday first (getDay order). */
export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
/** Mon-first order for pickers and the week grid. */
export const MON_FIRST = [1, 2, 3, 4, 5, 6, 0] as const;

const parse = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const keyOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const addDays = (key: string, n: number) => keyOf(parse(key) + n * 864e5);
export const dayOfWeek = (key: string) => new Date(parse(key)).getUTCDay();
/** Days from a to b, both included (1 for the same day). */
export const spanDays = (a: string, b: string) => Math.round((parse(b) - parse(a)) / 864e5) + 1;

/** The Monday-to-Sunday week holding `key`. */
export function weekOf(key: string): string[] {
  const monday = addDays(key, -((dayOfWeek(key) + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/**
 * One person's day. A closed venue comes first, then time off entered for
 * them, then their fixed week-off.
 */
export function dayStatus(
  staff: StaffMember,
  key: string,
  timeOff: TimeOff[],
  closures: Closure[],
): DayStatus {
  const closed = closures.find((c) => c.date === key);
  if (closed) return { type: "closed", reason: closed.reason };
  const entry = timeOff.find((t) => t.staffId === staff.id && t.from <= key && key <= t.to);
  if (entry) return { type: "off", kind: entry.kind, note: entry.note, entryId: entry.id };
  if (staff.weekOffDays.includes(dayOfWeek(key))) return { type: "week_off" };
  return { type: "in" };
}

/**
 * Days of time off a person took in a year: each day once (overlapping
 * entries don't double count), leaving out their week-offs and closed days,
 * which were never working days.
 */
export function daysTaken(
  staff: StaffMember,
  year: number,
  timeOff: TimeOff[],
  closures: Closure[],
): number {
  const first = `${year}-01-01`;
  const last = `${year}-12-31`;
  const closed = new Set(closures.map((c) => c.date));
  const days = new Set<string>();
  for (const t of timeOff) {
    if (t.staffId !== staff.id || t.to < first || t.from > last) continue;
    const from = t.from < first ? first : t.from;
    const to = t.to > last ? last : t.to;
    for (let d = from; d <= to; d = addDays(d, 1)) {
      if (!staff.weekOffDays.includes(dayOfWeek(d)) && !closed.has(d)) days.add(d);
    }
  }
  return days.size;
}

/** What's wrong with a time-off entry, or null. */
export function timeOffError(entry: { staffId: string; from: string; to: string }): string | null {
  if (!entry.staffId) return "Pick who is off";
  if (!entry.from || !entry.to) return "Pick the days";
  if (entry.to < entry.from) return "The last day is before the first";
  if (spanDays(entry.from, entry.to) > 366) return "At most a year at a time";
  return null;
}

/** Entries for the same person that share a day with from..to. */
export const overlapping = (timeOff: TimeOff[], staffId: string, from: string, to: string) =>
  timeOff.filter((t) => t.staffId === staffId && t.from <= to && from <= t.to);

/** Time off still to come or under way, soonest first. */
export const upcoming = (timeOff: TimeOff[], today: string) =>
  timeOff.filter((t) => t.to >= today).sort((a, b) => a.from.localeCompare(b.from));

export interface ShiftSpan {
  staffId: string | null;
  staffName: string;
  /** ISO instants. */
  startedAt: string;
  endedAt: string | null;
}

/**
 * Minutes a person was on shift during one India-time day: shifts matched by
 * staff id, or by name for shifts started without one, clipped to the day. An
 * open shift counts up to `now`.
 */
export function minutesOnShift(
  staff: { id: string; name: string },
  key: string,
  shifts: ShiftSpan[],
  now: number,
): number {
  // 00:00 India time on `key` (UTC+5:30, no daylight saving).
  const dayStart = parse(key) - 330 * 60000;
  const dayEnd = dayStart + 864e5;
  const name = staff.name.trim().toLowerCase();
  let ms = 0;
  for (const s of shifts) {
    const mine = s.staffId ? s.staffId === staff.id : s.staffName.trim().toLowerCase() === name;
    if (!mine) continue;
    const a = Math.max(dayStart, new Date(s.startedAt).getTime());
    const b = Math.min(dayEnd, s.endedAt ? new Date(s.endedAt).getTime() : now);
    if (b > a) ms += b - a;
  }
  return Math.round(ms / 60000);
}

/** "6h 20m" / "45m". */
export function formatWorked(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
}

/** "25 Oct" / "25–27 Oct" / "30 Oct – 2 Nov" for an entry's days. */
export function formatSpan(from: string, to: string): string {
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  if (from === to) return `${fd} ${months[fm - 1]}`;
  if (fy === ty && fm === tm) return `${fd}–${td} ${months[tm - 1]}`;
  if (fy === ty) return `${fd} ${months[fm - 1]} – ${td} ${months[tm - 1]}`;
  return `${fd} ${months[fm - 1]} ${fy} – ${td} ${months[tm - 1]} ${ty}`;
}
