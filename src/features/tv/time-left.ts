/**
 * TV timer rules shown in BYOB (the TV app mirrors them). Booked time counts
 * played time: paused minutes push the end back, same as the database's
 * tv_station_state(). Nothing here touches pricing or billing.
 */
import { formatDate } from "@/lib/time";

/** Booked-time chips at Start Session. null = Open (no end time, today's behaviour). */
export const BOOKED_CHOICES: readonly (number | null)[] = [null, 30, 60, 90, 120, 180];

/** "+ Time" choices on a live card. */
export const EXTEND_CHOICES: readonly number[] = [15, 30, 60];

/** Countdown lengths an owner can pick for a station's TV (seconds; 0 = off). */
export const COUNTDOWN_CHOICES: readonly number[] = [0, 60, 120, 180, 300];

/** Under this much time left the card warns (matches the TV's one-time alert). */
export const SOON_MS = 5 * 60_000;

/** A TV checks in every 5 s and BYOB records it at most every 20 s. */
const ONLINE_WITHIN_MS = 60_000;

export interface BookedSession {
  startedAt: number;
  bookedMinutes?: number | null;
  /** Closed pauses, in seconds (sessions.total_paused_seconds). */
  totalPausedSeconds?: number;
  isPaused?: boolean;
  /** Start of the pause still running, if paused. */
  pausedAt?: Date | null;
}

export type TimeLeft =
  { kind: "open" } | { kind: "running" | "soon" | "up" | "paused"; msLeft: number; endsAt: number };

/** When booked time runs out, given how long the session has been paused so far. */
export function endsAt(s: BookedSession, now: number): number | null {
  if (s.bookedMinutes == null) return null;
  const openPauseMs = s.isPaused && s.pausedAt ? Math.max(0, now - s.pausedAt.getTime()) : 0;
  return s.startedAt + s.bookedMinutes * 60_000 + (s.totalPausedSeconds ?? 0) * 1000 + openPauseMs;
}

export function timeLeft(s: BookedSession, now: number): TimeLeft {
  const end = endsAt(s, now);
  if (end == null) return { kind: "open" };
  const msLeft = Math.max(0, end - now);
  const kind = s.isPaused ? "paused" : msLeft === 0 ? "up" : msLeft <= SOON_MS ? "soon" : "running";
  return { kind, msLeft, endsAt: end };
}

/** "42 min left", "1 h 5 min left", "Time up"; rounds up so 0:30 left reads "1 min". */
export function formatLeft(t: TimeLeft): string {
  if (t.kind === "open") return "Open";
  if (t.kind === "up") return "Time up";
  const min = Math.ceil(t.msLeft / 60_000);
  const h = Math.floor(min / 60);
  const m = min % 60;
  const left = h > 0 ? (m > 0 ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
  return t.kind === "paused" ? `Paused · ${left} left` : `${left} left`;
}

/** Chip label for a booked-time choice. */
export function bookedLabel(minutes: number | null): string {
  if (minutes == null) return "Open";
  if (minutes < 60) return `${minutes}m`;
  return minutes % 60 === 0
    ? `${minutes / 60}h`
    : `${(minutes / 60).toFixed(1).replace(/\.0$/, "")}h`;
}

export function countdownLabel(seconds: number): string {
  return seconds === 0 ? "No countdown" : `Countdown from ${seconds / 60} min`;
}

export type TvStatus = "online" | "offline" | "waiting";

/** waiting = linked but hasn't checked in yet. */
export function tvStatus(lastSeenAt: string | null | undefined, now: number): TvStatus {
  if (!lastSeenAt) return "waiting";
  return now - new Date(lastSeenAt).getTime() <= ONLINE_WITHIN_MS ? "online" : "offline";
}

/** "2 min ago", "3 h ago", "4 Dec" for the offline label. */
export function seenAgo(lastSeenAt: string, now: number): string {
  const mins = Math.floor((now - new Date(lastSeenAt).getTime()) / 60_000);
  if (mins < 60) return `${Math.max(1, mins)} min ago`;
  if (mins < 24 * 60) return `${Math.floor(mins / 60)} h ago`;
  return formatDate(lastSeenAt, { year: undefined });
}

/** The code a TV shows: 6 of A–Z / 2–9 (no I, O, 0, 1). Spaces, dashes and case don't matter. */
export function normalizePairCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function isPairCode(code: string): boolean {
  return /^[A-HJ-NP-Z2-9]{6}$/.test(code);
}
