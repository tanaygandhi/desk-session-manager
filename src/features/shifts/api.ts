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

/**
 * Totals for a shift: everything billed while it was open (shift_summary /
 * end_shift, migration 20261002_shift_totals.sql). total_revenue is what was
 * billed -- it already includes F&B and tax; total_fnb_revenue is the F&B
 * part of it, not extra.
 */
export interface ShiftSummaryPayload {
  shift_id: string;
  staff_name: string | null;
  started_at: string;
  ended_at: string | null;
  duration_hours?: number;
  total_sessions: number;
  total_revenue: number;
  total_fnb_revenue: number;
  total_discount: number;
  cash_collected: number;
  upi_collected: number;
  card_collected: number;
  other_collected?: number;
  free_sessions: number;
  peak_occupancy: number;
  avg_session_duration_min: number;
  /** Cash counted when the shift ended, and counted minus billed cash (null = not counted). */
  cash_counted?: number | null;
  cash_difference?: number | null;
  /** Sessions cancelled at no charge (migration 20261003_void_safety.sql): not in the sales figures. */
  voided_sessions?: number;
  void_amount?: number;
  voids?: {
    station: string | null;
    reason: string | null;
    amount: number | null;
    by: string | null;
    at: string;
  }[];
}

/** Cancels at no charge during a shift: how many, what was written off, the latest few. */
export interface ShiftVoids {
  count: number;
  amount: number;
  list: { station: string; reason: string; amount: number | null; by: string | null; at: number }[];
}

/** What the shift panel shows. */
export interface ShiftNumbers {
  startedAt: number;
  staffName: string;
  sessions: number;
  revenue: number;
  totalMinutes: number;
  peakOccupancy: number;
  cash: number;
  upi: number;
  card: number;
  voids: ShiftVoids;
}

const n = (v: unknown) => (v == null ? 0 : Number(v) || 0);

/** Panel numbers from a shift summary (revenue is what was billed: F&B is already in it). */
export function shiftNumbers(p: ShiftSummaryPayload, fallbackName: string): ShiftNumbers {
  const sessions = n(p.total_sessions);
  return {
    startedAt: new Date(p.started_at).getTime(),
    staffName: p.staff_name || fallbackName,
    sessions,
    revenue: Math.round(n(p.total_revenue) * 100) / 100,
    totalMinutes: n(p.avg_session_duration_min) * sessions,
    peakOccupancy: n(p.peak_occupancy),
    cash: Math.round(n(p.cash_collected) * 100) / 100,
    upi: Math.round(n(p.upi_collected) * 100) / 100,
    card: Math.round(n(p.card_collected) * 100) / 100,
    voids: {
      count: n(p.voided_sessions),
      amount: Math.round(n(p.void_amount) * 100) / 100,
      list: (Array.isArray(p.voids) ? p.voids : []).map((v) => ({
        station: v.station ?? "Station",
        reason: v.reason ?? "Not recorded",
        amount: v.amount == null ? null : Number(v.amount),
        by: v.by ?? null,
        at: new Date(v.at).getTime(),
      })),
    },
  };
}

/** Live totals for an open (or ended) shift. */
export async function fetchShiftSummary(shiftId: string): Promise<ShiftSummaryPayload> {
  const { data, error } = await supabase.rpc(
    "shift_summary" as never,
    {
      p_shift_id: shiftId,
    } as never,
  );
  if (error) throw error;
  return data as unknown as ShiftSummaryPayload;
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
  cashCounted: number | null = null,
): Promise<ShiftSummaryPayload> {
  const { data, error } = await supabase.rpc("end_shift", {
    p_shift_id: shiftId,
    p_notes: notes,
    p_cash_counted: cashCounted,
  } as never);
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
