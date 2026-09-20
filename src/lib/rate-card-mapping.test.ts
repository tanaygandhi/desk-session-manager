import { describe, expect, it } from "vitest";

import { mapRateCardRow } from "@/features/settings/api";
import { resolveCardPrice } from "@/lib/billing";

// WAGMI's live "Regular 60" row (2026-09-20): base 150, multiplayer on,
// max 4 players, per-day grid for 2/3/4 players.
const day = { "2": 250, "3": 300, "4": 350 };
const row = {
  id: "2888946a",
  label: "Regular 60",
  price_per_unit: "150.00",
  unit: "per hour",
  multiplayer_enabled: true,
  max_players: 4,
  extra_player_price: "50",
  day_player_pricing: { "0": day, "1": day, "2": day, "3": day, "4": day, "5": day, "6": day },
  grace_period_minutes: null,
};

describe("mapRateCardRow keeps everything pricing needs", () => {
  const card = mapRateCardRow(row);

  it("carries the multi-player fields through", () => {
    expect(card.multiplayerEnabled).toBe(true);
    expect(card.maxPlayers).toBe(4);
    expect(card.extraPlayerPrice).toBe(50);
    expect(card.dayPlayerPricing).not.toBeNull();
  });

  it("prices by player count (the dashboard used to show 150 for everyone)", () => {
    expect(resolveCardPrice(card, 0, 1)).toBe(150);
    expect(resolveCardPrice(card, 0, 2)).toBe(250);
    expect(resolveCardPrice(card, 0, 3)).toBe(300);
    expect(resolveCardPrice(card, 0, 4)).toBe(350);
    // above max_players bills as max_players
    expect(resolveCardPrice(card, 0, 5)).toBe(350);
  });
});
