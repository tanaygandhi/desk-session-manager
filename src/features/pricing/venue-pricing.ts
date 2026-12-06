import { isUpdatedPricing } from "./engine";

/**
 * Venue-level parts of the Updated Pricing System for the screen: whether
 * happy hours are on right now, and which stations another station's
 * session is holding (Sim + VR keeps the VR station busy).
 *
 * The database decides happy hours for billing (venue_happy_hour_now, when a
 * session starts); this copy only drives the board's chip and switch.
 */

export interface VenueHappyHours {
  /** tenants.pricing_system: only 'updated' venues get the chip and switch. */
  pricingSystem: "legacy" | "updated" | null;
  enabled: boolean;
  /** 0 Sun - 6 Sat. */
  days: number[];
  /** "10:00" or "10:00:00". */
  start: string | null;
  end: string | null;
  /** "Holiday today": no happy hours on this date (YYYY-MM-DD, India time). */
  offDate: string | null;
}

const IST_MS = 5.5 * 60 * 60 * 1000;

function istParts(at: Date): { day: number; minutes: number; date: string } {
  const ist = new Date(at.getTime() + IST_MS);
  return {
    day: ist.getUTCDay(),
    minutes: ist.getUTCHours() * 60 + ist.getUTCMinutes(),
    date: ist.toISOString().slice(0, 10),
  };
}

function toMinutes(t: string | null): number | null {
  const m = t?.match(/^(\d{1,2}):(\d{2})/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** "10 AM–3 PM" */
export function happyHoursLabel(h: VenueHappyHours): string {
  const fmt = (t: string | null) => {
    const m = toMinutes(t);
    if (m == null) return "";
    const hh = Math.floor(m / 60) % 24;
    const mm = m % 60;
    const h12 = hh % 12 === 0 ? 12 : hh % 12;
    return `${h12}${mm ? `:${String(mm).padStart(2, "0")}` : ""} ${hh < 12 ? "AM" : "PM"}`;
  };
  return `${fmt(h.start)}–${fmt(h.end)}`;
}

export type HappyHourState =
  /** Not an Updated Pricing venue, happy hours off, or not a happy-hours day. */
  | "none"
  /** A happy-hours day, before or after the window. */
  | "later"
  | "on"
  /** Staff switched them off for today. */
  | "off-today";

/** What the board shows for happy hours right now. */
export function happyHourState(h: VenueHappyHours | null, at: Date = new Date()): HappyHourState {
  if (!h || h.pricingSystem !== "updated" || !h.enabled) return "none";
  const start = toMinutes(h.start);
  const end = toMinutes(h.end);
  if (start == null || end == null) return "none";
  const now = istParts(at);
  if (!h.days.includes(now.day)) return "none";
  if (h.offDate === now.date) return "off-today";
  return now.minutes >= start && now.minutes < end ? "on" : "later";
}

interface HoldingStation {
  id: string;
  name: string;
  startedAt?: number;
  rateCardId?: string;
}

interface CardLike {
  id: string;
  label: string;
  pricing?: unknown;
}

/**
 * Stations held by another station's running session, e.g. PS5-VR while
 * "Sim + VR" runs on PS5- RACING: station id -> "Sim + VR on PS5- RACING".
 */
export function heldStations(
  stations: HoldingStation[],
  rateCards: CardLike[],
): Map<string, string> {
  const held = new Map<string, string>();
  for (const s of stations) {
    if (!s.startedAt || !s.rateCardId) continue;
    const card = rateCards.find((c) => c.id === s.rateCardId);
    if (!card || !isUpdatedPricing(card.pricing) || !card.pricing.alsoOccupies) continue;
    held.set(card.pricing.alsoOccupies, `${card.label} on ${s.name}`);
  }
  return held;
}

/** The happy-hours fields of a tenants row. */
export function venueHappyHoursFromTenant(t: Record<string, unknown>): VenueHappyHours {
  const system = t.pricing_system;
  return {
    pricingSystem: system === "updated" || system === "legacy" ? system : null,
    enabled: t.happy_hour_enabled === true,
    days: Array.isArray(t.happy_hour_days) ? (t.happy_hour_days as unknown[]).map(Number) : [],
    start: typeof t.happy_hour_start === "string" ? t.happy_hour_start : null,
    end: typeof t.happy_hour_end === "string" ? t.happy_hour_end : null,
    offDate: typeof t.happy_hour_off_date === "string" ? t.happy_hour_off_date : null,
  };
}
