import { supabase } from "@/lib/supabase";

export async function listStations() {
  const { data, error } = await supabase
    .from("stations")
    .select("*, device_type:device_types(*)")
    .order("sort_order");
  if (error) throw error;
  return data ?? [];
}

export async function updateStationStatus(
  id: string,
  status: "available" | "occupied" | "maintenance",
) {
  const { data, error } = await supabase
    .from("stations")
    .update({ status })
    .eq("id", id)
    .select("*, device_type:device_types(*)")
    .single();
  if (error) throw error;
  return data;
}
