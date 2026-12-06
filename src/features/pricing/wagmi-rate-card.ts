import type { CardPricing, PlayerTable } from "./engine";

/**
 * WAGMI Gaming Lounge's Updated Pricing System, as approved on 2026-12-06
 * from their rate card. The tests check the bills below against it, and the
 * cut-over SQL (supabase/migrations/20261206_wagmi_updated_pricing.sql) is
 * checked against it by wagmi-migration.test.ts -- change both together.
 *
 * Happy hours (Mon-Fri, 10 AM to 3 PM) come from the venue's settings, not
 * from here; these are only the prices.
 */

/** WAGMI's PS5-VR station: Sim + VR keeps it busy too. */
export const WAGMI_VR_STATION_ID = "a92416de-7ea0-49f7-8a17-2345b02c5a84";

/** 30 min = half the hour, for the happy-hour PC/PS5 rows that only list an hourly price. */
function hourly(prices: Record<string, number>): PlayerTable {
  return Object.fromEntries(
    Object.entries(prices).map(([players, hour]) => [players, { "30": hour / 2, "60": hour }]),
  );
}

export interface WagmiCard {
  label: string;
  /** Device type names it shows on. */
  deviceTypes: string[];
  description: string;
  /** Most players the start screen allows. */
  maxPlayers: number;
  pricing: CardPricing;
}

export const WAGMI_CARDS: WagmiCard[] = [
  {
    label: "PC",
    deviceTypes: ["PC"],
    description: "₹80/hr, ₹50/30 min. Happy hours ₹50/hr.",
    maxPlayers: 1,
    pricing: { v: 1, regular: { "1": { "30": 50, "60": 80 } }, happy: hourly({ "1": 50 }) },
  },
  {
    label: "PS5",
    deviceTypes: ["PS5"],
    description: "1-4 players. Happy hours Mon-Fri 10 AM-3 PM.",
    maxPlayers: 4,
    pricing: {
      v: 1,
      regular: {
        "1": { "30": 80, "60": 150 },
        "2": { "30": 150, "60": 250 },
        "3": { "30": 200, "60": 300 },
        "4": { "30": 220, "60": 350 },
      },
      happy: hourly({ "1": 100, "2": 150, "3": 200, "4": 250 }),
    },
  },
  {
    label: "GTA Special",
    deviceTypes: ["PS5"],
    description: "1 player per station. Sold by the hour; 30-min extension ₹150.",
    maxPlayers: 1,
    pricing: { v: 1, regular: { "1": { "30": 150, "60": 250 } }, minMinutes: 60 },
  },
  {
    label: "PS5 Night (12-6 AM)",
    deviceTypes: ["PS5"],
    description: "₹1000 flat, midnight to 6 AM, any number of players.",
    maxPlayers: 4,
    pricing: { v: 1, flat: 1000 },
  },
  {
    label: "VR",
    deviceTypes: ["PS5 VR"],
    description: "15 / 30 / 45 min.",
    maxPlayers: 1,
    pricing: {
      v: 1,
      regular: { "1": { "15": 150, "30": 250, "45": 350 } },
      happy: { "1": { "15": 50, "30": 100, "45": 150 } },
    },
  },
  {
    label: "Sim racing",
    deviceTypes: ["PS5 Racing"],
    description: "15 / 30 / 45 min.",
    maxPlayers: 1,
    pricing: {
      v: 1,
      regular: { "1": { "15": 100, "30": 150, "45": 250 } },
      happy: { "1": { "30": 100 } },
    },
  },
  {
    label: "Sim + VR",
    deviceTypes: ["PS5 Racing"],
    description: "Racing rig with the VR headset. Keeps PS5-VR busy too.",
    maxPlayers: 1,
    pricing: {
      v: 1,
      regular: { "1": { "15": 200, "30": 350 } },
      happy: { "1": { "30": 150 } },
      alsoOccupies: WAGMI_VR_STATION_ID,
    },
  },
  {
    label: "PS5 on projector",
    deviceTypes: ["PS5 Projector"],
    description:
      "₹300/hr for up to 2 players, +₹100 per extra player. At least 1 hr, then 30-min extensions.",
    maxPlayers: 6,
    pricing: {
      v: 1,
      // At least an hour (owner, 2026-12-06), like GTA Special.
      minMinutes: 60,
      regular: {
        "2": { "30": 150, "60": 300 },
        "3": { "30": 200, "60": 400 },
        "4": { "30": 250, "60": 500 },
        "5": { "30": 300, "60": 600 },
        "6": { "30": 350, "60": 700 },
      },
      happy: hourly({ "2": 200, "3": 250, "4": 300, "5": 350, "6": 400 }),
    },
  },
];
