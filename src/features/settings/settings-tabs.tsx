import { PriceTable } from "@/features/pricing/price-table";
import { useEffect, useState } from "react";
import {
  CardGridSkeleton,
  FormSkeleton,
  ListSkeleton,
  RefreshingBadge,
} from "@/components/settings-skeletons";
import { Pencil, Trash2, Plus, KeyRound, Info, ChevronDown, Lock } from "lucide-react";
import { toast } from "sonner";
import * as api from "@/features/settings/api";
import { VoidPinLimitCard } from "@/features/staff/void-pin-limit";
import { track } from "@/lib/posthog";
import { useDiscardConfirm } from "@/hooks/use-discard-confirm";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { useBranches } from "@/features/branches/branches-context";
import { rateCardError } from "@/features/settings/rate-card-rules";
import { unitLabel } from "@/features/sessions/billing-choice";
import { TvSettingsPanel } from "@/features/tv/tv-settings-panel";

/** Label with a short tooltip explaining the practical effect of the field. */
export function FieldLabel({
  htmlFor,
  tip,
  children,
}: {
  htmlFor?: string;
  tip: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <Label htmlFor={htmlFor}>{children}</Label>
      <TooltipProvider delayDuration={200}>
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              tabIndex={-1}
              aria-label="What does this do?"
              className="text-muted-foreground/70 transition-colors hover:text-foreground"
            >
              <Info className="h-3.5 w-3.5" />
            </button>
          </TooltipTrigger>
          <TooltipContent className="max-w-[260px] text-xs leading-relaxed">{tip}</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    </div>
  );
}

/* ---------------------------------------------------------------- types */

export type SettingsDeviceType = "PS5" | "PC" | "Racing Rig";

export interface SettingsStation {
  id: string;
  name: string;
  type: SettingsDeviceType;
  status: "Available" | "Occupied";
  [key: string]: unknown;
}

export interface RateCard {
  id: string;
  label: string;
  description: string;
  pricePerUnit: number;
  unit: string; // "per hour" | "per 30 min" | "fixed"
  applicableTo: string[];
  isHappyHour?: boolean;
  happyHourDays?: number[];
  happyHourStart?: number;
  happyHourEnd?: number;
  /** Charge extra for additional players sharing one station (e.g. 4-player split-screen). */
  multiplayerEnabled?: boolean;
  /** How many players this card allows billing for, including the primary player. */
  maxPlayers?: number;
  /**
   * Added to the base price per unit, per player beyond the first, up to
   * maxPlayers. Fallback used for any (day, player count) cell that isn't
   * set in dayPlayerPricing below.
   */
  extraPlayerPrice?: number;
  /**
   * Optional day-of-week x player-count price grid: { "0".."6" (Sun-Sat,
   * same convention as happyHourDays) -> { "1"..maxPlayers: price } }.
   * A missing or zero cell falls back to pricePerUnit + (players-1) *
   * extraPlayerPrice -- never free.
   */
  dayPlayerPricing?: Record<string, Record<string, number>> | null;
  /** Per-card override of the tenant's grace period. Null = use the tenant default. */
  gracePeriodMinutes?: number | null;
  /**
   * Updated Pricing System table (src/features/pricing/engine.ts). When set,
   * it decides the price and the fields above are only a fallback for
   * screens that predate it.
   */
  pricing?: import("@/features/pricing/engine").CardPricing | null;
}

export interface StaffMember {
  id: string;
  name: string;
  role: "owner" | "manager" | "staff";
  pin: string;
  phone?: string;
  active: boolean;
  createdAt: number;
}

export interface CafeProfile {
  businessName: string;
  /** Which location this venue is ("Indiranagar"); shown on the branch switcher. */
  branchName: string;
  city: string;
  businessType: string;
  currency: string;
  /** Whether tax is charged on bills at all — off for composite-scheme or tax-exempt businesses. */
  taxEnabled: boolean;
  taxRate: number;
  taxLabel: string;
  /** Extra minutes after a billing block before the next block is charged. */
  gracePeriodMinutes: number;
  contactPhone: string;
  contactEmail: string;
  address: string;
  openTime: string;
  closeTime: string;
  happyHourEnabled: boolean;
  happyHourStart: string;
  happyHourEnd: string;
  happyHourDays: number[];
}

export const DEVICE_TYPES: SettingsDeviceType[] = ["PS5", "PC", "Racing Rig"];
export const UNITS = ["per hour", "per 30 min", "fixed"];
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAY_VALUES = [1, 2, 3, 4, 5, 6, 0];

/** No mock rate cards — the Rate Cards tab shows real data or an empty state. */
export const DEFAULT_RATE_CARDS: RateCard[] = [];

/** No mock staff — the Staff tab shows real data or an empty state. */
export const DEFAULT_STAFF: StaffMember[] = [];

export const DEFAULT_CAFE_PROFILE: CafeProfile = {
  businessName: "",
  branchName: "",
  city: "",
  businessType: "gaming",
  currency: "₹",
  taxEnabled: true,
  taxRate: 18,
  taxLabel: "GST",
  gracePeriodMinutes: 3,
  contactPhone: "",
  contactEmail: "",
  address: "",
  openTime: "10:00",
  closeTime: "23:00",
  happyHourEnabled: false,
  happyHourStart: "10:00",
  happyHourEnd: "13:00",
  happyHourDays: [1, 2, 3, 4, 5],
};

const BUSINESS_TYPES = [
  { value: "gaming", label: "Gaming Cafe" },
  { value: "barbershop", label: "Barbershop / Salon" },
  { value: "coworking", label: "Coworking Space" },
  { value: "spa", label: "Spa / Wellness" },
  { value: "repair", label: "Repair Shop" },
  { value: "restaurant", label: "Restaurant / Cafe" },
  { value: "other", label: "Other" },
];

const ROLE_DESCRIPTIONS: Record<StaffMember["role"], string> = {
  owner: "Full access to all features and settings",
  manager: "Can manage sessions, billing, and view analytics. No settings access.",
  staff: "Can start and stop sessions only. Customer info is masked.",
};

function typeBadgeClass(t: SettingsDeviceType) {
  if (t === "PS5")
    return "bg-station-ps5-accent/10 text-station-ps5-accent border-station-ps5-accent/30";
  if (t === "PC")
    return "bg-station-pc-accent/10 text-station-pc-accent border-station-pc-accent/30";
  if (t === "Racing Rig")
    return "bg-station-rig-accent/10 text-station-rig-accent border-station-rig-accent/30";
  return "bg-muted text-muted-foreground border-border";
}

function randomPin() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

/* ----------------------------------------------------------- rate cards */

const emptyRate = (): RateCard => ({
  id: "",
  label: "",
  description: "",
  pricePerUnit: 0,
  unit: "per hour",
  applicableTo: [],
  isHappyHour: false,
  happyHourDays: [1, 2, 3, 4, 5],
  happyHourStart: 10,
  happyHourEnd: 13,
  multiplayerEnabled: false,
  maxPlayers: 4,
  extraPlayerPrice: 0,
  dayPlayerPricing: null,
  gracePeriodMinutes: null,
});

