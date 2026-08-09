import { supabase } from "@/lib/supabase";

export async function listStaff() {
  const { data, error } = await supabase
    .from("staff_pins")
    .select("id, tenant_id, name, role, phone, active, last_login_at, created_at")
    .order("created_at");
  if (error) throw error;
  return data ?? [];
}
