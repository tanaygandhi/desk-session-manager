/**
 * Updated Pricing System (2026-12-06): block-price tables per player count,
 * with a separate happy-hours table. A rate card that has a `pricing` object
 * bills through this file; cards without one keep the classic
 * price-per-unit math in src/lib/billing.ts.
 *
 * This file is copied byte-for-byte to supabase/functions/stop-session/pricing.ts
 * (the charge of record). engine.copy.test.ts fails if the two differ, so
 * edit this one and copy it over. No imports, no I/O: it must run in the
 * browser, in Vitest and in Deno unchanged.
 *
 * How a session is charged:
 * - Time played, minus paused time, minus the grace minutes, is covered by
 *   the cheapest mix of the card's blocks. 1 hr 30 min of 1-player PS5 is
 *   1 hr (₹150) + 30 min (₹80) = ₹230; 40 min is one 1-hr block (₹150),
 *   which is cheaper than two 30-min blocks (₹160).
 * - Grace: up to `grace` minutes past what has been paid for is free; after
 *   that the next block is charged.
 * - `minMinutes`: the least that can be charged (GTA Special is sold by the
 *   hour, with 30-min extensions after that).
 * - Happy hours: decided once, when the session starts (the database sets
 *   sessions.happy_hour). The whole session then uses the `happy` table.
 * - `flat`: one price however long the session runs (PS5 Night).
 */

/** Block minutes -> price, e.g. { "30": 80, "60": 150 }. */
export type BlockPrices = Record<string, number>;

/** Player count -> block prices. "1" is required; missing counts use the next one up, else the highest. */
export type PlayerTable = Record<string, BlockPrices>;

export interface CardPricing {
  /** Format version, for later changes. */
  v: 1;
  regular?: PlayerTable;
  /** Used instead of `regular` when the session started in happy hours. Missing = no happy-hour price. */
  happy?: PlayerTable | null;
  /** The least time charged, in minutes (e.g. 60 for an hour-only game). */
  minMinutes?: number | null;
  /** One price for the whole session, however long. Wins over the tables. */
  flat?: number | null;
  /** Another station this card also occupies while it runs (Sim + VR uses the VR station). */
  alsoOccupies?: string | null;
}

export interface ChargeInput {
  pricing: CardPricing;
  /** Billable minutes: elapsed minus paused time. */
  minutes: number;
  players: number;
  happyHour: boolean;
  graceMinutes: number;
}

export interface Charge {
  /** What the time costs, in rupees. */
  amount: number;
  /** Minutes this amount pays for (the grace comes on top). Infinity for a flat price. */
  coveredMinutes: number;
  /** The blocks charged, largest first, e.g. [60, 30]. Empty for a flat price. */
  blocks: number[];
  /** Whether the happy-hours table was used. */
  happyHour: boolean;
}

/** Card has an Updated Pricing System table (anything else bills the classic way). */
export function isUpdatedPricing(p: unknown): p is CardPricing {
  if (!p || typeof p !== "object") return false;
  const c = p as CardPricing;
  return (
    c.v === 1 &&
    ((typeof c.flat === "number" && c.flat > 0) || tableIsUsable(c.regular ?? undefined))
  );
}

function tableIsUsable(t: PlayerTable | undefined | null): t is PlayerTable {
  return !!t && Object.values(t).some((b) => blockList(b).length > 0);
}

function blockList(b: BlockPrices | undefined): { minutes: number; price: number }[] {
  if (!b) return [];
  return Object.entries(b)
    .map(([m, price]) => ({ minutes: Number(m), price: Number(price) }))
    .filter((x) => Number.isInteger(x.minutes) && x.minutes > 0 && x.price > 0)
    .sort((a, b2) => a.minutes - b2.minutes);
}

/** Block prices for this many players: the exact count, else the next count up, else the highest. */
export function blocksForPlayers(table: PlayerTable, players: number): BlockPrices {
  const counts = Object.keys(table)
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0 && blockList(table[String(n)]).length > 0)
    .sort((a, b) => a - b);
  if (counts.length === 0) return {};
  const want = Math.max(1, Math.floor(players) || 1);
  const pick = counts.find((n) => n >= want) ?? counts[counts.length - 1];
  return table[String(pick)];
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

/**
 * Cheapest way to cover at least `need` minutes with these blocks.
 * Among equal prices, the one covering the most minutes wins (the customer
 * gets the longer time for the same money).
 */
