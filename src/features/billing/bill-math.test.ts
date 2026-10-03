import { describe, expect, it } from "vitest";

import { computeBill, type BillInput } from "./bill-math";

const base: BillInput = {
  sessionCharge: 200,
  fnbCharge: 100,
  discountMode: "fixed",
  discountInput: 0,
  plan: null,
  redeemRequested: 0,
  pointsBalance: 0,
  pointValue: 0.5,
  taxRate: 18,
};

describe("computeBill", () => {
  it("matches the walkthrough's cash bill (₹149 + 18% GST = ₹175.82)", () => {
    const b = computeBill({ ...base, sessionCharge: 49, fnbCharge: 100 });
    expect(b.netAmount).toBe(149);
    expect(b.taxAmount).toBe(26.82);
    expect(b.finalAmount).toBe(175.82);
    expect(b.totalDiscountAmount).toBe(0);
  });

  it("applies a plan's session % to the session and its F&B % to F&B (M1)", () => {
    const b = computeBill({
      ...base,
      plan: { discount_percent: 10, fnb_discount_percent: 0 },
    });
    // Before: 10% of the whole ₹300 = ₹30. Now: 10% of ₹200 session only.
    expect(b.memberDiscount).toBe(20);
    const both = computeBill({ ...base, plan: { discount_percent: 10, fnb_discount_percent: 5 } });
    expect(both.memberDiscount).toBe(25);
  });

  it("never redeems more points than the bill is worth (M2)", () => {
    const b = computeBill({
      ...base,
      sessionCharge: 50,
      fnbCharge: 0,
      redeemRequested: 1000, // worth ₹500 on a ₹50 bill
      pointsBalance: 1000,
      pointValue: 0.5,
    });
    expect(b.redeemPoints).toBe(100); // only ₹50 worth
    expect(b.redeemValue).toBe(50);
    expect(b.netAmount).toBe(0);
    expect(b.finalAmount).toBe(0);
  });

  it("caps redemption at the balance and ignores junk input", () => {
    expect(computeBill({ ...base, redeemRequested: 500, pointsBalance: 120 }).redeemPoints).toBe(
      120,
    );
    expect(
      computeBill({ ...base, redeemRequested: Number.NaN, pointsBalance: 120 }).redeemPoints,
    ).toBe(0);
  });

  it("takes % and ₹ discounts off the whole bill, F&B included", () => {
    const percent = computeBill({ ...base, discountMode: "percent", discountInput: 10 });
    expect(percent.discountValue).toBe(30);
    // The bill from the field: ₹100 session + ₹1,380 F&B, 5% off is ₹74, not ₹5.
    const field = computeBill({
      ...base,
      sessionCharge: 100,
      fnbCharge: 1380,
      discountMode: "percent",
      discountInput: 5,
      taxRate: 0,
    });
    expect(field.discountValue).toBe(74);
    expect(field.finalAmount).toBe(1406);
    const fixed = computeBill({ ...base, discountMode: "fixed", discountInput: 1000 });
    expect(fixed.discountValue).toBe(300); // capped at the bill
    expect(fixed.finalAmount).toBe(0);
    expect(
      computeBill({ ...base, discountMode: "percent", discountInput: 250 }).discountPercent,
    ).toBe(100);
  });

  it("taxes only what is left after discounts, like the server", () => {
    const b = computeBill({ ...base, discountMode: "fixed", discountInput: 100 });
    expect(b.netAmount).toBe(200);
    expect(b.taxAmount).toBe(36);
    expect(b.finalAmount).toBe(236);
    expect(b.totalDiscountAmount).toBe(100);
  });
});
