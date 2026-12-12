import { describe, expect, it } from "vitest";

import {
  bookedLabel,
  endsAt,
  formatLeft,
  isPairCode,
  normalizePairCode,
  seenAgo,
  timeLeft,
  tvStatus,
} from "./time-left";

const T0 = Date.UTC(2026, 11, 12, 14, 0, 0);
const min = (n: number) => n * 60_000;

describe("endsAt / timeLeft", () => {
  it("open session has no end", () => {
    expect(endsAt({ startedAt: T0, bookedMinutes: null }, T0)).toBeNull();
    expect(timeLeft({ startedAt: T0, bookedMinutes: undefined }, T0)).toEqual({ kind: "open" });
  });

  it("counts down booked time", () => {
    const t = timeLeft({ startedAt: T0, bookedMinutes: 60 }, T0 + min(18));
    expect(t).toEqual({ kind: "running", msLeft: min(42), endsAt: T0 + min(60) });
    expect(formatLeft(t)).toBe("42 min left");
  });

  it("closed pauses push the end back", () => {
    const t = timeLeft({ startedAt: T0, bookedMinutes: 60, totalPausedSeconds: 600 }, T0 + min(60));
    expect(t.kind).toBe("running");
    expect(formatLeft(t)).toBe("10 min left");
  });

  it("a running pause freezes the time left", () => {
    const s = {
      startedAt: T0,
      bookedMinutes: 60,
      isPaused: true,
      pausedAt: new Date(T0 + min(50)),
    };
    const a = timeLeft(s, T0 + min(55));
    const b = timeLeft(s, T0 + min(90));
    expect(a.kind).toBe("paused");
    expect(formatLeft(a)).toBe("Paused · 10 min left");
    expect(formatLeft(b)).toBe("Paused · 10 min left");
  });

  it("warns in the last 5 minutes and stops at time up", () => {
    expect(timeLeft({ startedAt: T0, bookedMinutes: 60 }, T0 + min(55)).kind).toBe("soon");
    const up = timeLeft({ startedAt: T0, bookedMinutes: 60 }, T0 + min(75));
    expect(up).toEqual({ kind: "up", msLeft: 0, endsAt: T0 + min(60) });
    expect(formatLeft(up)).toBe("Time up");
  });

  it("rounds up and shows hours", () => {
    expect(formatLeft(timeLeft({ startedAt: T0, bookedMinutes: 60 }, T0 + min(59) + 30_000))).toBe(
      "1 min left",
    );
    expect(formatLeft(timeLeft({ startedAt: T0, bookedMinutes: 125 }, T0))).toBe("2 h 5 min left");
    expect(formatLeft(timeLeft({ startedAt: T0, bookedMinutes: 120 }, T0))).toBe("2 h left");
  });
});

describe("labels", () => {
  it("booked chips", () => {
    expect([null, 30, 60, 90, 120, 180].map(bookedLabel)).toEqual([
      "Open",
      "30m",
      "1h",
      "1.5h",
      "2h",
      "3h",
    ]);
  });
});

describe("tvStatus / seenAgo", () => {
  it("online within a minute, offline after, waiting before the first check-in", () => {
    expect(tvStatus(null, T0)).toBe("waiting");
    expect(tvStatus(new Date(T0 - 20_000).toISOString(), T0)).toBe("online");
    expect(tvStatus(new Date(T0 - min(3)).toISOString(), T0)).toBe("offline");
  });

  it("says how long ago", () => {
    expect(seenAgo(new Date(T0 - min(3)).toISOString(), T0)).toBe("3 min ago");
    expect(seenAgo(new Date(T0 - min(130)).toISOString(), T0)).toBe("2 h ago");
  });
});

describe("pair codes", () => {
  it("ignores case, spaces and dashes", () => {
    expect(normalizePairCode(" k7p-4qx ")).toBe("K7P4QX");
    expect(isPairCode("K7P4QX")).toBe(true);
  });

  it("rejects wrong length and letters the TV never shows", () => {
    expect(isPairCode("K7P4Q")).toBe(false);
    expect(isPairCode("K7P4QO")).toBe(false);
    expect(isPairCode("K7P4Q1")).toBe(false);
  });
});

describe("tvAppShortLink", () => {
  it("drops the scheme so it can be typed on a TV", async () => {
    const { tvAppShortLink } = await import("./app-link");
    expect(tvAppShortLink("https://desk-session-manager.lovable.app")).toBe(
      "desk-session-manager.lovable.app/tv",
    );
  });
});
