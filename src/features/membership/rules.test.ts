import { describe, expect, it } from "vitest";

import { DEFAULT_LOYALTY, type MembershipPlan } from "./model";
import { loyaltyError, loyaltyReturnPercent, planError } from "./rules";

const plan: MembershipPlan = {
  id: "p",
  name: "Gold",
  price: 999,
  duration_days: 30,
  discount_percent: 10,
  points_multiplier: 2,
  free_hours_per_month: 4,
  fnb_discount_percent: 5,
};

describe("planError", () => {
  it("accepts a sensible plan", () => {
    expect(planError(plan)).toBe(null);
  });

  it("refuses the QA plan's impossible values", () => {
    expect(planError({ ...plan, duration_days: 0 })).toMatch(/Duration/);
    expect(planError({ ...plan, discount_percent: 150 })).toMatch(/Session discount/);
    expect(planError({ ...plan, fnb_discount_percent: 200 })).toMatch(/F&B discount/);
    expect(planError({ ...plan, free_hours_per_month: 1000 })).toMatch(/Free hours/);
  });

  it("refuses negatives instead of quietly flipping them", () => {
    expect(planError({ ...plan, price: -100 })).toMatch(/Price/);
    expect(planError({ ...plan, points_multiplier: -1 })).toMatch(/multiplier/);
  });

  it("needs a name and whole days", () => {
    expect(planError({ ...plan, name: " " })).toMatch(/name/);
    expect(planError({ ...plan, duration_days: 30.5 })).toMatch(/Duration/);
  });
});

describe("loyalty", () => {
  it("leaves generosity to the owner but refuses negatives", () => {
    expect(loyaltyError({ ...DEFAULT_LOYALTY, pointValue: 5, minRedeem: 0 })).toBe(null);
    expect(loyaltyError({ ...DEFAULT_LOYALTY, pointValue: -1 })).toMatch(/negative/);
    expect(loyaltyError({ ...DEFAULT_LOYALTY, minRedeem: 2.5 })).toMatch(/whole number/);
  });

  it("works out the share of a bill given back", () => {
    expect(loyaltyReturnPercent(DEFAULT_LOYALTY)).toBe(50); // 1 pt per 1, worth 0.50
    expect(loyaltyReturnPercent({ ...DEFAULT_LOYALTY, pointValue: 5 })).toBe(500);
    expect(loyaltyReturnPercent({ ...DEFAULT_LOYALTY, pointsPerRupee: 0.1, pointValue: 0.1 })).toBe(
      1,
    );
  });
});
