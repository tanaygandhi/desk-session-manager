/**
 * F&B ordering data layer — menu items, session orders and standalone sales.
 * Every call surfaces real errors; there is no mock fallback.
 */
import { supabase } from "@/lib/supabase";
import { getCurrentUserContext } from "@/lib/tenant-context";

export interface DbFnbCategory {
  id: string;
  name: string;
  sort_order: number;
}

export interface DbFnbItem {
  id: string;
  name: string;
  price: number;
  category_id: string;
  /** Resolved category name (joined from fnb_categories), for display/grouping. Read-only. */
  category: string;
  /** null = stock isn't counted for this item (the server sells it without limit). */
  stock: number | null;
  active: boolean;
  sort_order: number | null;
}

export interface DbSessionOrder {
  id: string;
  item_id: string | null;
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

const ITEM_SELECT = "id, name, price, category_id, stock, active, sort_order, fnb_categories(name)";

interface FnbItemRow {
  id: string;
  name: string;
  price: number;
  category_id: string;
  stock: number | null;
  active: boolean;
  sort_order: number | null;
  // Supabase infers an embedded to-one relation as an array without an
  // explicit FK hint in the select string -- it's always exactly one row.
  fnb_categories: { name: string }[] | { name: string } | null;
}

/** Flattens the joined fnb_categories(name) row into a plain display string. */
function mapItemRow(row: FnbItemRow): DbFnbItem {
  const categoryRow = Array.isArray(row.fnb_categories)
    ? row.fnb_categories[0]
    : row.fnb_categories;
  return {
    id: row.id,
    name: row.name,
    price: row.price,
    category_id: row.category_id,
    category: categoryRow?.name ?? "Uncategorized",
    stock: row.stock,
    active: row.active,
    sort_order: row.sort_order,
  };
}

export async function fetchFnbItems(): Promise<DbFnbItem[]> {
  const { data, error } = await supabase
    .from("fnb_items")
    .select(ITEM_SELECT)
    .eq("active", true)
    .order("sort_order", { ascending: true });
  if (error) throw error;
  return (data ?? []).map(mapItemRow);
}

/** Menu management view — includes archived items so they can be edited or restored. */
export async function fetchAllFnbItems(): Promise<DbFnbItem[]> {
  const { data, error } = await supabase
    .from("fnb_items")
    .select(ITEM_SELECT)
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });
  if (error) throw error;
  const items = (data ?? []).map(mapItemRow);
  // Sort_order/name above keep ties stable; group by resolved category name
  // for display since that's no longer a directly sortable column.
  return items.sort((a, b) => a.category.localeCompare(b.category));
}

