import { useEffect, useState } from "react";
import { BarChart3, Users, Plus, Trash2, Star, CreditCard, Flag } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  type LoyaltySettings,
  type MembershipPlan,
  planBadgeClass,
} from "@/features/membership/model";
import { priceText, useCurrency } from "@/lib/currency";
import {
  GENEROUS_RETURN_PERCENT,
  loyaltyError,
  loyaltyReturnPercent,
  planError,
} from "@/features/membership/rules";

const REWARD_FEATURES = [
  {
    icon: CreditCard,
    title: "Membership Plans",
    desc: "Create tiered membership plans with perks and discounts",
  },
  {
    icon: BarChart3,
    title: "Membership Report",
    desc: "Track active members, renewals, and churn",
  },
  { icon: Flag, title: "Loyalty Program", desc: "Points-based rewards for repeat customers" },
  {
    icon: Users,
    title: "Customer Details",
    desc: "Customer profiles, visit history, and preferences",
  },
];

export function RewardsView({
  plans,
  loyalty,
  onSaveLoyalty,
  onCreatePlan,
  onUpdatePlan,
  onDeletePlan,
}: {
  plans: MembershipPlan[];
  loyalty: LoyaltySettings;
  /** Resolves true once saved. */
  onSaveLoyalty: (next: LoyaltySettings) => Promise<boolean>;
  onCreatePlan: (plan: Omit<MembershipPlan, "id">) => Promise<void>;
  onUpdatePlan: (plan: MembershipPlan) => Promise<void>;
  onDeletePlan: (id: string) => Promise<void>;
}) {
  const cur = useCurrency();
  const [tab, setTab] = useState("plans");
  const [editing, setEditing] = useState<MembershipPlan | null>(null);
  const [draft, setDraft] = useState<LoyaltySettings>(loyalty);
  const [deletePlan, setDeletePlan] = useState<MembershipPlan | null>(null);

  useEffect(() => setDraft(loyalty), [loyalty]);

  const blankPlan = (): MembershipPlan => ({
    id: `plan-${Date.now()}`,
    name: "",
    price: 0,
    duration_days: 30,
    discount_percent: 0,
    points_multiplier: 1,
    free_hours_per_month: 0,
    fnb_discount_percent: 0,
  });

  const [savingPlan, setSavingPlan] = useState(false);
  const savePlan = async () => {
    if (!editing) return;
    const invalid = planError(editing);
    if (invalid) {
      toast.error(invalid);
      return;
    }
    const exists = plans.some((p) => p.id === editing.id);
    setSavingPlan(true);
    try {
      if (exists) {
        await onUpdatePlan(editing);
      } else {
        const { id, ...fields } = editing;
        await onCreatePlan(fields);
      }
      toast.success(`${editing.name} saved`);
      setEditing(null);
    } catch (err) {
      toast.error((err as Error)?.message || "Could not save plan");
    } finally {
      setSavingPlan(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-100 dark:bg-indigo-500/15">
            <Star className="h-5 w-5 text-indigo-600 dark:text-indigo-300" />
          </span>
          <h1 className="text-2xl font-semibold tracking-tight">Rewards</h1>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          Membership plans and loyalty point settings
        </p>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="w-full justify-start overflow-x-auto sm:w-auto">
          <TabsTrigger value="plans">Membership Plans</TabsTrigger>
          <TabsTrigger value="loyalty">Loyalty</TabsTrigger>
        </TabsList>

        {/* ---- Membership plans ---- */}
        <TabsContent value="plans" className="mt-5 space-y-4">
          <div className="flex justify-end">
            <Button size="sm" onClick={() => setEditing(blankPlan())}>
              <Plus className="mr-1 h-4 w-4" />
              New plan
            </Button>
          </div>
          {plans.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="p-8 text-center text-sm text-muted-foreground">
                No membership plans yet. Click “New plan” to create one.
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {plans.map((p) => (
                <Card key={p.id}>
                  <CardContent className="space-y-3 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <Badge
                        className={cn(
                          "rounded-full border-transparent px-2.5 py-0.5 text-[11px] font-medium",
                          planBadgeClass(p.name),
                        )}
                      >
                        {p.name}
                      </Badge>
                      <span className="text-lg font-semibold tabular-nums">
                        {cur}
                        {p.price}
                      </span>
                    </div>
                    <ul className="space-y-1 text-xs text-muted-foreground">
                      <li>{p.duration_days} days validity</li>
                      <li>{p.discount_percent}% session discount</li>
                      <li>{p.points_multiplier}x loyalty points</li>
                      <li>{p.free_hours_per_month}h free per month</li>
                      <li>{p.fnb_discount_percent}% F&B discount</li>
                    </ul>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        className="flex-1"
                        onClick={() => setEditing(p)}
                      >
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive"
                        aria-label={`Delete the ${p.name} plan`}
                        onClick={() => setDeletePlan(p)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          {/* In-app confirm like every other delete (it was the browser's pop-up, QA R12). */}
          <Dialog open={!!deletePlan} onOpenChange={(o) => !o && setDeletePlan(null)}>
            <DialogContent className="sm:max-w-sm">
              <DialogHeader>
                <DialogTitle>Delete the {deletePlan?.name} plan?</DialogTitle>
              </DialogHeader>
              <p className="text-sm text-muted-foreground">
                New customers can't join it after this. This can't be undone.
              </p>
              <DialogFooter className="gap-2">
                <Button variant="outline" onClick={() => setDeletePlan(null)}>
                  Keep
                </Button>
                <Button
                  variant="destructive"
                  onClick={async () => {
                    const p = deletePlan;
                    setDeletePlan(null);
                    if (!p) return;
                    try {
                      await onDeletePlan(p.id);
                      toast.success(`${p.name} removed`);
                    } catch (err) {
                      toast.error((err as Error)?.message || "Could not remove plan");
                    }
                  }}
                >
                  Delete plan
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
            <DialogContent className="sm:max-w-md">
              {editing && (
                <>
                  <DialogHeader>
                    <DialogTitle>
                      {plans.some((p) => p.id === editing.id) ? "Edit plan" : "New plan"}
                    </DialogTitle>
                  </DialogHeader>
                  <div className="grid grid-cols-2 gap-3 py-1">
                    <div className="col-span-2 space-y-1.5">
                      <Label>Plan name</Label>
                      <Input
                        value={editing.name}
                        onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                        placeholder="e.g. Gold"
                      />
                    </div>
                    {(
                      [
                        ["price", `Price ${cur.trim()}`],
                        ["duration_days", "Duration (days)"],
                        ["discount_percent", "Session discount %"],
                        ["points_multiplier", "Points multiplier"],
                        ["free_hours_per_month", "Free hours / month"],
                        ["fnb_discount_percent", "F&B discount %"],
                      ] as const
                    ).map(([key, label]) => (
                      <div key={key} className="space-y-1.5">
                        <Label>{label}</Label>
                        <Input
                          type="number"
                          min={0}
                          step={key === "points_multiplier" ? 0.5 : 1}
                          value={editing[key]}
                          onChange={(e) =>
                            setEditing({ ...editing, [key]: Number(e.target.value) || 0 })
                          }
                        />
                      </div>
                    ))}
                  </div>
                  <DialogFooter className="gap-2">
                    <Button
                      variant="outline"
                      onClick={() => setEditing(null)}
                      disabled={savingPlan}
                    >
                      Cancel
                    </Button>
                    <Button onClick={savePlan} disabled={savingPlan}>
                      {savingPlan ? "Saving…" : "Save plan"}
                    </Button>
                  </DialogFooter>
                </>
              )}
            </DialogContent>
          </Dialog>
        </TabsContent>

        {/* ---- Loyalty settings ---- */}
        <TabsContent value="loyalty" className="mt-5">
          <Card>
            <CardContent className="space-y-5 p-5">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium">Loyalty program</div>
                  <p className="text-xs text-muted-foreground">
                    Customers earn points on every paid session
                  </p>
                </div>
                <Switch
                  checked={draft.enabled}
                  onCheckedChange={(v) => setDraft({ ...draft, enabled: v })}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                {(
                  [
                    ["pointsPerRupee", `Points per ${cur}1 spent`, 0.1],
                    ["pointValue", `${cur.trim()} value per point`, 0.1],
                    ["minRedeem", "Min points to redeem", 10],
                  ] as const
                ).map(([key, label, step]) => (
                  <div key={key} className="space-y-1.5">
                    <Label>{label}</Label>
                    <Input
                      type="number"
                      min={0}
                      step={step}
                      value={draft[key]}
                      onChange={(e) => setDraft({ ...draft, [key]: Number(e.target.value) || 0 })}
                    />
                  </div>
                ))}
              </div>

              <div className="rounded-lg border border-border bg-muted/40 p-4 text-sm">
                <div className="text-xs uppercase tracking-wider text-muted-foreground">
                  Example
                </div>
                <p className="mt-1 text-muted-foreground">
                  A {cur}500 bill earns{" "}
                  <span className="font-medium text-foreground">
                    {Math.floor(500 * draft.pointsPerRupee)} pts
                  </span>{" "}
                  (worth {cur}
                  {priceText(500 * draft.pointsPerRupee * draft.pointValue)}): that's{" "}
                  <span className="font-medium text-foreground">
                    {loyaltyReturnPercent(draft)}%
                  </span>{" "}
                  of every bill given back.
                  {(() => {
                    const best = [...plans].sort(
                      (a, b) => b.points_multiplier - a.points_multiplier,
                    )[0];
                    return best && best.points_multiplier > 1
                      ? ` ${best.name} members earn ${best.points_multiplier}x.`
                      : "";
                  })()}
                </p>
              </div>

              {loyaltyReturnPercent(draft) > GENEROUS_RETURN_PERCENT && (
                <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
                  These settings give back more than {GENEROUS_RETURN_PERCENT}% of every bill. Most
                  venues give back 1–5%. You can still save them.
                </p>
              )}

              <div className="flex justify-end">
                <Button
                  onClick={async () => {
                    const invalid = loyaltyError(draft);
                    if (invalid) {
                      toast.error(invalid);
                      return;
                    }
                    if (await onSaveLoyalty(draft)) toast.success("Loyalty settings saved");
                  }}
                >
                  Save settings
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
