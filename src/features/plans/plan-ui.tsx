/**
 * Plan tiers on screen (2026-10-04): the header badge with its upgrade panel,
 * the card a locked feature shows, and the comparison in Settings > Plan.
 * Rules are in plans.ts. Upgrades are requested, not bought, until pricing
 * goes live: the request reaches the BYOB team through the suggestions box.
 */
import { useState } from "react";
import { ArrowUpRight, Check, Lock, Minus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAuth } from "@/features/auth/auth-provider";
import { submitSuggestion } from "@/features/suggestions/api";
import { formatMoney } from "@/lib/currency";
import { cn } from "@/lib/utils";

import {
  FEATURE_LABELS,
  nextPlan,
  planFor,
  upgradeAdds,
  type Feature,
  type MyPlan,
  type PlanSummary,
} from "./plans";
import { TierBadge } from "./tier-badge";
import { usePlan } from "./use-plan";

/** Owners and managers can ask for an upgrade; staff are told who can. */
function useCanUpgrade(): boolean {
  const { profile } = useAuth();
  return profile?.role === "owner" || profile?.role === "manager";
}

function stationLine(p: { maxStations: number | null }): string {
  return p.maxStations == null ? "Unlimited stations" : `Up to ${p.maxStations} stations`;
}

/** "Ask to upgrade to Delta": sends the request to the BYOB team. */
export function UpgradeButton({
  to,
  className,
  size = "sm",
}: {
  to: PlanSummary;
  className?: string;
  size?: "sm" | "default";
}) {
  const canUpgrade = useCanUpgrade();
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  if (!canUpgrade) {
    return (
      <p className={cn("text-xs text-muted-foreground", className)}>
        Ask the owner to move this venue to {to.name}.
      </p>
    );
  }
  return (
    <Button
      size={size}
      className={cn("h-11 gap-1.5 sm:h-9", className)}
      disabled={state !== "idle"}
      onClick={async () => {
        setState("sending");
        try {
          await submitSuggestion({
            category: "idea",
            message: `Upgrade request: please move this venue to the ${to.name} plan.`,
            screen: "plan",
          });
          setState("sent");
          toast.success(`Upgrade to ${to.name} requested`, {
            description: "The BYOB team will get in touch to switch it on.",
          });
        } catch (err) {
          setState("idle");
          toast.error("Couldn't send the request", { description: (err as Error)?.message });
        }
      }}
    >
      <TierBadge code={to.code} size={16} />
      {state === "sent"
        ? "Upgrade requested"
        : state === "sending"
          ? "Sending…"
          : `Ask to upgrade to ${to.name}`}
    </Button>
  );
}

function AddsList({ items }: { items: string[] }) {
  return (
    <ul className="space-y-1">
      {items.map((t) => (
        <li key={t} className="flex items-start gap-2 text-sm">
          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          {t}
        </li>
      ))}
    </ul>
  );
}

/** The header badge: the plan at a glance, and what the next one adds. */
export function PlanMenu({ onComparePlans }: { onComparePlans: () => void }) {
  const plan = usePlan();
  if (!plan) return null;
  const next = nextPlan(plan);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`${plan.name} plan`}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-1.5 text-sm font-semibold transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:pr-2.5"
        >
          <TierBadge code={plan.code} size={22} />
          <span className="hidden sm:inline">{plan.name}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(92vw,22rem)] p-0">
        <div className="flex items-center gap-3 px-4 py-3">
          <TierBadge code={plan.code} size={36} />
          <div className="min-w-0">
            <div className="text-sm font-semibold">{plan.name} plan</div>
            <div className="text-xs text-muted-foreground">
              {plan.maxStations == null
                ? `${plan.stationsUsed} stations · no limit`
                : `${plan.stationsUsed} of ${plan.maxStations} stations used`}
            </div>
          </div>
        </div>
        {next ? (
          <div className="border-t border-border px-4 py-3">
            <div className="mb-2 text-sm font-semibold">{next.name} adds</div>
            <AddsList items={upgradeAdds(plan, next)} />
            <UpgradeButton to={next} className="mt-3 w-full" />
          </div>
        ) : (
          <div className="border-t border-border px-4 py-3 text-sm text-muted-foreground">
            Everything BYOB does is on.
            {plan.extraBranchPrice != null &&
              ` Each extra branch is ${formatMoney(plan.extraBranchPrice)} a month.`}
          </div>
        )}
        <div className="border-t border-border px-2 py-1.5">
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-between"
            onClick={onComparePlans}
          >
            Compare plans
            <ArrowUpRight className="h-4 w-4" />
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** What a screen shows instead of a feature this plan doesn't have. */
export function LockedFeature({ feature, plan }: { feature: Feature; plan: MyPlan }) {
  const needed = planFor(plan, feature);
  if (!needed) return null;
  return (
    <div className="mx-auto max-w-md rounded-xl border border-border bg-card p-6 text-center">
      <div className="mx-auto mb-3 grid h-12 w-12 place-items-center">
        <TierBadge code={needed.code} size={48} />
      </div>
      <h2 className="text-base font-semibold">{FEATURE_LABELS[feature]}</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Included in {needed.name}. This venue is on {plan.name}. Upgrading switches it on straight
        away, and nothing you've set up changes.
      </p>
      <div className="mt-4 text-left">
        <AddsList items={upgradeAdds(plan, needed)} />
      </div>
      <UpgradeButton to={needed} className="mt-4 w-full" />
    </div>
  );
}

