import { useCallback, useEffect, useState } from "react";
import {
  Receipt,
  Scissors,
  X,
  Plus,
  Banknote,
  Smartphone,
  ArrowLeft,
  Minus,
  Trash2,
  Star,
  CreditCard,
  Play,
  AlertTriangle,
  Timer,
} from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { type RateCard } from "@/components/settings-tabs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn, formatClockTime } from "@/lib/utils";
import { loadFnbMenu, menuItemId, soldOutLast, useFnbMenu } from "@/features/fnb/menu-store";
import { computeBill } from "@/features/billing/bill-math";
import { addSessionOrder, fetchSessionOrders } from "@/features/fnb/api";
import { addToTab, tabFromOrders } from "@/features/fnb/tab";
import { fetchServiceCategories, fetchServices } from "@/features/settings/api";
import {
  addSessionService,
  removeSessionService,
  fetchSessionServices,
} from "@/features/services/api";
import { ServicePicker, SelectedServices } from "@/features/services/service-picker";
import { type Player } from "@/features/sessions/guests";
import {
  applicableServices,
  servicesTotal,
  type Service,
  type ServiceCategory,
  type SessionService,
} from "@/features/services/types";
import { clearSessionTab, removeFromSessionTab } from "@/features/fnb/tab-actions";
import {
  type CustomerRecord,
  DEFAULT_LOYALTY,
  type LoyaltySettings,
  type MembershipPlan,
} from "@/features/membership/model";
import {
  type FnbItem,
  RIG_SLOT_LABEL,
  type Station,
  calcCharge,
  effectiveStart,
  formatCountdown,
  formatElapsed,
  isRateRecalculated,
  menuStock,
  nextBlockInfo,
  sessionFnbTotal,
  typeAccent,
  unitPrice,
} from "@/features/stations/model";
import { useNow } from "@/lib/use-now";
import { paymentLabel } from "@/features/invoices/receipt-lines";
import { priceText, useCurrency } from "@/lib/currency";
import { type PinOutcome, VoidConfirm } from "@/features/sessions/void-confirm";

type PayMethod = "Cash" | "UPI" | "Card" | "Free" | "Split";

type SplitPayment = { method: "cash" | "upi" | "card"; amount: number };

