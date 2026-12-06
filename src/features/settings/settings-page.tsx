import { useEffect, useRef, useState } from "react";
import { Settings, Menu, GripVertical, Lock, RotateCcw } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { type SettingsTab } from "@/features/dashboard/screen-url";
import { BranchesTab } from "@/features/branches/branches-tab";
import {
  RateCardsTab,
  StationsSettingsTab,
  StaffTab,
  BusinessProfileTab,
  type RateCard,
  type StaffMember,
  type CafeProfile,
  type SettingsStation,
} from "@/features/settings/settings-tabs";
import { FnbSettingsTab } from "@/features/fnb/fnb-settings-tab";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useAuth } from "@/features/auth/auth-provider";
import { ServicesTab } from "@/features/services/services-settings-tab";
import { type Service, type ServiceCategory } from "@/features/services/types";
import { track } from "@/lib/posthog";
import { OWNER_MFA_REQUIRED_FROM, useMfaState } from "@/features/auth/mfa";
import { MfaSettingsCard } from "@/features/auth/mfa-screens";
import { MODULE_DEFS, type ModuleKey, type ModuleState } from "@/features/dashboard/nav-config";
import { LockedFeature, PlanComparison, PlanTag } from "@/features/plans/plan-ui";
import { NAV_FEATURE, planAllows } from "@/features/plans/plans";
import { TierBadge } from "@/features/plans/tier-badge";
import { usePlan } from "@/features/plans/use-plan";

