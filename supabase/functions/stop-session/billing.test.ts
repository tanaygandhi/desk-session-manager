import { describe, expect, it } from "vitest";
import { blocksWithGrace, istDayOfWeek, resolveCardPrice, type RateCardRow } from "./billing";

function makeCard(overrides: Partial<RateCardRow> = {}): RateCardRow {
  return {
    price_per_unit: 250,
    ...overrides,
  };
}

describe("blocksWithGrace (edge function copy)", () => {
  it("charges at least one block for any positive duration", () => {
    expect(blocksWithGrace(1, 60, 3)).toBe(1);
  });

  it("stays within the grace window at the exact boundary", () => {
    expect(blocksWithGrace(63, 60, 3)).toBe(1);
  });

  it("rolls to the next block one unit past the grace boundary", () => {
    expect(blocksWithGrace(63.01, 60, 3)).toBe(2);
  });

  it("applies the grace window after every block boundary", () => {
    expect(blocksWithGrace(123, 60, 3)).toBe(2);
    expect(blocksWithGrace(123.01, 60, 3)).toBe(3);
  });
});

describe("resolveCardPrice (edge function copy)", () => {
  it("falls back to the flat price when no day grid is configured", () => {
    const card = makeCard({ price_per_unit: 250, day_player_pricing: null });
    expect(resolveCardPrice(card, 1, 1)).toBe(250);
  });

  it("uses a configured day/player-count cell when present", () => {
    const card = makeCard({
      price_per_unit: 250,
      multiplayer_enabled: true,
      max_players: 4,
      day_player_pricing: { "6": { "1": 300 } },
    });
    expect(resolveCardPrice(card, 6, 1)).toBe(300);
  });

  it("never treats a blank/zero cell as free", () => {
    const card = makeCard({
      price_per_unit: 250,
      day_player_pricing: { "1": { "1": 0 } },
    });
    expect(resolveCardPrice(card, 1, 1)).toBe(250);
  });

  it("caps the extra-player surcharge at max_players", () => {
    const card = makeCard({
      price_per_unit: 250,
      multiplayer_enabled: true,
      max_players: 4,
      extra_player_price: 50,
    });
    expect(resolveCardPrice(card, 1, 10)).toBe(250 + 3 * 50);
  });
});

describe("istDayOfWeek", () => {
  it("agrees with the UTC day when the IST offset doesn't cross midnight", () => {
    const iso = "2026-09-17T10:00:00Z"; // 15:30 IST, same calendar day
    expect(istDayOfWeek(iso)).toBe(new Date(iso).getUTCDay());
  });

  it("rolls over to the next day once +5:30 crosses midnight IST", () => {
    const iso = "2026-09-17T19:00:00Z"; // 00:30 IST the next day
    const expected = new Date(new Date(iso).getTime() + 5.5 * 60 * 60 * 1000).getUTCDay();
    expect(istDayOfWeek(iso)).toBe(expected);
    expect(istDayOfWeek(iso)).not.toBe(new Date(iso).getUTCDay());
  });
});
