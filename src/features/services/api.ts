/**
 * Service-based billing data layer — mirrors src/features/fnb/api.ts.
 * Backed by the `session_services` table and its RPCs.
 */
import { supabase } from "@/lib/supabase";

export interface DbSessionService {
  id: string;
  service_id: string;
  service_name: string;
  unit_price: number;
  quantity: number;
  line_total: number;
  added_at: string | null;
}

export async function addSessionService(
  sessionId: string,
  serviceId: string,
  quantity = 1,
): Promise<void> {
  const { error } = await supabase.rpc("add_session_service", {
    p_session_id: sessionId,
    p_service_id: serviceId,
    p_quantity: quantity,
  });
  if (error) throw error;
}

export async function removeSessionService(sessionServiceId: string): Promise<void> {
  const { error } = await supabase.rpc("remove_session_service", {
    p_session_service_id: sessionServiceId,
  });
  if (error) throw error;
}

export async function fetchSessionServices(sessionId: string): Promise<DbSessionService[]> {
  const { data, error } = await supabase
    .from("session_services")
    .select("id, service_id, service_name, unit_price, quantity, line_total, added_at")
    .eq("session_id", sessionId)
    .is("removed_at", null)
    .order("added_at", { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as DbSessionService[];
}

export async function recordAddonSale(
  lines: { serviceId: string; quantity: number }[],
  paymentMethod: "cash" | "upi" | "card",
  customerId?: string | null,
): Promise<{ invoice_id: string; invoice_number: string; total: number; status: string }> {
  const { data, error } = await supabase.rpc("record_addon_sale", {
    p_lines: lines.map((l) => ({ service_id: l.serviceId, quantity: l.quantity })),
    p_payment_method: paymentMethod,
    p_customer_id: customerId ?? null,
  });
  if (error) throw error;
  return data as { invoice_id: string; invoice_number: string; total: number; status: string };
}
