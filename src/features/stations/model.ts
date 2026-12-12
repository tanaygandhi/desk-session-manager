import { Gamepad2, Monitor, Car } from "lucide-react";
import { type RateCard } from "@/features/settings/settings-tabs";
import {
  blockMinutesFor,
  resolveCardPrice,
  normalizeGrace,
  blocksWithGrace,
  rateCardFor,
} from "@/lib/billing";
import { istDayOfWeek, istHour } from "@/lib/time";
import { FNB_MENU } from "@/features/fnb/menu-store";
import {
  chargeFor,
  isUpdatedPricing,
  nextIncrease as nextPricingIncrease,
} from "@/features/pricing/engine";

export interface SessionLogEntry {
  id: string;
  /** Supabase session uuid, when the session was persisted. */
  sessionId?: string;
  stationName: string;
  deviceType: string;
  customer: string;
  phone?: string;
  billing: string;
  startedAt: number;
  endedAt: number;
  durationMinutes: number;
  sessionCharge: number;
  fnbCharge: number;
  total: number;
  paymentMethod: string;
}

export function formatDurationMins(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m.toString().padStart(2, "0")}m` : `${m}m`;
}

/* ── Invoices ─────────────────────────────────────────────────────────── */

export type RigSlotKey = "30" | "60" | "90" | "120";

export const RIG_SLOTS: { key: RigSlotKey; label: string }[] = [
  { key: "30", label: "30 min" },
  { key: "60", label: "1 hr" },
  { key: "90", label: "1.5 hr" },
  { key: "120", label: "2 hr" },
];

/**
 * Whether a rate card's own happy-hour window is active right now. Reads
 * the card's real isHappyHour/happyHourDays/happyHourStart/happyHourEnd
 * fields -- these were previously stored but never consulted; the "Active"
 * badge used to come from regex-matching the word "happy" in the card's
 * label against one hardcoded Mon-Fri 10-13 window for every tenant.
 */
export function isCardHappyHourActive(card: RateCard, d: Date = new Date()): boolean {
  if (!card.isHappyHour) return false;
  const day = istDayOfWeek(d); // 0 Sun - 6 Sat, IST
  const hour = istHour(d);
  const days = card.happyHourDays ?? [];
  if (days.length > 0 && !days.includes(day)) return false;
  const start = card.happyHourStart ?? 0;
  const end = card.happyHourEnd ?? 24;
  return hour >= start && hour < end;
}

export type DeviceType = "PS5" | "PC" | "Racing Rig";

export type Status = "Available" | "Occupied";

/* ---------- Membership, loyalty & customers (additive) ---------- */

export interface FnbItem {
  name: string;
  qty: number;
  price: number; // total price for the line
  /** fnb_items.id, so the line can be removed even if the item left the menu. */
  itemId?: string;
}

export interface Station {
  id: string;
  name: string;
  type: DeviceType;
  /** Raw device type name from the database (used for filter pills). */
  deviceTypeName?: string;
  /** How the current session bills (the station's own mode when free): time vs. itemized services. */
  billingMode?: "time" | "service" | "custom";
  /** The station sells services (its own mode is "service"), even while a session runs on a rate card. */
  servicesOn?: boolean;
  status: Status;
  customer?: string;
  phone?: string;
  startedAt?: number; // ms timestamp
  billing?: string;
  fnb?: FnbItem[];
  isPaused?: boolean;
  pausedAt?: Date | null;
  totalPausedSeconds?: number;
  /** Per-unit price snapshotted onto the session row when it started. */
  ratePrice?: number;
  /** The session's rate card (Updated Pricing System: decides held stations). */
  rateCardId?: string;
  /** The session started in happy hours (set by the database; Updated Pricing System). */
  happyHour?: boolean;
  /** TV timer: booked minutes (null/absent = open). Display only, never billed. */
  bookedMinutes?: number | null;
}

export function menuStock(name: string): number {
  return FNB_MENU.find((m) => m.name === name)?.stock ?? Infinity;
}

/** Units of each menu item already committed across all sessions. */
export function usedStock(stations: Station[]): Record<string, number> {
  const used: Record<string, number> = {};
  for (const s of stations) {
    for (const i of s.fnb ?? []) used[i.name] = (used[i.name] ?? 0) + i.qty;
  }
  return used;
}

export function unitPrice(item: FnbItem): number {
  const menu = FNB_MENU.find((m) => m.name === item.name);
  if (menu) return menu.unit;
  return item.qty > 0 ? Math.round(item.price / item.qty) : 0;
}

export const RIG_SLOT_LABEL: Record<string, string> = {
  "Rig 30 min": "30 min slot",
  "Rig 1 hr": "1 hr slot",
  "Rig 1.5 hr": "1.5 hr slot",
  "Rig 2 hr": "2 hr slot",
};

/**
 * Per-unit price for a billing label. The tenant's *live* rate card wins so that
 * edits made in Settings while a session is running immediately flow into live
 * totals and receipts; the session's snapshotted `rate_price` is only a fallback
 * for labels that no longer exist as a rate card. Never a hardcoded constant.
 *
 * extraPlayerSurcharge/resolveCardPrice themselves live in @/lib/billing now
 * (pure math, unit-tested there against a shared fixture table with the
 * edge function's copy) -- this file only does the RateCard[] lookup.
 */
function resolvePriceInfo(
  label: string | undefined,
  ratePrice: number | undefined,
  rateCards: RateCard[] = [],
  playerCount = 1,
  day: number = istDayOfWeek(new Date()),
  deviceType?: string,
): { price: number | null; source: "live" | "snapshot" | "none" } {
  const card = rateCardFor(label, rateCards, deviceType);
  if (card && Number.isFinite(card.pricePerUnit) && card.pricePerUnit > 0) {
    return { price: resolveCardPrice(card, day, playerCount), source: "live" };
  }
  if (typeof ratePrice === "number" && Number.isFinite(ratePrice) && ratePrice > 0) {
    return { price: ratePrice, source: "snapshot" };
  }
  return { price: null, source: "none" };
}

export function resolveUnitPrice(
  label: string | undefined,
  ratePrice: number | undefined,
  rateCards: RateCard[] = [],
  playerCount = 1,
  day: number = istDayOfWeek(new Date()),
  deviceType?: string,
): number | null {
  return resolvePriceInfo(label, ratePrice, rateCards, playerCount, day, deviceType).price;
}

/** True when the session row has no usable `rate_price` and pricing is derived live. */
export function isRateRecalculated(station: Station, rateCards: RateCard[] = []): boolean {
  if (!station.billing) return false;
  const hasSnapshot =
    typeof station.ratePrice === "number" &&
    Number.isFinite(station.ratePrice) &&
    station.ratePrice > 0;
  return (
    !hasSnapshot &&
    resolvePriceInfo(station.billing, undefined, rateCards, 1, undefined, station.type).price !=
      null
  );
}

export function calcCharge(
  billing: string | undefined,
  startedAt: number | undefined,
  now: number,
  opts: {
    ratePrice?: number;
    rateCards?: RateCard[];
    graceMinutes?: number;
    playerCount?: number;
    /**
     * The session's real start time, for day-of-week pricing only. Defaults
     * to `startedAt` -- but `startedAt` itself is sometimes a pause-adjusted
     * "effective" start (see stationTimeCharge), which can land on a
     * different calendar day than when the session truly began after a
     * long overnight pause. Pass the real `station.startedAt` here so day
     * pricing reflects the day the customer actually walked in.
     */
    trueStartedAt?: number;
    /** Station device type, to pick the right card when labels are shared. */
    deviceType?: string;
    /** The session started in happy hours (Updated Pricing System cards only). */
    happyHour?: boolean;
  } = {},
): number {
  if (!billing || !startedAt) return 0;
  const cards = opts.rateCards ?? [];
  const pricingCard = rateCardFor(billing, cards, opts.deviceType);
  if (pricingCard && isUpdatedPricing(pricingCard.pricing)) {
    // Same engine and inputs as stop-session, the charge of record.
    return chargeFor({
      pricing: pricingCard.pricing,
      minutes: Math.max(0, (now - startedAt) / 60000),
      players: opts.playerCount ?? 1,
      happyHour: opts.happyHour === true,
      graceMinutes: pricingCard.gracePeriodMinutes ?? opts.graceMinutes ?? 0,
    }).amount;
  }
  // Day-of-week is locked to when the session actually started, not "now"
  // -- a session that runs past midnight bills at the day it began, same
  // as block/grace math already anchors everything to startedAt.
  const day = istDayOfWeek(opts.trueStartedAt ?? startedAt);
  const card = rateCardFor(billing, cards, opts.deviceType);
  const price = resolveUnitPrice(
    billing,
    opts.ratePrice,
    cards,
    opts.playerCount ?? 1,
    day,
    opts.deviceType,
  );
  if (price == null) return 0;
  const block = blockMinutesFor(billing, card?.unit);
  if (block == null) return price; // flat slot price
  const mins = Math.max(0, (now - startedAt) / 60000);
  const grace = normalizeGrace(card?.gracePeriodMinutes ?? opts.graceMinutes);
  // Same blocksWithGrace formula as supabase/functions/stop-session --
  // cross-check-tested in src/lib/billing.cross-check.test.ts.
  const blocks = blocksWithGrace(mins, block, grace);
  return blocks * price;
}

/** Live time charge for a station, using its stored rate price / live rate cards. */
export function stationTimeCharge(
  station: Station,
  now: number,
  rateCards: RateCard[] = [],
  graceMinutes = 0,
  playerCount = 1,
): number {
  const start = station.startedAt ? effectiveStart(station, now) : undefined;
  return calcCharge(station.billing, start, now, {
    ratePrice: station.ratePrice,
    rateCards,
    graceMinutes,
    playerCount,
    trueStartedAt: station.startedAt,
    deviceType: station.type,
    happyHour: station.happyHour,
  });
}

/**
 * When the next billing block starts for an occupied station.
 * Returns null for flat/slot rates or when there is no usable price.
 */
export function nextBlockInfo(
  station: Station,
  now: number,
  rateCards: RateCard[] = [],
  graceMinutes = 0,
  playerCount = 1,
): { block: number; at: number; secondsLeft: number; graceSeconds: number } | null {
  if (!station.billing || !station.startedAt) return null;
  const day = istDayOfWeek(station.startedAt);
  const card = rateCardFor(station.billing, rateCards, station.type);
  if (card && isUpdatedPricing(card.pricing)) {
    const start = effectiveStart(station, now);
    const input = {
      pricing: card.pricing,
      minutes: Math.max(0, (now - start) / 60000),
      players: playerCount,
      happyHour: station.happyHour === true,
      graceMinutes: card.gracePeriodMinutes ?? graceMinutes,
    };
    const next = nextPricingIncrease(input);
    if (!next) return null;
    const covered = chargeFor(input).coveredMinutes;
    const after = chargeFor({ ...input, minutes: next.atMinutes + 1 }).coveredMinutes;
    const at = start + next.atMinutes * 60000;
    return {
      block: Math.max(1, Math.round(after - covered)),
      at,
      secondsLeft: Math.max(0, Math.round((at - now) / 1000)),
      graceSeconds: next.graceMinutes * 60,
    };
  }
  const price = resolveUnitPrice(
    station.billing,
    station.ratePrice,
    rateCards,
    playerCount,
    day,
    station.type,
  );
  if (price == null) return null;
  const block = blockMinutesFor(station.billing, card?.unit);
  if (block == null) return null;
  const start = effectiveStart(station, now);
  const graceMs = normalizeGrace(card?.gracePeriodMinutes ?? graceMinutes) * 60000;
  const elapsedMs = Math.max(0, now - start);
  const blockMs = block * 60000;
  const blocksUsed = Math.max(1, Math.ceil(Math.max(0, elapsedMs - graceMs) / blockMs));
  const at = start + graceMs + blocksUsed * blockMs;
  return {
    block,
    at,
    secondsLeft: Math.max(0, Math.round((at - now) / 1000)),
    graceSeconds: graceMs / 1000,
  };
}

export function formatCountdown(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function fnbTotal(items?: FnbItem[]): number {
  return (items ?? []).reduce((sum, i) => sum + i.price, 0);
}

function minutesAgo(mins: number): number {
  return Date.now() - mins * 60 * 1000;
}

export const BASE_FILTERS = ["All", "Available", "Occupied"] as const;

export function formatElapsed(startedAt: number, now: number): string {
  const diffMs = Math.max(0, now - startedAt);
  const totalMin = Math.floor(diffMs / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  const s = Math.floor((diffMs % 60000) / 1000);
  if (h > 0) return `${h}h ${m.toString().padStart(2, "0")}m ${s.toString().padStart(2, "0")}s`;
  return `${m}m ${s.toString().padStart(2, "0")}s`;
}

/**
 * Start timestamp shifted forward by all paused time, so elapsed/charge
 * calculations ignore pauses. formatElapsed/calcCharge stay untouched.
 */
export function effectiveStart(station: Station, now: number): number {
  if (!station.startedAt) return 0;
  const currentPauseSecs =
    station.isPaused && station.pausedAt ? (now - station.pausedAt.getTime()) / 1000 : 0;
  const pausedSecs = (station.totalPausedSeconds ?? 0) + Math.max(0, currentPauseSecs);
  return Math.min(now, station.startedAt + pausedSecs * 1000);
}

/** F&B tab total for a single session. */
export function sessionFnbTotal(station: Station): number {
  return fnbTotal(station.fnb);
}

export function typeAccent(type: DeviceType) {
  switch (type) {
    case "PS5":
      return {
        icon: Gamepad2,
        dotClass: "bg-station-ps5-accent",
        ringClass: "ring-station-ps5-accent/20",
        tintClass:
          "bg-station-ps5-accent/10 text-station-ps5-accent dark:text-station-ps5-accent/80",
        bgClass: "bg-gradient-to-br from-station-ps5-from to-station-ps5-to",
        borderClass: "border-l-4 border-l-station-ps5-accent",
        label: "PS5",
      };
    case "PC":
      return {
        icon: Monitor,
        dotClass: "bg-station-pc-accent",
        ringClass: "ring-station-pc-accent/20",
        tintClass: "bg-station-pc-accent/10 text-station-pc-accent dark:text-station-pc-accent/80",
        bgClass: "bg-gradient-to-br from-station-pc-from to-station-pc-to",
        borderClass: "border-l-4 border-l-station-pc-accent",
        label: "PC",
      };
    case "Racing Rig":
      return {
        icon: Car,
        dotClass: "bg-station-rig-accent",
        ringClass: "ring-station-rig-accent/20",
        tintClass:
          "bg-station-rig-accent/10 text-station-rig-accent dark:text-station-rig-accent/80",
        bgClass: "bg-gradient-to-br from-station-rig-from to-station-rig-to",
        borderClass: "border-l-4 border-l-station-rig-accent",
        label: "Rig",
      };
  }
}
