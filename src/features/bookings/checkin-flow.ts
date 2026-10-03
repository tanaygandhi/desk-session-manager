import { useEffect, useState } from "react";

import { fetchStationOptions } from "./api";

/**
 * Check-in hands over to Start Session (QA round 3, item 6). A check-in used
 * to change the booking's status and nothing else: the station stayed free
 * and the session that followed had no link to the booking. Now the booking
 * screens announce the check-in, and the dashboard opens Start Session for
 * the booked station with the customer filled in, then links the session.
 */
export interface CheckedIn {
  bookingId: string;
  stationId: string | null;
  name: string;
  phone: string | null;
}

const EVENT = "byob:booking-checked-in";

/** Reads checkin_booking's reply (older servers return no customer fields). */
export function checkedInFrom(
  reply: unknown,
  booking: {
    id: string;
    station_id?: string | null;
    customer_name: string;
    customer_phone?: string | null;
  },
): CheckedIn {
  const r = (reply && typeof reply === "object" ? reply : {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  return {
    bookingId: str(r.booking_id) ?? booking.id,
    stationId: str(r.station_id) ?? booking.station_id ?? null,
    name: str(r.customer_name) ?? booking.customer_name,
    phone: str(r.customer_phone) ?? booking.customer_phone ?? null,
  };
}

export function announceCheckin(c: CheckedIn) {
  window.dispatchEvent(new CustomEvent<CheckedIn>(EVENT, { detail: c }));
}

export function onCheckin(cb: (c: CheckedIn) => void): () => void {
  const listener = (e: Event) => cb((e as CustomEvent<CheckedIn>).detail);
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}

/** Station names by id, so booking lists can say which station is booked. */
export function useStationNames(): Record<string, string> {
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => {
    let live = true;
    fetchStationOptions(null)
      .then((rows) => live && setNames(Object.fromEntries(rows.map((s) => [s.id, s.name]))))
      .catch((err) => console.warn("[Bookings] station names failed:", (err as Error)?.message));
    return () => {
      live = false;
    };
  }, []);
  return names;
}
