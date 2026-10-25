import { describe, expect, it } from "vitest";

import { changeAB, pairTrends, sameDaysLastMonth } from "./compare";

const iso = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

describe("pairTrends", () => {
  it("lines up day 1 with day 1 and leaves the shorter side empty after its end", () => {
    const a = [
      { label: "1 Oct", revenue: 100 },
      { label: "2 Oct", revenue: 0 },
    ];
    const b = [
      { label: "1 Sep", revenue: 80 },
      { label: "2 Sep", revenue: 90 },
      { label: "3 Sep", revenue: 70 },
    ];
    expect(pairTrends(a, b)).toEqual([
      { label: "1 Oct", a: 100, b: 80, aLabel: "1 Oct", bLabel: "1 Sep" },
      { label: "2 Oct", a: 0, b: 90, aLabel: "2 Oct", bLabel: "2 Sep" },
      { label: "Day 3", a: null, b: 70, aLabel: null, bLabel: "3 Sep" },
    ]);
  });
});

describe("changeAB", () => {
  it("is the change from B to A", () => {
    expect(changeAB(150, 100)).toBe(50);
    expect(changeAB(50, 100)).toBe(-50);
  });
  it("has no answer when B is zero", () => {
    expect(changeAB(10, 0)).toBeNull();
  });
});

describe("sameDaysLastMonth", () => {
  it("moves each day back a month", () => {
    const r = sameDaysLastMonth(new Date(2026, 9, 1), new Date(2026, 9, 25));
    expect([iso(r.from), iso(r.to)]).toEqual(["2026-9-1", "2026-9-25"]);
  });
  it("stops at the end of a shorter month", () => {
    const r = sameDaysLastMonth(new Date(2027, 2, 1), new Date(2027, 2, 31));
    expect([iso(r.from), iso(r.to)]).toEqual(["2027-2-1", "2027-2-28"]);
  });
});
