import { supabase } from "@/lib/supabase";
import { getCurrentTenantId } from "@/lib/tenant-context";

export async function searchCustomerByPhone(phoneIdx: string) {
  const { data, error } = await supabase.rpc("lookup_customer_by_phone", {
    p_phone_idx: phoneIdx,
  });
  if (error) throw error;
  return data;
}

export async function searchCustomers(query: string, limit = 10) {
  const { data, error } = await supabase.rpc("search_customers", {
    p_query: query,
    p_limit: limit,
  });
  if (error) throw error;
  return data ?? [];
}

export async function listCustomers(limit = 100) {
  // Goes through the list_customers RPC (not a raw select) since
  // customer_name_enc/customer_phone_enc are encrypted at rest -- the RPC
  // decrypts them server-side before returning.
  const { data, error } = await supabase.rpc("list_customers", { p_limit: limit });
  if (error) throw error;
  return data ?? [];
}

/**
 * The customer for this phone number at this venue, created only if there
 * isn't one yet (one phone, one customer). The database matches on the last
 * 10 digits and locks per phone, so two devices can't create the same person.
 */
export async function findOrCreateCustomer(
  name: string,
  phone?: string,
): Promise<{ created: boolean; customer: Record<string, unknown> & { id: string } }> {
  const { data, error } = await supabase.rpc("find_or_create_customer", {
    p_name: name,
    p_phone: phone ?? null,
  });
  if (error) throw error;
  return data as { created: boolean; customer: Record<string, unknown> & { id: string } };
}

/**
 * Owners and managers: move everything of `mergeId` (sessions, invoices,
 * bookings, membership, points) to `keepId` and remove `mergeId`.
 */
export async function mergeCustomers(keepId: string, mergeId: string) {
  const { data, error } = await supabase.rpc("merge_customers", {
    p_keep: keepId,
    p_merge: mergeId,
  });
  if (error) throw error;
  return data as { ok: boolean; kept: string; moved_sessions: number; moved_invoices: number };
}
