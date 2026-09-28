export interface CustomerRecord {
  id: string;
  customer_name_enc: string;
  customer_phone_enc?: string | null;
  total_sessions?: number;
  total_spent?: number;
  loyalty_points?: number;
  last_visit?: string | null;
  active_membership_id?: string | null;
  plan_name?: string | null;
}

export interface MembershipPlan {
  id: string;
  name: string;
  price: number;
  duration_days: number;
  discount_percent: number;
  points_multiplier: number;
  free_hours_per_month: number;
  fnb_discount_percent: number;
}

export interface LoyaltySettings {
  enabled: boolean;
  pointsPerRupee: number;
  pointValue: number;
  minRedeem: number;
}

export const DEFAULT_LOYALTY: LoyaltySettings = {
  enabled: true,
  pointsPerRupee: 1,
  pointValue: 0.5,
  minRedeem: 100,
};

export function planBadgeClass(planName?: string | null) {
  const n = (planName ?? "").toLowerCase();
  if (n.includes("platinum"))
    return "bg-purple-100 text-purple-700 dark:bg-purple-500/15 dark:text-purple-300";
  if (n.includes("gold"))
    return "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300";
  if (n.includes("silver")) return "bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300";
  if (n) return "bg-muted text-muted-foreground";
  return "";
}

export function planForCustomer(c: CustomerRecord | null, plans: MembershipPlan[]) {
  if (!c?.plan_name) return null;
  return plans.find((p) => p.name === c.plan_name) ?? null;
}
