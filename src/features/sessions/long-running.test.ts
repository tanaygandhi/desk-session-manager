import { describe, expect, it } from "vitest";

import { type Station } from "@/features/stations/model";
import {
  formatHours,
  longLevel,
  longRunningSessions,
  runningMs,
  sessionKey,
  STILL_PLAYING_SNOOZE_MS,
} from "./long-running";

const H = 60 * 60 * 1000;
const NOW = Date.UTC(2026, 9, 2, 12, 0, 0);

const station = (id: string, hoursAgo: number, extra: Partial<Station> = {}): Station => ({
  id,
  name: id,
  type: "PS5",
  status: "Occupied",
  startedAt: NOW - hoursAgo * H,
  ...extra,
});

describe("longLevel", () => {
  it("flags at 6 hours, escalates at 12", () => {
    expect(longLevel(5.99 * H)).toBe(null);
    expect(longLevel(6 * H)).toBe("long");
    expect(longLevel(11.9 * H)).toBe("long");
    expect(longLevel(12 * H)).toBe("very-long");
  });
});

describe("runningMs", () => {
  it("leaves out paused time, like the timer and the bill", () => {
    expect(runningMs(station("a", 8, { totalPausedSeconds: 3 * 3600 }), NOW)).toBe(5 * H);
    const pausedNow = station("b", 8, { isPaused: true, pausedAt: new Date(NOW - 4 * H) });
    expect(runningMs(pausedNow, NOW)).toBe(4 * H);
  });

  it("is zero for free stations", () => {
    expect(runningMs({ ...station("c", 9), status: "Available" }, NOW)).toBe(0);
    expect(runningMs({ ...station("d", 9), startedAt: undefined }, NOW)).toBe(0);
  });
});

describe("longRunningSessions", () => {
  const all = [station("short", 2), station("six", 6.5), station("day", 22)];

  it("lists sessions past the mark, longest first", () => {
    expect(longRunningSessions(all, NOW).map((r) => [r.station.id, r.level])).toEqual([
      ["day", "very-long"],
      ["six", "long"],
    ]);
  });

  it("hides a session marked still playing until the snooze ends", () => {
    const snoozed = { [sessionKey(all[2])]: NOW + STILL_PLAYING_SNOOZE_MS };
    expect(longRunningSessions(all, NOW, snoozed).map((r) => r.station.id)).toEqual(["six"]);
    expect(
      longRunningSessions(all, NOW + STILL_PLAYING_SNOOZE_MS + 1, snoozed).map((r) => r.station.id),
    ).toEqual(["day", "six"]);
  });

  it("a new session on the same station isn't snoozed", () => {
    const old = station("s", 7);
    const snoozed = { [sessionKey(old)]: NOW + H };
    const fresh = station("s", 6.2);
    expect(longRunningSessions([fresh], NOW, snoozed)).toHaveLength(1);
  });
});

describe("formatHours", () => {
  it("reads as hours and minutes", () => {
    expect(formatHours(6 * H + 5 * 60000)).toBe("6h 05m");
    expect(formatHours(22.5 * H)).toBe("22h 30m");
  });
});
