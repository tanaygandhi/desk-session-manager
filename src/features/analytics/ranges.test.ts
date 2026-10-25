import { describe, expect, it } from "vitest";

import { formatDays, inPeriod, periodLabel, periodTitle, quickPicks, rangeWindow } from "./ranges";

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

describe("custom days", () => {
  const today = new Date(2026, 9, 25, 20);
  it("covers the picked days and compares with as many days before", () => {
    expect(
      win({ key: "custom", from: new Date(2026, 9, 12), to: new Date(2026, 9, 18) }, today),
    ).toEqual({
      start: "2026-10-12",
      end: "2026-10-18",
      days: 7,
      priorStart: "2026-10-05",
      priorEnd: "2026-10-11",
    });
  });
  it("can be a single day", () => {
    expect(
      win({ key: "custom", from: new Date(2026, 9, 9), to: new Date(2026, 9, 9) }, today),
    ).toMatchObject({ start: "2026-10-09", end: "2026-10-09", days: 1, priorEnd: "2026-10-08" });
  });
  it("puts the days in order and keeps them out of the future", () => {
    expect(
      win({ key: "custom", from: new Date(2026, 10, 3), to: new Date(2026, 9, 20) }, today),
    ).toMatchObject({ start: "2026-10-20", end: "2026-10-25", days: 6 });
  });
  it("stops at a year", () => {
    expect(
      win({ key: "custom", from: new Date(2024, 0, 1), to: new Date(2026, 9, 25) }, today),
    ).toMatchObject({ start: "2025-10-25", days: 366 });
  });
});

describe("labels", () => {
  const today = new Date(2026, 9, 25);
  it("writes days the short way", () => {
    expect(formatDays(new Date(2026, 9, 18), new Date(2026, 9, 18), today)).toBe("18 Oct");
    expect(formatDays(new Date(2026, 9, 12), new Date(2026, 9, 18), today)).toBe("12–18 Oct");
    expect(formatDays(new Date(2026, 8, 28), new Date(2026, 9, 4), today)).toBe("28 Sep – 4 Oct");
    expect(formatDays(new Date(2025, 11, 30), new Date(2026, 0, 2), today)).toBe(
      "30 Dec 2025 – 2 Jan",
    );
    expect(formatDays(new Date(2025, 2, 1), new Date(2025, 2, 9), today)).toBe("1–9 Mar 2025");
  });
  it("names presets and custom days in a sentence", () => {
    expect(periodLabel({ key: "7d" }, today)).toBe("the last 7 days");
    expect(periodLabel({ key: "custom", from: today, to: today }, today)).toBe("today");
    expect(
      periodLabel({ key: "custom", from: new Date(2026, 9, 9), to: new Date(2026, 9, 9) }, today),
    ).toBe("9 Oct");
  });
});

describe("period wording", () => {
  const today = new Date(2026, 9, 25);
  const oct9 = { key: "custom" as const, from: new Date(2026, 9, 9), to: new Date(2026, 9, 9) };
  it("fits after a verb", () => {
    expect(inPeriod({ key: "7d" }, today)).toBe("in the last 7 days");
    expect(inPeriod({ key: "mtd" }, today)).toBe("this month");
    expect(inPeriod(oct9, today)).toBe("9 Oct");
  });
  it("titles charts", () => {
    expect(periodTitle({ key: "mtd" }, today)).toBe("This Month (1–25 Oct)");
    expect(periodTitle({ key: "1d" }, today)).toBe("Today (hourly)");
    expect(periodTitle(oct9, today)).toBe("9 Oct (hourly)");
    expect(
      periodTitle({ key: "custom", from: new Date(2026, 9, 12), to: new Date(2026, 9, 18) }, today),
    ).toBe("12–18 Oct");
  });
});

describe("quickPicks", () => {
  it("counts back from today", () => {
    const picks = Object.fromEntries(
      quickPicks(new Date(2026, 9, 25, 22)).map((q) => [
        q.label,
        `${iso(q.range.from)}..${iso(q.range.to)}`,
      ]),
    );
    expect(picks).toEqual({
      Today: "2026-10-25..2026-10-25",
      Yesterday: "2026-10-24..2026-10-24",
      "Last 7 days": "2026-10-19..2026-10-25",
      "This month": "2026-10-01..2026-10-25",
      "Last month": "2026-09-01..2026-09-30",
      "Last 30 days": "2026-09-26..2026-10-25",
    });
  });
});
