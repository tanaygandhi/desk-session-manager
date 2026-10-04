import { supabase } from "@/lib/supabase";
import { activeBranchId } from "@/features/branches/active-branch";
import { getCurrentUserContext } from "@/lib/tenant-context";
import { istStartOfDay } from "@/lib/time";

export async function startSession(params: {
  station_id: string;
  billing_mode: "time" | "service" | "custom";
  rate_card_id?: string;
  rate_label?: string;
  rate_price?: number;
  customer_name?: string;
  customer_id?: string;
}) {
  const { userId, tenantId } = await getCurrentUserContext();
  const { data, error } = await supabase
    .from("sessions")
    .insert({
      tenant_id: tenantId,
      station_id: params.station_id,
      billing_mode: params.billing_mode,
      rate_card_id: params.rate_card_id ?? null,
      rate_label: params.rate_label ?? null,
      rate_price: params.rate_price ?? null,
      customer_name: params.customer_name ?? null,
      customer_id: params.customer_id ?? null,
      status: "active",
      staff_id: userId,
    })
    .select("*, station:stations(id, name, device_type:device_types(name))")
    .single();
  if (error) throw error;
  return data;
}

export async function stopSession(params: {
  session_id: string;
  payment_method: "cash" | "upi" | "card" | "free" | "other";
  payment_reference?: string;
  discount_amount?: number;
  discount_reason?: string;
}) {
  const { data, error } = await supabase.functions.invoke("stop-session", {
    // The branch this tab is in: the function looks the session up as this user
    // in that branch (the database still checks the user belongs to it).
    body: { ...params, branch_id: activeBranchId() ?? undefined },
  });
  if (error) throw error;
  if (data.error) throw new Error(data.error);
  return data.session;
}

export async function getTodayRevenue(): Promise<number> {
  const startOfDay = istStartOfDay();
  const { data, error } = await supabase
    .from("sessions")
    .select("total_charged")
    .eq("status", "completed")
    .gte("ended_at", startOfDay.toISOString());
  if (error) throw error;
  return (data ?? []).reduce((sum, row: any) => sum + Number(row.total_charged ?? 0), 0);
}

export interface DbSessionHistoryRow {
  id: string;
  session_id: string;
  station_id: string;
  station_name: string;
  device_type_name: string | null;
  customer_name: string;
  customer_phone: string | null;
  billing_mode: string;
  rate_label: string | null;
  started_at: string;
  ended_at: string;
  duration_minutes: number;
  subtotal: number;
  tax_amount: number;
  discount_amount: number;
  total_charged: number;
  payment_method: string;
  fnb_total: number;
  services_total: number;
}

export async function fetchSessionHistory(limit = 200): Promise<DbSessionHistoryRow[]> {
  const { data, error } = await supabase.rpc("get_session_history", {
    p_limit: limit,
  });
  if (error) throw error;
  return (Array.isArray(data) ? data : []) as DbSessionHistoryRow[];
}
