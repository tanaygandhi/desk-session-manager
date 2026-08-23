/**
 * Shift management data layer — active shift lookup, start/end RPCs and
 * realtime updates for the shift stats.
 */
import { supabase } from "@/lib/supabase";

export interface DbShift {
  id: string;
  staff_id: string | null;
  staff_name: string | null;
  status: string;
  started_at: string;
  ended_at: string | null;
  notes: string | null;
  total_sessions: number | null;
  total_revenue: number | null;
  total_fnb_revenue: number | null;
  total_discount: number | null;
  cash_collected: number | null;
  upi_collected: number | null;
  card_collected: number | null;
  free_sessions: number | null;
  peak_occupancy: number | null;
  avg_session_duration_min: number | null;
}

export interface ShiftSummaryPayload {
  shift_id: string;
  staff_name: string | null;
  started_at: string;
  ended_at: string;
  duration_hours: number;
  total_sessions: number;
  total_revenue: number;
  total_fnb_revenue: number;
  total_discount: number;
  cash_collected: number;
  upi_collected: number;
  card_collected: number;
  free_sessions: number;
  peak_occupancy: number;
  avg_session_duration_min: number;
}

export async function fetchActiveShift(): Promise<DbShift | null> {
  const { data, error } = await supabase
    .from("shifts")
    .select("*")
    .eq("status", "active")
    .maybeSingle();
  if (error) throw error;
  return (data as unknown as DbShift | null) ?? null;
}

export async function startShiftRpc(staffName: string, staffId: string | null = null) {
  const { data, error } = await supabase.rpc("start_shift", {
    p_staff_id: staffId,
    p_staff_name: staffName,
  });
  if (error) throw error;
  return (Array.isArray(data) ? data[0] : data) as {
    shift_id: string;
    staff_name: string;
    started_at: string;
  };
}

export async function endShiftRpc(
  shiftId: string,
  notes: string | null,
): Promise<ShiftSummaryPayload> {
  const { data, error } = await supabase.rpc("end_shift", {
    p_shift_id: shiftId,
    p_notes: notes,
  });
  if (error) throw error;
  return (Array.isArray(data) ? data[0] : data) as ShiftSummaryPayload;
}

/** Realtime updates for a single shift row. Returns an unsubscribe function. */
export function subscribeShift(shiftId: string, onChange: (row: DbShift) => void): () => void {
  try {
    const channel = supabase
      .channel(`shift-changes-${shiftId}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "shifts", filter: `id=eq.${shiftId}` },
        (payload: { new: unknown }) => onChange(payload.new as DbShift),
      )
      .subscribe();
    return () => {
      try {
        supabase.removeChannel(channel);
      } catch {
        /* noop */
      }
    };
  } catch (err) {
    console.error("[Supabase] Shift realtime subscription failed:", err);
    return () => {};
  }
}
