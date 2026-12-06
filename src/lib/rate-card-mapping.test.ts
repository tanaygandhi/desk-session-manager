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

import { rateCardFor } from "@/lib/billing";
import type { RateCard } from "@/features/settings/settings-tabs";

// WAGMI shares the label "Regular 60" between a PS5 card and a PC card.
const base = { description: "", unit: "per hour", isHappyHour: false } as const;
const ps5 = {
  ...base,
  id: "ps5",
  label: "Regular 60",
  pricePerUnit: 150,
  applicableTo: ["PS5"],
  multiplayerEnabled: true,
  maxPlayers: 4,
} as unknown as RateCard;
const pc = {
  ...base,
  id: "pc",
  label: "Regular 60",
  pricePerUnit: 80,
  applicableTo: ["PC"],
  multiplayerEnabled: false,
  maxPlayers: 1,
} as unknown as RateCard;

describe("rateCardFor with a label shared across device types", () => {
  const cards = [ps5, pc]; // PS5 sorts first, as in WAGMI's data

  it("gives a PC the PC card, not the first (PS5) card", () => {
    expect(rateCardFor("Regular 60", cards, "PC")?.id).toBe("pc");
    expect(rateCardFor("Regular 60", cards, "PS5")?.id).toBe("ps5");
  });

  it("is case/whitespace tolerant and falls back sensibly", () => {
    expect(rateCardFor("  regular 60 ", cards, "PC")?.id).toBe("pc");
    expect(rateCardFor("Regular 60", cards)?.id).toBe("ps5"); // no device type -> first
    expect(rateCardFor("Regular 60", cards, "Racing Rig")?.id).toBe("ps5"); // no match -> first
    expect(rateCardFor("Nope", cards, "PC")).toBeNull();
  });
});

import { maxPlayersForCard } from "@/lib/billing";

describe("maxPlayersForCard", () => {
  it("caps multi-player cards at max_players and single-player cards at 1", () => {
    expect(maxPlayersForCard(ps5)).toBe(4); // multi on, max 4
    expect(maxPlayersForCard(pc)).toBe(1); // multi off -> 1
    expect(
      maxPlayersForCard({ ...ps5, multiplayerEnabled: true, maxPlayers: 10 } as RateCard),
    ).toBe(10); // e.g. a co-working meeting room
  });

  it("does not cap when there is no card (service billing / unknown label)", () => {
    expect(maxPlayersForCard(null)).toBe(Number.POSITIVE_INFINITY);
    expect(maxPlayersForCard(undefined)).toBe(Number.POSITIVE_INFINITY);
  });
});
