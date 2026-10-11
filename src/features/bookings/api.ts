import { supabase } from "@/lib/supabase";

export interface DbBooking {
  id: string;
  tenant_id?: string | null;
  station_id?: string | null;
  customer_name: string;
  customer_phone?: string | null;
  party_size?: number | null;
  device_type_preference?: string | null;
  booking_date: string;
  start_time: string;
  end_time?: string | null;
  duration_minutes: number;
  status:
    | "pending"
    | "confirmed"
    | "checked_in"
    | "completed"
    | "cancelled"
    | "no_show";
  confirmed_at?: string | null;
  checked_in_at?: string | null;
  notes?: string | null;
  source?: string | null;
  created_at?: string | null;
}

export interface DeviceTypeOption {
  id: string;
  name: string;
}

export interface StationOption {
  id: string;
  name: string;
  device_type_id?: string | null;
}

export async function fetchTodaysBookings(): Promise<DbBooking[]> {
  const { data, error } = await supabase.rpc("get_todays_bookings");
  if (error) throw error;
  return (Array.isArray(data) ? data : []) as DbBooking[];
}

export async function fetchDeviceTypeOptions(
  tenantId: string | null,
): Promise<DeviceTypeOption[]> {
  let q = supabase.from("device_types").select("id, name").order("sort_order");
  if (tenantId) q = q.eq("tenant_id", tenantId);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as DeviceTypeOption[];
}

export async function fetchStationOptions(
  tenantId: string | null,
): Promise<StationOption[]> {
  let q = supabase
    .from("stations")
    .select("id, name, device_type_id")
    .order("sort_order");
  if (tenantId) q = q.eq("tenant_id", tenantId);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as StationOption[];
}

export interface CreateBookingInput {
  customerName: string;
  bookingDate: string;
  startTime: string;
  durationMinutes: number;
  deviceType?: string | null;
  stationId?: string | null;
  customerPhone?: string | null;
  partySize?: number;
  notes?: string | null;
}

export async function createBookingRpc(input: CreateBookingInput) {
  const { data, error } = await supabase.rpc("create_booking", {
    p_customer_name: input.customerName,
    p_booking_date: input.bookingDate,
    p_start_time: input.startTime,
    p_duration_minutes: input.durationMinutes,
    p_device_type: input.deviceType ?? null,
    p_station_id: input.stationId ?? null,
    p_customer_phone: input.customerPhone ?? null,
    p_party_size: input.partySize ?? 1,
    p_notes: input.notes ?? null,
    p_source: "walk_in",
  });
  if (error) throw error;
  return data;
}

export async function checkinBookingRpc(bookingId: string) {
  const { data, error } = await supabase.rpc("checkin_booking", {
    p_booking_id: bookingId,
  });
  if (error) throw error;
  return data;
}

/** Links a checked-in booking to the session started for it. */
export async function linkBookingSession(bookingId: string, sessionId: string) {
  const { error } = await supabase
    .from("bookings")
    .update({ session_id: sessionId } as never)
    .eq("id", bookingId);
  if (error) throw error;
}

export async function cancelBooking(bookingId: string) {
  const { error } = await supabase
    .from("bookings")
    .update({
      status: "cancelled",
      cancelled_at: new Date().toISOString(),
      cancel_reason: "Cancelled by staff",
    })
    .eq("id", bookingId);
  if (error) throw error;
}

export function subscribeBookings(tenantId: string | null, onChange: () => void) {
  try {
    const channel = supabase
      .channel("bookings-changes")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "bookings",
          ...(tenantId ? { filter: `tenant_id=eq.${tenantId}` } : {}),
        } as never,
        () => onChange(),
      )
      .subscribe();
    return () => {
      try {
        void supabase.removeChannel(channel);
      } catch {
        /* noop */
      }
    };
  } catch (err) {
    console.warn("[Bookings] realtime setup failed:", (err as Error)?.message);
    return () => {};
  }
}

/** Bookings between two ISO dates (inclusive), ordered chronologically. */
export async function fetchBookingsRange(
  fromDate: string,
  toDate: string,
): Promise<DbBooking[]> {
  const { data, error } = await supabase
    .from("bookings")
    .select("*")
    .gte("booking_date", fromDate)
    .lte("booking_date", toDate)
    .order("booking_date", { ascending: true })
    .order("start_time", { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as DbBooking[];
}

export async function confirmBooking(bookingId: string) {
  const { error } = await supabase
    .from("bookings")
    .update({ status: "confirmed", confirmed_at: new Date().toISOString() })
    .eq("id", bookingId);
  if (error) throw error;
}

export async function markNoShow(bookingId: string) {
  const { error } = await supabase
    .from("bookings")
    .update({ status: "no_show" })
    .eq("id", bookingId);
  if (error) throw error;
}
