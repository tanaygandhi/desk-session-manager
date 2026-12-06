import { type RateCard } from "@/features/settings/settings-tabs";
import { blockMinutesFor, rateCardFor } from "@/lib/billing";

/**
 * How a session is charged (2026-10-11). A station's own mode says what the
 * venue sells there; the session picks its charge when it starts:
 * - a time station runs on a rate card -- per hour, per 30 min, or a fixed
 *   per-session price with no clock;
 * - a service station runs on services, or on a rate card too (a salon chair
 *   by the hour), and can still add services either way.
 * The server bills the same way: rate card (if any) + services + F&B.
 */

/** The start-form choice that means "no rate card, bill the services added". */
export const SERVICES_CHOICE = "Services";

export type BillingMode = "time" | "service" | "custom";

/** What the session row is started as, from the station's mode and the start-form choice. */
export function sessionBillingMode(stationMode: BillingMode, choice: string): BillingMode {
  if (stationMode !== "service") return stationMode;
  return choice === SERVICES_CHOICE ? "service" : "time";
}

/** Rate-card unit as staff read it. The stored values stay "per hour" / "per 30 min" / "fixed". */
export const UNIT_LABELS: Record<string, string> = {
  "per hour": "per hour",
  "per 30 min": "per 30 min",
  fixed: "per session (no timer)",
};

export function unitLabel(unit: string | null | undefined): string {
  if (!unit) return "";
  return UNIT_LABELS[unit] ?? unit;
}

/** True when the session's card charges once, however long it runs. */
export function isPerSession(
  label: string | undefined,
  rateCards: RateCard[] = [],
  deviceType?: string,
): boolean {
  if (!label || label === SERVICES_CHOICE) return false;
  return blockMinutesFor(label, rateCardFor(label, rateCards, deviceType)?.unit) == null;
}

/** "₹150/hr", "₹150/30 min", "₹1,000 / session". */
export function priceSuffix(block: number | null): string {
  if (block == null) return " / session";
  return block === 60 ? "/hr" : `/${block} min`;
}
