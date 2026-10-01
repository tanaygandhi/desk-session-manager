import { describe, expect, it } from "vitest";

import { paymentLabel, receiptLines, tidyMinutes } from "./receipt-lines";

// INV-0001 from the 2026-09-23 E2E walkthrough, as the server stores it.
const inv0001 = [
  {
    item_type: "time_charge",
    description: "Regular 60 — 2.94 min",
    quantity: 1,
    unit_price: 49,
    line_total: 49,
  },
  { item_type: "fnb_item", description: "E2E Cola", quantity: 1, unit_price: 50, line_total: 50 },
  { item_type: "fnb_item", description: "E2E Cola", quantity: 1, unit_price: 50, line_total: 50 },
  {
    item_type: "tax",
    description: "GST (18.00%)",
    quantity: 1,
    unit_price: 26.82,
    line_total: 26.82,
  },
];

describe("receiptLines", () => {
  it("drops the tax line so GST shows once, and items add up to the subtotal", () => {
    const lines = receiptLines(inv0001);
    expect(lines.map((l) => l.label)).not.toContain("GST (18.00%)");
    expect(lines.reduce((s, l) => s + l.amount, 0)).toBe(149);
  });

  it("merges repeated F&B lines into one with a quantity", () => {
    const lines = receiptLines(inv0001);
    expect(lines).toContainEqual({ label: "E2E Cola", qty: 2, amount: 100, detail: undefined });
    expect(lines).toHaveLength(2);
  });

  it("keeps same-named items at different prices apart", () => {
    const lines = receiptLines([
      { item_type: "fnb_item", description: "Tea", quantity: 1, unit_price: 20, line_total: 20 },
      { item_type: "fnb_item", description: "Tea", quantity: 1, unit_price: 25, line_total: 25 },
    ]);
    expect(lines).toHaveLength(2);
  });

  it("passes older/local line shapes through", () => {
    expect(receiptLines([{ label: "Regular 60", detail: "PS5 1 · 3 min", amount: 49 }])).toEqual([
      { label: "Regular 60", detail: "PS5 1 · 3 min", qty: undefined, amount: 49 },
    ]);
    expect(receiptLines(null)).toEqual([]);
  });
});

describe("tidyMinutes", () => {
  it("rounds fractional minutes and uses hours past 60", () => {
    expect(tidyMinutes("Regular 60 — 2.94 min")).toBe("Regular 60 — 3 min");
    expect(tidyMinutes("Regular 60 — 75.2 min")).toBe("Regular 60 — 1h 15m");
    expect(tidyMinutes("Rig 30 min")).toBe("Rig 30 min");
  });
});

describe("paymentLabel", () => {
  it('names a split payment instead of "other"', () => {
    expect(paymentLabel("other", "Cash ₹20.00 + UPI ₹32.48")).toBe("Split");
  });
  it("capitalises the stored methods", () => {
    expect(paymentLabel("cash")).toBe("Cash");
    expect(paymentLabel("upi")).toBe("UPI");
    expect(paymentLabel("card")).toBe("Card");
    expect(paymentLabel("other", null)).toBe("Other");
    expect(paymentLabel("Cash")).toBe("Cash");
  });
});
