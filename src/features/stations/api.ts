import { supabase } from "@/lib/supabase";

import { transferRpcArgs } from "./transfer";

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
  /** Server-side head count (primary + guests); what stop-session bills by. */
  player_count?: number | null;
  session_players?: { id: string; player_name: string; player_phone?: string | null }[] | null;
  session_pauses?: { paused_at: string; resumed_at: string | null }[] | null;
  /** Food and drink on the session's tab (the card's running total includes it). */
  session_orders?:
    { item_id: string | null; item_name: string; quantity: number; line_total: number }[] | null;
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
        "id, station_id, customer_name, started_at, status, billing_mode, rate_label, rate_price, total_paused_seconds, player_count, session_players(id, player_name, player_phone), session_pauses(paused_at, resumed_at), session_orders(item_id, item_name, quantity, line_total)",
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

export async function setStationStatus(
  stationId: string,
  status: "available" | "occupied" | "maintenance",
) {
  const { error } = await supabase.from("stations").update({ status }).eq("id", stationId);
  if (error) throw error;
}

export async function addSessionService(sessionId: string, serviceId: string, quantity: number) {
  const { error } = await supabase.rpc("add_session_service", {
    p_session_id: sessionId,
    p_service_id: serviceId,
    p_quantity: quantity,
  });
  if (error) throw error;
}

/**
 * "Cancel Session (no charge)": closes a session at ₹0 and frees its station.
 * The server (void_session) computes the duration and zeroes every
 * financial field itself -- there's no client-supplied amount here to
 * forge, and RLS doesn't let a plain client update mark a session completed.
 * Called only by cancelSessionNoCharge (./cancel-session.ts); it is never a
 * fallback for a failed bill.
 */
export async function voidSession(sessionId: string, stationId: string) {
  const { error } = await supabase.rpc("void_session", { p_session_id: sessionId });
  if (error) throw error;
  await setStationStatus(stationId, "available");
}

export async function transferStationRpc(params: {
  sessionId: string;
  toStationId: string;
  reason?: string;
}) {
  const { error } = await supabase.rpc("transfer_station", transferRpcArgs(params));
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
