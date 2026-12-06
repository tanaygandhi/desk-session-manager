/**
 * Onboarding step 3, "Set up" (2026-10-11, Impeccable onboard). One screen
 * that creates the stations, confirms the starter prices and sets GST, so a
 * new owner lands on a board with their own stations on it. It used to be a
 * free-text "Workspace URL" that was never saved, then an empty station list.
 * Rules are in venue-setup-model.ts.
 */
import { useEffect, useMemo, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { toast } from "sonner";

import { type RateCard } from "@/features/settings/settings-tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { fetchMyPlan } from "@/features/plans/use-plan";
import { priceSuffix } from "@/features/sessions/billing-choice";
import { type Service } from "@/features/services/types";
import {
  createRateCard,
  createStation,
  fetchDeviceTypeOptions,
  fetchRateCards,
  fetchServices,
  fetchSettingsStations,
  fetchTenant,
  saveTenantTax,
  updateRateCard,
  updateService,
  type DeviceTypeOption,
} from "@/features/settings/api";
import type { SettingsStation } from "@/features/settings/settings-tabs";
import { blockMinutesFor } from "@/lib/billing";

import {
  MAX_PRICES,
  canAddMore,
  gstinError,
  priceError,
  starterCounts,
  stationNames,
  taxRateError,
  totalStations,
  type PriceItem,
  type StarterStation,
} from "./venue-setup-model";

/** Shown when a business type comes with no prices at all ("Other"). */
const FALLBACK_ID = "__hourly";

export function VenueSetupStep({
  bizName,
  starters,
  serviceBased,
  onDone,
}: {
  bizName: string;
  starters: StarterStation[];
  /** Salons, spas, repair: prices are services, not rate cards. */
  serviceBased: boolean;
  /** Called once everything is saved, with the venue's Workspace ID. */
  onDone: (workspaceId: string) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [types, setTypes] = useState<DeviceTypeOption[]>([]);
  const [existing, setExisting] = useState<SettingsStation[]>([]);
  const [cards, setCards] = useState<RateCard[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [maxStations, setMaxStations] = useState<number | null>(null);
  const [planName, setPlanName] = useState<string | null>(null);

  const [counts, setCounts] = useState<Record<string, number>>({});
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [gstOn, setGstOn] = useState(true);
  const [gstRate, setGstRate] = useState("18");
  const [gstin, setGstin] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const [t, st, rc, sv, plan] = await Promise.all([
          fetchDeviceTypeOptions(),
          fetchSettingsStations(),
          fetchRateCards(),
          fetchServices().catch(() => [] as Service[]),
          fetchMyPlan().catch(() => null),
        ]);
        if (!live) return;
        setTypes(t);
        setExisting(st);
        setCards(rc.filter((c) => !c.isHappyHour));
        setServices(sv.filter((s) => s.active !== false));
        setMaxStations(plan?.maxStations ?? null);
        setPlanName(plan?.name ?? null);
        // Stations made on an earlier try count towards the starting numbers.
        const start = starterCounts(
          starters,
          t.map((x) => x.name),
        );
        for (const s of st) {
          const name = t.find((x) => x.id === s.deviceTypeId)?.name;
          if (name) start[name] = Math.max(start[name] ?? 0, countOf(st, s.deviceTypeId));
        }
        const cap = plan?.maxStations ?? null;
        setCounts(cap == null ? start : clampTo(start, cap));
      } catch (err) {
        console.error("[Onboarding] Loading the starter setup failed:", err);
        toast.error("Couldn't load your starter setup", {
          description: "Check your connection and reload the page.",
        });
      } finally {
        if (live) setLoading(false);
      }
    })();
    return () => {
      live = false;
    };
    // starters is fixed for this step
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const priceItems: PriceItem[] = useMemo(() => {
    const items: PriceItem[] = serviceBased
      ? services.map((s) => ({
          kind: "service" as const,
          id: s.id,
          label: s.name,
          suffix: "",
          price: s.price,
        }))
      : cards.map((c) => ({
          kind: "rate" as const,
          id: c.id,
          label: c.label,
          suffix: priceSuffix(blockMinutesFor(c.label, c.unit)),
          price: c.pricePerUnit,
        }));
    if (items.length > 0) return items.slice(0, MAX_PRICES);
    return [{ kind: "rate", id: FALLBACK_ID, label: "Regular", suffix: "/hr", price: 100 }];
  }, [cards, services, serviceBased]);

  const priceText = (p: PriceItem) => prices[p.id] ?? String(p.price);
  const total = totalStations(counts);
  const atLimit = !canAddMore(counts, maxStations);
  const errors = {
    prices: Object.fromEntries(priceItems.map((p) => [p.id, priceError(priceText(p))])),
    rate: gstOn ? taxRateError(gstRate) : null,
    gstin: gstinError(gstin),
    stations: total === 0 ? "Add at least one station" : null,
  };
  const hasError =
    Object.values(errors.prices).some(Boolean) ||
    !!errors.rate ||
    !!errors.gstin ||
    !!errors.stations;

  const step = (type: string, by: number) =>
    setCounts((c) => ({ ...c, [type]: Math.max(0, (c[type] ?? 0) + by) }));

  const save = async () => {
    setShowErrors(true);
    if (hasError || saving) return;
    setSaving(true);
    try {
      // Stations: only the shortfall per type, so a retry never duplicates.
      const current = await fetchSettingsStations();
      let order = current.length;
      for (const t of types) {
        const want = counts[t.name] ?? 0;
        const have = countOf(current, t.id);
        const names = stationNames(
          t.name,
          Math.max(0, want - have),
          starters,
          current.map((s) => s.name),
        );
        for (const name of names) {
          order += 1;
          await createStation({
            name,
            type: t.name as SettingsStation["type"],
            sortOrder: order,
            deviceTypeId: t.id,
          });
        }
      }
      // Prices that changed.
      for (const p of priceItems) {
        const value = Number(priceText(p));
        if (p.id === FALLBACK_ID) {
          await createRateCard(
            {
              id: "",
              label: "Regular",
              description: "Hourly rate",
              pricePerUnit: value,
              unit: "per hour",
              applicableTo: [],
            } as RateCard,
            1,
          );
          continue;
        }
        if (value === p.price) continue;
        if (p.kind === "rate") {
          const card = cards.find((c) => c.id === p.id);
          if (card) await updateRateCard({ ...card, pricePerUnit: value });
        } else {
          const svc = services.find((s) => s.id === p.id);
          if (svc) await updateService({ ...svc, price: value });
        }
      }
      await saveTenantTax({
        taxEnabled: gstOn,
        taxRate: gstOn ? Number(gstRate) : 0,
        gstin: gstin.trim() ? gstin.trim().toUpperCase() : null,
      });
      const tenant = await fetchTenant();
      onDone(String(tenant?.slug ?? ""));
    } catch (err) {
      console.error("[Onboarding] Saving the setup failed:", err);
      toast.error("Couldn't finish setting up", {
        description: `${(err as Error)?.message ?? "Please try again."} Anything already saved is kept, so you can just try again.`,
      });
      // Pick up whatever did save, so the retry only does the rest.
      void Promise.all([fetchSettingsStations(), fetchRateCards()])
        .then(([st, rc]) => {
          setExisting(st);
          setCards(rc.filter((c) => !c.isHappyHour));
        })
        .catch(() => {});
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight [overflow-wrap:anywhere] sm:text-3xl">
        Set up {bizName}
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Three quick checks and you&apos;re ready to open. You can change all of it later in
        Settings.
      </p>

      {loading ? (
        <div className="mt-8 space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full rounded-lg" />
          ))}
        </div>
      ) : (
        <div className="mt-8 divide-y divide-border">
          {/* Stations */}
          <section aria-labelledby="setup-stations" className="pb-6">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="setup-stations" className="text-base font-semibold">
                Stations
              </h2>
              <span className="text-sm tabular-nums text-muted-foreground">
                {maxStations == null
                  ? `${total} in total`
                  : `${total} of ${maxStations}${planName ? ` on ${planName}` : ""}`}
              </span>
            </div>
            <ul className="mt-3 space-y-2">
              {types.map((t) => {
                const n = counts[t.name] ?? 0;
                const names = stationNames(
                  t.name,
                  n,
                  starters,
                  existing.filter((s) => s.deviceTypeId !== t.id).map((s) => s.name),
                );
                return (
                  <li key={t.id} className="flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium">{t.name}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        {n === 0 ? "None" : names.join(", ")}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-11 w-11"
                        onClick={() => step(t.name, -1)}
                        disabled={n === 0}
                        aria-label={`One fewer ${t.name}`}
                      >
                        <Minus className="h-4 w-4" />
                      </Button>
                      <span
                        className="w-8 text-center text-base font-semibold tabular-nums"
                        aria-live="polite"
                      >
                        {n}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-11 w-11"
                        onClick={() => step(t.name, 1)}
                        disabled={atLimit}
                        aria-label={`One more ${t.name}`}
                      >
                        <Plus className="h-4 w-4" />
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
            {atLimit && maxStations != null && (
              <p className="mt-3 text-xs text-muted-foreground">
                {planName ?? "Your plan"} includes up to {maxStations} stations. Upgrade from the
                plan badge at the top any time to add more.
              </p>
            )}
            {showErrors && errors.stations && (
              <p className="mt-3 text-xs text-destructive">{errors.stations}</p>
            )}
          </section>

          {/* Prices */}
          <section aria-labelledby="setup-prices" className="py-6">
            <h2 id="setup-prices" className="text-base font-semibold">
              {serviceBased ? "Service prices" : "Prices"}
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {priceItems[0]?.id === FALLBACK_ID
                ? "What you charge per hour. Add per-session prices later in Settings → Rate Cards."
                : `Starter prices. Change them to yours now, or later in Settings → ${
                    serviceBased ? "Services" : "Rate Cards"
                  }.`}
            </p>
            <ul className="mt-3 space-y-2">
              {priceItems.map((p) => {
                const err = showErrors ? errors.prices[p.id] : null;
                return (
                  <li key={p.id}>
                    <div className="flex items-center gap-3">
                      <Label
                        htmlFor={`price-${p.id}`}
                        className="min-w-0 flex-1 text-sm font-medium [overflow-wrap:anywhere]"
                      >
                        {p.label}
                      </Label>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="text-sm text-muted-foreground">₹</span>
                        <Input
                          id={`price-${p.id}`}
                          inputMode="decimal"
                          value={priceText(p)}
                          onChange={(e) =>
                            setPrices((v) => ({
                              ...v,
                              [p.id]: e.target.value.replace(/[^\d.]/g, "").slice(0, 8),
                            }))
                          }
                          aria-invalid={!!err}
                          className="h-11 w-24 text-right tabular-nums"
                        />
                        <span className="w-16 text-xs text-muted-foreground">
                          {p.suffix.trim() || "each"}
                        </span>
                      </div>
                    </div>
                    {err && <p className="mt-1 text-right text-xs text-destructive">{err}</p>}
                  </li>
                );
              })}
            </ul>
          </section>

          {/* GST */}
          <section aria-labelledby="setup-gst" className="pt-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 id="setup-gst" className="text-base font-semibold">
                  GST
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  {gstOn ? "Added on top of your prices on every bill." : "Bills won't add GST."}
                </p>
              </div>
              <Switch checked={gstOn} onCheckedChange={setGstOn} aria-label="Charge GST on bills" />
            </div>
            {gstOn && (
              <div className="mt-4 grid gap-4 sm:grid-cols-[8rem_minmax(0,1fr)]">
                <div className="space-y-1.5">
                  <Label htmlFor="setup-gst-rate">Rate (%)</Label>
                  <Input
                    id="setup-gst-rate"
                    inputMode="decimal"
                    value={gstRate}
                    onChange={(e) => setGstRate(e.target.value.replace(/[^\d.]/g, "").slice(0, 5))}
                    aria-invalid={showErrors && !!errors.rate}
                    className="h-11"
                  />
                  {showErrors && errors.rate && (
                    <p className="text-xs text-destructive">{errors.rate}</p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="setup-gstin">
                    GSTIN <span className="font-normal text-muted-foreground">(optional)</span>
                  </Label>
                  <Input
                    id="setup-gstin"
                    value={gstin}
                    maxLength={15}
                    autoCapitalize="characters"
                    spellCheck={false}
                    onChange={(e) => setGstin(e.target.value.toUpperCase().replace(/\s/g, ""))}
                    placeholder="29ABCDE1234F1Z5"
                    aria-invalid={showErrors && !!errors.gstin}
                    className="h-11 font-mono uppercase tracking-wide"
                  />
                  {showErrors && errors.gstin ? (
                    <p className="text-xs text-destructive">{errors.gstin}</p>
                  ) : (
                    <p className="text-xs text-muted-foreground">Printed on your invoices.</p>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      <Button
        onClick={() => void save()}
        disabled={loading || saving}
        className="mt-10 h-11 w-full text-base"
      >
        {saving ? "Setting up…" : "Save and continue"}
      </Button>
    </div>
  );
}

function countOf(stations: SettingsStation[], typeId: unknown): number {
  return stations.filter((s) => typeId != null && s.deviceTypeId === typeId).length;
}

/** Trims starting counts to the plan's limit, last types first. */
function clampTo(counts: Record<string, number>, max: number): Record<string, number> {
  const out = { ...counts };
  const keys = Object.keys(out).reverse();
  while (totalStations(out) > max) {
    const k = keys.find((x) => out[x] > 0);
    if (!k) break;
    out[k] -= 1;
  }
  return out;
}
