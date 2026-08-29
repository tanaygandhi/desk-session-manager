/**
 * F&B ordering data layer — menu items, session orders and standalone sales.
 * Every call surfaces real errors; there is no mock fallback.
 */
import { supabase } from "@/lib/supabase";

export interface DbFnbItem {
  id: string;
  name: string;
  price: number;
  category: string;
  stock: number;
  active: boolean;
  sort_order: number | null;
}

export interface DbSessionOrder {
  id: string;
  item_name: string;
  item_category: string | null;
  quantity: number;
  unit_price: number;
  line_total: number;
  ordered_at: string | null;
}

export interface StandaloneCartLine {
  id: string;
  name: string;
  category: string;
  quantity: number;
  price: number;
  currentStock: number;
}

export async function fetchFnbItems(): Promise<DbFnbItem[]> {
  const { data, error } = await supabase
    .from("fnb_items")
    .select("id, name, price, category, stock, active, sort_order")
    .eq("active", true)
    .order("sort_order", { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as DbFnbItem[];
}

export interface AddSessionOrderResult {
  order_id: string;
  item_name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
}

export async function addSessionOrder(
  sessionId: string,
  itemId: string,
  quantity = 1,
): Promise<AddSessionOrderResult> {
  const { data, error } = await supabase.rpc("add_session_order", {
    p_session_id: sessionId,
    p_item_id: itemId,
    p_quantity: quantity,
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return row as AddSessionOrderResult;
}

export async function fetchSessionOrders(sessionId: string): Promise<DbSessionOrder[]> {
  const { data, error } = await supabase
    .from("session_orders")
    .select("id, item_name, item_category, quantity, unit_price, line_total, ordered_at")
    .eq("session_id", sessionId)
    .order("ordered_at", { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as DbSessionOrder[];
}

/** Standalone sale (no session): insert order rows and decrement stock. */
export async function recordStandaloneSale(
  lines: StandaloneCartLine[],
  paymentMethod: "cash" | "upi" | "card",
): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");
  const profile = await supabase
    .from("profiles")
    .select("tenant_id")
    .eq("id", user.id)
    .single();
  if (profile.error) throw profile.error;
  const tenantId = (profile.data as { tenant_id: string }).tenant_id;

  for (const line of lines) {
    const { error } = await supabase.from("session_orders").insert({
      tenant_id: tenantId,
      item_id: line.id,
      item_name: line.name,
      item_category: line.category,
      quantity: line.quantity,
      unit_price: line.price,
      line_total: line.price * line.quantity,
      payment_method: paymentMethod,
      staff_id: user.id,
    } as never);
    if (error) throw error;

    const { error: stockError } = await supabase
      .from("fnb_items")
      .update({ stock: Math.max(0, line.currentStock - line.quantity) } as never)
      .eq("id", line.id);
    if (stockError) throw stockError;
  }
}
