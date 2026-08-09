import { supabase } from "@/lib/supabase";

export async function getMyTenant() {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data, error } = await supabase
    .from("profiles")
    .select("tenant_id, tenants(*)")
    .eq("id", user.id)
    .maybeSingle();
  if (error) throw error;
  return (data as { tenants?: unknown } | null)?.tenants ?? null;
}

export async function updateTenant(updates: Record<string, unknown>) {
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
  const { data, error } = await supabase
    .from("tenants")
    .update(updates)
    .eq("id", (profile.data as { tenant_id: string }).tenant_id)
    .select()
    .single();
  if (error) throw error;
  return data;
}
