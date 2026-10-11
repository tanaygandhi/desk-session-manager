import { effectiveStart, type Station } from "@/features/stations/model";

/**
 * Sessions left running (2026-10-02). WAGMI had sessions billed after 17-22
 * hours -- a stop that was forgotten, not a 22-hour game. The station card and
 * a banner on Stations flag a session once its billable time (pauses excluded,
 * same as the timer and the bill) passes these marks.
 */
export const LONG_SESSION_HOURS = 6;
export const VERY_LONG_SESSION_HOURS = 12;

/** "Still playing" hides a session from the banner for this long (this device). */
export const STILL_PLAYING_SNOOZE_MS = 2 * 60 * 60 * 1000;

export type LongLevel = "long" | "very-long";

const HOUR = 60 * 60 * 1000;

/** Billable running time, pauses excluded. */
export function runningMs(station: Station, now: number): number {
  if (station.status !== "Occupied" || !station.startedAt) return 0;
  return Math.max(0, now - effectiveStart(station, now));
}

export function longLevel(ms: number): LongLevel | null {
  if (ms >= VERY_LONG_SESSION_HOURS * HOUR) return "very-long";
  if (ms >= LONG_SESSION_HOURS * HOUR) return "long";
  return null;
}

/** "6h 20m" */
export function formatHours(ms: number): string {
  const totalMin = Math.floor(Math.max(0, ms) / 60000);
  return `${Math.floor(totalMin / 60)}h ${String(totalMin % 60).padStart(2, "0")}m`;
}

/** Identifies one session on a station (a new session on the station is a new key). */
export const sessionKey = (station: Station) => `${station.id}:${station.startedAt ?? ""}`;

export interface LongRunning {
  station: Station;
  ms: number;
  level: LongLevel;
}

/** Occupied stations past the mark, longest first, minus ones snoozed as "still playing". */
export function longRunningSessions(
  stations: Station[],
  now: number,
  snoozedUntil: Record<string, number> = {},
): LongRunning[] {
  return stations
    .map((station) => {
      const ms = runningMs(station, now);
      return { station, ms, level: longLevel(ms) };
    })
    .filter((r): r is LongRunning => r.level !== null)
    .filter((r) => !((snoozedUntil[sessionKey(r.station)] ?? 0) > now))
    .sort((a, b) => b.ms - a.ms);
}