export function RateCardsTab({
  rateCards,
  setRateCards,
  currency,
  tenantGraceMinutes = 3,
}: {
  rateCards: RateCard[];
  setRateCards: (fn: (prev: RateCard[]) => RateCard[]) => void;
  currency: string;
  tenantGraceMinutes?: number;
}) {
  const [editing, setEditing] = useState<RateCard | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deviceTypeNames, setDeviceTypeNames] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [advancedTab, setAdvancedTab] = useState("day-pricing");
  const discard = useDiscardConfirm<RateCard>();

  const playerCols = Array.from(
    { length: editing?.multiplayerEnabled ? Math.max(1, editing.maxPlayers ?? 4) : 1 },
    (_, i) => i + 1,
  );

  const fallbackFor = (players: number) =>
    (editing?.pricePerUnit ?? 0) +
    (editing?.multiplayerEnabled ? (players - 1) * (editing.extraPlayerPrice ?? 0) : 0);

  const getGridCell = (day: number, players: number) =>
    editing?.dayPlayerPricing?.[String(day)]?.[String(players)] ?? 0;

  const setGridCell = (day: number, players: number, value: number) => {
    if (!editing) return;
    setEditing({
      ...editing,
      dayPlayerPricing: {
        ...(editing.dayPlayerPricing ?? {}),
        [String(day)]: {
          ...(editing.dayPlayerPricing?.[String(day)] ?? {}),
          [String(players)]: value,
        },
      },
    });
  };

  const copyDayToAllDays = (sourceDay: number) => {
    if (!editing) return;
    const sourceRow = editing.dayPlayerPricing?.[String(sourceDay)] ?? {};
    const next: Record<string, Record<string, number>> = {};
    DAY_VALUES.forEach((d) => {
      next[String(d)] = { ...sourceRow };
    });
    setEditing({ ...editing, dayPlayerPricing: next });
  };

  const copyPlayerColumnToAll = (sourcePlayers: number) => {
    if (!editing) return;
    const next: Record<string, Record<string, number>> = {
      ...(editing.dayPlayerPricing ?? {}),
    };
    DAY_VALUES.forEach((d) => {
      const dayKey = String(d);
      const sourceVal = next[dayKey]?.[String(sourcePlayers)] ?? 0;
      const row = { ...(next[dayKey] ?? {}) };
      playerCols.forEach((p) => {
        row[String(p)] = sourceVal;
      });
      next[dayKey] = row;
    });
    setEditing({ ...editing, dayPlayerPricing: next });
  };

  const refetch = async (initial = false) => {
    if (initial) setLoading(true);
    else setRefreshing(true);
    try {
      const rows = await api.fetchRateCards();
      setRateCards(() => rows);
    } catch (err) {
      console.warn("[Supabase] Rate card fetch failed:", (err as Error)?.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void refetch(true);
    api
      .fetchDeviceTypeOptions()
      .then((opts) => setDeviceTypeNames(opts.map((o) => o.name)))
      .catch(() => setDeviceTypeNames([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openNew = () => {
    const draft = emptyRate();
    setEditing(draft);
    discard.markSnapshot(draft);
    setIsNew(true);
    setError(null);
    setAdvancedOpen(false);
    setAdvancedTab("day-pricing");
  };

  const requestCloseEditor = () => {
    if (editing && discard.isDirty(editing)) {
      discard.setConfirmOpen(true);
    } else {
      setEditing(null);
    }
  };

  const discardEditorChanges = () => {
    discard.setConfirmOpen(false);
    setEditing(null);
  };

  const save = async () => {
    if (!editing) return;
    const invalid = rateCardError(editing);
    if (invalid) {
      // Happy Hour lives under the folded Advanced section: open it on the field.
      if (invalid.startsWith("Happy Hour")) {
        setAdvancedOpen(true);
        setAdvancedTab("happy-hour");
      }
      return setError(invalid);
    }
    if (isNew) {
      const card = { ...editing, id: `rc_${Date.now()}`, label: editing.label.trim() };
      setRateCards((prev) => [...prev, card]);
      toast.success("Rate card added", { description: card.label });
      track("settings_saved", { tab: "rates" });
      try {
        await api.createRateCard(card, rateCards.length + 1);
        await refetch();
      } catch (err) {
        console.warn("[Supabase] Rate card insert failed:", (err as Error)?.message);
        toast.error("Saved locally only", { description: "Could not reach the server" });
      }
    } else {
      const card = editing;
      setRateCards((prev) => prev.map((r) => (r.id === card.id ? card : r)));
      toast.success("Rate card updated", { description: card.label });
      track("settings_saved", { tab: "rates" });
      try {
        await api.updateRateCard(card);
        await refetch();
      } catch (err) {
        console.warn("[Supabase] Rate card update failed:", (err as Error)?.message);
        toast.error("Saved locally only", { description: "Could not reach the server" });
      }
    }
    setEditing(null);
  };

  const confirmDelete = async () => {
    const card = rateCards.find((r) => r.id === deleteId);
    const id = deleteId;
    setRateCards((prev) => prev.filter((r) => r.id !== id));
    setDeleteId(null);
    if (card) toast.success("Rate card deleted", { description: card.label });
    if (!id) return;
    try {
      await api.deleteRateCard(id);
      await refetch();
    } catch (err) {
      console.warn("[Supabase] Rate card delete failed:", (err as Error)?.message);
      toast.error("Deleted locally only", { description: "Could not reach the server" });
    }
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Rate Cards</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Pricing options available when starting a session.
          </p>
          <div className="mt-1">
            <RefreshingBadge show={refreshing} />
          </div>
        </div>
        <Button size="sm" onClick={openNew}>
          <Plus className="mr-1.5 h-4 w-4" />
          Set up price
        </Button>
      </div>

      {loading && <CardGridSkeleton count={3} />}

      {!loading && rateCards.length === 0 && (
        <div className="rounded-xl border border-dashed border-border py-10 text-center">
          <p className="text-sm text-muted-foreground">
            No rate cards yet. Add your first pricing rule.
          </p>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {rateCards.map((rc) => (
          <Card key={rc.id} className="rounded-xl">
            <CardContent className="p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="truncate font-semibold">{rc.label}</h3>
                    {rc.pricing && (
                      <Badge variant="secondary" className="text-[10px]">
                        Updated pricing
                      </Badge>
                    )}
                    {rc.isHappyHour && (
                      <Badge variant="secondary" className="text-[10px]">
                        Happy Hour
                      </Badge>
                    )}
                    {rc.multiplayerEnabled && (
                      <Badge variant="secondary" className="text-[10px]">
                        Up to {rc.maxPlayers ?? 4} guests
                      </Badge>
                    )}
                    {rc.dayPlayerPricing &&
                      Object.values(rc.dayPlayerPricing).some((row) =>
                        Object.values(row ?? {}).some((v) => v > 0),
                      ) && (
                        <Badge variant="secondary" className="text-[10px]">
                          Day pricing
                        </Badge>
                      )}
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                    {rc.description}
                  </p>
                </div>
                {rc.pricing ? (
                  <Lock
                    className="mt-1 h-3.5 w-3.5 shrink-0 text-muted-foreground"
                    aria-label="Price table set up by BYOB. Ask us to change these prices."
                  />
                ) : (
                  <div className="flex shrink-0 gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      aria-label={`Edit ${rc.label}`}
                      onClick={() => {
                        // Hold the hours the form shows (10-13) when a Happy Hour card
                        // was saved without any, or it couldn't be saved again (audit).
                        const draft = {
                          ...rc,
                          happyHourStart: rc.happyHourStart ?? 10,
                          happyHourEnd: rc.happyHourEnd ?? 13,
                        };
                        setEditing(draft);
                        discard.markSnapshot(draft);
                        setIsNew(false);
                        setError(null);
                        setAdvancedOpen(false);
                        setAdvancedTab("day-pricing");
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-destructive hover:text-destructive"
                      aria-label={`Delete ${rc.label}`}
                      disabled={rateCards.length <= 1}
                      onClick={() => setDeleteId(rc.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )}
              </div>

              {rc.pricing ? (
                <div className="mt-3">
                  <PriceTable pricing={rc.pricing} currency={currency} />
                </div>
              ) : (
                <div className="mt-3 flex items-baseline gap-1.5">
                  <span className="text-2xl font-semibold tracking-tight">
                    {currency}
                    {rc.pricePerUnit}
                  </span>
                  <span className="text-xs text-muted-foreground">{unitLabel(rc.unit)}</span>
                </div>
              )}

              <div className="mt-3 flex flex-wrap gap-1.5">
                {rc.applicableTo.length === 0 && (
                  <Badge variant="outline" className="text-[10px]">
                    All station types
                  </Badge>
                )}
                {rc.applicableTo.map((t) => (
                  <Badge
                    key={t}
                    variant="outline"
                    className={cn("text-[10px]", typeBadgeClass(t as SettingsDeviceType))}
                  >
                    {t}
                  </Badge>
                ))}
              </div>

              {rc.isHappyHour && rc.happyHourStart != null && rc.happyHourEnd != null && (
                <p className="mt-3 text-xs text-muted-foreground">
                  {(rc.happyHourDays ?? [])
                    .map((d) => DAYS[DAY_VALUES.indexOf(d)])
                    .filter(Boolean)
                    .join(", ")}{" "}
                  · {String(rc.happyHourStart).padStart(2, "0")}:00–
                  {String(rc.happyHourEnd).padStart(2, "0")}:00
                </p>
              )}

              {!rc.pricing && rc.multiplayerEnabled && (rc.extraPlayerPrice ?? 0) > 0 && (
                <p className="mt-3 text-xs text-muted-foreground">
                  +{currency}
                  {rc.extraPlayerPrice} {rc.unit} per extra guest
                </p>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <Dialog open={!!editing} onOpenChange={(o) => !o && requestCloseEditor()}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          {editing && (
            <>
              <DialogHeader>
                <DialogTitle>{isNew ? "Set up price" : `Edit — ${editing.label}`}</DialogTitle>
              </DialogHeader>

              <div className="space-y-4 py-2">
                <div className="space-y-1.5">
                  <FieldLabel
                    htmlFor="rc-label"
                    tip={
                      "Shown to staff when picking a rate at session start, and printed on the invoice line."
                    }
                  >
                    Name
                  </FieldLabel>
                  <Input
                    id="rc-label"
                    value={editing.label}
                    onChange={(e) => setEditing({ ...editing, label: e.target.value })}
                    placeholder="e.g. Weekend Special"
                  />
                </div>

                <div className="space-y-1.5">
                  <FieldLabel
                    htmlFor="rc-desc"
                    tip={
                      "Internal note to help staff pick the right rate. Not printed on invoices."
                    }
                  >
                    Description
                  </FieldLabel>
                  <Input
                    id="rc-desc"
                    value={editing.description}
                    onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                    placeholder="Short description"
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <FieldLabel
                      htmlFor="rc-price"
                      tip={
                        "Amount charged per unit below. Editing it changes live running totals for sessions already in progress."
                      }
                    >
                      Price ({currency})
                    </FieldLabel>
                    <Input
                      id="rc-price"
                      type="number"
                      min={0}
                      value={editing.pricePerUnit || ""}
                      onChange={(e) =>
                        setEditing({ ...editing, pricePerUnit: Number(e.target.value) || 0 })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <FieldLabel
                      tip={
                        "How the price repeats: per hour or per 30 min bills in blocks; per session charges once, however long it runs (no timer)."
                      }
                    >
                      Unit
                    </FieldLabel>
                    <Select
                      value={editing.unit}
                      onValueChange={(v) => setEditing({ ...editing, unit: v })}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {UNITS.map((u) => (
                          <SelectItem key={u} value={u}>
                            {unitLabel(u)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-2">
                  <FieldLabel
                    tip={
                      "Limits which station types can be billed with this rate, at session start and on transfer. None ticked = every type."
                    }
                  >
                    Applicable to
                  </FieldLabel>
                  <div className="flex flex-wrap gap-4">
                    {deviceTypeNames.length === 0 && (
                      <p className="text-xs text-muted-foreground">
                        No station types yet — add one in the Stations tab.
                      </p>
                    )}
                    {deviceTypeNames.map((name) => {
                      const t = name as SettingsDeviceType;
                      return (
                        <label key={name} className="flex items-center gap-2 text-sm">
                          <Checkbox
                            checked={editing.applicableTo.includes(t)}
                            onCheckedChange={(v) =>
                              setEditing({
                                ...editing,
                                applicableTo: v
                                  ? [...editing.applicableTo, t]
                                  : editing.applicableTo.filter((x) => x !== t),
                              })
                            }
                          />
                          {name}
                        </label>
                      );
                    })}
                  </div>
                  {deviceTypeNames.length > 0 && editing.applicableTo.length === 0 && (
                    <p className="text-xs text-muted-foreground">
                      None ticked: this rate is offered on every station type.
                    </p>
                  )}
                </div>

                <div className="rounded-lg border border-border">
                  <button
                    type="button"
                    onClick={() => setAdvancedOpen((v) => !v)}
                    className="flex w-full items-center justify-between px-3 py-2.5 text-left"
                  >
                    <div>
                      <p className="text-sm font-medium">Advanced settings</p>
                      <p className="text-xs text-muted-foreground">
                        Day-of-week pricing, grace period, and happy hour.
                      </p>
                    </div>
                    <ChevronDown
                      className={cn(
                        "h-4 w-4 text-muted-foreground transition-transform",
                        advancedOpen && "rotate-180",
                      )}
                    />
                  </button>

                  {advancedOpen && (
                    <div className="border-t border-border p-3">
                      <Tabs value={advancedTab} onValueChange={setAdvancedTab}>
                        <TabsList className="mb-3">
                          <TabsTrigger value="day-pricing">Day Pricing</TabsTrigger>
                          <TabsTrigger value="grace">Grace Period</TabsTrigger>
                          <TabsTrigger value="happy-hour">Happy Hours</TabsTrigger>
                        </TabsList>

                        <TabsContent value="day-pricing" className="space-y-4">
                          <div className="flex items-center justify-between rounded-lg border border-border p-3">
                            <div>
                              <p className="text-sm font-medium">Multi-guest pricing</p>
                              <p className="text-xs text-muted-foreground">
                                Charge extra for additional guests sharing this station. Sets how
                                many guest columns appear in the grid below.
                              </p>
                            </div>
                            <Switch
                              checked={!!editing.multiplayerEnabled}
                              onCheckedChange={(v) =>
                                setEditing({
                                  ...editing,
                                  multiplayerEnabled: v,
                                  maxPlayers: editing.maxPlayers ?? 4,
                                  extraPlayerPrice: editing.extraPlayerPrice ?? 0,
                                })
                              }
                              aria-label="Multi-guest pricing"
                            />
                          </div>

                          {editing.multiplayerEnabled && (
                            <div className="grid gap-4 rounded-lg bg-muted/40 p-3 sm:grid-cols-2">
                              <div className="space-y-1.5">
                                <FieldLabel
                                  htmlFor="rc-max-players"
                                  tip={
                                    "Most guests this rate can bill for on one station, including the primary guest. Sets how many columns the day-pricing grid below has."
                                  }
                                >
                                  Max guests
                                </FieldLabel>
                                <Input
                                  id="rc-max-players"
                                  type="number"
                                  min={2}
                                  max={8}
                                  value={editing.maxPlayers ?? 4}
                                  onChange={(e) =>
                                    setEditing({ ...editing, maxPlayers: Number(e.target.value) })
                                  }
                                />
                              </div>
                              <div className="space-y-1.5">
                                <FieldLabel
                                  htmlFor="rc-extra-player-price"
                                  tip="Used for any day/guest count you don't set in the grid below."
                                >
                                  Default extra guest price ({currency})
                                </FieldLabel>
                                <Input
                                  id="rc-extra-player-price"
                                  type="number"
                                  min={0}
                                  value={editing.extraPlayerPrice || ""}
                                  onChange={(e) =>
                                    setEditing({
                                      ...editing,
                                      extraPlayerPrice: Number(e.target.value) || 0,
                                    })
                                  }
                                />
                              </div>
                            </div>
                          )}

                          <div className="space-y-2">
                            <FieldLabel tip="Set a specific price for a day and guest count. Leave a cell blank to use the price and default extra guest price above instead — a blank cell is never free.">
                              Day-of-week pricing
                            </FieldLabel>
                            <div className="flex flex-wrap gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => copyDayToAllDays(1)}
                              >
                                Copy Mon &rarr; all days
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => copyPlayerColumnToAll(1)}
                              >
                                Copy 1-guest price &rarr; all columns
                              </Button>
                            </div>
                            <div className="overflow-x-auto rounded-lg border border-border">
                              <Table>
                                <TableHeader>
                                  <TableRow>
                                    <TableHead className="w-16">Day</TableHead>
                                    {playerCols.map((p) => (
                                      <TableHead key={p} className="text-right">
                                        {p} guest{p > 1 ? "s" : ""}
                                      </TableHead>
                                    ))}
                                  </TableRow>
                                </TableHeader>
                                <TableBody>
                                  {DAYS.map((d, i) => {
                                    const dayVal = DAY_VALUES[i];
                                    return (
                                      <TableRow key={d}>
                                        <TableCell className="font-medium">{d}</TableCell>
                                        {playerCols.map((p) => (
                                          <TableCell key={p} className="text-right">
                                            <Input
                                              type="number"
                                              min={0}
                                              className="h-8 w-20 text-right"
                                              value={getGridCell(dayVal, p) || ""}
                                              placeholder={String(fallbackFor(p))}
                                              onChange={(e) =>
                                                setGridCell(dayVal, p, Number(e.target.value) || 0)
                                              }
                                            />
                                          </TableCell>
                                        ))}
                                      </TableRow>
                                    );
                                  })}
                                </TableBody>
                              </Table>
                            </div>
                            <p className="text-xs text-muted-foreground">
                              Blank = use the defaults above, never free.
                            </p>
                          </div>
                        </TabsContent>

                        <TabsContent value="grace" className="space-y-1.5">
                          <FieldLabel
                            htmlFor="rc-grace"
                            tip={
                              "Extra minutes after a billing block ends before the customer is charged for the next block. Leave blank to use the business-wide default."
                            }
                          >
                            Grace period override (min)
                          </FieldLabel>
                          <Input
                            id="rc-grace"
                            type="number"
                            min={0}
                            placeholder={`Business default: ${tenantGraceMinutes} min`}
                            value={editing.gracePeriodMinutes ?? ""}
                            onChange={(e) =>
                              setEditing({
                                ...editing,
                                gracePeriodMinutes:
                                  e.target.value === "" ? null : Number(e.target.value),
                              })
                            }
                          />
                        </TabsContent>

                        <TabsContent value="happy-hour" className="space-y-3">
                          <div className="flex items-center justify-between rounded-lg border border-border p-3">
                            <div>
                              <p className="text-sm font-medium">Happy Hour rate</p>
                              <p className="text-xs text-muted-foreground">
                                Only applies during selected days and hours.
                              </p>
                            </div>
                            <Switch
                              checked={!!editing.isHappyHour}
                              onCheckedChange={(v) => setEditing({ ...editing, isHappyHour: v })}
                              aria-label="Happy hour"
                            />
                          </div>

                          {editing.isHappyHour && (
                            <div className="space-y-3 rounded-lg bg-muted/40 p-3">
                              <div className="flex flex-wrap gap-3">
                                {DAYS.map((d, i) => {
                                  const val = DAY_VALUES[i];
                                  const on = (editing.happyHourDays ?? []).includes(val);
                                  return (
                                    <label key={d} className="flex items-center gap-1.5 text-xs">
                                      <Checkbox
                                        checked={on}
                                        onCheckedChange={(v) =>
                                          setEditing({
                                            ...editing,
                                            happyHourDays: v
                                              ? [...(editing.happyHourDays ?? []), val]
                                              : (editing.happyHourDays ?? []).filter(
                                                  (x) => x !== val,
                                                ),
                                          })
                                        }
                                      />
                                      {d}
                                    </label>
                                  );
                                })}
                              </div>
                              <div className="grid gap-3 sm:grid-cols-2">
                                <div className="space-y-1.5">
                                  <FieldLabel
                                    htmlFor="hh-start"
                                    tip={"Hour of day this happy-hour rate starts applying."}
                                  >
                                    Start hour
                                  </FieldLabel>
                                  <Input
                                    id="hh-start"
                                    type="number"
                                    min={0}
                                    max={23}
                                    step={1}
                                    value={editing.happyHourStart ?? 10}
                                    onChange={(e) =>
                                      setEditing({
                                        ...editing,
                                        happyHourStart: Number(e.target.value),
                                      })
                                    }
                                  />
                                </div>
                                <div className="space-y-1.5">
                                  <FieldLabel
                                    htmlFor="hh-end"
                                    tip={
                                      "Hour of day this happy-hour rate stops applying, 1 to 24 (24 = midnight)."
                                    }
                                  >
                                    End hour
                                  </FieldLabel>
                                  <Input
                                    id="hh-end"
                                    type="number"
                                    min={1}
                                    max={24}
                                    step={1}
                                    value={editing.happyHourEnd ?? 13}
                                    onChange={(e) =>
                                      setEditing({
                                        ...editing,
                                        happyHourEnd: Number(e.target.value),
                                      })
                                    }
                                  />
                                </div>
                              </div>
                            </div>
                          )}
                        </TabsContent>
                      </Tabs>
                    </div>
                  )}
                </div>

                {error && <p className="text-xs text-destructive">{error}</p>}
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={requestCloseEditor}>
                  Cancel
                </Button>
                <Button onClick={save}>Save</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteId} onOpenChange={(o) => !o && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete rate card?</AlertDialogTitle>
            <AlertDialogDescription>
              This rate card will no longer be available when starting sessions.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={discard.confirmOpen} onOpenChange={discard.setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard unsaved changes?</AlertDialogTitle>
            <AlertDialogDescription>
              You have changes that haven't been saved. Closing now will lose them.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction onClick={discardEditorChanges}>Discard</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/* -------------------------------------------------------------- stations */

export function StationsSettingsTab({
  stations,
  setStations,
}: {
  stations: SettingsStation[];
  setStations: (fn: (prev: SettingsStation[]) => SettingsStation[]) => void;
}) {
  const [editing, setEditing] = useState<{
    id: string;
    name: string;
    type: SettingsDeviceType;
    typeId: string | null;
  } | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deviceTypes, setDeviceTypes] = useState<api.DeviceTypeOption[]>([]);
  const [newTypeOpen, setNewTypeOpen] = useState(false);
  const [newTypeName, setNewTypeName] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const presentTypes = Array.from(new Set(stations.map((s) => String(s.type))));
  const counts = presentTypes.map((t) => ({
    t,
    n: stations.filter((s) => String(s.type) === t).length,
  }));

  const loadDeviceTypes = async () => {
    try {
      setDeviceTypes(await api.fetchDeviceTypeOptions());
    } catch (err) {
      console.warn("[Supabase] Device type fetch failed:", (err as Error)?.message);
      setDeviceTypes([]);
    }
  };

  const refetch = async (initial = false) => {
    if (initial) setLoading(true);
    else setRefreshing(true);
    try {
      const rows = await api.fetchSettingsStations();
      setStations(() => rows);
    } catch (err) {
      console.warn("[Supabase] Station fetch failed:", (err as Error)?.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void refetch(true);
    void loadDeviceTypes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async () => {
    if (!editing) return;
    if (!editing.name.trim()) return setError("Name is required");
    if (!editing.typeId) return setError("Select a station type");
    const name = editing.name.trim();
    const type = editing.type;
    const typeId = editing.typeId;
    const editId = editing.id;
    if (isNew) {
      const id = `st_${Date.now()}`;
      setStations((prev) => [...prev, { id, name, type, status: "Available" }]);
      toast.success("Station added", { description: name });
      track("settings_saved", { tab: "stations" });
      try {
        await api.createStation({
          name,
          type,
          deviceTypeId: typeId,
          sortOrder: stations.length + 1,
        });
        await refetch();
      } catch (err) {
        console.warn("[Supabase] Station insert failed:", (err as Error)?.message);
        toast.error("Saved locally only", { description: "Could not reach the server" });
      }
    } else {
      setStations((prev) => prev.map((s) => (s.id === editId ? { ...s, name, type } : s)));
      toast.success("Station updated", { description: name });

      track("settings_saved", { tab: "stations" });
      try {
        await api.updateStationRow(editId, { name, type, deviceTypeId: typeId });
        await refetch();
      } catch (err) {
        console.warn("[Supabase] Station update failed:", (err as Error)?.message);
        toast.error("Saved locally only", { description: "Could not reach the server" });
      }
    }
    setEditing(null);
  };

  const confirmDelete = async () => {
    const st = stations.find((s) => s.id === deleteId);
    const id = deleteId;
    if (st && st.status === "Occupied") {
      setDeleteId(null);
      toast.error("End the session before deleting this station");
      return;
    }
    setStations((prev) => prev.filter((s) => s.id !== id));
    setDeleteId(null);
    if (st) toast.success("Station deleted", { description: st.name });
    if (!id) return;
    try {
      await api.deleteStationRow(id);
      await refetch();
    } catch (err) {
      console.warn("[Supabase] Station delete failed:", (err as Error)?.message);
      toast.error("Deleted locally only", { description: "Could not reach the server" });
    }
  };

  const openEdit = (s: SettingsStation) => {
    const match = deviceTypes.find((d) => d.name === String(s.type));
    const existingId = s.deviceTypeId ? String(s.deviceTypeId) : null;
    setEditing({ id: s.id, name: s.name, type: s.type, typeId: existingId ?? match?.id ?? null });

    setIsNew(false);
    setError(null);
  };

  return (
    <TooltipProvider delayDuration={200}>
      <div>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">Stations</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {stations.length} station{stations.length === 1 ? "" : "s"}
              {counts.length > 0 ? ` (${counts.map((c) => `${c.n} ${c.t}`).join(", ")})` : ""}
            </p>
          </div>
          <Button
            size="sm"
            onClick={() => {
              const first = deviceTypes[0];
              const n = first
                ? stations.filter((s) => String(s.type) === first.name).length + 1
                : 1;
              setEditing({
                id: "",
                name: first ? `${first.name}-${n}` : "",
                type: (first?.name ?? "") as SettingsDeviceType,
                typeId: first?.id ?? null,
              });
              setIsNew(true);
              setError(null);
              void loadDeviceTypes();
            }}
          >
            <Plus className="mr-1.5 h-4 w-4" />
            Add Station
          </Button>
        </div>

        <div className="overflow-hidden rounded-xl border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {stations.map((s) => {
                const occupied = s.status === "Occupied";
                return (
                  <TableRow key={s.id}>
                    <TableCell>
                      <button className="font-medium hover:underline" onClick={() => openEdit(s)}>
                        {s.name}
                      </button>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={cn("text-[10px]", typeBadgeClass(s.type))}
                      >
                        {s.type}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-[10px]",
                          occupied
                            ? "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                            : "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
                        )}
                      >
                        {s.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          aria-label={`Edit ${s.name}`}
                          onClick={() => openEdit(s)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        {occupied ? (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8"
                                  disabled
                                  aria-label={`Delete ${s.name}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </span>
                            </TooltipTrigger>
                            <TooltipContent>End session first</TooltipContent>
                          </Tooltip>
                        ) : (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-destructive hover:text-destructive"
                            aria-label={`Delete ${s.name}`}
                            onClick={() => setDeleteId(s.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
              {loading &&
                Array.from({ length: 4 }).map((_, i) => (
                  <TableRow key={`sk-${i}`}>
                    <TableCell colSpan={4} className="py-3">
                      <div className="h-4 w-full animate-pulse rounded-md bg-muted" />
                    </TableCell>
                  </TableRow>
                ))}
              {!loading && stations.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className="py-10 text-center">
                    <p className="text-sm text-muted-foreground">
                      No stations yet. Add your first station.
                    </p>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

        <TvSettingsPanel stations={stations} />

        <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
          <DialogContent className="sm:max-w-md">
            {editing && (
              <>
                <DialogHeader>
                  <DialogTitle>{isNew ? "Add Station" : `Edit — ${editing.name}`}</DialogTitle>
                </DialogHeader>
                <div className="space-y-4 py-2">
                  <div className="space-y-1.5">
                    <FieldLabel
                      htmlFor="st-name"
                      tip={"The name staff see on the station card and on invoices."}
                    >
                      Name
                    </FieldLabel>
                    <Input
                      id="st-name"
                      value={editing.name}
                      onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                      autoFocus
                    />
                  </div>
                  <div className="space-y-1.5">
                    <FieldLabel
                      tip={
                        "Station type drives the card colour, filters, and which rate cards can be used here."
                      }
                    >
                      Type
                    </FieldLabel>
                    <Select
                      value={editing.typeId ?? ""}
                      onValueChange={(v) => {
                        if (v === "__new__") {
                          setNewTypeName("");
                          setNewTypeOpen(true);
                          return;
                        }
                        const dt = deviceTypes.find((d) => d.id === v);
                        setEditing({
                          ...editing,
                          typeId: v,
                          type: (dt?.name ?? editing.type) as SettingsDeviceType,
                        });
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select a type" />
                      </SelectTrigger>
                      <SelectContent>
                        {deviceTypes.map((t) => (
                          <SelectItem key={t.id} value={t.id}>
                            {t.name}
                          </SelectItem>
                        ))}
                        <SelectItem value="__new__">+ Add new type…</SelectItem>
                      </SelectContent>
                    </Select>
                    {deviceTypes.length === 0 && (
                      <p className="text-xs text-muted-foreground">
                        No station types yet — create one with “Add new type”.
                      </p>
                    )}
                  </div>

                  {error && <p className="text-xs text-destructive">{error}</p>}
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setEditing(null)}>
                    Cancel
                  </Button>
                  <Button onClick={save}>Save</Button>
                </DialogFooter>
              </>
            )}
          </DialogContent>
        </Dialog>

        <Dialog open={newTypeOpen} onOpenChange={setNewTypeOpen}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>New station type</DialogTitle>
            </DialogHeader>
            <div className="space-y-1.5 py-2">
              <FieldLabel
                htmlFor="new-type"
                tip={
                  "Creates a new station type (e.g. Chair, Desk, Booth) you can assign to stations."
                }
              >
                Type name
              </FieldLabel>
              <Input
                id="new-type"
                value={newTypeName}
                onChange={(e) => setNewTypeName(e.target.value)}
                placeholder="e.g. Chair, Treatment Room"
                autoFocus
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setNewTypeOpen(false)}>
                Cancel
              </Button>
              <Button
                onClick={async () => {
                  const name = newTypeName.trim();
                  if (!name) return;
                  try {
                    const created = await api.createDeviceType(name);
                    setDeviceTypes((prev) => [...prev, created]);
                    setEditing((prev) =>
                      prev
                        ? { ...prev, typeId: created.id, type: created.name as SettingsDeviceType }
                        : prev,
                    );
                    setNewTypeOpen(false);
                    toast.success("Station type added", { description: created.name });
                  } catch (err) {
                    console.warn("[Supabase] Device type insert failed:", (err as Error)?.message);
                    toast.error("Could not create type", { description: "Please try again" });
                  }
                }}
              >
                Create
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <AlertDialog open={!!deleteId} onOpenChange={(o) => !o && setDeleteId(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete station?</AlertDialogTitle>
              <AlertDialogDescription>
                This station will be removed from the dashboard.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={confirmDelete}>Delete</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </TooltipProvider>
  );
}

/* ----------------------------------------------------------------- staff */

function roleBadgeClass(role: StaffMember["role"]) {
  if (role === "owner")
    return "border-violet-500/30 bg-violet-500/10 text-violet-600 dark:text-violet-400";
  if (role === "manager")
    return "border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-400";
  return "border-border bg-muted text-muted-foreground";
}

export function StaffTab({
  staff,
  setStaff,
}: {
  staff: StaffMember[];
  setStaff: (fn: (prev: StaffMember[]) => StaffMember[]) => void;
}) {
  const [editing, setEditing] = useState<StaffMember | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const discard = useDiscardConfirm<StaffMember>();

  const owners = staff.filter((s) => s.role === "owner");

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const refetch = async (initial = false) => {
    if (initial) setLoading(true);
    else setRefreshing(true);
    try {
      const rows = await api.fetchStaff();
      setStaff(() => rows);
    } catch (err) {
      console.warn("[Supabase] Staff fetch failed:", (err as Error)?.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void refetch(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async () => {
    if (!editing) return;
    if (!editing.name.trim()) return setError("Name is required");
    if (!isNew && editing.role !== "owner" && owners.length === 1 && owners[0].id === editing.id) {
      return setError("There must be at least one owner");
    }
    const member = { ...editing, name: editing.name.trim() };
    if (isNew) {
      const created = { ...member, id: `s_${Date.now()}` };
      setStaff((prev) => [...prev, created]);
      toast.success("Staff added", { description: `${created.name} · PIN ${created.pin}` });
      try {
        await api.createStaff(created);
        await refetch();
      } catch (err) {
        console.warn("[Supabase] Staff insert failed:", (err as Error)?.message);
        toast.error("Saved locally only", { description: "Could not reach the server" });
      }
    } else {
      setStaff((prev) => prev.map((s) => (s.id === member.id ? member : s)));
      toast.success("Staff updated", { description: member.name });
      track("settings_saved", { tab: "staff" });
      try {
        await api.updateStaff(member);
        await refetch();
      } catch (err) {
        console.warn("[Supabase] Staff update failed:", (err as Error)?.message);
        toast.error("Saved locally only", { description: "Could not reach the server" });
      }
    }
    setEditing(null);
  };

  const requestCloseEditor = () => {
    if (editing && discard.isDirty(editing)) {
      discard.setConfirmOpen(true);
    } else {
      setEditing(null);
    }
  };

  const discardEditorChanges = () => {
    discard.setConfirmOpen(false);
    setEditing(null);
  };

  const resetPin = async (m: StaffMember) => {
    const pin = randomPin();
    try {
      await api.resetStaffPin(m.id, pin);
      setStaff((prev) => prev.map((s) => (s.id === m.id ? { ...s, pin } : s)));
      toast.success(`New PIN for ${m.name}`, { description: `PIN: ${pin}` });
    } catch (err) {
      console.warn("[Supabase] PIN reset failed:", (err as Error)?.message);
      toast.error("Could not reset PIN", { description: "Please try again" });
    }
  };

  const confirmDelete = async () => {
    const m = staff.find((s) => s.id === deleteId);
    const id = deleteId;
    setStaff((prev) => prev.filter((s) => s.id !== id));
    setDeleteId(null);
    if (m) toast.success("Staff removed", { description: m.name });
    if (!id) return;
    try {
      await api.deleteStaff(id);
      await refetch();
    } catch (err) {
      console.warn("[Supabase] Staff delete failed:", (err as Error)?.message);
      toast.error("Removed locally only", { description: "Could not reach the server" });
    }
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Staff Management</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage who can access the counter and what they can do.
          </p>
        </div>
        <Button
          size="sm"
          onClick={() => {
            const draft: StaffMember = {
              id: "",
              name: "",
              role: "staff",
              pin: randomPin(),
              phone: "",
              active: true,
              createdAt: Date.now(),
            };
            setEditing(draft);
            discard.markSnapshot(draft);
            setIsNew(true);
            setError(null);
          }}
        >
          <Plus className="mr-1.5 h-4 w-4" />
          Add Staff
        </Button>
      </div>

      <div className="mb-3">
        <RefreshingBadge show={refreshing} />
      </div>

      {loading && <ListSkeleton count={3} />}

      {!loading && staff.length === 0 && (
        <div className="rounded-xl border border-dashed border-border py-10 text-center">
          <p className="text-sm text-muted-foreground">
            No staff members yet. Add your first team member.
          </p>
        </div>
      )}

      <div className="space-y-3">
        {staff.map((m) => {
          const isLastOwner = m.role === "owner" && owners.length === 1;
          return (
            <Card key={m.id} className="rounded-xl">
              <CardContent className="flex flex-wrap items-center gap-4 p-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate font-semibold">{m.name}</h3>
                    <Badge
                      variant="outline"
                      className={cn("text-[10px] capitalize", roleBadgeClass(m.role))}
                    >
                      {m.role}
                    </Badge>
                    {!m.active && (
                      <Badge variant="secondary" className="text-[10px]">
                        Inactive
                      </Badge>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                      PIN
                      <span className="font-mono tracking-widest text-foreground">••••</span>
                    </span>
                    {m.phone && <span>{m.phone}</span>}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <Switch
                    checked={m.active}
                    aria-label={`Toggle ${m.name} active`}
                    onCheckedChange={(v) => {
                      setStaff((prev) =>
                        prev.map((s) => (s.id === m.id ? { ...s, active: v } : s)),
                      );
                      api.setStaffActive(m.id, v).catch((err) => {
                        console.warn("[Supabase] Staff toggle failed:", (err as Error)?.message);
                        setStaff((prev) =>
                          prev.map((s) => (s.id === m.id ? { ...s, active: !v } : s)),
                        );
                        toast.error("Could not update staff status", {
                          description: (err as Error)?.message || "Please try again.",
                        });
                      });
                    }}
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    aria-label={`Reset PIN for ${m.name}`}
                    onClick={() => resetPin(m)}
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    aria-label={`Edit ${m.name}`}
                    onClick={() => {
                      const draft = { ...m };
                      setEditing(draft);
                      discard.markSnapshot(draft);
                      setIsNew(false);
                      setError(null);
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-destructive hover:text-destructive"
                    aria-label={`Delete ${m.name}`}
                    disabled={isLastOwner}
                    onClick={() => setDeleteId(m.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <VoidPinLimitCard
        hasApprover={staff.some((m) => m.active && (m.role === "owner" || m.role === "manager"))}
      />

      <Dialog open={!!editing} onOpenChange={(o) => !o && requestCloseEditor()}>
        <DialogContent className="sm:max-w-md">
          {editing && (
            <>
              <DialogHeader>
                <DialogTitle>{isNew ? "Add Staff" : `Edit — ${editing.name}`}</DialogTitle>
                {isNew && (
                  <DialogDescription>
                    PIN <span className="font-mono tracking-widest">{editing.pin}</span> — shown
                    once, share it with the staff member.
                  </DialogDescription>
                )}
              </DialogHeader>

              <div className="space-y-4 py-2">
                <div className="space-y-1.5">
                  <FieldLabel
                    htmlFor="sf-name"
                    tip={"Name shown in shift logs and on sessions this staff member handles."}
                  >
                    Name
                  </FieldLabel>
                  <Input
                    id="sf-name"
                    value={editing.name}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    placeholder="e.g. Ravi (Counter)"
                    autoFocus
                  />
                </div>

                <div className="space-y-1.5">
                  <FieldLabel
                    tip={
                      "Controls what this person can access — settings, billing, or sessions only."
                    }
                  >
                    Role
                  </FieldLabel>
                  <Select
                    value={editing.role}
                    onValueChange={(v) =>
                      setEditing({ ...editing, role: v as StaffMember["role"] })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="owner">Owner</SelectItem>
                      <SelectItem value="manager">Manager</SelectItem>
                      <SelectItem value="staff">Staff</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">{ROLE_DESCRIPTIONS[editing.role]}</p>
                </div>

                <div className="space-y-1.5">
                  <FieldLabel
                    htmlFor="sf-phone"
                    tip={"Used for contacting staff; never shown to customers."}
                  >
                    Phone <span className="text-muted-foreground">(optional)</span>
                  </FieldLabel>
                  <Input
                    id="sf-phone"
                    value={editing.phone ?? ""}
                    onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
                    inputMode="tel"
                    placeholder="+91 …"
                  />
                </div>

                <div className="flex items-center justify-between rounded-lg border border-border p-3">
                  <div>
                    <p className="text-sm font-medium">Active</p>
                    <p className="text-xs text-muted-foreground">Inactive staff cannot sign in.</p>
                  </div>
                  <Switch
                    checked={editing.active}
                    onCheckedChange={(v) => setEditing({ ...editing, active: v })}
                    aria-label="Active"
                  />
                </div>

                {error && <p className="text-xs text-destructive">{error}</p>}
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={requestCloseEditor}>
                  Cancel
                </Button>
                <Button onClick={save}>Save</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteId} onOpenChange={(o) => !o && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove staff member?</AlertDialogTitle>
            <AlertDialogDescription>
              They will lose access to the counter immediately.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={discard.confirmOpen} onOpenChange={discard.setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard unsaved changes?</AlertDialogTitle>
            <AlertDialogDescription>
              You have changes that haven't been saved. Closing now will lose them.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction onClick={discardEditorChanges}>Discard</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/* ------------------------------------------------------- business profile */

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card className="rounded-xl">
      <CardContent className="p-5">
        <h3 className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          {title}
        </h3>
        {children}
      </CardContent>
    </Card>
  );
}

export function BusinessProfileTab({
  profile,
  setProfile,
}: {
  profile: CafeProfile;
  setProfile: (fn: (prev: CafeProfile) => CafeProfile) => void;
}) {
  // The branch switcher shows the branch name: reload it after a save.
  const { refresh: refreshBranches } = useBranches();
  const set = <K extends keyof CafeProfile>(key: K, value: CafeProfile[K]) =>
    setProfile((prev) => ({ ...prev, [key]: value }));
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const tenant = await api.fetchTenant();
        if (cancelled) return;
        if (tenant) setProfile((prev) => api.tenantToProfile(tenant, prev));
      } catch (err) {
        console.warn("[Supabase] Tenant fetch failed:", (err as Error)?.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="max-w-3xl space-y-4">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Business Profile</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Details used on invoices and across the dashboard.
        </p>
      </div>

      {loading ? (
        <div className="rounded-xl border border-border bg-card p-4">
          <FormSkeleton rows={4} />
        </div>
      ) : (
        <>
          <Section title="Business Info">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <FieldLabel
                  htmlFor="bp-name"
                  tip={"Appears in the top nav and as the header on every invoice."}
                >
                  Business name
                </FieldLabel>
                <Input
                  id="bp-name"
                  value={profile.businessName}
                  onChange={(e) => set("businessName", e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <FieldLabel htmlFor="bp-city" tip={"Used on invoices and in reporting."}>
                  City
                </FieldLabel>
                <Input
                  id="bp-city"
                  value={profile.city}
                  onChange={(e) => set("city", e.target.value)}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <FieldLabel
                  tip={
                    "Tailors default wording and billing modes (time-based vs service-based) for your business."
                  }
                >
                  Business type
                </FieldLabel>
                <Select value={profile.businessType} onValueChange={(v) => set("businessType", v)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {BUSINESS_TYPES.map((b) => (
                      <SelectItem key={b.value} value={b.value}>
                        {b.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </Section>

          <Section title="Tax & Currency">
            <div className="mb-4 flex items-center justify-between gap-4 rounded-lg border border-border bg-muted/30 p-3">
              <div>
                <div className="flex items-center gap-1.5 text-sm font-medium">
                  Charge tax on bills
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Turn off if you don't charge tax — e.g. under the composition scheme, or
                  tax-exempt. No tax line will appear on bills or invoices. Your rate below is kept
                  for whenever you turn it back on.
                </p>
              </div>
              <Switch
                checked={profile.taxEnabled}
                onCheckedChange={async (v) => {
                  set("taxEnabled", v);
                  try {
                    await api.saveTaxEnabled(v);
                    toast.success(v ? "Tax turned on" : "Tax turned off", {
                      description: "Applies to every new bill.",
                    });
                  } catch (err) {
                    set("taxEnabled", !v);
                    toast.error("Could not change the tax setting", {
                      description: (err as Error)?.message || "Please try again.",
                    });
                  }
                }}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <FieldLabel
                  htmlFor="bp-cur"
                  tip={"Symbol prefixed to every price across the dashboard and invoices."}
                >
                  Currency symbol
                </FieldLabel>
                <Input
                  id="bp-cur"
                  value={profile.currency}
                  onChange={(e) => set("currency", e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <FieldLabel
                  htmlFor="bp-tax"
                  tip={
                    "Percentage added on top of the bill at payment time and shown as a tax line on invoices. Different businesses (restaurants, salons, etc.) can each set their own bracket."
                  }
                >
                  Tax rate (%)
                </FieldLabel>
                <Input
                  id="bp-tax"
                  type="number"
                  min={0}
                  max={100}
                  disabled={!profile.taxEnabled}
                  value={profile.taxRate}
                  onChange={(e) => set("taxRate", Number(e.target.value))}
                />
              </div>
              <div className="space-y-1.5">
                <FieldLabel
                  htmlFor="bp-taxlabel"
                  tip={"What the tax line is called on invoices, e.g. GST or VAT."}
                >
                  Tax label
                </FieldLabel>
                <Input
                  id="bp-taxlabel"
                  value={profile.taxLabel}
                  disabled={!profile.taxEnabled}
                  onChange={(e) => set("taxLabel", e.target.value)}
                  placeholder="GST"
                />
              </div>
              <div className="space-y-1.5">
                <FieldLabel
                  htmlFor="bp-grace"
                  tip="Extra time after a billing block ends before the customer is charged for the next block. E.g. with a 3-minute grace period, a 60-minute session that runs to 62 minutes is still billed as one hour; at 63 minutes and 1 second it rolls to the next block."
                >
                  Billing grace period (min)
                </FieldLabel>
                <Input
                  id="bp-grace"
                  type="number"
                  min={0}
                  max={30}
                  value={profile.gracePeriodMinutes}
                  onChange={(e) =>
                    set(
                      "gracePeriodMinutes",
                      Math.max(0, Math.min(30, Math.round(Number(e.target.value) || 0))),
                    )
                  }
                />
              </div>
            </div>
          </Section>

          <Section title="Contact">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <FieldLabel htmlFor="bp-phone" tip={"Contact number printed on customer invoices."}>
                  Phone
                </FieldLabel>
                <Input
                  id="bp-phone"
                  value={profile.contactPhone}
                  onChange={(e) => set("contactPhone", e.target.value)}
                  inputMode="tel"
                />
              </div>
              <div className="space-y-1.5">
                <FieldLabel htmlFor="bp-email" tip={"Contact email printed on customer invoices."}>
                  Email
                </FieldLabel>
                <Input
                  id="bp-email"
                  type="email"
                  value={profile.contactEmail}
                  onChange={(e) => set("contactEmail", e.target.value)}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <FieldLabel
                  htmlFor="bp-branch"
                  tip={
                    "Which location this is, e.g. Indiranagar. Shown on the branch switcher and after the business name on receipts. Leave empty if you have one location."
                  }
                >
                  Branch name
                </FieldLabel>
                <Input
                  id="bp-branch"
                  value={profile.branchName}
                  maxLength={80}
                  placeholder="e.g. Indiranagar"
                  onChange={(e) => set("branchName", e.target.value)}
                />
                {profile.branchName.trim() && (
                  <p className="text-xs text-muted-foreground">
                    Receipts here read “{profile.businessName.trim() || "Your business"} ·{" "}
                    {profile.branchName.trim()}”.
                  </p>
                )}
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <FieldLabel htmlFor="bp-address" tip={"Full address printed on customer invoices."}>
                  Address
                </FieldLabel>
                <Textarea
                  id="bp-address"
                  rows={3}
                  value={profile.address}
                  onChange={(e) => set("address", e.target.value)}
                />
              </div>
            </div>
          </Section>

          <Section title="Operating Hours">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <FieldLabel
                  htmlFor="bp-open"
                  tip={"Start of your business day; used for reporting and happy-hour windows."}
                >
                  Open time
                </FieldLabel>
                <Input
                  id="bp-open"
                  type="time"
                  value={profile.openTime}
                  onChange={(e) => set("openTime", e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <FieldLabel
                  htmlFor="bp-close"
                  tip={"End of your business day; used for reporting and daily session grouping."}
                >
                  Close time
                </FieldLabel>
                <Input
                  id="bp-close"
                  type="time"
                  value={profile.closeTime}
                  onChange={(e) => set("closeTime", e.target.value)}
                />
              </div>
            </div>
          </Section>

          <Section title="Happy Hour">
            <div className="flex items-center justify-between rounded-lg border border-border p-3">
              <div>
                <p className="text-sm font-medium">Enable happy hour</p>
                <p className="text-xs text-muted-foreground">
                  Discounted pricing during selected hours.
                </p>
              </div>
              <Switch
                checked={profile.happyHourEnabled}
                onCheckedChange={(v) => set("happyHourEnabled", v)}
                aria-label="Enable happy hour"
              />
            </div>

            {profile.happyHourEnabled && (
              <div className="mt-4 space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <FieldLabel
                      htmlFor="bp-hh-start"
                      tip={"Time of day happy-hour pricing becomes selectable for new sessions."}
                    >
                      Start time
                    </FieldLabel>
                    <Input
                      id="bp-hh-start"
                      type="time"
                      value={profile.happyHourStart}
                      onChange={(e) => set("happyHourStart", e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <FieldLabel
                      htmlFor="bp-hh-end"
                      tip={"Time of day happy-hour pricing stops being offered for new sessions."}
                    >
                      End time
                    </FieldLabel>
                    <Input
                      id="bp-hh-end"
                      type="time"
                      value={profile.happyHourEnd}
                      onChange={(e) => set("happyHourEnd", e.target.value)}
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-4">
                  {DAYS.map((d, i) => {
                    const val = DAY_VALUES[i];
                    return (
                      <label key={d} className="flex items-center gap-2 text-sm">
                        <Checkbox
                          checked={profile.happyHourDays.includes(val)}
                          onCheckedChange={(v) =>
                            set(
                              "happyHourDays",
                              v
                                ? [...profile.happyHourDays, val]
                                : profile.happyHourDays.filter((x) => x !== val),
                            )
                          }
                        />
                        {d}
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </Section>

          <div className="flex justify-end pb-2">
            <Button
              onClick={async () => {
                try {
                  await api.saveTenantProfile(profile);
                  void refreshBranches();
                  toast.success("Settings saved", { description: profile.businessName });
                  track("settings_saved", { tab: "profile" });
                } catch (err) {
                  console.warn("[Supabase] Settings save failed:", (err as Error)?.message);
                  toast.error("Could not save settings", {
                    description: (err as Error)?.message || "Please try again.",
                  });
                }
              }}
            >
              Save Changes
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
