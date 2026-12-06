import { type RateCard } from "@/features/settings/settings-tabs";
import { computeBill } from "@/features/billing/bill-math";
import { longLevel, runningMs, type LongLevel } from "@/features/sessions/long-running";
import {
  type Station,
  fnbTotal,
  nextBlockInfo,
  stationTimeCharge,
} from "@/features/stations/model";
import { formatMoney } from "@/lib/currency";

/**
 * The Stations board (2026-10-03, Impeccable critique "counter speed"): one
 * compact card per live session, most urgent first, with what the customer
 * owes as the biggest number on it. Free stations sit in a strip below.
 */

export interface BillContext {
  rateCards: RateCard[];
  graceMinutes: number;
  /** 0 when the venue doesn't charge tax. */
  taxRate: number;
}

export interface ToCollect {
  /** Time (or nothing, for service billing) + F&B, before tax. */
  preTax: number;
  /** What the bill will ask for before any discount: tax included. */
  total: number;
}

/**
 * The amount the bill screen will open with: the same computeBill the checkout
 * uses, with no discount, points or member plan applied yet. Service-billed
 * stations only count F&B here; their services are added on the bill.
 */
export function toCollect(
  station: Station,
  now: number,
  ctx: BillContext,
  playerCount = 1,
): ToCollect {
  const time =
    station.billingMode === "service"
      ? 0
      : stationTimeCharge(station, now, ctx.rateCards, ctx.graceMinutes, playerCount);
  const bill = computeBill({
    sessionCharge: time,
    fnbCharge: fnbTotal(station.fnb),
    discountMode: "fixed",
    discountInput: 0,
    plan: null,
    redeemRequested: 0,
    pointsBalance: 0,
    pointValue: 0,
    taxRate: ctx.taxRate,
  });
  return { preTax: bill.netAmount, total: bill.finalAmount };
}

export interface NextIncrease {
  /** What the next block adds, tax included. */
  amount: number;
  /** Until it is charged (grace included). */
  secondsLeft: number;
  /** The grace minutes after a block ends, in seconds. */
  graceSeconds: number;
}

/** How much the next time block adds (tax included) and when, or null for flat/slot rates. */
export function nextIncrease(
  station: Station,
  now: number,
  ctx: BillContext,
  playerCount = 1,
): NextIncrease | null {
  if (station.status !== "Occupied" || station.isPaused || station.billingMode === "service") {
    return null;
  }
  const next = nextBlockInfo(station, now, ctx.rateCards, ctx.graceMinutes, playerCount);
  if (!next) return null;
  const after = toCollect(station, next.at + 1000, ctx, playerCount).total;
  const amount = Math.round((after - toCollect(station, now, ctx, playerCount).total) * 100) / 100;
  return amount > 0
    ? { amount, secondsLeft: next.secondsLeft, graceSeconds: next.graceSeconds }
    : null;
}

/** Warn this long before a block ends: the 59th minute of an hour, the 29th of a half hour. */
export const BLOCK_WARN_SECONDS = 60;

/**
 * The block is about to end (2026-10-25, asked for by WAGMI): from a minute
 * before it ends until the grace minutes run out and the next block is
 * charged. Staff check with the customer before another hour starts.
 */
export const blockEnding = (next: NextIncrease | null): boolean =>
  next != null && next.secondsLeft <= next.graceSeconds + BLOCK_WARN_SECONDS;

export type CardState = "free" | "playing" | "paused" | LongLevel;

export function cardState(station: Station, now: number): CardState {
  if (station.status !== "Occupied") return "free";
  const level = longLevel(runningMs(station, now));
  if (level) return level;
  return station.isPaused ? "paused" : "playing";
}

const RANK: Record<CardState, number> = {
  "very-long": 0,
  long: 1,
  // Pausing doesn't move a card: the Resume button stays under the finger.
  playing: 2,
  paused: 2,
  free: 3,
};

/**
 * Live sessions in board order: left running past 12h / 6h first, then the
 * rest by when they started (earliest first). Free stations are left out --
 * they go in the strip, in their configured order.
 */
export function boardOrder(stations: Station[], now: number): Station[] {
  return stations
    .filter((s) => s.status === "Occupied")
    .map((s, i) => ({ s, i, rank: RANK[cardState(s, now)], start: s.startedAt ?? 0 }))
    .sort((a, b) => a.rank - b.rank || a.start - b.start || a.i - b.i)
    .map((r) => r.s);
}

/** The device type a station is filtered and grouped by: the venue's own name for it. */
export const stationTypeName = (s: Station): string => s.deviceTypeName ?? s.type;

export interface FreeGroup {
  type: string;
  stations: Station[];
}

/**
 * Free stations, one group per device type (2026-10-11): staff look for "a
 * PS5", then which one. Groups follow the type filters' order (types not in
 * it go last, in the order met); stations keep their configured order.
 */
export function freeByType(free: Station[], typeOrder: string[] = []): FreeGroup[] {
  const groups = new Map<string, Station[]>();
  for (const s of free) {
    const t = stationTypeName(s);
    groups.set(t, [...(groups.get(t) ?? []), s]);
  }
  const rank = (t: string) => {
    const i = typeOrder.indexOf(t);
    return i === -1 ? typeOrder.length : i;
  };
  return [...groups.entries()]
    .map(([type, stations], i) => ({ type, stations, i }))
    .sort((a, b) => rank(a.type) - rank(b.type) || a.i - b.i)
    .map(({ type, stations }) => ({ type, stations }));
}

/** "₹1,416" / "₹389.40": the app-wide amount format (lib/currency.ts). */
export function formatAmount(cur: string, n: number): string {
  return formatMoney(n, cur);
}

/** "₹1,416" -- for buttons and hints, rounded to the rupee. */
export function formatAmountShort(cur: string, n: number): string {
  return formatMoney(Math.round(n), cur);
}

/** "1h 24m" / "45m" -- the card timer (seconds tick in the session details). */
export function formatRunning(ms: number): string {
  const totalMin = Math.floor(Math.max(0, ms) / 60000);
  const h = Math.floor(totalMin / 60);
  return h > 0 ? `${h}h ${String(totalMin % 60).padStart(2, "0")}m` : `${totalMin}m`;
}

/** "9m" / "45s" -- how long until the next block. */
export function formatSoon(seconds: number): string {
  return seconds >= 60 ? `${Math.ceil(seconds / 60)}m` : `${Math.max(0, seconds)}s`;
}
