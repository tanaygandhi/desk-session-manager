/**
 * Calls the public booking functions. Uses its OWN signed-out client: this page
 * must work with no login, and must never send a staff member's session (e.g. an
 * owner testing the link in the same browser) to the public endpoints.
 */
import { createClient } from "@supabase/supabase-js";

import { supabaseAnonKey, supabaseUrl } from "@/lib/supabase";

import type { CaptchaPayload, Challenge } from "./challenge";

const publicClient = createClient(supabaseUrl, supabaseAnonKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

export interface VenueInfo {
  name: string;
  city: string | null;
  open_time: string;
  close_time: string;
  now_local: string;
  min_lead_minutes: number;
  max_days_ahead: number;
}

export interface StationSlot {
  id: string;
  name: string;
  type: string;
  available: boolean;
  /** Rupees, or null when this station needs no advance to book online. */
  advance_amount: number | null;
}

export interface BookingReceipt {
  ref: string;
  business: string;
  station: string;
  date: string;
  start: string;
  duration: number;
  booking_id: string;
  payment_required: boolean;
  deposit_amount: number;
}

export class PublicBookingError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

type Reply<T> = ({ ok: true } & T) | { ok: false; error: string };

async function call<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await publicClient.rpc(fn, args);
  if (error) {
    // PostgREST reports the function's RAISE text as the message (e.g. "rate_limited").
    throw new PublicBookingError(/rate_limited/.test(error.message) ? "rate_limited" : "unknown");
  }
  const reply = data as Reply<T>;
  if (!reply || reply.ok !== true)
    throw new PublicBookingError((reply as { error?: string })?.error ?? "unknown");
  return reply as unknown as T;
}

export const fetchVenue = (slug: string, code: string) =>
  call<VenueInfo>("public_booking_info", { p_slug: slug, p_code: code });

export const fetchAvailability = (
  slug: string,
  code: string,
  date: string,
  start: string,
  duration: number,
) =>
  call<{ stations: StationSlot[] }>("public_booking_availability", {
    p_slug: slug,
    p_code: code,
    p_date: date,
    p_start: start,
    p_duration: duration,
  }).then((r) => r.stations);

export interface NewBooking {
  stationId: string;
  date: string;
  start: string;
  duration: number;
  name: string;
  phone: string;
  partySize: number;
  notes: string;
  honeypot: string;
  captcha: CaptchaPayload;
  /** Required (and only asked for) when the chosen station has an advance_amount. */
  tncAccepted: boolean;
}

export const createBooking = (slug: string, code: string, b: NewBooking) =>
  call<BookingReceipt>("public_create_booking_v2", {
    p_slug: slug,
    p_code: code,
    p_station_id: b.stationId,
    p_date: b.date,
    p_start: b.start,
    p_duration: b.duration,
    p_name: b.name,
    p_phone: b.phone,
    p_party_size: b.partySize,
    p_notes: b.notes || null,
    p_hp: b.honeypot || null,
    p_captcha: b.captcha,
    p_tnc_accepted: b.tncAccepted,
  });

/** A fresh proof-of-work challenge (see challenge.ts). Not wrapped in {ok}: it is plain data. */
export async function fetchChallenge(): Promise<Challenge> {
  const { data, error } = await publicClient.rpc("public_booking_challenge");
  if (error || !data)
    throw new PublicBookingError(
      /rate_limited/.test(error?.message ?? "") ? "rate_limited" : "unknown",
    );
  return data as Challenge;
}

export interface PaymentOrder {
  order_id: string;
  amount: number;
  currency: string;
  key_id: string;
}

/**
 * Creates (or, on retry, reuses) a Razorpay order for a booking's advance.
 * A plain edge function, not an RPC -- it talks to Razorpay, not just Postgres.
 */
export async function createPaymentOrder(
  slug: string,
  code: string,
  bookingId: string,
): Promise<PaymentOrder & { already_paid?: boolean }> {
  const res = await fetch(`${supabaseUrl}/functions/v1/create-payment-order`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ booking_id: bookingId, slug, code }),
  });
  const data = await res.json().catch(() => null);
  if (!data?.ok) throw new PublicBookingError(data?.error ?? "unknown");
  return data;
}

/** Polled while waiting for the Razorpay webhook to confirm payment. */
export async function fetchPaymentStatus(bookingId: string): Promise<boolean> {
  const { data, error } = await publicClient.rpc("public_booking_payment_status", {
    p_booking_id: bookingId,
  });
  if (error) return false;
  return !!(data as { ok: boolean; paid?: boolean } | null)?.paid;
}
