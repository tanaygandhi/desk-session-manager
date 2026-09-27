import { describe, expect, it } from "vitest";

import { addToTab, takeOffTab, tabFromOrders } from "./tab";

const tab = [
  { name: "Cola", qty: 3, price: 150, itemId: "i1" },
  { name: "Chips", qty: 1, price: 40, itemId: "i2" },
];

describe("takeOffTab", () => {
  it("takes units off one line and reprices it", () => {
    expect(takeOffTab(tab, "Cola", 1)).toEqual([
      { name: "Cola", qty: 2, price: 100, itemId: "i1" },
      { name: "Chips", qty: 1, price: 40, itemId: "i2" },
    ]);
  });

  it("drops the line when nothing is left, or when removing all (null)", () => {
    expect(takeOffTab(tab, "Chips", 1).map((l) => l.name)).toEqual(["Cola"]);
    expect(takeOffTab(tab, "Cola", null).map((l) => l.name)).toEqual(["Chips"]);
    expect(takeOffTab(tab, "Cola", 99).map((l) => l.name)).toEqual(["Chips"]);
  });

  it("leaves other lines and unknown names alone", () => {
    expect(takeOffTab(tab, "Tea", 1)).toEqual(tab);
  });
});

describe("addToTab", () => {
  it("adds a new line or one more unit", () => {
    expect(addToTab(tab, "Tea", 20, "i3").at(-1)).toEqual({
      name: "Tea",
      qty: 1,
      price: 20,
      itemId: "i3",
    });
    expect(addToTab(tab, "Cola", 50)[0]).toEqual({
      name: "Cola",
      qty: 4,
      price: 200,
      itemId: "i1",
    });
  });
});

describe("tabFromOrders", () => {
  it("merges several stored orders of one item", () => {
    expect(
      tabFromOrders([
        { item_id: "i1", item_name: "Cola", quantity: 2, line_total: 100 },
        { item_id: "i1", item_name: "Cola", quantity: 1, line_total: 50 },
        { item_id: null, item_name: "Chips", quantity: 1, line_total: 40 },
      ]),
    ).toEqual([
      { name: "Cola", qty: 3, price: 150, itemId: "i1" },
      { name: "Chips", qty: 1, price: 40, itemId: undefined },
    ]);
  });
});