export async function fetchFnbCategories(): Promise<DbFnbCategory[]> {
  const { data, error } = await supabase
    .from("fnb_categories")
    .select("id, name, sort_order")
    .order("sort_order", { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as DbFnbCategory[];
}

export async function createFnbCategory(name: string, sortOrder: number): Promise<DbFnbCategory> {
  const { tenantId } = await getCurrentUserContext();
  const { data, error } = await supabase
    .from("fnb_categories")
    .insert({ tenant_id: tenantId, name, sort_order: sortOrder } as never)
    .select("id, name, sort_order")
    .single();
  if (error) throw error;
  return data as unknown as DbFnbCategory;
}

export async function updateFnbCategory(id: string, name: string): Promise<void> {
  const { error } = await supabase
    .from("fnb_categories")
    .update({ name } as never)
    .eq("id", id);
  if (error) throw error;
}

export async function deleteFnbCategory(id: string): Promise<void> {
  const { error } = await supabase.from("fnb_categories").delete().eq("id", id);
  if (error) throw error;
}

export async function createFnbItem(item: {
  name: string;
  price: number;
  categoryId: string;
  stock: number | null;
}): Promise<DbFnbItem> {
  const { tenantId } = await getCurrentUserContext();
  const { data, error } = await supabase
    .from("fnb_items")
    .insert({
      tenant_id: tenantId,
      name: item.name,
      price: item.price,
      category_id: item.categoryId,
      stock: item.stock,
    } as never)
    .select(ITEM_SELECT)
    .single();
  if (error) throw error;
  return mapItemRow(data);
}

export async function updateFnbItem(
  id: string,
  patch: Partial<{
    name: string;
    price: number;
    categoryId: string;
    stock: number | null;
    active: boolean;
  }>,
): Promise<void> {
  const { categoryId, ...rest } = patch;
  const dbPatch: Record<string, unknown> = { ...rest };
  if (categoryId !== undefined) dbPatch.category_id = categoryId;
  const { error } = await supabase
    .from("fnb_items")
    .update(dbPatch as never)
    .eq("id", id);
  if (error) throw error;
}

/** Adds `delta` to an item's stock on the server (never below 0); returns the new stock. */
export async function adjustFnbStock(id: string, delta: number): Promise<number> {
  const { data, error } = await supabase.rpc(
    "adjust_fnb_stock" as never,
    {
      p_item_id: id,
      p_delta: delta,
    } as never,
  );
  if (error) throw error;
  return Number(data);
}

export type DeleteFnbItemResult = "deleted" | "archived";

/**
 * fnb_items is referenced by session_orders.item_id with ON DELETE NO ACTION, so an
 * item that has ever been sold can't be hard-deleted -- the FK would just throw.
 * Try a real delete first (clean for a mistaken add that was never sold); if that's
 * blocked by order history, archive it instead so past line items stay intact.
 */
export async function deleteFnbItem(id: string): Promise<DeleteFnbItemResult> {
  const { error } = await supabase.from("fnb_items").delete().eq("id", id);
  if (!error) return "deleted";
  if (error.code !== "23503") throw error;
  const { error: archiveErr } = await supabase
    .from("fnb_items")
    .update({ active: false } as never)
    .eq("id", id);
  if (archiveErr) throw archiveErr;
  return "archived";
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

export interface RemoveSessionOrderResult {
  item_name: string;
  removed: number;
  amount: number;
  remaining: number;
}

/**
 * Take F&B off a running session's tab: `quantity` units (null = all of that
 * item), newest orders first, stock returned, audit-logged. The −/remove/Clear
 * all buttons used to change only the screen while checkout billed the stored
 * orders (audit H1).
 */
export async function removeSessionOrder(
  sessionId: string,
  itemId: string,
  quantity: number | null = null,
): Promise<RemoveSessionOrderResult> {
  const { data, error } = await supabase.rpc("remove_session_order", {
    p_session_id: sessionId,
    p_item_id: itemId,
    p_quantity: quantity,
  });
  if (error) throw error;
  return (Array.isArray(data) ? data[0] : data) as RemoveSessionOrderResult;
}

export async function fetchSessionOrders(sessionId: string): Promise<DbSessionOrder[]> {
  const { data, error } = await supabase
    .from("session_orders")
    .select("id, item_id, item_name, item_category, quantity, unit_price, line_total, ordered_at")
    .eq("session_id", sessionId)
    .order("ordered_at", { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as DbSessionOrder[];
}

/**
 * Standalone sale (no session): record order rows and decrement stock.
 * Prices are looked up server-side from fnb_items by record_standalone_sale
 * -- the client only sends item ids and quantities, never a price, so a
 * modified request can't record a sale at an arbitrary (or zero) amount.
 */
export async function recordStandaloneSale(
  lines: StandaloneCartLine[],
  paymentMethod: "cash" | "upi" | "card",
): Promise<void> {
  const { error } = await supabase.rpc("record_standalone_sale", {
    p_lines: lines.map((line) => ({ item_id: line.id, quantity: line.quantity })),
    p_payment_method: paymentMethod,
  });
  if (error) throw error;
}
