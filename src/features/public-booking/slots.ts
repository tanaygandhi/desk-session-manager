/**
 * Pure helpers for the public booking page: which dates/times to offer, how to
 * format them, and the same input rules the database enforces. The server is
 * always the authority (it re-checks everything); this only keeps the page from
 * offering choices that would be refused. No React, no network -- tested.
 *
 * All times are the venue's local wall-clock ("YYYY-MM-DDTHH:MM" / "HH:MM"),
 * never the visitor's device time zone.
 */

export const MIN_LEAD_MINUTES = 15;
export const SLOT_STEP_MINUTES = 15;
export const DURATIONS = [30, 60, 90, 120, 180] as const;

/** URL segment must look like `book` + 4 letters/digits, e.g. book233A. */
export function parseBookingCode(segment: string): string | null {
  const m = /^book([0-9A-Za-z]{4})$/.exec(segment);
  return m ? m[1].toUpperCase() : null;
}

const toMinutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};
const pad = (n: number) => String(n).padStart(2, "0");
export const minutesToHHMM = (mins: number): string =>
  `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`;

/** "2026-09-21T20:27" advanced by `ms` (wall clock, no zone maths involved). */
export function advanceLocal(nowLocal: string, ms: number): string {
  const [d, t] = nowLocal.split("T");
  const [y, mo, da] = d.split("-").map(Number);
  const [h, mi] = t.split(":").map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, da, h, mi) + ms);
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}T${pad(dt.getUTCHours())}:${pad(dt.getUTCMinutes())}`;
}

/** Today (venue-local) plus the next `maxDaysAhead` days, as YYYY-MM-DD. */
export function dateOptions(nowLocal: string, maxDaysAhead: number): string[] {
  const out: string[] = [];
  for (let i = 0; i <= maxDaysAhead; i++)
    out.push(advanceLocal(nowLocal, i * 86_400_000).slice(0, 10));
  return out;
}

/**
 * Start times (HH:MM, 15-minute grid) that fit inside opening hours for the
 * chosen duration and are at least MIN_LEAD_MINUTES away from `nowLocal`.
 */
export function slotOptions(
  date: string,
  open: string,
  close: string,
  durationMin: number,
  nowLocal: string,
): string[] {
  const openM = toMinutes(open);
  let closeM = toMinutes(close);
  if (closeM <= openM) closeM = 1439; // overnight close: capped at end of day, as on the server
  const lastEnd = Math.min(closeM, 1439);
  const [nowDate, nowTime] = nowLocal.split("T");
  // +1 minute margin: the server compares to the second, this page only knows minutes.
  const earliest = date === nowDate ? toMinutes(nowTime) + MIN_LEAD_MINUTES + 1 : 0;
  if (date < nowDate) return [];
  const out: string[] = [];
  for (let s = openM; s + durationMin <= lastEnd; s += SLOT_STEP_MINUTES) {
    if (s % SLOT_STEP_MINUTES === 0 && s >= earliest) out.push(minutesToHHMM(s));
  }
  return out;
}

export function formatTime12(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const suffix = h >= 12 ? "PM" : "AM";
  return `${h % 12 === 0 ? 12 : h % 12}:${pad(m)} ${suffix}`;
}

export function formatDateLabel(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

export function cleanPhone(raw: string): string {
  return raw.replace(/[\s\-().]/g, "");
}
export const isValidPhone = (raw: string): boolean => /^\+?[0-9]{10,13}$/.test(cleanPhone(raw));
export const isValidName = (raw: string): boolean => {
  const n = raw.replace(/\s+/g, " ").trim();
  return n.length >= 2 && n.length <= 60 && /\p{L}/u.test(n);
};

/** Friendly wording for the server's error codes. */
export function bookingErrorMessage(code: string | undefined): string {
  switch (code) {
    case "slot_taken":
      return "Someone just booked that station for this time. Please pick another.";
    case "too_soon":
      return "Bookings need at least 15 minutes' notice. Please choose a later time.";
    case "too_far":
      return "You can book up to 14 days ahead.";
    case "outside_hours":
      return "That time is outside opening hours.";
    case "closed":
      return "The venue is closed that day. Please pick another day.";
    case "bad_name":
      return "Please enter your name.";
    case "bad_phone":
      return "Please enter a valid mobile number (10-13 digits).";
    case "bad_party":
      return "Please enter between 1 and 10 people.";
    case "too_many_open":
      return "You already have several open requests. Please wait for the venue to confirm them.";
    case "too_many_requests":
    case "rate_limited":
      return "Too many attempts. Please try again in a little while.";
    case "busy":
      return "The venue has a lot of pending requests right now. Please call them to book.";
    case "captcha":
      return "We couldn't verify this request. Please try again.";
    case "not_found":
      return "This booking link isn't valid.";
    case "tnc_required":
      return "Please accept the advance payment terms to continue.";
    default:
      return "Something went wrong. Please try again.";
  }
}

/** "Today" / "Tomorrow" / "Wed, 24 Sept" -- for the day picker. */
export function relativeDayLabel(iso: string, todayIso: string): string {
  if (iso === todayIso) return "Today";
  if (iso === advanceLocal(`${todayIso}T00:00`, 86_400_000).slice(0, 10)) return "Tomorrow";
  return formatDateLabel(iso);
}

/** Group HH:MM start times into Morning / Afternoon / Evening for the time picker. */
export function groupTimes(times: string[]): { label: string; times: string[] }[] {
  const bucket = (t: string) =>
    Number(t.slice(0, 2)) < 12 ? "Morning" : Number(t.slice(0, 2)) < 17 ? "Afternoon" : "Evening";
  const out: { label: string; times: string[] }[] = [];
  for (const t of times) {
    const label = bucket(t);
    const last = out[out.length - 1];
    if (last && last.label === label) last.times.push(t);
    else out.push({ label, times: [t] });
  }
  return out;
}
