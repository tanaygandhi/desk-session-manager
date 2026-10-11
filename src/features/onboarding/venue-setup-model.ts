/**
 * Onboarding "Set up" step (2026-10-11, Impeccable onboard): the rules behind
 * one screen that creates the venue's stations, confirms its starter prices
 * and sets GST, so a new owner lands on a board with their stations on it.
 */

/** A station the business type usually has, e.g. { name: "PS5-1", type: "PS5" }. */
export interface StarterStation {
  name: string;
  type: string;
}

/** How many of each station type to create, starting from the business type's usual set. */
export function starterCounts(
  starters: StarterStation[],
  typeNames: string[],
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const t of typeNames) counts[t] = starters.filter((s) => s.type === t).length;
  return counts;
}

/**
 * Names for `count` new stations of a type, following the business type's own
 * pattern ("PS5-1", "RIG-1", "Chair 1", "Room 1"); a type with no pattern is
 * "<Type> 1". Names already taken are skipped.
 */
export function stationNames(
  type: string,
  count: number,
  starters: StarterStation[],
  taken: string[] = [],
): string[] {
  const sample = starters.find((s) => s.type === type)?.name;
  const m = sample?.match(/^(.*?)([-\s])\d+$/);
  const prefix = m ? m[1] : type;
  const sep = m ? m[2] : " ";
  const used = new Set(taken.map((n) => n.toLowerCase()));
  const out: string[] = [];
  for (let i = 1; out.length < count && i < 1000; i++) {
    const name = `${prefix}${sep}${i}`;
    if (!used.has(name.toLowerCase())) out.push(name);
  }
  return out;
}

export const totalStations = (counts: Record<string, number>): number =>
  Object.values(counts).reduce((a, b) => a + b, 0);

/**
 * The most stations one more of `type` can make, given the plan's limit (null =
 * no limit). Steppers stop there instead of the server refusing on save.
 */
export function canAddMore(counts: Record<string, number>, max: number | null): boolean {
  return max == null || totalStations(counts) < max;
}

/** An editable starter price: a rate card or a service. */
export interface PriceItem {
  kind: "rate" | "service";
  id: string;
  label: string;
  /** "/hr", "/30 min", " / session" for rates; empty for services. */
  suffix: string;
  price: number;
}

/** At most this many prices on the set-up screen; the rest wait in Settings. */
export const MAX_PRICES = 4;

/** Valid price: a whole or decimal number above zero, at most 2 decimals. */
export function priceError(raw: string): string | null {
  const v = raw.trim();
  if (!v) return "Enter a price";
  if (!/^\d+(\.\d{1,2})?$/.test(v)) return "Numbers only, e.g. 150";
  if (Number(v) <= 0) return "Must be more than 0";
  return null;
}

/**
 * GSTIN: 2-digit state code, PAN (5 letters, 4 digits, 1 letter), entity
 * number, "Z", check character. Optional: empty is fine.
 */
export function gstinError(raw: string): string | null {
  const v = raw.trim().toUpperCase();
  if (!v) return null;
  if (v.length !== 15) return "A GSTIN has 15 characters";
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v))
    return "That doesn't look like a GSTIN, e.g. 29ABCDE1234F1Z5";
  return null;
}

/** Tax rate as typed: 0-28 (India's GST slabs top out at 28%). */
export function taxRateError(raw: string): string | null {
  const v = raw.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(v)) return "Enter a rate, e.g. 18";
  if (Number(v) > 28) return "GST is at most 28%";
  return null;
}
