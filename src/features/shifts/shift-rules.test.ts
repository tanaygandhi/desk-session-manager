import { describe, expect, it } from "vitest";

import { cashDifferenceText, parseCashCount, shiftPill } from "./shift-rules";

const H = 3_600_000;
const NOW = Date.UTC(2026, 9, 3, 12, 0);

describe("shiftPill", () => {
  it("says Start shift only when no shift is open (QA: it said so after 20h open)", () => {
    expect(shiftPill(null, NOW)).toEqual({ label: "Start shift", long: false });
    expect(shiftPill(NOW - 3 * H, NOW)).toEqual({ label: "Shift on", long: false });
    expect(shiftPill(NOW - 20 * H, NOW)).toEqual({ label: "Shift open 20h", long: true });
  });

  it("warns from 12 hours", () => {
    expect(shiftPill(NOW - 11.9 * H, NOW).long).toBe(false);
    expect(shiftPill(NOW - 12 * H, NOW).long).toBe(true);
  });
});

describe("parseCashCount", () => {
  it("treats blank as not counted and refuses nonsense", () => {
    expect(parseCashCount(" ")).toEqual({ value: null, error: null });
    expect(parseCashCount("1250.50")).toEqual({ value: 1250.5, error: null });
    expect(parseCashCount("0")).toEqual({ value: 0, error: null });
    expect(parseCashCount("-5").error).toMatch(/0 or more/);
    expect(parseCashCount("abc").error).toMatch(/0 or more/);
    expect(parseCashCount("10.005").error).toMatch(/2 decimals/);
  });
});

describe("cashDifferenceText", () => {
  it("names a shortfall or an overage", () => {
    expect(cashDifferenceText(-50, "₹")).toBe("₹50 short");
    expect(cashDifferenceText(20.5, "€")).toBe("€20.50 over");
    expect(cashDifferenceText(0.001, "₹")).toBe("Matches the bills");
  });
});