export function SettingsPage({
  modules,
  onToggle,
  onReorder,
  onReset,
  rateCards,
  setRateCards,
  stations,
  setStations,
  staff,
  setStaff,
  cafeProfile,
  setCafeProfile,
  tab,
  onTabChange,
}: {
  /** Open tab -- kept in the URL by the dashboard (screen-url.ts). */
  tab: SettingsTab;
  onTabChange: (tab: SettingsTab) => void;
  modules: ModuleState[];
  onToggle: (key: ModuleKey, enabled: boolean) => void;
  onReorder: (fromKey: ModuleKey, toKey: ModuleKey) => void;
  onReset: () => void;
  rateCards: RateCard[];
  setRateCards: (fn: (prev: RateCard[]) => RateCard[]) => void;
  stations: SettingsStation[];
  setStations: (fn: (prev: SettingsStation[]) => SettingsStation[]) => void;
  staff: StaffMember[];
  setStaff: (fn: (prev: StaffMember[]) => StaffMember[]) => void;
  cafeProfile: CafeProfile;
  setCafeProfile: (fn: (prev: CafeProfile) => CafeProfile) => void;
}) {
  const [dragKey, setDragKey] = useState<ModuleKey | null>(null);
  const [overKey, setOverKey] = useState<ModuleKey | null>(null);
  // "sessions" is no longer its own nav item (merged into the Stations
  // History sub-tab), so it's hidden here even though it stays a real
  // ModuleKey underneath for persisted configs.
  const visibleModules = modules.filter((m) => m.key !== "sessions");
  const plan = usePlan();
  // Owned here rather than lifted to Dashboard -- nothing outside Settings
  // needs this particular copy (the live checkout flow already fetches its
  // own service/category state where it's used).
  const [serviceCategories, setServiceCategories] = useState<ServiceCategory[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  // Phones show the tabs as one swiping row: keep the open one in view
  // (a link straight to Settings > Plan would otherwise land off-screen).
  const tabsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    tabsRef.current
      ?.querySelector<HTMLElement>('[role="tab"][data-state="active"]')
      ?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [tab]);

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Configure modules, rate cards, stations, menu items, staff, and your business profile.
        </p>
      </div>

      <Tabs
        value={tab}
        onValueChange={(v) => {
          track("settings_tab_viewed", { tab: v });
          onTabChange(v as SettingsTab);
        }}
        className="w-full"
      >
        {/* Phones: one swiping row of 44px tabs, like the Stations filters
            (wrapped, they made four rows of 28px tabs). Wider screens wrap;
            h-auto because the base pill is a fixed 36px. */}
        <TabsList
          ref={tabsRef}
          className="mb-6 h-auto w-full justify-start gap-1 overflow-x-auto [scrollbar-width:none] sm:w-auto sm:flex-wrap sm:gap-y-1 sm:overflow-visible [&::-webkit-scrollbar]:hidden [&>button]:min-h-11 [&>button]:shrink-0 sm:[&>button]:min-h-0"
        >
          <TabsTrigger value="modules">Modules</TabsTrigger>
          <TabsTrigger value="rates">Rate Cards</TabsTrigger>
          <TabsTrigger value="services">Services</TabsTrigger>
          <TabsTrigger value="stations">Stations</TabsTrigger>
          <TabsTrigger value="fnb">Menu Items</TabsTrigger>
          <TabsTrigger value="staff">Staff</TabsTrigger>
          <TabsTrigger value="business">Business Profile</TabsTrigger>
          <TabsTrigger value="branches">Branches</TabsTrigger>
          <TabsTrigger value="security">Security</TabsTrigger>
          <TabsTrigger value="plan" className="gap-1.5">
            {plan && <TierBadge code={plan.code} size={14} />}
            Plan
          </TabsTrigger>
        </TabsList>

        <TabsContent value="modules" className="mt-0">
          <div className="mb-4">
            <h2 className="text-lg font-semibold tracking-tight">Manage Modules</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Enable or disable modules to customize your sidebar navigation. Drag to reorder.
            </p>
          </div>

          <div className="space-y-2">
            {visibleModules.map((m) => {
              const def = MODULE_DEFS[m.key];
              const Icon = def.icon;
              const isDragging = dragKey === m.key;
              const isOver = overKey === m.key && dragKey && dragKey !== m.key;
              return (
                <div
                  key={m.key}
                  draggable={!def.locked}
                  onDragStart={(e) => {
                    if (def.locked) return;
                    setDragKey(m.key);
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onDragOver={(e) => {
                    if (!dragKey || def.locked) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    setOverKey(m.key);
                  }}
                  onDragLeave={() => setOverKey((k) => (k === m.key ? null : k))}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragKey && !def.locked) onReorder(dragKey, m.key);
                    setDragKey(null);
                    setOverKey(null);
                  }}
                  onDragEnd={() => {
                    setDragKey(null);
                    setOverKey(null);
                  }}
                  className={cn(
                    "flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-3 transition-colors",
                    !def.locked && "hover:border-foreground/30",
                    isDragging && "opacity-50",
                    isOver && "border-primary ring-2 ring-primary/20",
                  )}
                >
                  <div
                    className={cn(
                      "flex h-8 w-6 shrink-0 items-center justify-center text-muted-foreground",
                      def.locked
                        ? "cursor-not-allowed opacity-40"
                        : "cursor-grab active:cursor-grabbing",
                    )}
                    aria-hidden
                  >
                    <GripVertical className="h-4 w-4" />
                  </div>

                  <div className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-muted text-foreground">
                    <Icon className="h-4 w-4" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium">{def.label}</span>
                      {def.locked && (
                        <Badge variant="secondary" className="rounded-full px-2 py-0 text-[10px]">
                          Required
                        </Badge>
                      )}
                      <PlanTag feature={NAV_FEATURE[m.key]} plan={plan} />
                    </div>
                    <p className="truncate text-xs text-muted-foreground">{def.description}</p>
                  </div>

                  <div className="shrink-0">
                    {def.locked ? (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <div
                            className="grid h-8 w-8 place-items-center rounded-md text-muted-foreground"
                            aria-label="Locked"
                          >
                            <Lock className="h-4 w-4" />
                          </div>
                        </TooltipTrigger>
                        <TooltipContent side="left" className="max-w-56">
                          {def.label} is a core module and can’t be turned off or reordered.
                        </TooltipContent>
                      </Tooltip>
                    ) : (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <div>
                            <Switch
                              checked={m.enabled && planAllows(plan, NAV_FEATURE[m.key])}
                              disabled={!planAllows(plan, NAV_FEATURE[m.key])}
                              onCheckedChange={(v) => onToggle(m.key, v)}
                              aria-label={`Toggle ${def.label}`}
                            />
                          </div>
                        </TooltipTrigger>
                        <TooltipContent side="left" className="max-w-56">
                          {m.enabled ? "Hide" : "Show"} “{def.label}” in the sidebar and mobile nav.
                          Turning it off doesn’t delete any data.
                        </TooltipContent>
                      </Tooltip>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-6">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onReset}
                  className="text-muted-foreground"
                >
                  <RotateCcw className="mr-2 h-3.5 w-3.5" />
                  Reset to Default
                </Button>
              </TooltipTrigger>
              <TooltipContent side="right" className="max-w-56">
                Restores the original module list and order. Your data stays untouched.
              </TooltipContent>
            </Tooltip>
          </div>
        </TabsContent>

        <TabsContent value="rates" className="mt-0">
          <RateCardsTab
            rateCards={rateCards}
            setRateCards={setRateCards}
            currency={cafeProfile.currency}
            tenantGraceMinutes={cafeProfile.gracePeriodMinutes}
          />
        </TabsContent>
        <TabsContent value="services" className="mt-0">
          <ServicesTab
            categories={serviceCategories}
            setCategories={setServiceCategories}
            services={services}
            setServices={setServices}
          />
        </TabsContent>
        <TabsContent value="stations" className="mt-0">
          <StationsSettingsTab stations={stations} setStations={setStations} />
        </TabsContent>
        <TabsContent value="fnb" className="mt-0">
          {plan && !planAllows(plan, "fnb") ? (
            <LockedFeature feature="fnb" plan={plan} />
          ) : (
            <FnbSettingsTab />
          )}
        </TabsContent>
        <TabsContent value="staff" className="mt-0">
          {plan && !planAllows(plan, "staff") ? (
            <LockedFeature feature="staff" plan={plan} />
          ) : (
            <StaffTab staff={staff} setStaff={setStaff} />
          )}
        </TabsContent>
        <TabsContent value="business" className="mt-0">
          <BusinessProfileTab profile={cafeProfile} setProfile={setCafeProfile} />
        </TabsContent>
        <TabsContent value="branches" className="mt-0">
          {plan && !planAllows(plan, "branches") ? (
            <LockedFeature feature="branches" plan={plan} />
          ) : (
            <BranchesTab />
          )}
        </TabsContent>
        <TabsContent value="security" className="mt-0">
          <SecuritySettings />
        </TabsContent>
        <TabsContent value="plan" className="mt-0">
          {plan ? (
            <PlanComparison plan={plan} />
          ) : (
            <p className="text-sm text-muted-foreground">Loading your plan…</p>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}

/** Settings → Security: this account's two-factor authentication. */
function SecuritySettings() {
  const { session, profile } = useAuth();
  const mfa = useMfaState(session?.access_token ?? null);
  const isOwner = profile?.role === "owner";
  if (!mfa.state)
    return mfa.error ? (
      <p className="text-sm text-destructive">{mfa.error}</p>
    ) : (
      <div className="h-32 max-w-lg animate-pulse rounded-xl bg-muted" />
    );
  return (
    <MfaSettingsCard
      enabled={mfa.state.hasVerifiedFactor}
      factorId={mfa.state.factorId}
      onChanged={() => mfa.refresh()}
      // Owners can't switch it off once it's required for them.
      canRemove={!isOwner || Date.now() < OWNER_MFA_REQUIRED_FROM.getTime()}
    />
  );
}
