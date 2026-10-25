import { describe, expect, it } from "vitest";

import {
  byCategory,
  fnbRevenueBy,
  fnbTotals,
  isBilled,
  topItems,
  UNCATEGORISED,
  type FnbOrderRow,
} from "./fnb";

const billed = { status: "completed", voidedAt: null, paymentMethod: "upi", discountReason: null };
const line = (
  name: string,
  quantity: number,
  lineTotal: number,
  extra: Partial<FnbOrderRow> = {},
): FnbOrderRow => ({
  itemId: name.toLowerCase(),
  name,
  category: null,
  sessionId: "s1",
  quantity,
  lineTotal,
  orderedAt: "2026-10-20T14:00:00Z",
  session: billed,
  ...extra,
});

describe("isBilled", () => {
  it("counts counter sales and tabs on billed sessions", () => {
    expect(isBilled(line("Coke", 1, 20, { session: null }))).toBe(true);
    expect(isBilled(line("Coke", 1, 20))).toBe(true);
  });
  it("leaves out open tabs and voided sessions", () => {
    expect(isBilled(line("Coke", 1, 20, { session: { ...billed, status: "active" } }))).toBe(false);
    expect(
      isBilled(line("Coke", 1, 20, { session: { ...billed, voidedAt: "2026-10-20T15:00:00Z" } })),
    ).toBe(false);
    expect(
      isBilled(
        line("Coke", 1, 20, {
          session: { ...billed, paymentMethod: "free", discountReason: "Ended without billing" },
        }),
      ),
    ).toBe(false);
  });
  it("keeps a session given free for another reason", () => {
    expect(
      isBilled(
        line("Coke", 1, 20, {
          session: { ...billed, paymentMethod: "free", discountReason: "Birthday" },
        }),
      ),
    ).toBe(true);
  });
});

describe("topItems", () => {
  it("ranks by quantity sold, then revenue", () => {
    const rows = [
      line("Water", 3, 60),
      line("Diet Coke", 2, 100),
      line("Water", 2, 40),
      line("Chips", 2, 40),
      line("Maggi", 1, 60),
      line("Coffee", 1, 80),
      line("Tea", 1, 20),
    ];
    expect(topItems(rows)).toEqual([
      { name: "Water", quantity: 5, revenue: 100 },
      { name: "Diet Coke", quantity: 2, revenue: 100 },
      { name: "Chips", quantity: 2, revenue: 40 },
      { name: "Coffee", quantity: 1, revenue: 80 },
      { name: "Maggi", quantity: 1, revenue: 60 },
    ]);
  });
  it("keeps a renamed item as one bar under its latest name", () => {
    const rows = [
      line("Smoodh", 2, 40, { itemId: "i1", orderedAt: "2026-10-02T10:00:00Z" }),
      line("Smoodh (20)", 1, 20, { itemId: "i1", orderedAt: "2026-10-09T10:00:00Z" }),
    ];
    expect(topItems(rows)).toEqual([{ name: "Smoodh (20)", quantity: 3, revenue: 60 }]);
  });
  it("groups lines without an item id by name", () => {
    const rows = [line("Water", 1, 20, { itemId: null }), line("water ", 1, 20, { itemId: null })];
    expect(topItems(rows)).toHaveLength(1);
    expect(topItems(rows)[0].quantity).toBe(2);
  });
});

describe("totals and trend", () => {
  it("adds revenue and items, splitting out counter sales", () => {
    expect(
      fnbTotals([
        line("Coke", 2, 40),
        line("Chips", 1, 20, { session: null, sessionId: null }),
        line("Maggi", 1, 60, { sessionId: "s2" }),
        line("Water", 1, 20),
      ]),
    ).toEqual({
      revenue: 140,
      itemsSold: 5,
      counterRevenue: 20,
      tabRevenue: 120,
      sessionsWithFnb: 2,
    });
  });
  it("buckets by India day and hour", () => {
    const rows = [
      line("Coke", 1, 20, { orderedAt: "2026-10-20T18:45:00Z" }), // 21 Oct, 12:15 AM IST
      line("Coke", 1, 20, { orderedAt: "2026-10-20T14:00:00Z" }), // 20 Oct, 7:30 PM IST
    ];
    expect(Object.fromEntries(fnbRevenueBy(rows, false))).toEqual({
      "2026-10-21": 20,
      "2026-10-20": 20,
    });
    expect(Object.fromEntries(fnbRevenueBy(rows, true))).toEqual({ "0": 20, "19": 20 });
  });
});

describe("byCategory", () => {
  it("adds up each category, highest revenue first, ignoring case", () => {
    const rows = [
      line("Coke", 2, 40, { category: "Drinks" }),
      line("Chips", 3, 60, { category: "Snacks" }),
      line("Water", 2, 40, { category: "DRINKS" }),
      line("Mints", 1, 10),
    ];
    expect(byCategory(rows)).toEqual([
      { name: "Drinks", revenue: 80, quantity: 4 },
      { name: "Snacks", revenue: 60, quantity: 3 },
      { name: UNCATEGORISED, revenue: 10, quantity: 1 },
    ]);
  });
});