/** A small "Sigma" tag for a single locked control (a toggle, a field). */
export function PlanTag({ feature, plan }: { feature: Feature; plan: MyPlan | null }) {
  if (!plan || plan.features.includes(feature)) return null;
  const needed = planFor(plan, feature);
  if (!needed) return null;
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-border px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
      <Lock className="h-3 w-3" aria-hidden />
      {needed.name}
    </span>
  );
}

const COMPARE_ROWS: Feature[] = [
  "stations",
  "pricing",
  "services",
  "bookings",
  "fnb",
  "shifts",
  "staff",
  "analytics",
  "invoices",
  "customers",
  "addons",
  "smart_pricing",
  "online_booking",
  "rewards",
  "branches",
];

/** Settings > Plan: this venue's plan against the others. */
export function PlanComparison({ plan }: { plan: MyPlan }) {
  const next = nextPlan(plan);
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <TierBadge code={plan.code} size={40} />
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold tracking-tight">You're on {plan.name}</h2>
          <p className="text-sm text-muted-foreground">
            {plan.maxStations == null
              ? `${plan.stationsUsed} stations, no limit.`
              : `${plan.stationsUsed} of ${plan.maxStations} stations used.`}{" "}
            Plans are per branch.
          </p>
        </div>
        {next && <UpgradeButton to={next} />}
      </div>

      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[30rem] text-sm">
          <thead>
            <tr className="border-b border-border">
              <th className="px-3 py-3 text-left font-medium text-muted-foreground">Feature</th>
              {plan.plans.map((p) => (
                <th
                  key={p.code}
                  scope="col"
                  className={cn(
                    "px-3 py-3 text-center font-semibold",
                    p.code === plan.code && "bg-muted/60",
                  )}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <TierBadge code={p.code} size={18} />
                    {p.name}
                  </span>
                  {p.code === plan.code && (
                    <div className="text-[11px] font-normal text-muted-foreground">Your plan</div>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {COMPARE_ROWS.map((f) => (
              <tr key={f} className="border-b border-border last:border-0">
                <th scope="row" className="px-3 py-2 text-left font-normal">
                  {FEATURE_LABELS[f]}
                </th>
                {plan.plans.map((p) => (
                  <td
                    key={p.code}
                    className={cn("px-3 py-2 text-center", p.code === plan.code && "bg-muted/60")}
                  >
                    {f === "stations" ? (
                      <span className="text-xs">{stationLine(p)}</span>
                    ) : f === "branches" && p.features.includes(f) && p.extraBranchPrice != null ? (
                      <span className="text-xs">
                        +{formatMoney(p.extraBranchPrice)} / branch / month
                      </span>
                    ) : p.features.includes(f) ? (
                      <Check
                        className="mx-auto h-4 w-4 text-emerald-600 dark:text-emerald-400"
                        aria-label="Included"
                      />
                    ) : (
                      <Minus
                        className="mx-auto h-4 w-4 text-muted-foreground/60"
                        aria-label="Not included"
                      />
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
