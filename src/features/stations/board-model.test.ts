import { describe, expect, it } from "vitest";

import {
  blockEnding,
  boardOrder,
  cardState,
  formatAmount,
  formatAmountShort,
  formatRunning,
  formatSoon,
  freeByType,
  nextIncrease,
  toCollect,
} from "./board-model";
import { type Station } from "./model";

const M = 60 * 1000;
const H = 60 * M;
const NOW = Date.UTC(2026, 9, 3, 14, 0, 0);
const ctx = { rateCards: [], graceMinutes: 0, taxRate: 18 };

const playing = (id: string, minsAgo: number, extra: Partial<Station> = {}): Station => ({
  id,
  name: id,
  type: "PS5",
  status: "Occupied",
  startedAt: NOW - minsAgo * M,
  billing: "Regular 60",
  ratePrice: 100,
  ...extra,
});
const free = (id: string): Station => ({ id, name: id, type: "PS5", status: "Available" });

describe("toCollect", () => {
  it("is the bill's opening amount: time + F&B, tax on top", () => {
    const s = playing("a", 45, { fnb: [{ name: "Cold Coffee", qty: 2, price: 160 }] });
    expect(toCollect(s, NOW, ctx)).toEqual({ preTax: 260, total: 306.8 });
  });

  it("has no tax when the venue doesn't charge it", () => {
    expect(toCollect(playing("a", 45), NOW, { ...ctx, taxRate: 0 }).total).toBe(100);
  });

  it("counts only F&B for service-billed stations (services are added on the bill)", () => {
    const s = playing("a", 45, {
      billingMode: "service",
      fnb: [{ name: "Tea", qty: 1, price: 50 }],
    });
    expect(toCollect(s, NOW, ctx).preTax).toBe(50);
  });
});

describe("nextIncrease", () => {
  it("says what the next block adds, tax included, and when", () => {
    expect(nextIncrease(playing("a", 45), NOW, ctx)).toEqual({
      amount: 118,
      secondsLeft: 900,
      graceSeconds: 0,
    });
  });

  it("is null while paused, and for flat slot rates", () => {
    expect(
      nextIncrease(playing("a", 45, { isPaused: true, pausedAt: new Date(NOW) }), NOW, ctx),
    ).toBe(null);
    expect(nextIncrease(playing("a", 20, { billing: "Rig 1 hr" }), NOW, ctx)).toBe(null);
  });
});

describe("blockEnding", () => {
  const at = (mins: number, graceMinutes = 0) =>
    blockEnding(nextIncrease(playing("a", mins), NOW, { ...ctx, graceMinutes }));
  it("lights up in the last minute of an hour", () => {
    expect(at(58.9)).toBe(false);
    expect(at(59)).toBe(true);
    expect(at(119.5)).toBe(true);
  });
  it("stays on through the grace minutes, until the next hour is charged", () => {
    expect(at(59, 3)).toBe(true);
    expect(at(62.5, 3)).toBe(true);
    expect(at(63.5, 3)).toBe(false);
    expect(at(30, 3)).toBe(false);
  });
  it("starts at the 29th minute of a half-hour card", () => {
    const half = (mins: number) =>
      blockEnding(nextIncrease(playing("a", mins, { billing: "Regular 30" }), NOW, ctx));
    expect(half(28.5)).toBe(false);
    expect(half(29.2)).toBe(true);
  });
  it("is off while paused and for per-session cards", () => {
    expect(
      blockEnding(
        nextIncrease(playing("a", 59.5, { isPaused: true, pausedAt: new Date(NOW) }), NOW, ctx),
      ),
    ).toBe(false);
    expect(blockEnding(null)).toBe(false);
  });
});

describe("boardOrder", () => {
  it("puts sessions left running first, then the rest by start time; free ones out", () => {
    const stations = [
      free("free"),
      playing("short", 30),
      playing("paused", 90, { isPaused: true, pausedAt: new Date(NOW - 10 * M) }),
      playing("long", 7 * 60),
      playing("longer", 80),
      playing("day", 13 * 60),
    ];
    expect(boardOrder(stations, NOW).map((s) => s.id)).toEqual([
      "day",
      "long",
      "paused",
      "longer",
      "short",
    ]);
  });

  it("keeps the board steady for sessions that started together", () => {
    const stations = [playing("b", 30), playing("a", 30)];
    expect(boardOrder(stations, NOW).map((s) => s.id)).toEqual(["b", "a"]);
  });
});

describe("cardState", () => {
  it("names each look", () => {
    expect(cardState(free("f"), NOW)).toBe("free");
    expect(cardState(playing("p", 10), NOW)).toBe("playing");
    expect(cardState(playing("p", 10, { isPaused: true, pausedAt: new Date(NOW) }), NOW)).toBe(
      "paused",
    );
    expect(cardState(playing("l", 6 * 60), NOW)).toBe("long");
    expect(cardState(playing("v", 12 * 60), NOW)).toBe("very-long");
  });
});

describe("formatting", () => {
  it("groups rupees the Indian way", () => {
    expect(formatAmount("₹", 141600.5)).toBe("₹1,41,600.50");
    expect(formatAmountShort("₹", 1415.6)).toBe("₹1,416");
  });

  it("keeps the timer and countdown short", () => {
    expect(formatRunning(84 * M)).toBe("1h 24m");
    expect(formatRunning(45 * M + 59_000)).toBe("45m");
    expect(formatRunning(7 * H + 5 * M)).toBe("7h 05m");
    expect(formatSoon(530)).toBe("9m");
    expect(formatSoon(45)).toBe("45s");
  });
});

describe("freeByType", () => {
  const st = (id: string, deviceTypeName: string): Station => ({
    id,
    name: id,
    type: "PC",
    deviceTypeName,
    status: "Available",
  });

  it("puts each device type on its own line, in the filters' order", () => {
    const groups = freeByType(
      [st("PC 1", "PC"), st("PS5 1", "PS5"), st("PC 2", "PC"), st("PS5 2", "PS5")],
      ["PS5", "PC", "Racing Rig"],
    );
    expect(groups.map((g) => g.type)).toEqual(["PS5", "PC"]);
    expect(groups[0].stations.map((s) => s.id)).toEqual(["PS5 1", "PS5 2"]);
    expect(groups[1].stations.map((s) => s.id)).toEqual(["PC 1", "PC 2"]);
  });

  it("puts types the filters don't list last, in the order met", () => {
    const groups = freeByType([st("VR 1", "VR"), st("Sim 1", "Sim"), st("PS5 1", "PS5")], ["PS5"]);
    expect(groups.map((g) => g.type)).toEqual(["PS5", "VR", "Sim"]);
  });

  it("falls back to the normalised type when the venue's name is missing", () => {
    expect(freeByType([free("a"), free("b")]).map((g) => [g.type, g.stations.length])).toEqual([
      ["PS5", 2],
    ]);
  });

  it("is empty when nothing is free", () => {
    expect(freeByType([])).toEqual([]);
  });
});
