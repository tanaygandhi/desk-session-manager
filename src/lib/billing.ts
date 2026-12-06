/**
 * Pure billing math shared by the live client display and (conceptually)
 * mirrored in supabase/functions/stop-session/billing.ts, the actual
 * charge-of-record. The two can't literally share one file (different
 * runtimes/module resolution -- Vite/browser here, Deno relative imports
 * there), so this is the client's copy; the cross-check test suite
 * (billing.cross-check.test.ts) is what actually keeps them in agreement
 * instead of a comment promising it.
 *
 * Everything here is a pure function: given the same inputs, always the
 * same output, no I/O, no React, no Supabase calls. That's what makes it
 * unit-testable without a live database or browser.
 */
import type { RateCard } from "@/features/settings/settings-tabs";

/** Surcharge for players beyond the first, capped at the card's max players. */
export function extraPlayerSurcharge(card: RateCard | null, playerCount: number): number {
  if (!card?.multiplayerEnabled || !card.extraPlayerPrice) return 0;
  const maxPlayers = Math.max(1, card.maxPlayers ?? 1);
  const billablePlayers = Math.min(Math.max(1, playerCount), maxPlayers);
  return (billablePlayers - 1) * card.extraPlayerPrice;
}

/**
 * Base price for a rate card on a given day-of-week (0 Sun - 6 Sat) and
 * player count. Checks the card's day x player-count override grid first;
 * a missing or zero cell falls back to the classic price + per-extra-player
 * formula -- a blank grid cell is deliberately never free.
 */
export function resolveCardPrice(card: RateCard, day: number, playerCount: number): number {
  const maxPlayers = Math.max(1, card.maxPlayers ?? 1);
  const billablePlayers = card.multiplayerEnabled
    ? Math.min(Math.max(1, playerCount), maxPlayers)
    : 1;
  const cell = card.dayPlayerPricing?.[String(day)]?.[String(billablePlayers)];
  if (typeof cell === "number" && cell > 0) return cell;
  return card.pricePerUnit + extraPlayerSurcharge(card, playerCount);
}

/** Clamp helper so grace never goes negative / silly-large. */
export function normalizeGrace(graceMinutes?: number): number {
  const g = Number(graceMinutes);
  if (!Number.isFinite(g) || g <= 0) return 0;
  return Math.min(30, g);
}

/**
 * Blocks to charge for a duration, given a block size and a grace period.
 * The grace period applies after every block boundary, not just the first:
 * e.g. block=60, grace=3 charges 1 block up to 63 min, 2 blocks up to 123 min, etc.
 * Identical formula to supabase/functions/stop-session/billing.ts's
 * blocksWithGrace -- that's the thing the cross-check suite verifies stays true.
 */
export function blocksWithGrace(
  minutes: number,
  blockMinutes: number,
  graceMinutes: number,
): number {
  return Math.max(1, Math.ceil(Math.max(0, minutes - graceMinutes) / blockMinutes));
}

/**
 * Find the tenant rate card for a billing label (case-insensitive). Labels are
 * NOT unique -- a tenant can have a PS5 "Regular 60" and a PC "Regular 60" --
 * so when several cards share the label, the one whose applicableTo includes
 * this station's device type wins. Matching by label alone used to hand every
 * PC the PS5 card (with its multi-player grid), because it sorts first.
 */
export function rateCardFor(
  label: string | undefined,
  rateCards: RateCard[] = [],
  deviceType?: string,
): RateCard | null {
  if (!label) return null;
  const wanted = label.trim().toLowerCase();
  const matches = rateCards.filter((c) => c.label.trim().toLowerCase() === wanted);
  if (matches.length <= 1 || !deviceType) return matches[0] ?? null;
  return (
    matches.find((c) => c.applicableTo?.includes(deviceType)) ??
    matches.find((c) => !c.applicableTo || c.applicableTo.length === 0) ??
    matches[0]
  );
}

/**
 * Most people a session can have on this card: max_players when multi-player
 * is on, otherwise 1 (billing itself treats a multi-player-off card as a
 * single player, so extra people would ride free). No card at all (service
 * billing, unknown label) means no cap.
 */
export function maxPlayersForCard(card: RateCard | null | undefined): number {
  if (!card) return Number.POSITIVE_INFINITY;
  return card.multiplayerEnabled ? Math.max(1, Math.floor(card.maxPlayers ?? 1)) : 1;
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
