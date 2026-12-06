/**
 * The client (src/lib/billing.ts) and the edge function
 * (supabase/functions/stop-session/billing.ts) each have their own copy of
 * this math because they run in different module systems (Vite/browser vs.
 * Deno). Comments on both sides say "mirrors X exactly" -- this suite is
 * what actually enforces that instead of trusting the comment. If someone
 * changes one side's pricing formula without the other, this fails.
 */
import { describe, expect, it } from "vitest";
import * as client from "./billing";
import * as edge from "../../supabase/functions/stop-session/billing";
import type { RateCard } from "@/features/settings/settings-tabs";
import type { RateCardRow } from "../../supabase/functions/stop-session/billing";

interface CardCase {
  name: string;
  pricePerUnit: number;
  multiplayerEnabled: boolean;
  maxPlayers?: number;
  extraPlayerPrice?: number;
  dayPlayerPricing?: Record<string, Record<string, number>> | null;
}

function toClientCard(c: CardCase): RateCard {
  return {
    id: "rc-1",
    label: c.name,
    description: "",
    unit: "per hour",
    applicableTo: [],
    pricePerUnit: c.pricePerUnit,
    multiplayerEnabled: c.multiplayerEnabled,
    maxPlayers: c.maxPlayers,
    extraPlayerPrice: c.extraPlayerPrice,
    dayPlayerPricing: c.dayPlayerPricing,
  };
}

function toEdgeCard(c: CardCase): RateCardRow {
  return {
    price_per_unit: c.pricePerUnit,
    multiplayer_enabled: c.multiplayerEnabled,
    max_players: c.maxPlayers,
    extra_player_price: c.extraPlayerPrice,
    day_player_pricing: c.dayPlayerPricing,
  };
}

const CARD_CASES: CardCase[] = [
  { name: "flat single-player card", pricePerUnit: 250, multiplayerEnabled: false },
  {
    name: "multiplayer with no day grid",
    pricePerUnit: 250,
    multiplayerEnabled: true,
    maxPlayers: 4,
    extraPlayerPrice: 50,
  },
  {
    name: "day grid covers this exact cell",
    pricePerUnit: 250,
    multiplayerEnabled: true,
    maxPlayers: 4,
    extraPlayerPrice: 50,
    dayPlayerPricing: { "6": { "1": 300, "2": 480 } },
  },
  {
    name: "day grid exists but doesn't cover this day",
    pricePerUnit: 250,
    multiplayerEnabled: true,
    maxPlayers: 4,
    extraPlayerPrice: 50,
    dayPlayerPricing: { "6": { "1": 300 } },
  },
  {
    name: "day grid has a zero cell (must not be free)",
    pricePerUnit: 250,
    multiplayerEnabled: false,
    dayPlayerPricing: { "1": { "1": 0 } },
  },
];

const DAY_PLAYER_CASES: Array<{ day: number; playerCount: number }> = [
  { day: 1, playerCount: 1 },
  { day: 6, playerCount: 1 },
  { day: 6, playerCount: 2 },
  { day: 6, playerCount: 10 }, // over max_players, must cap identically on both sides
];

describe("resolveCardPrice agrees between client and edge function", () => {
  for (const cardCase of CARD_CASES) {
    for (const { day, playerCount } of DAY_PLAYER_CASES) {
      it(`${cardCase.name} @ day=${day}, players=${playerCount}`, () => {
        const clientResult = client.resolveCardPrice(toClientCard(cardCase), day, playerCount);
        const edgeResult = edge.resolveCardPrice(toEdgeCard(cardCase), day, playerCount);
        expect(clientResult).toBe(edgeResult);
      });
    }
  }
});

const DURATION_CASES: Array<{ minutes: number; block: number; grace: number }> = [
  { minutes: 0, block: 60, grace: 3 },
  { minutes: 60, block: 60, grace: 3 },
  { minutes: 63, block: 60, grace: 3 },
  { minutes: 63.01, block: 60, grace: 3 },
  { minutes: 123, block: 60, grace: 3 },
  { minutes: 123.01, block: 60, grace: 3 },
  { minutes: 33, block: 30, grace: 3 },
  { minutes: 33.01, block: 30, grace: 3 },
  { minutes: 60.01, block: 60, grace: 0 },
];

describe("blocksWithGrace agrees between client and edge function", () => {
  for (const { minutes, block, grace } of DURATION_CASES) {
    it(`${minutes}min / ${block}min block / ${grace}min grace`, () => {
      expect(client.blocksWithGrace(minutes, block, grace)).toBe(
        edge.blocksWithGrace(minutes, block, grace),
      );
    });
  }
});

describe("blockMinutesFor agrees between client and edge function (Incident #8)", () => {
  // WAGMI GAMING's real cards on 2026-09-27, plus the other venues' fixed cards.
  const cases: [label: string, unit: string | null, expected: number | null][] = [
    ["sim racing", "per 30 min", 30], // was billed per hour at checkout
    ["vr", "per 30 min", 30],
    ["sim plus vr", "per 30 min", 30],
    ["Regular 30", "per hour", 60], // the unit wins over a "30" in the name
    ["Regular 30", "per 30 min", 30],
    ["Regular 60", "per hour", 60],
    ["Happy Hour", "per hour", 60],
    ["projector  2 players", "per hour", 60],
    ["Hot Desk - Day Pass", "fixed", null], // was billed per hour
    ["General Service", "fixed", null],
    ["Rig 30 min", "fixed", null],
    ["Rig 1 hr", null, null],
    // Card deleted (no unit): fall back to the label, as both sides always did.
    ["Regular 30", null, 30],
    ["Regular 60", null, 60],
  ];
  for (const [label, unit, expected] of cases) {
    it(`${label} / ${unit ?? "no unit"} -> ${expected ?? "flat"}`, () => {
      expect(client.blockMinutesFor(label, unit)).toBe(expected);
      expect(edge.blockMinutesFor(label, unit)).toBe(expected);
    });
  }
});