export function SessionDetails({
  station,
  sessionId,
  players = [],
  onRemovePlayer,
  initialView = "details",
  onResume,
  onClose,
  onUpdateFnb,
  fnbUsed,
  onCancelSession,
  onBill,
  customer = null,
  plan = null,
  loyalty = DEFAULT_LOYALTY,
  rateCards = [],
  graceMinutes = 0,
  taxRate = 0,
  taxLabel = "Tax",
}: {
  station: Station;
  rateCards?: RateCard[];
  graceMinutes?: number;
  taxRate?: number;
  taxLabel?: string;
  sessionId?: string;
  players?: Player[];
  /** Remove the guest at this index (server first, then screen). */
  onRemovePlayer?: (index: number) => void;
  initialView?: "details" | "bill";
  onResume?: () => void;
  onClose: () => void;
  onUpdateFnb: (items: FnbItem[]) => void;
  fnbUsed: Record<string, number>;
  /** Cancels at no charge; resolves null when done (or failed with a toast), or the PIN reply. */
  onCancelSession: (d: {
    reason: string;
    amount: number;
    approverPin?: string;
  }) => Promise<PinOutcome | null>;
  onBill: (
    amount: number,
    method: PayMethod,
    meta?: {
      pointsEarned: number;
      pointsRedeemed: number;
      discountAmount?: number;
      discountReason?: string;
      clientSubtotal?: number;
      clientTaxAmount?: number;
      paymentReference?: string;
    },
  ) => void | Promise<void>;
  customer?: CustomerRecord | null;
  plan?: MembershipPlan | null;
  loyalty?: LoyaltySettings;
}) {
  const cur = useCurrency();
  const now = useNow();
  const [view, setView] = useState<"details" | "bill" | "void">(initialView);
  const [method, setMethod] = useState<PayMethod>("Cash");
  const [discount, setDiscount] = useState("0");
  const [discountMode, setDiscountMode] = useState<"fixed" | "percent">("fixed");
  const [splitPayments, setSplitPayments] = useState<SplitPayment[]>([]);
  const [addItem, setAddItem] = useState("");
  const [redeemOn, setRedeemOn] = useState(false);
  const [redeemPts, setRedeemPts] = useState("100");
  // Guards the checkout button against double-submission: onBill is an async
  // network round-trip, and a second tap before it resolves used to fire a
  // second billing attempt — tracked twice even though only the first write
  // ever lands (the session is no longer "active" for the second one).
  const [submittingBill, setSubmittingBill] = useState(false);

  const items = station.fnb ?? [];
  // Loads the menu if no other screen has yet. Reading it unloaded left the
  // add-item list empty and every stock count "Infinity left".
  const { menu } = useFnbMenu();

  /** Most of an item this tab can hold: what it has plus the stock left (already net of every tab). */
  const availableFor = (name: string) => {
    const mine = items.find((i) => i.name === name)?.qty ?? 0;
    return mine + Math.max(0, menuStock(name));
  };

  // One tab change at a time, each saved on the server before the screen moves.
  const [tabBusy, setTabBusy] = useState(false);
  const changeTab = async (run: () => Promise<FnbItem[]>) => {
    if (tabBusy) return;
    setTabBusy(true);
    try {
      onUpdateFnb(await run());
    } finally {
      setTabBusy(false);
    }
  };

  const addMenuItem = (name: string) => {
    if (!name) return;
    const entry = menu.find((m) => m.name === name);
    if (!entry) return;
    if (!items.find((i) => i.name === name) && availableFor(name) <= 0) {
      toast.error(`${name} is out of stock`);
      return;
    }
    setAddItem("");
    const itemId = menuItemId(name);
    if (!sessionId || !itemId) {
      toast.error("Could not add this item to the session");
      return;
    }
    void addSessionOrder(sessionId, itemId, 1)
      .then(() => {
        onUpdateFnb(addToTab(items, name, entry.unit, itemId));
        void loadFnbMenu(); // refresh "left" counts from the database
        toast.success(`${name} added`);
      })
      .catch((err: Error) => {
        console.error("[Supabase] add_session_order failed:", err);
        toast.error(err?.message || `Could not add ${name}`);
      });
  };

  // Hydrate the running F&B total from persisted session orders.
  useEffect(() => {
    if (!sessionId) return;
    let active = true;
    void fetchSessionOrders(sessionId)
      .then((rows) => {
        if (!active || rows.length === 0) return;
        onUpdateFnb(tabFromOrders(rows));
      })
      .catch((err) => console.error("[Supabase] session_orders fetch failed:", err));
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  /* ---------- service-based billing ---------- */
  const serviceMode = station.billingMode === "service";
  const [serviceCats, setServiceCats] = useState<ServiceCategory[]>([]);
  const [serviceCatalog, setServiceCatalog] = useState<Service[]>([]);
  const [sessionServices, setSessionServices] = useState<SessionService[]>([]);
  const [servicesLoading, setServicesLoading] = useState(false);

  useEffect(() => {
    if (!serviceMode) return;
    let active = true;
    Promise.all([fetchServiceCategories(), fetchServices()])
      .then(([cats, svcs]) => {
        if (!active) return;
        setServiceCats(cats);
        setServiceCatalog(svcs);
      })
      .catch((err) => console.error("[Supabase] services catalog fetch failed:", err));
    return () => {
      active = false;
    };
  }, [serviceMode]);

  const reloadSessionServices = useCallback(async () => {
    if (!sessionId) return;
    const rows = await fetchSessionServices(sessionId);
    setSessionServices(
      rows.map((r) => ({
        id: String(r.id),
        serviceId: String(r.service_id),
        serviceName: r.service_name,
        unitPrice: Number(r.unit_price ?? 0),
        quantity: Number(r.quantity ?? 0),
        lineTotal: Number(r.line_total ?? 0),
        addedAt: r.added_at ?? new Date().toISOString(),
      })),
    );
  }, [sessionId]);

  useEffect(() => {
    if (!serviceMode || !sessionId) return;
    setServicesLoading(true);
    void reloadSessionServices()
      .catch((err) => console.error("[Supabase] session_services fetch failed:", err))
      .finally(() => setServicesLoading(false));
  }, [serviceMode, sessionId, reloadSessionServices]);

  const handleAddService = (service: Service) => {
    if (!sessionId) {
      toast.error("Could not add this service to the session");
      return;
    }
    void addSessionService(sessionId, service.id, 1)
      .then(() => reloadSessionServices())
      .then(() => toast.success(`${service.name} added`))
      .catch((err: Error) => {
        console.error("[Supabase] add_session_service failed:", err);
        toast.error(err?.message || `Could not add ${service.name}`);
      });
  };

  const handleRemoveService = (serviceId: string) => {
    const line = sessionServices.find((l) => l.serviceId === serviceId);
    if (!line) return;
    void removeSessionService(line.id)
      .then(() => reloadSessionServices())
      .then(() => toast.success(`${line.serviceName} removed`))
      .catch((err: Error) => {
        console.error("[Supabase] remove_session_service failed:", err);
        toast.error(err?.message || `Could not remove ${line.serviceName}`);
      });
  };

  const accent = typeAccent(station.type);
  const DeviceIcon = accent.icon;
  const isServiceMode = station.billingMode === "service";
  const isRig = !isServiceMode && !!station.billing?.startsWith("Rig ");
  const adjustedStart = station.startedAt ? effectiveStart(station, now) : undefined;
  const timeCharge = calcCharge(station.billing, adjustedStart, now, {
    ratePrice: station.ratePrice,
    rateCards,
    graceMinutes,
    playerCount: 1 + players.length,
    trueStartedAt: station.startedAt,
    deviceType: station.type,
  });
  const serviceCharge = servicesTotal(sessionServices);
  const sessionCharge = isServiceMode ? serviceCharge : timeCharge;
  const fnbCharge = sessionFnbTotal(station);
  const pausedMinutes = station.pausedAt
    ? Math.max(0, Math.round((now - station.pausedAt.getTime()) / 60000))
    : 0;
  const total = sessionCharge + fnbCharge;

  const pointsBalance = customer?.loyalty_points ?? 0;
  // Discounts, points and tax in the server's order; see bill-math.ts for the two
  // money fixes (member F&B %, points capped at the bill).
  const {
    discountPercent,
    discountValue,
    memberDiscount,
    redeemPoints,
    redeemValue,
    netAmount,
    taxAmount,
    finalAmount,
    totalDiscountAmount,
  } = computeBill({
    sessionCharge,
    fnbCharge,
    discountMode,
    discountInput: Number(discount) || 0,
    plan,
    redeemRequested: redeemOn && customer ? Number(redeemPts) || 0 : 0,
    pointsBalance,
    pointValue: loyalty.pointValue,
    taxRate,
  });
  const effectiveTaxRate = Math.max(0, Number(taxRate) || 0);
  const discountReason = (() => {
    const parts: string[] = [];
    if (discountValue > 0) {
      parts.push(
        discountMode === "percent"
          ? `Manual ${discountPercent}% off`
          : `Manual ${cur}${priceText(discountValue)} off`,
      );
    }
    if (memberDiscount > 0 && plan) parts.push(`${plan.name} member discount`);
    if (redeemValue > 0)
      parts.push(`${redeemPoints} pts redeemed (${cur}${priceText(redeemValue)})`);
    return parts.length > 0 ? parts.join("; ") : undefined;
  })();
  const splitTotal = splitPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const splitRemaining = Math.round((finalAmount - splitTotal) * 100) / 100;
  const splitValid = method !== "Split" || (splitPayments.length > 0 && splitRemaining === 0);
  const selectSplit = () => {
    setMethod("Split");
    setSplitPayments((prev) => (prev.length ? prev : [{ method: "cash", amount: finalAmount }]));
  };
  const addSplit = () => {
    setSplitPayments((prev) =>
      prev.length >= 3
        ? prev
        : [
            ...prev,
            {
              method: "cash",
              amount: Math.max(
                0,
                Math.round(
                  (finalAmount - prev.reduce((s, p) => s + (Number(p.amount) || 0), 0)) * 100,
                ) / 100,
              ),
            },
          ],
    );
  };
  const fillLastSplit = () => {
    setSplitPayments((prev) => {
      if (!prev.length) return prev;
      const others = prev.slice(0, -1).reduce((s, p) => s + (Number(p.amount) || 0), 0);
      const last = prev[prev.length - 1];
      const rest = Math.max(0, Math.round((finalAmount - others) * 100) / 100);
      if (last.amount === rest) return prev;
      return [...prev.slice(0, -1), { ...last, amount: rest }];
    });
  };
  const pointsEarned =
    customer && loyalty.enabled
      ? Math.floor(finalAmount * loyalty.pointsPerRupee * (plan?.points_multiplier ?? 1))
      : 0;

  return (
    <div className="relative overflow-hidden">
      {view === "void" ? (
        <VoidConfirm
          stationName={station.name}
          customer={station.customer ?? "Walk-in"}
          duration={adjustedStart ? formatElapsed(adjustedStart, now) : "—"}
          amount={total}
          taxLabel={taxRate > 0 ? taxLabel : undefined}
          cur={cur}
          onBack={() => setView("details")}
          onConfirm={onCancelSession}
        />
      ) : view === "details" ? (
        <div className="animate-fade-in">
          <DialogHeader>
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  "flex h-8 w-8 items-center justify-center rounded-lg",
                  accent.tintClass,
                )}
              >
                <DeviceIcon className="h-4 w-4" />
              </span>
              <DialogTitle>
                {station.name} — {station.deviceTypeName ?? accent.label}
              </DialogTitle>
              <Badge className="rounded-full border-transparent bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900 hover:bg-amber-100 dark:bg-amber-500/15 dark:text-amber-300">
                In Progress
              </Badge>
            </div>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-x-6 gap-y-4 py-4">
            <InfoField label="Customer" value={station.customer ?? "—"} />
            <InfoField
              label="Started"
              value={station.startedAt ? formatClockTime(station.startedAt) : "—"}
            />
            <InfoField
              label="Duration"
              value={adjustedStart ? formatElapsed(adjustedStart, now) : "—"}
              mono
            />
            <div className="min-w-0">
              <div className="text-xs uppercase tracking-wider text-muted-foreground">
                Billing type
              </div>
              <Badge
                variant="secondary"
                className="mt-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
              >
                {station.billing ?? "—"}
              </Badge>
            </div>
            <InfoField
              label="Estimated charge"
              value={
                isRig && station.billing
                  ? `${cur}${priceText(sessionCharge)} — ${RIG_SLOT_LABEL[station.billing] ?? "slot"}`
                  : `${cur}${priceText(sessionCharge)}`
              }
            />
          </div>

          {isRateRecalculated(station, rateCards) && (
            <div className="mb-4 flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                No rate price was stored for this session — charges are recalculated from the
                current “{station.billing}” rate card.
              </span>
            </div>
          )}
          {(() => {
            const nb = station.isPaused
              ? null
              : nextBlockInfo(station, now, rateCards, graceMinutes, 1 + players.length);
            return nb ? (
              <div className="mb-4 flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground tabular-nums">
                <Timer className="h-3.5 w-3.5" />
                <span>
                  Next {nb.block}-min block starts at {formatClockTime(nb.at)} · in{" "}
                  {formatCountdown(nb.secondsLeft)}
                </span>
              </div>
            ) : null;
          })()}

          {station.isPaused && (
            <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
              <span className="font-medium text-amber-700 dark:text-amber-300">
                Paused for {pausedMinutes} min
              </span>
              <Button type="button" size="sm" variant="outline" onClick={() => onResume?.()}>
                <Play className="mr-1.5 h-3.5 w-3.5" />
                Resume
              </Button>
            </div>
          )}

          <div className="border-t border-border pt-4">
            <div className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Guests ({1 + players.length})
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Badge variant="secondary" className="rounded-full px-2.5 py-0.5 text-xs">
                {station.customer ?? "Guest 1"} · primary
              </Badge>
              {players.map((p, i) => (
                <Badge
                  key={p.id ?? `${p.name}-${i}`}
                  variant="outline"
                  className="gap-1 rounded-full py-0.5 pl-2.5 pr-1 text-xs"
                >
                  {p.name}
                  {onRemovePlayer && (
                    <button
                      type="button"
                      aria-label={`Remove ${p.name}`}
                      onClick={() => onRemovePlayer(i)}
                      className="rounded-full p-0.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </Badge>
              ))}
            </div>
          </div>

          {serviceMode && (
            <div className="border-t border-border pt-4">
              <div className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Services
              </div>
              {servicesLoading ? (
                <div className="h-24 animate-pulse rounded-lg bg-muted" />
              ) : (
                <div className="space-y-3">
                  <SelectedServices items={sessionServices} onRemove={handleRemoveService} />
                  <ServicePicker
                    categories={serviceCats}
                    services={applicableServices(serviceCatalog, station.type)}
                    deviceType={station.type}
                    onAdd={handleAddService}
                  />
                </div>
              )}
            </div>
          )}

          <div className="border-t border-border pt-4">
            <div className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              F&B Add-ons
            </div>
            {items.length > 0 ? (
              <div className="overflow-hidden rounded-lg border border-border">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-muted/50 text-xs uppercase tracking-wider text-muted-foreground">
                      <th className="px-3 py-2 text-left font-medium">Item</th>
                      <th className="px-3 py-2 text-center font-medium">Qty</th>
                      <th className="px-3 py-2 text-right font-medium">Price</th>
                      <th className="w-9 px-2 py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item) => {
                      const left = availableFor(item.name) - item.qty;
                      return (
                        <tr key={item.name} className="border-t border-border">
                          <td className="px-3 py-2">
                            {item.name}
                            <span className="ml-1 text-xs text-muted-foreground">
                              {cur}
                              {priceText(unitPrice(item))} ea
                            </span>
                            {/* No count for items whose stock isn't tracked (was "Infinity left"). */}
                            {Number.isFinite(left) && (
                              <span
                                className={cn(
                                  "ml-1 text-xs",
                                  left <= 0 ? "text-destructive" : "text-muted-foreground",
                                )}
                              >
                                · {left <= 0 ? "max stock" : `${left} left`}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex items-center justify-center gap-1">
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                className="h-7 w-7"
                                aria-label={`Decrease ${item.name}`}
                                disabled={tabBusy}
                                onClick={() =>
                                  void changeTab(() =>
                                    removeFromSessionTab(sessionId, items, item.name, 1),
                                  )
                                }
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </Button>
                              <span className="w-6 text-center tabular-nums">{item.qty}</span>
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                className="h-7 w-7"
                                disabled={left <= 0 || tabBusy}
                                aria-label={`Increase ${item.name}`}
                                onClick={() => addMenuItem(item.name)}
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </td>

                          <td className="px-3 py-2 text-right tabular-nums">
                            {cur}
                            {priceText(item.price)}
                          </td>
                          <td className="px-2 py-2">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-destructive"
                              aria-label={`Remove ${item.name}`}
                              disabled={tabBusy}
                              onClick={() =>
                                void changeTab(() =>
                                  removeFromSessionTab(sessionId, items, item.name, null),
                                )
                              }
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                    <tr className="border-t border-border bg-muted/30 font-medium">
                      <td className="px-3 py-2" colSpan={2}>
                        Subtotal
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {cur}
                        {priceText(fnbCharge)}
                      </td>
                      <td />
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-border py-6 text-center text-sm text-muted-foreground">
                No orders
              </div>
            )}

            <div className="mt-3 flex items-center gap-2">
              <Select value={addItem} onValueChange={addMenuItem}>
                <SelectTrigger className="h-9 flex-1">
                  <SelectValue placeholder="Add an item…" />
                </SelectTrigger>
                <SelectContent>
                  {soldOutLast(menu).map((m) => {
                    const left =
                      availableFor(m.name) - (items.find((i) => i.name === m.name)?.qty ?? 0);
                    return (
                      <SelectItem key={m.name} value={m.name} disabled={left <= 0}>
                        {m.name} — {cur}
                        {priceText(m.unit)}
                        {Number.isFinite(left) && (
                          <span className="ml-1 text-xs text-muted-foreground">
                            {left <= 0 ? "· out of stock" : `· ${left} left`}
                          </span>
                        )}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
              {items.length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  className="h-9 text-muted-foreground"
                  disabled={tabBusy}
                  onClick={() => {
                    if (!window.confirm("Take every F&B item off this tab?")) return;
                    void changeTab(() => clearSessionTab(sessionId, items));
                  }}
                >
                  Clear all
                </Button>
              )}
            </div>
          </div>

          <div className="mt-4 space-y-1.5 rounded-lg border border-border bg-muted/40 p-4 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Session charge</span>
              <span className="tabular-nums">
                {cur}
                {priceText(sessionCharge)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">F&B charge</span>
              <span className="tabular-nums">
                {cur}
                {priceText(fnbCharge)}
              </span>
            </div>
            <div className="flex items-baseline justify-between border-t border-border pt-2">
              <span className="font-semibold">Total</span>
              <span className="text-2xl font-bold tabular-nums">
                {cur}
                {priceText(total)}
              </span>
            </div>
          </div>

          {/* Three buttons only just fit a 512px dialog: let the row wrap rather
              than run under the wrapper's overflow-hidden and clip Generate Bill. */}
          <DialogFooter className="mt-4 gap-2 sm:flex-wrap sm:items-center sm:justify-between sm:space-x-0">
            <Button
              variant="ghost"
              onClick={() => setView("void")}
              className="text-destructive hover:bg-destructive/10 hover:text-destructive sm:px-3"
            >
              Cancel Session (no charge)
            </Button>
            <div className="flex gap-2 sm:ml-auto">
              <Button variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button
                onClick={() => setView("bill")}
                size="lg"
                className="bg-emerald-600 px-4 text-white hover:bg-emerald-700"
              >
                <Receipt className="mr-1.5 h-4 w-4" />
                Generate Bill
              </Button>
            </div>
          </DialogFooter>
        </div>
      ) : (
        <div className="animate-fade-in">
          <DialogHeader>
            <DialogTitle>Payment — {station.name}</DialogTitle>
          </DialogHeader>

          <div className="space-y-5 py-4">
            <div className="space-y-2">
              <Label>Payment method</Label>
              <div className="grid grid-cols-4 gap-2">
                {(
                  [
                    { key: "Cash", icon: Banknote },
                    { key: "UPI", icon: Smartphone },
                    { key: "Card", icon: CreditCard },
                    { key: "Split", icon: Scissors },
                  ] as const
                ).map(({ key, icon: Icon }) => {
                  const active = method === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => (key === "Split" ? selectSplit() : setMethod(key))}
                      className={cn(
                        "flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-xl border text-sm font-medium transition-all",
                        active
                          ? "border-foreground bg-foreground/5 text-foreground ring-2 ring-foreground/70"
                          : "border-border bg-background text-muted-foreground hover:border-foreground/40 hover:text-foreground",
                      )}
                    >
                      <Icon className="h-5 w-5" />
                      {key}
                    </button>
                  );
                })}
              </div>
            </div>

            {method === "Split" && (
              <div className="space-y-2 rounded-lg border border-border p-3">
                <Label>Split payment</Label>
                <div className="space-y-2">
                  {splitPayments.map((sp, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <Select
                        value={sp.method}
                        onValueChange={(v) =>
                          setSplitPayments((prev) =>
                            prev.map((p, i) =>
                              i === idx ? { ...p, method: v as SplitPayment["method"] } : p,
                            ),
                          )
                        }
                      >
                        <SelectTrigger className="h-9 w-28">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="cash">Cash</SelectItem>
                          <SelectItem value="upi">UPI</SelectItem>
                          <SelectItem value="card">Card</SelectItem>
                        </SelectContent>
                      </Select>
                      <Input
                        type="number"
                        min={0}
                        inputMode="numeric"
                        value={String(sp.amount)}
                        onChange={(e) =>
                          setSplitPayments((prev) =>
                            prev.map((p, i) =>
                              i === idx ? { ...p, amount: Number(e.target.value) || 0 } : p,
                            ),
                          )
                        }
                        onBlur={() => {
                          // Auto-balance the LAST row off of every OTHER row's amount --
                          // not its own. This used to fire on the last row's own blur,
                          // which (with a single row) meant typing a partial amount and
                          // tabbing away immediately snapped it back to the full total,
                          // since "every other row" summed to zero.
                          if (idx !== splitPayments.length - 1) fillLastSplit();
                        }}
                        className="h-9 w-32"
                      />
                      {splitPayments.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-9 w-9"
                          onClick={() =>
                            setSplitPayments((prev) => prev.filter((_, i) => i !== idx))
                          }
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={splitPayments.length >= 3}
                    onClick={addSplit}
                  >
                    <Plus className="mr-1 h-3.5 w-3.5" />
                    Add split
                  </Button>
                  <span
                    className={cn(
                      "text-xs tabular-nums",
                      splitRemaining !== 0
                        ? "font-medium text-amber-600 dark:text-amber-400"
                        : "text-muted-foreground",
                    )}
                  >
                    {splitRemaining > 0
                      ? `Still to collect: ${cur}${splitRemaining.toFixed(2)}`
                      : splitRemaining < 0
                        ? `Over by ${cur}${Math.abs(splitRemaining).toFixed(2)} — lower a line`
                        : "Split adds up to the bill"}
                  </span>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <Label htmlFor="discount">Discount</Label>
                <div className="flex overflow-hidden rounded-full border border-border">
                  {(["fixed", "percent"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setDiscountMode(m)}
                      className={cn(
                        "px-2.5 py-0.5 text-xs font-medium transition-colors",
                        discountMode === m
                          ? "bg-foreground text-background"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {m === "fixed" ? cur : "%"}
                    </button>
                  ))}
                </div>
              </div>
              <Input
                id="discount"
                type="number"
                min={0}
                max={discountMode === "percent" ? 100 : undefined}
                inputMode="numeric"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                className="w-40"
              />
              {discountMode === "percent" && (
                <p className="text-xs text-muted-foreground">
                  {discountPercent}% = {cur}
                  {discountValue.toFixed(2)}
                </p>
              )}
              {/* The amount is capped either way; say so instead of leaving 500 or -100 in the box unexplained. */}
              {Number(discount) < 0 ? (
                <p className="text-xs text-amber-700 dark:text-amber-300">
                  A discount can't be negative, so none is applied.
                </p>
              ) : discountMode === "percent" && Number(discount) > 100 ? (
                <p className="text-xs text-amber-700 dark:text-amber-300">
                  Capped at 100% of the bill.
                </p>
              ) : discountMode === "fixed" && Number(discount) > discountValue ? (
                <p className="text-xs text-amber-700 dark:text-amber-300">
                  Capped at {cur}
                  {priceText(discountValue)} — the whole bill.
                </p>
              ) : null}
            </div>

            {customer && loyalty.enabled && (
              <div className="space-y-2 rounded-lg border border-indigo-200 bg-indigo-50/60 p-3 text-sm dark:border-indigo-500/25 dark:bg-indigo-500/10">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 font-medium">
                    <Star className="h-3.5 w-3.5 text-indigo-500" />
                    {customer.customer_name_enc}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {pointsBalance} pts available
                  </span>
                </div>
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>Points earned this visit</span>
                  <span className="font-medium text-indigo-600 dark:text-indigo-300">
                    +{pointsEarned} pts
                    {plan && plan.points_multiplier !== 1
                      ? ` (${plan.points_multiplier}x ${plan.name} bonus)`
                      : ""}
                  </span>
                </div>
                {pointsBalance >= loyalty.minRedeem && (
                  <div className="space-y-2 border-t border-indigo-200/70 pt-2 dark:border-indigo-500/25">
                    <label className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium">Redeem points</span>
                      <Switch checked={redeemOn} onCheckedChange={setRedeemOn} />
                    </label>
                    {redeemOn && (
                      <div className="flex items-center gap-2">
                        <Input
                          type="number"
                          min={0}
                          max={pointsBalance}
                          inputMode="numeric"
                          value={redeemPts}
                          onChange={(e) => setRedeemPts(e.target.value)}
                          className="h-8 w-28"
                        />
                        <span className="text-xs text-muted-foreground">
                          = {cur}
                          {priceText(redeemValue)} off
                          {redeemPoints < (Number(redeemPts) || 0) &&
                            ` · ${redeemPoints} pts covers this bill`}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="rounded-lg border border-border bg-muted/40 p-4">
              <div className="space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Session charge</span>
                  <span className="tabular-nums">
                    {cur}
                    {priceText(sessionCharge)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">F&B charge</span>
                  <span className="tabular-nums">
                    {cur}
                    {priceText(fnbCharge)}
                  </span>
                </div>
                {memberDiscount > 0 && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{plan?.name ?? "Member"} discount</span>
                    <span className="tabular-nums">
                      −{cur}
                      {priceText(memberDiscount)}
                    </span>
                  </div>
                )}
                {redeemValue > 0 && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">
                      Points redeemed ({redeemPoints} pts)
                    </span>
                    <span className="tabular-nums">
                      −{cur}
                      {priceText(redeemValue)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    Discount{discountMode === "percent" ? ` (${discountPercent}%)` : ""}
                  </span>
                  <span className="tabular-nums">
                    −{cur}
                    {priceText(discountValue)}
                  </span>
                </div>
                {effectiveTaxRate > 0 && (
                  <>
                    <div className="flex justify-between border-t border-border/60 pt-1.5">
                      <span className="text-muted-foreground">Taxable amount</span>
                      <span className="tabular-nums">
                        {cur}
                        {netAmount.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">
                        {taxLabel || "Tax"} ({effectiveTaxRate}%)
                      </span>
                      <span className="tabular-nums">
                        +{cur}
                        {taxAmount.toFixed(2)}
                      </span>
                    </div>
                  </>
                )}
              </div>
              <div className="mt-3 border-t border-border pt-3">
                <div className="text-xs uppercase tracking-wider text-muted-foreground">
                  Collect via {method}
                  {effectiveTaxRate > 0 ? ` · incl. ${taxLabel || "tax"}` : ""}
                </div>
                {method === "Split" ? (
                  <div className="mt-1 space-y-1 text-sm">
                    {splitPayments.map((sp, i) => (
                      <div key={i} className="flex justify-between">
                        <span className="text-muted-foreground">{paymentLabel(sp.method)}</span>
                        <span className="tabular-nums">
                          {cur}
                          {sp.amount}
                        </span>
                      </div>
                    ))}
                    <div className="flex justify-between border-t border-border pt-1 font-semibold">
                      <span>Bill total</span>
                      <span className="tabular-nums">
                        {cur}
                        {priceText(finalAmount)}
                      </span>
                    </div>
                    {/* The lines used to add up to more (or less) than "Total" with no word about it. */}
                    {splitRemaining !== 0 && (
                      <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
                        Split lines add up to {cur}
                        {splitTotal.toFixed(2)} — they must equal the bill.
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="mt-1 text-3xl font-bold tabular-nums">
                    {cur}
                    {priceText(finalAmount)}
                  </div>
                )}
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:justify-between">
            <Button variant="ghost" onClick={() => setView("details")}>
              <ArrowLeft className="mr-1 h-4 w-4" />
              Back
            </Button>
            <Button
              size="lg"
              disabled={!splitValid || submittingBill}
              onClick={async () => {
                if (submittingBill) return;
                if (
                  finalAmount <= 0 &&
                  method !== "Free" &&
                  !window.confirm(`Close this bill with ${cur}0 collected?`)
                )
                  return;
                setSubmittingBill(true);
                try {
                  await onBill(finalAmount, method, {
                    pointsEarned,
                    pointsRedeemed: redeemPoints,
                    discountAmount: totalDiscountAmount,
                    discountReason,
                    clientSubtotal: total,
                    clientTaxAmount: taxAmount,
                    // The stored payment_method collapses to "other" for a split
                    // (the DB enum has no "split" value) -- this is what lets the
                    // invoice still show the real Cash/UPI/Card breakdown.
                    paymentReference:
                      method === "Split"
                        ? splitPayments
                            .map(
                              (sp) =>
                                `${sp.method === "upi" ? "UPI" : sp.method[0].toUpperCase() + sp.method.slice(1)} ${cur}${(Number(sp.amount) || 0).toFixed(2)}`,
                            )
                            .join(" + ")
                        : undefined,
                  });
                } finally {
                  setSubmittingBill(false);
                }
              }}
              className="bg-emerald-600 text-white hover:bg-emerald-700"
            >
              {submittingBill ? "Processing…" : `Confirm Payment — ${cur}${priceText(finalAmount)}`}
            </Button>
          </DialogFooter>
        </div>
      )}
    </div>
  );
}

function InfoField({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
      <div
        className={cn(
          "mt-1 truncate text-sm font-semibold text-foreground",
          mono && "font-mono tabular-nums",
        )}
      >
        {value}
      </div>
    </div>
  );
}
