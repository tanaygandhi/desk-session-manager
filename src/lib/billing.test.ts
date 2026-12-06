import { describe, expect, it } from "vitest";
import { blocksWithGrace, extraPlayerSurcharge, normalizeGrace, resolveCardPrice } from "./billing";
import type { RateCard } from "@/features/settings/settings-tabs";

function makeCard(overrides: Partial<RateCard> = {}): RateCard {
  return {
    id: "rc-1",
    label: "Regular 60",
    description: "",
    pricePerUnit: 250,
    unit: "per hour",
    applicableTo: [],
    ...overrides,
  };
}

describe("blocksWithGrace", () => {
  it("charges at least one block for any positive duration", () => {
    expect(blocksWithGrace(1, 60, 3)).toBe(1);
    expect(blocksWithGrace(0, 60, 3)).toBe(1);
  });

  it("stays within the grace window at the exact boundary", () => {
    // block=60, grace=3 -> 1 block up to and including 63 minutes.
    expect(blocksWithGrace(60, 60, 3)).toBe(1);
    expect(blocksWithGrace(63, 60, 3)).toBe(1);
  });

  it("rolls to the next block one unit past the grace boundary", () => {
    expect(blocksWithGrace(63.01, 60, 3)).toBe(2);
  });

  it("applies the grace window after every block boundary, not just the first", () => {
    expect(blocksWithGrace(123, 60, 3)).toBe(2);
    expect(blocksWithGrace(123.01, 60, 3)).toBe(3);
  });

  it("works the same way for a 30-minute block", () => {
    expect(blocksWithGrace(33, 30, 3)).toBe(1);
    expect(blocksWithGrace(33.01, 30, 3)).toBe(2);
  });

  it("charges strictly at the block size with zero grace", () => {
    expect(blocksWithGrace(60, 60, 0)).toBe(1);
    expect(blocksWithGrace(60.01, 60, 0)).toBe(2);
  });
});

describe("normalizeGrace", () => {
  it("treats missing, zero, or negative grace as zero", () => {
    expect(normalizeGrace(undefined)).toBe(0);
    expect(normalizeGrace(0)).toBe(0);
    expect(normalizeGrace(-5)).toBe(0);
  });

  it("passes through a normal value", () => {
    expect(normalizeGrace(15)).toBe(15);
  });

  it("caps at 30 minutes so a fat-fingered setting can't waive an entire block", () => {
    expect(normalizeGrace(45)).toBe(30);
  });
});

describe("extraPlayerSurcharge", () => {
  it("is zero when multiplayer pricing is off", () => {
    const card = makeCard({ multiplayerEnabled: false, maxPlayers: 4, extraPlayerPrice: 50 });
    expect(extraPlayerSurcharge(card, 3)).toBe(0);
  });

  it("is zero for a single player even with multiplayer enabled", () => {
    const card = makeCard({ multiplayerEnabled: true, maxPlayers: 4, extraPlayerPrice: 50 });
    expect(extraPlayerSurcharge(card, 1)).toBe(0);
  });

  it("charges per extra player up to the cap", () => {
    const card = makeCard({ multiplayerEnabled: true, maxPlayers: 4, extraPlayerPrice: 50 });
    expect(extraPlayerSurcharge(card, 3)).toBe(100); // 2 extra players * 50
  });

  it("caps the surcharge at maxPlayers even if more are passed in", () => {
    const card = makeCard({ multiplayerEnabled: true, maxPlayers: 4, extraPlayerPrice: 50 });
    expect(extraPlayerSurcharge(card, 10)).toBe(150); // capped at 4 players -> 3 extra * 50
  });

  it("returns null-safely for a null card", () => {
    expect(extraPlayerSurcharge(null, 3)).toBe(0);
  });
});

describe("resolveCardPrice", () => {
  it("falls back to the flat price when no day grid is configured", () => {
    const card = makeCard({ pricePerUnit: 250, dayPlayerPricing: null });
    expect(resolveCardPrice(card, 1, 1)).toBe(250);
  });

  it("uses a configured day/player-count cell when present", () => {
    const card = makeCard({
      pricePerUnit: 250,
      multiplayerEnabled: true,
      maxPlayers: 4,
      dayPlayerPricing: { "6": { "1": 300 } }, // Saturday, 1 player
    });
    expect(resolveCardPrice(card, 6, 1)).toBe(300);
  });

  it("falls back to the flat formula for a day that isn't configured", () => {
    const card = makeCard({
      pricePerUnit: 250,
      multiplayerEnabled: true,
      extraPlayerPrice: 50,
      dayPlayerPricing: { "6": { "1": 300 } }, // only Saturday is set
    });
    // Monday (1) has no entry -> flat price + surcharge, not the Saturday number.
    expect(resolveCardPrice(card, 1, 1)).toBe(250);
  });

  it("never treats a blank/zero cell as free", () => {
    const card = makeCard({
      pricePerUnit: 250,
      dayPlayerPricing: { "1": { "1": 0 } },
    });
    expect(resolveCardPrice(card, 1, 1)).toBe(250);
  });

  it("falls back to the flat formula for an uncovered cell, even if a sibling cell on the same day is set", () => {
    // The grid only has an entry for (Saturday, 1 player); there's no
    // per-day "base price" concept that other player counts inherit from --
    // each (day, playerCount) cell is independent. Player 3 on Saturday
    // isn't in the grid, so it uses pricePerUnit + surcharge, not the
    // Saturday 1-player price.
    const card = makeCard({
      pricePerUnit: 250,
      multiplayerEnabled: true,
      maxPlayers: 4,
      extraPlayerPrice: 50,
      dayPlayerPricing: { "6": { "1": 300 } },
    });
    expect(resolveCardPrice(card, 6, 3)).toBe(250 + 100);
  });

  it("ignores playerCount entirely when multiplayer pricing is off", () => {
    const card = makeCard({
      pricePerUnit: 250,
      multiplayerEnabled: false,
      dayPlayerPricing: { "1": { "1": 300, "4": 900 } },
    });
    // Always resolves the "1" column regardless of the playerCount argument.
    expect(resolveCardPrice(card, 1, 4)).toBe(300);
  });
});
