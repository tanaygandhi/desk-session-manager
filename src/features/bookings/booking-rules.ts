import { istFields } from "@/lib/time";

/**
 * Staff booking rules (QA round 3, 2026-10-03). The server's create_booking
 * enforces the same ones; checking here first gives staff the reason before
 * the round trip.
 */

/** Staff may log a walk-in who arrived up to 15 minutes ago. */
export const BOOKING_GRACE_MINUTES = 15;
const DAY_MINUTES = 24 * 60;

const minutesOf = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** Minutes since 1970 for an India-time date and "HH:MM", for comparing. */
const istMinutes = (date: string, hhmm: string) => {
  const [y, mo, d] = date.split("-").map(Number);
  return Date.UTC(y, mo - 1, d) / 60000 + minutesOf(hhmm);
};

/** Why staff can't book this slot, or null when they can. */
export function bookingSlotError(
  date: string,
  start: string,
  durationMinutes: number,
  now: Date = new Date(),
): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}/.test(start)) {
    return "Pick a date and time";
  }
  const f = istFields(now);
  const nowMinutes = Date.UTC(f.year, f.month - 1, f.day) / 60000 + f.hour * 60 + f.minute;
  if (istMinutes(date, start) < nowMinutes - BOOKING_GRACE_MINUTES) {
    return "That time has already passed";
  }
  // Booking times are clock times on one date: one that ran past midnight
  // looked like it covered the whole day and clashed with everything.
  if (minutesOf(start) + durationMinutes > DAY_MINUTES - 1) {
    return "A booking must end by 23:59. Book the time after midnight on the next day.";
  }
  return null;
}

/** create_booking's own reasons, which are written for staff; anything else is generic. */
const KNOWN = [
  /already booked/i,
  /^No .+ station is free at that time$/,
  /^That time has already passed$/,
  /^A booking must end by/,
  /^Duration must be/,
  /^Pick a date and time$/,
  /^The venue is closed on /,
];

/** Staff wording for create_booking's errors. */
export function bookingErrorMessage(raw: string): string {
  if (/already booked/i.test(raw)) return "That station is already booked for this time";
  if (KNOWN.some((re) => re.test(raw))) return raw;
  return "Couldn't save the booking. Check your connection and try again.";
}
