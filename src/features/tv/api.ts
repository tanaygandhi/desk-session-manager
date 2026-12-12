import { supabase } from "@/lib/supabase";

/** A station's linked TV (station_tvs; staff can read these columns only). */
export interface StationTv {
  station_id: string;
  countdown_seconds: number;
  last_seen_at: string | null;
}

/** TVs linked to this venue's stations. An error (or no TV feature yet) reads as none. */
export async function fetchStationTvs(): Promise<StationTv[]> {
  const { data, error } = await supabase
    .from("station_tvs")
    .select("station_id, countdown_seconds, last_seen_at");
  if (error) {
    console.warn("[Supabase] station_tvs fetch failed:", error.message);
    return [];
  }
  return (data ?? []) as StationTv[];
}

/** Owner/manager: link the TV showing `code` to a station (replaces any TV already there). */
export async function linkTv(code: string, stationId: string): Promise<void> {
  const { error } = await supabase.rpc("tv_pair_claim", { p_code: code, p_station_id: stationId });
  if (error) throw error;
}

export async function removeTv(stationId: string): Promise<void> {
  const { error } = await supabase.rpc("station_tv_remove", { p_station_id: stationId });
  if (error) throw error;
}

export async function setTvCountdown(stationId: string, seconds: number): Promise<void> {
  const { error } = await supabase
    .from("station_tvs")
    .update({ countdown_seconds: seconds })
    .eq("station_id", stationId);
  if (error) throw error;
}

/** Adds play time (from now if time is already up). Returns the new booked minutes. */
export async function extendSessionTime(sessionId: string, minutes: number): Promise<number> {
  const { data, error } = await supabase.rpc("extend_session_time", {
    p_session_id: sessionId,
    p_add_minutes: minutes,
  });
  if (error) throw error;
  return Number((data as { booked_minutes: number }).booked_minutes);
}

/** Removes the end time: the TV stops counting down. */
export async function makeSessionOpen(sessionId: string): Promise<void> {
  const { error } = await supabase.rpc("make_session_open", { p_session_id: sessionId });
  if (error) throw error;
}
