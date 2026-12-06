/**
 * Pure billing math for stop-session -- no Deno-specific imports (no
 * Deno.env, no serve), so this file is importable both by the real edge
 * function (index.ts, relative import) and directly by Vitest/Node for
 * testing. Keep it that way: any I/O or Deno API usage belongs in
 * index.ts, not here.
 */

export interface RateCardRow {
  price_per_unit?: number;
  multiplayer_enabled?: boolean;
  max_players?: number;
  extra_player_price?: number | null;
  day_player_pricing?: Record<string, Record<string, number>> | null;
  grace_period_minutes?: number | null;
  /** "per hour" / "per 30 min" / "fixed" -- decides the billing block. */
  unit?: string | null;
  /** Updated Pricing System table (checked with isUpdatedPricing in ./pricing.ts); null on classic cards. */
  pricing?: unknown;
}

/**
 * Blocks to charge for a duration, given a block size and a grace period.
 * The grace period applies after every block boundary, not just the first:
 * e.g. block=60, grace=3 charges 1 block up to 63 min, 2 blocks up to 123 min, etc.
 */
export function blocksWithGrace(
  minutes: number,
  blockMinutes: number,
  graceMinutes: number,
): number {
  return Math.max(1, Math.ceil(Math.max(0, minutes - graceMinutes) / blockMinutes));
}

/**
 * Day-of-week (0 Sun - 6 Sat) for a UTC timestamp, as it would read on a
 * clock in India (fixed UTC+5:30, no DST) -- matches the client's
 * `new Date(startedAt).getDay()` for anyone actually using the app from
 * India, and the `day_of_week` convention already used elsewhere in this
 * schema (happy_hour_days, analytics).
 */
export function istDayOfWeek(iso: string): number {
  const istMs = new Date(iso).getTime() + 5.5 * 60 * 60 * 1000;
  return new Date(istMs).getUTCDay();
}

/**
 * Base price for a rate card on a given day-of-week and player count.
 * Checks the card's day x player-count override grid first; a missing or
 * zero cell falls back to price_per_unit + (players-1) * extra_player_price
 * -- a blank grid cell is deliberately never free. Mirrors resolveCardPrice
 * in the client (src/lib/billing.ts) exactly -- keep both in sync (the
 * cross-check test suite fails if they drift).
 */
export function resolveCardPrice(card: RateCardRow, day: number, playerCount: number): number {
  const maxPlayers = Math.max(1, card.max_players ?? 1);
  const billablePlayers = card.multiplayer_enabled
    ? Math.min(Math.max(1, playerCount), maxPlayers)
    : 1;
  const cell = card.day_player_pricing?.[String(day)]?.[String(billablePlayers)];
  if (typeof cell === "number" && cell > 0) return cell;
  const extra =
    card.multiplayer_enabled && card.extra_player_price
      ? (billablePlayers - 1) * card.extra_player_price
      : 0;
  return (card.price_per_unit ?? 0) + extra;
}

/**
 * Billing block size in minutes for a rate card, or null for a flat charge.
 * The card's unit decides ("per 30 min" -> 30, "per hour" -> 60, "fixed" /
 * "slot" / "session" -> flat); the label is only a fallback for a session
 * whose card was deleted. Checkout used to read only the label ("Rig ..." =
 * flat, contains "30" = 30-min blocks), so WAGMI's "sim racing" at ₹150 per
 * 30 min was billed per hour -- Incident #8. Identical in
 * src/lib/billing.ts and supabase/functions/stop-session/billing.ts; the
 * cross-check suite keeps them the same.
 */
export function blockMinutesFor(label: string, unit?: string | null): number | null {
  if (label.startsWith("Rig ")) return null;
  const u = (unit ?? "").toLowerCase();
  if (u.includes("fixed") || u.includes("slot") || u.includes("session")) return null;
  const m = u.match(/(\d+)\s*min/);
  if (m) return Number(m[1]);
  if (u.includes("hour")) return 60;
  if (/\b30\b/.test(label)) return 30;
  return 60;
}
