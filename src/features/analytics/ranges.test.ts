import { describe, expect, it } from "vitest";

import { rangeWindow } from "./ranges";

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const win = (range: Parameters<typeof rangeWindow>[0], today: Date) => {
  const w = rangeWindow(range, today);
  return {
    start: iso(w.start),
    end: iso(w.end),
    days: w.days,
    priorStart: iso(w.priorStart),
    priorEnd: iso(w.priorEnd),
  };
};

describe("this month", () => {
  it("runs from the 1st to today, today included", () => {
    expect(win("mtd", new Date(2026, 9, 25, 21, 30))).toEqual({
      start: "2026-10-01",
      end: "2026-10-25",
      days: 25,
      priorStart: "2026-09-01",
      priorEnd: "2026-09-25",
    });
  });
  it("is one day on the 1st", () => {
    expect(win("mtd", new Date(2026, 10, 1, 9))).toMatchObject({
      start: "2026-11-01",
      days: 1,
      priorStart: "2026-10-01",
      priorEnd: "2026-10-01",
    });
  });
  it("stops at the end of a shorter last month", () => {
    expect(win("mtd", new Date(2027, 2, 31))).toMatchObject({
      days: 31,
      priorStart: "2027-02-01",
      priorEnd: "2027-02-28",
    });
  });
  it("crosses into last year in January", () => {
    expect(win("mtd", new Date(2027, 0, 10))).toMatchObject({
      start: "2027-01-01",
      priorStart: "2026-12-01",
      priorEnd: "2026-12-10",
    });
  });
});

describe("fixed ranges", () => {
  it("count back from today and compare with the days just before", () => {
    expect(win("7d", new Date(2026, 9, 25))).toEqual({
      start: "2026-10-19",
      end: "2026-10-25",
      days: 7,
      priorStart: "2026-10-12",
      priorEnd: "2026-10-18",
    });
    expect(win("1d", new Date(2026, 9, 1))).toMatchObject({
      start: "2026-10-01",
      days: 1,
      priorStart: "2026-09-30",
      priorEnd: "2026-09-30",
    });
    expect(win("90d", new Date(2026, 9, 25))).toMatchObject({ start: "2026-07-28", days: 90 });
  });
});
