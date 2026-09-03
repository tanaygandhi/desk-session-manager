import { supabase } from "@/lib/supabase";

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

export async function fetchSessionHistory(
  limit = 200,
): Promise<DbSessionHistoryRow[]> {
  const { data, error } = await supabase.rpc("get_session_history", {
    p_limit: limit,
  });
  if (error) throw error;
  return (Array.isArray(data) ? data : []) as DbSessionHistoryRow[];
}