export function cheapestCover(
  prices: BlockPrices,
  need: number,
): { amount: number; coveredMinutes: number; blocks: number[] } {
  const list = blockList(prices);
  if (list.length === 0) return { amount: 0, coveredMinutes: 0, blocks: [] };
  const step = list.reduce((g, b) => gcd(g, b.minutes), list[0].minutes);
  const largest = list[list.length - 1].minutes;
  // Steps of `step` minutes: needSteps to cover, plus one largest block of
  // headroom so "more time for the same price" can be found.
  const needSteps = Math.max(1, Math.ceil(Math.max(0, need) / step));
  const maxSteps = needSteps + largest / step;
  // best[k] = cheapest cost covering exactly k steps.
  const best: number[] = new Array(maxSteps + 1).fill(Infinity);
  const last: number[] = new Array(maxSteps + 1).fill(-1);
  best[0] = 0;
  for (let k = 1; k <= maxSteps; k++) {
    for (const b of list) {
      const s = b.minutes / step;
      if (s > k || best[k - s] === Infinity) continue;
      const cost = best[k - s] + b.price;
      if (cost < best[k] - 1e-9) {
        best[k] = cost;
        last[k] = b.minutes;
      }
    }
  }
  // Cheapest; on a tie, the later (longer) one.
  let pick = -1;
  for (let k = needSteps; k <= maxSteps; k++) {
    if (best[k] === Infinity) continue;
    if (pick === -1 || best[k] <= best[pick] + 1e-9) pick = k;
  }
  const blocks: number[] = [];
  for (let k = pick; k > 0;) {
    blocks.push(last[k]);
    k -= last[k] / step;
  }
  blocks.sort((a, b) => b - a);
  return { amount: Math.round(best[pick] * 100) / 100, coveredMinutes: pick * step, blocks };
}

/** The table a session uses: happy hours when it started in them and the card has one. */
function tableFor(p: CardPricing, happyHour: boolean): { table: PlayerTable; happy: boolean } {
  if (happyHour && tableIsUsable(p.happy ?? undefined)) return { table: p.happy!, happy: true };
  return { table: p.regular ?? {}, happy: false };
}

/** What the time on a session costs under the Updated Pricing System. */
export function chargeFor(i: ChargeInput): Charge {
  const p = i.pricing;
  if (typeof p.flat === "number" && p.flat > 0) {
    return { amount: p.flat, coveredMinutes: Infinity, blocks: [], happyHour: false };
  }
  const { table, happy } = tableFor(p, i.happyHour);
  const prices = blocksForPlayers(table, i.players);
  const grace = Math.max(0, Math.min(30, Number(i.graceMinutes) || 0));
  const min = Math.max(0, Number(p.minMinutes) || 0);
  const need = Math.max(min, Math.max(0, i.minutes) - grace);
  const cover = cheapestCover(prices, need);
  return { ...cover, happyHour: happy };
}

/**
 * When the charge next goes up, in billable minutes from the start, and by
 * how much. Null for a flat price.
 */
export function nextIncrease(
  i: ChargeInput,
): { atMinutes: number; amount: number; graceMinutes: number } | null {
  const now = chargeFor(i);
  if (!Number.isFinite(now.coveredMinutes)) return null;
  const grace = Math.max(0, Math.min(30, Number(i.graceMinutes) || 0));
  const atMinutes = now.coveredMinutes + grace;
  // Just past that point (one minute in) is where the next charge lands.
  const after = chargeFor({ ...i, minutes: atMinutes + 1 });
  return { atMinutes, amount: Math.max(0, after.amount - now.amount), graceMinutes: grace };
}

/** The one-line price a start screen shows, e.g. "₹150/hr · ₹80/30 min" for 1 player. */
export function priceSummary(
  p: CardPricing,
  happyHour: boolean,
  players = 1,
  currency = "₹",
): string {
  if (typeof p.flat === "number" && p.flat > 0) return `${currency}${p.flat} / session`;
  const { table } = tableFor(p, happyHour);
  const list = blockList(blocksForPlayers(table, players)).sort((a, b) => b.minutes - a.minutes);
  const min = Math.max(0, Number(p.minMinutes) || 0);
  const parts = list.map(
    (b) => `${currency}${b.price}/${b.minutes === 60 ? "hr" : `${b.minutes} min`}`,
  );
  if (min > 0) parts.push(`min ${min % 60 === 0 ? `${min / 60} hr` : `${min} min`}`);
  return parts.join(" · ");
}
