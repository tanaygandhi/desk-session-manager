/**
 * Plan tiers (2026-10-04): Free, Delta, Sigma. The database decides what a
 * venue may do (migration 20261004_plan_tiers.sql: plans table, my_plan(),
 * plan_check_* triggers); this mirrors it for the screen -- what to show,
 * what to lock, and what an upgrade adds.
 */

export type PlanCode = "free" | "delta" | "sigma";

export type Feature =
  | "stations"
  | "sessions"
  | "pricing"
  | "services"
  | "bookings"
  | "fnb"
  | "shifts"
  | "staff"
  | "analytics"
  | "invoices"
  | "customers"
  | "addons"
  | "smart_pricing"
  | "online_booking"
  | "rewards"
  | "branches";

export interface PlanSummary {
  code: PlanCode;
  name: string;
  rank: number;
  features: Feature[];
  maxStations: number | null;
  maxBranches: number | null;
  extraBranchPrice: number | null;
}

export interface MyPlan extends PlanSummary {
  stationsUsed: number;
  branchesUsed: number;
  plans: PlanSummary[];
}

/** What a feature is called on screen. */
export const FEATURE_LABELS: Record<Feature, string> = {
  stations: "Stations and live sessions",
  sessions: "Session history",
  pricing: "Rate cards",
  services: "Service menu billing",
  bookings: "Bookings calendar",
  fnb: "Food and drink",
  shifts: "Shifts with cash count",
  staff: "Staff logins",
  analytics: "Analytics",
  invoices: "Invoices",
  customers: "Customer search",
  addons: "Add-on sales",
  smart_pricing: "Happy hours and per-player pricing",
  online_booking: "Online booking page and alerts",
  rewards: "Memberships and loyalty",
  branches: "More branches",
};

/** Dashboard modules (nav-config ModuleKey and the two fixed nav items) to the feature each needs. */
export const NAV_FEATURE: Record<string, Feature> = {
  stations: "stations",
  sessions: "sessions",
  bookings: "bookings",
  fnb: "fnb",
  analytics: "analytics",
  invoices: "invoices",
  staff: "staff",
  rewards: "rewards",
  customers: "customers",
};

const num = (v: unknown): number | null =>
  v == null || !Number.isFinite(Number(v)) ? null : Number(v);

function summaryFrom(raw: Record<string, unknown>): PlanSummary {
  const code = String(raw.code ?? "free") as PlanCode;
  return {
    code,
    name: String(raw.name ?? code),
    rank: Number(raw.rank ?? 1),
    features: (Array.isArray(raw.features) ? raw.features : []).map(String) as Feature[],
    maxStations: num(raw.max_stations),
    maxBranches: num(raw.max_branches),
    extraBranchPrice: num(raw.extra_branch_price),
  };
}

/** my_plan()'s reply, or null when there's none (no venue yet). */
export function planFromReply(reply: unknown): MyPlan | null {
  const r = (Array.isArray(reply) ? reply[0] : reply) as Record<string, unknown> | null;
  if (!r || typeof r !== "object" || !r.code) return null;
  const plans = (Array.isArray(r.plans) ? r.plans : [])
    .map((p) => summaryFrom(p as Record<string, unknown>))
    .sort((a, b) => a.rank - b.rank);
  return {
    ...summaryFrom(r),
    stationsUsed: Number(r.stations_used ?? 0),
    branchesUsed: Number(r.branches_used ?? 0),
    plans,
  };
}

/**
 * Whether the screen offers a feature. Unknown plan (still loading, or the
 * call failed) = allowed: the server still refuses, and a paying venue must
 * never see its tools vanish because a request was slow.
 */
export function planAllows(plan: MyPlan | null | undefined, feature: Feature): boolean {
  return !plan || plan.features.includes(feature);
}

/** The cheapest plan that has a feature. */
export function planFor(plan: MyPlan, feature: Feature): PlanSummary | null {
  return plan.plans.find((p) => p.features.includes(feature)) ?? null;
}

/** The next plan up, or null on the top one. */
export function nextPlan(plan: MyPlan): PlanSummary | null {
  return plan.plans.find((p) => p.rank > plan.rank) ?? null;
}

/** What moving up to `to` adds, in display order. */
export function upgradeAdds(from: PlanSummary, to: PlanSummary): string[] {
  const adds: string[] = [];
  if (to.maxStations == null && from.maxStations != null) adds.push("Unlimited stations");
  else if (to.maxStations != null && (from.maxStations ?? 0) < to.maxStations)
    adds.push(`Up to ${to.maxStations} stations`);
  for (const f of to.features) {
    if (!from.features.includes(f) && f !== "sessions") adds.push(FEATURE_LABELS[f]);
  }
  return adds;
}

/** Whether another station can be added on this plan. */
export function canAddStation(plan: MyPlan | null | undefined): boolean {
  return !plan || plan.maxStations == null || plan.stationsUsed < plan.maxStations;
}

/** The plan refusal the server sent (trigger HINT "plan_required:<feature>"), if this error is one. */
export function isPlanError(err: unknown): boolean {
  const e = err as { hint?: unknown; message?: unknown } | null;
  return (
    (typeof e?.hint === "string" && e.hint.startsWith("plan_required:")) ||
    (typeof e?.message === "string" && / plan\. This venue is on /.test(e.message))
  );
}
