import { beforeEach, describe, expect, it } from "vitest";

import { FNB_MENU, soldOutLast } from "./menu-store";

const item = (name: string, stock: number) => ({
  id: name,
  name,
  unit: 10,
  stock,
  category: "Snacks",
});

describe("soldOutLast", () => {
  beforeEach(() => {
    FNB_MENU.length = 0;
    FNB_MENU.push(
      item("Chips", 0), // out of stock, first in the menu
      item("Water", 12),
      item("Kitkat", 0), // out of stock
      item("Smoothie", 3),
      item("Protein", 5),
    );
  });

  it("moves out-of-stock items to the end and keeps the original order in each group", () => {
    expect(soldOutLast(FNB_MENU).map((m) => m.name)).toEqual([
      "Water",
      "Smoothie",
      "Protein",
      "Chips",
      "Kitkat",
    ]);
  });

  it("counts units already committed to open sessions", () => {
    // Smoothie has 3 in stock, all 3 already on tabs -> effectively sold out.
    expect(soldOutLast(FNB_MENU, { Smoothie: 3 }).map((m) => m.name)).toEqual([
      "Water",
      "Protein",
      "Chips",
      "Kitkat",
      "Smoothie",
    ]);
  });

  it("does not mutate its input and leaves an all-in-stock list unchanged", () => {
    const before = FNB_MENU.map((m) => m.name);
    soldOutLast(FNB_MENU);
    expect(FNB_MENU.map((m) => m.name)).toEqual(before);
    const inStock = [item("A", 1), item("B", 2)];
    FNB_MENU.length = 0;
    FNB_MENU.push(...inStock);
    expect(soldOutLast(inStock).map((m) => m.name)).toEqual(["A", "B"]);
  });

  it("treats items missing from the menu as unlimited", () => {
    expect(soldOutLast([{ name: "Unknown" }]).map((m) => m.name)).toEqual(["Unknown"]);
  });
});
