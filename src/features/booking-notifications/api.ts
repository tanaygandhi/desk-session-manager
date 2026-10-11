import { cancelBooking, confirmBooking } from "@/features/bookings/api";
import { resolvePublicOrigin } from "@/lib/public-origin";
import { supabase } from "@/lib/supabase";

/** Where customers open the public page: Venus unless the build sets VITE_PUBLIC_APP_ORIGIN. */
export const PUBLIC_BOOKING_ORIGIN = resolvePublicOrigin(import.meta.env.VITE_PUBLIC_APP_ORIGIN);

export interface OnlineBooking {
  id: string;
  ref: string;
  customerName: string;
  phone: string | null;
  partySize: number;
  stationName: string | null;
  date: string; // YYYY-MM-DD (venue-local)
  start: string; // HH:MM:SS
  duration: number;
  status: string;
  createdAt: string;
  seen: boolean;
}

export interface BookingLink {
  enabled: boolean;
  slug: string | null;
  code: string | null;
}

export const bookingUrl = (l: BookingLink): string | null =>
  l.enabled && l.slug && l.code ? `${PUBLIC_BOOKING_ORIGIN}/${l.slug}/book${l.code}` : null;

export async function fetchOnlineBookings(): Promise<OnlineBooking[]> {
  const { data, error } = await supabase.rpc("list_online_bookings");
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    ref: String(r.ref),
    customerName: String(r.customer_name ?? ""),
    phone: (r.customer_phone as string | null) ?? null,
    partySize: Number(r.party_size ?? 1),
    stationName: (r.station_name as string | null) ?? null,
    date: String(r.booking_date),
    start: String(r.start_time),
    duration: Number(r.duration_minutes ?? 0),
    status: String(r.status),
    createdAt: String(r.created_at),
    seen: Boolean(r.seen),
  }));
}

export async function markOnlineBookingsSeen(): Promise<void> {
  const { error } = await supabase.rpc("mark_online_bookings_seen");
  if (error) throw error;
}

export async function fetchBookingLink(): Promise<BookingLink> {
  const { data, error } = await supabase.rpc("get_booking_link");
  if (error) throw error;
  const d = (data ?? {}) as Partial<BookingLink>;
  return { enabled: !!d.enabled, slug: d.slug ?? null, code: d.code ?? null };
}

export async function setBookingEnabled(enabled: boolean): Promise<BookingLink> {
  const { data, error } = await supabase.rpc("manage_booking_link", { p_enable: enabled });
  if (error) throw error;
  const d = (data ?? {}) as Partial<BookingLink>;
  return { enabled: !!d.enabled, slug: d.slug ?? null, code: d.code ?? null };
}

export { cancelBooking as declineBooking, confirmBooking };
