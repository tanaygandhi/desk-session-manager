import { supabase } from "@/lib/supabase";

export async function listRateCards() {
  const { data, error } = await supabase
    .from("rate_cards")
    .select("*")
    .eq("active", true)
    .order("sort_order");
  if (error) throw error;
  return data ?? [];
}
