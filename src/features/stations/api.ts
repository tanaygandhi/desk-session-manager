import { supabase } from "@/lib/supabase";

/** Raw shapes as returned by Supabase (loosely typed on purpose). */
export interface DbDeviceType {
  id: string;
  name: string;
  icon?: string | null;
  color?: string | null;
}

export interface DbStation {
  id: string;
  name: string;
  status: string;
  sort_order?: number | null;
  billing_mode?: string | null;
  device_type?: DbDeviceType | null;
}

export interface DbActiveSession {
  id: string;
  station_id: string;
  customer_name?: string | null;
  started_at?: string | null;
  status?: string | null;
  billing_mode?: string | null;
  rate_label?: string | null;
  rate_price?: number | null;
  total_paused_seconds?: number | null;
  session_pauses?: { paused_at: string; resumed_at: string | null }[] | null;
}

/** Stations + their active sessions. Throws so callers can fall back to mocks. */
export async function fetchStationsWithSessions(): Promise<{
  stations: DbStation[];
  sessions: DbActiveSession[];
}> {
  const { data: stations, error } = await supabase
    .from("stations")
    .select(
      "id, name, status, sort_order, billing_mode, device_type:device_types(id, name, icon, color)",
    )
    .order("sort_order");
  if (error) throw error;

  let sessions: DbActiveSession[] = [];
  try {
    const { data, error: sessErr } = await supabase
      .from("sessions")
      .select(
        "id, station_id, customer_name, started_at, status, billing_mode, rate_label, rate_price, total_paused_seconds, session_pauses(paused_at, resumed_at)",
      )
      // A paused session is still "on" the station -- excluding it here (status
      // used to filter to "active" only) was why a paused-then-reloaded station
      // showed as Occupied with no customer, timer, or Resume/Generate Bill controls.
      .in("status", ["active", "paused"]);
    if (sessErr) throw sessErr;
    sessions = (data ?? []) as unknown as DbActiveSession[];
  } catch (err) {
    console.warn("[Supabase] Active session fetch failed:", err);
  }

  return { stations: (stations ?? []) as unknown as DbStation[], sessions };
}

export async function fetchDeviceTypes(): Promise<DbDeviceType[]> {
  const { data, error } = await supabase
    .from("device_types")
    .select("id, name, icon, color")
    .order("sort_order");
  if (error) throw error;
  return (data ?? []) as unknown as DbDeviceType[];
}

export async function fetchActiveServices() {
  const { data, error } = await supabase
    .from("services")
    .select("id, name, price, estimated_minutes, category_id, service_categories(name)")
    .eq("active", true)
    .order("sort_order");
  if (error) throw error;
  return data ?? [];
}

export async function setStationStatus(
  stationId: string,
  status: "available" | "occupied" | "maintenance",
) {
  const { error } = await supabase.from("stations").update({ status }).eq("id", stationId);
  if (error) throw error;
}

export async function fetchSessionDetails(stationId: string) {
  const { data, error } = await supabase
    .from("sessions")
    .select(
      "*, station:stations(name, billing_mode), session_services(id, service_name, unit_price, quantity, line_total)",
    )
    .eq("station_id", stationId)
    .in("status", ["active", "paused"])
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function addSessionService(
  sessionId: string,
  serviceId: string,
  quantity: number,
) {
  const { error } = await supabase.rpc("add_session_service", {
    p_session_id: sessionId,
    p_service_id: serviceId,
    p_quantity: quantity,
  });
  if (error) throw error;
}

export async function getSessionServiceTotal(sessionId: string): Promise<number> {
  const { data, error } = await supabase.rpc("get_session_service_total", {
    p_session_id: sessionId,
  });
  if (error) throw error;
  return Number(data ?? 0);
}

/** Marks the session completed and frees the station. */
export async function completeSession(params: {
  sessionId: string;
  stationId: string;
  durationMinutes: number;
  subtotal: number;
  discountAmount?: number;
  discountReason?: string | null;
  taxRate?: number;
  taxAmount?: number;
  totalCharged: number;
  paymentMethod: string;
}) {
  const { error } = await supabase
    .from("sessions")
    .update({
      status: "completed",
      ended_at: new Date().toISOString(),
      duration_minutes: params.durationMinutes,
      subtotal: params.subtotal,
      discount_amount: params.discountAmount ?? 0,
      discount_reason: params.discountReason ?? null,
      tax_rate: params.taxRate ?? 0,
      tax_amount: params.taxAmount ?? 0,
      total_charged: params.totalCharged,
      payment_method: params.paymentMethod,
    })
    .eq("id", params.sessionId);
  if (error) throw error;
  await setStationStatus(params.stationId, "available");
}

export async function transferStationRpc(params: {
  sessionId: string;
  fromStationId: string;
  toStationId: string;
  reason?: string;
}) {
  const { error } = await supabase.rpc("transfer_station", {
    p_session_id: params.sessionId,
    p_from_station_id: params.fromStationId,
    p_to_station_id: params.toStationId,
    p_reason: params.reason ?? null,
  });
  if (error) throw error;
}

/** Subscribes to station/session changes. Returns an unsubscribe function. */
export function subscribeStations(onChange: () => void): () => void {
  try {
    const channel = supabase
      .channel("stations-realtime")
      .on("postgres_changes", { event: "*", schema: "public", table: "stations" }, onChange)
      .on("postgres_changes", { event: "*", schema: "public", table: "sessions" }, onChange)
      .subscribe();
    return () => {
      try {
        supabase.removeChannel(channel);
      } catch {
        /* noop */
      }
    };
  } catch (err) {
    console.warn("[Supabase] Realtime subscription failed:", err);
    return () => {};
  }
}
