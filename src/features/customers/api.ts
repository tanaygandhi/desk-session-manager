import { supabase } from "@/lib/supabase";
import { getCurrentTenantId } from "@/lib/tenant-context";

export async function searchCustomerByPhone(phoneIdx: string) {
  const { data, error } = await supabase.rpc("lookup_customer_by_phone", {
    p_phone_idx: phoneIdx,
  });
  if (error) throw error;
  return data;
}

export async function searchCustomerByName(nameIdx: string) {
  const { data, error } = await supabase.rpc("lookup_customer_by_name", {
    p_name_idx: nameIdx,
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
  const { data, error } = await supabase
    .from("customers")
    .select(
      "*, membership:customer_memberships!customers_active_membership_id_fkey(plan:membership_plans(name))",
    )
    .order("last_visit", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []).map((row: any) => {
    const { membership, ...rest } = row;
    return { ...rest, plan_name: membership?.plan?.name ?? null };
  });
}

export async function createCustomer(name: string, phone?: string, email?: string) {
  const tenantId = await getCurrentTenantId();
  const { data, error } = await supabase
    .from("customers")
    .insert({
      tenant_id: tenantId,
      customer_name_enc: name,
      customer_name_idx: name.toLowerCase().trim(),
      customer_phone_enc: phone ?? null,
      customer_phone_idx: phone?.replace(/\D/g, "") ?? null,
      customer_email_enc: email ?? null,
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}
