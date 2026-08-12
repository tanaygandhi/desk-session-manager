import { supabase } from "../lib/supabase";

export async function listMembershipPlans() {
  const { data, error } = await supabase
    .from("membership_plans")
    .select("*")
    .eq("active", true)
    .order("sort_order");
  if (error) throw error;
  return data;
}

export async function assignMembership(
  customerId: string,
  planId: string,
  paymentMethod = "cash",
) {
  const { data, error } = await supabase.rpc("assign_membership", {
    p_customer_id: customerId,
    p_plan_id: planId,
    p_payment_method: paymentMethod,
  });
  if (error) throw error;
  return data;
}

export async function awardPoints(
  customerId: string,
  points: number,
  refType = "session",
  refId?: string,
) {
  const { data, error } = await supabase.rpc("award_points", {
    p_customer_id: customerId,
    p_points: points,
    p_ref_type: refType,
    p_ref_id: refId ?? null,
  });
  if (error) throw error;
  return data;
}

export async function redeemPoints(customerId: string, points: number) {
  const { data, error } = await supabase.rpc("redeem_points", {
    p_customer_id: customerId,
    p_points: points,
  });
  if (error) throw error;
  return data;
}

export async function getPointsHistory(customerId: string, limit = 50) {
  const { data, error } = await supabase
    .from("points_ledger")
    .select("*")
    .eq("customer_id", customerId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data;
}
