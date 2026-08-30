import { supabase } from "../lib/supabase";

export interface MembershipPlanInput {
  name: string;
  price: number;
  duration_days: number;
  discount_percent: number;
  points_multiplier: number;
  free_hours_per_month: number;
  fnb_discount_percent: number;
}

async function currentTenantId(): Promise<string> {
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
  return (profile.data as { tenant_id: string }).tenant_id;
}

export async function createMembershipPlan(plan: MembershipPlanInput) {
  const tenant_id = await currentTenantId();
  const { data, error } = await supabase
    .from("membership_plans")
    .insert({ tenant_id, ...plan, active: true })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function updateMembershipPlan(id: string, plan: MembershipPlanInput) {
  const { data, error } = await supabase
    .from("membership_plans")
    .update(plan)
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteMembershipPlan(id: string) {
  const { error } = await supabase
    .from("membership_plans")
    .update({ active: false })
    .eq("id", id);
  if (error) throw error;
}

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
