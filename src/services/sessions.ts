import { supabase } from "@/lib/supabase";

export async function listActiveSessions() {
  const { data, error } = await supabase
    .from("sessions")
    .select("*, station:stations(id, name, device_type:device_types(name))")
    .eq("status", "active")
    .order("started_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function startSession(params: {
  station_id: string;
  billing_mode: "time" | "service" | "custom";
  rate_card_id?: string;
  rate_label?: string;
  rate_price?: number;
  customer_name?: string;
}) {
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
    .from("sessions")
    .insert({
      tenant_id: (profile.data as { tenant_id: string }).tenant_id,
      station_id: params.station_id,
      billing_mode: params.billing_mode,
      rate_card_id: params.rate_card_id ?? null,
      rate_label: params.rate_label ?? null,
      rate_price: params.rate_price ?? null,
      customer_name: params.customer_name ?? null,
      status: "active",
      staff_id: user.id,
    })
    .select("*, station:stations(id, name, device_type:device_types(name))")
    .single();
  if (error) throw error;
  return data;
}

export async function stopSession(params: {
  session_id: string;
  payment_method: "cash" | "upi" | "card" | "free" | "other";
  payment_reference?: string;
  discount_amount?: number;
  discount_reason?: string;
}) {
  const { data, error } = await supabase.functions.invoke("stop-session", {
    body: params,
  });
  if (error) throw error;
  if (data.error) throw new Error(data.error);
  return data.session;
}

export async function getTodayRevenue(): Promise<number> {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const { data, error } = await supabase
    .from("sessions")
    .select("total_charged")
    .eq("status", "completed")
    .gte("ended_at", startOfDay.toISOString());
  if (error) throw error;
  return (data ?? []).reduce(
    (sum, row: any) => sum + Number(row.total_charged ?? 0),
    0,
  );
}

export async function listCompletedSessions(limit = 100) {
  const { data, error } = await supabase
    .from("sessions")
    .select("*, station:stations(id, name, device_type:device_types(name))")
    .eq("status", "completed")
    .order("ended_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data ?? [];
}
