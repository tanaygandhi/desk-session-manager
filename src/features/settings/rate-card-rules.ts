import { type RateCard } from "@/features/settings/settings-tabs";

/**
 * Rate-card rules shared by the editor, Start Session and Transfer
 * (QA H5, H6, M9, M17; 2026-10-03).
 */

const isWholeHour = (n: unknown, min: number, max: number): n is number =>
  typeof n === "number" && Number.isInteger(n) && n >= min && n <= max;

/** More than two decimals can't be charged: 0.001 used to save and display as 0. */
const hasPaiseOnly = (n: number) => Math.abs(Math.round(n * 100) - n * 100) < 1e-6;

/** Why a card can't be saved as it is, or null when it can. */
export function rateCardError(card: RateCard): string | null {
  if (!card.label.trim()) return "Service name is required";
  if (!(card.pricePerUnit > 0)) return "Price must be greater than 0";
  if (!hasPaiseOnly(card.pricePerUnit)) return "Price can have at most 2 decimal places";
  if (card.multiplayerEnabled) {
    const extra = card.extraPlayerPrice ?? 0;
    if (!(extra > 0)) return "Extra guest price must be greater than 0";
    if (!hasPaiseOnly(extra)) return "Extra guest price can have at most 2 decimal places";
  }
  if (card.isHappyHour) {
    // The window is [start, end) in whole hours, India time: 20 to 24 runs
    // until midnight. It used to save any number, e.g. 20:00 to 99:00.
    if (!isWholeHour(card.happyHourStart, 0, 23)) {
      return "Happy Hour start must be a whole hour from 0 to 23";
    }
    if (!isWholeHour(card.happyHourEnd, 1, 24)) {
      return "Happy Hour end must be a whole hour from 1 to 24 (24 = midnight)";
    }
    if (card.happyHourEnd <= card.happyHourStart) {
      return "Happy Hour must end after it starts, on the same day";
    }
  }
  return null;
}

/** The station's own type name (e.g. "Xbox"), or its broad type when there isn't one. */
interface TypedStation {
  type: string;
  deviceTypeName?: string;
}

/**
 * Whether a card can bill this station. No types ticked = every station type
 * (older cards, like the starter Happy Hour, have none). Cards store the
 * venue's own type names, so match on those: comparing against the broad
 * PS5 / PC / Racing Rig bucket put a "PC" card on an Xbox and hid an "Xbox"
 * card from it.
 */
export function cardAppliesTo(card: Pick<RateCard, "applicableTo">, station: TypedStation) {
  const types = card.applicableTo ?? [];
  if (types.length === 0) return true;
  const own = (station.deviceTypeName ?? station.type).trim().toLowerCase();
  return types.some((t) => t.trim().toLowerCase() === own);
}
