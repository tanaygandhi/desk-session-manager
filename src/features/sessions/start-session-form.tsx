import { priceSummary } from "@/features/pricing/engine";
import { useEffect, useMemo, useRef, useState } from "react";
import { Settings, Search } from "lucide-react";
import { type RateCard } from "@/features/settings/settings-tabs";
import { blockMinutesFor, maxPlayersForCard, rateCardFor } from "@/lib/billing";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { formatLastVisit, maskPhone } from "@/features/customers/format";
import { searchCustomerByPhone, searchCustomers } from "@/features/customers/api";
import { samePhone } from "@/features/customers/duplicates";
import {
  type CustomerRecord,
  type MembershipPlan,
  planBadgeClass,
  planForCustomer,
} from "@/features/membership/model";
import {
  RIG_SLOTS,
  type RigSlotKey,
  type Station,
  isCardHappyHourActive,
  resolveUnitPrice,
} from "@/features/stations/model";
import { formatMoney, useCurrency } from "@/lib/currency";
import { cardAppliesTo } from "@/features/settings/rate-card-rules";
import { SERVICES_CHOICE, priceSuffix } from "./billing-choice";
import { clampPlayers, playerButtons } from "./players-choice";
import { BookedTimePicker } from "@/features/tv/booked-time-picker";

export function StartSessionForm({
  station,
  onCancel,
  onStart,
  plans = [],
  rateCards = [],
  prefill,
  hasTv = false,
}: {
  station: Station;
  /** The station has a TV (BYOB TV): offer "Time on the TV". */
  hasTv?: boolean;
  /** A checked-in booking's customer. */
  prefill?: { name: string; phone: string | null };
  rateCards?: RateCard[];
  onCancel: () => void;
  /** Resolves true once the session exists on the server. */
  onStart: (
    id: string,
    customer: string,
    phone: string,
    billingLabel: string,
    stationName: string,
    found?: CustomerRecord | null,
    /** Head count chosen on the form, customer included (1 when not asked). */
    players?: number,
    /** Booked minutes for the TV timer; null = open (no end time). */
    bookedMinutes?: number | null,
  ) => Promise<boolean>;
  plans?: MembershipPlan[];
}) {
  const cur = useCurrency();
  const [starting, setStarting] = useState(false);
  // A service station bills its services, or runs on a rate card when one is picked.
  const isService = !!station.servicesOn || station.billingMode === "service";
  const isRig = !isService && station.type === "Racing Rig";

  const [name, setName] = useState(prefill?.name ?? "");
  const [phone, setPhone] = useState(prefill?.phone ?? "");
  const [billingLabel, setBillingLabel] = useState<string | null>(null);
  const [rigSlot, setRigSlot] = useState<RigSlotKey | null>(null);
  const [bookedMinutes, setBookedMinutes] = useState<number | null>(null);
  const [players, setPlayers] = useState(1);
  const [errors, setErrors] = useState<{
    name?: string;
    phone?: string;
    slot?: string;
    billing?: string;
  }>({});
  const [foundCustomer, setFoundCustomer] = useState<CustomerRecord | null>(null);
  const [lookupDone, setLookupDone] = useState(false);
  const [looking, setLooking] = useState(false);
  const [customerResults, setCustomerResults] = useState<any[]>([]);
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchField, setSearchField] = useState<"phone" | "name">("phone");
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const handleCustomerSearch = (query: string, field: "phone" | "name" = "phone") => {
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    if (query.length < 2) {
      setCustomerResults([]);
      setShowCustomerDropdown(false);
      return;
    }
    setSearchField(field);
    setSearchLoading(true);
    searchTimeoutRef.current = setTimeout(async () => {
      try {
        const results = await searchCustomers(query);
        setCustomerResults(results);
        setShowCustomerDropdown(results.length > 0);
      } catch (e) {
        console.error("Customer search failed:", e);
        setCustomerResults([]);
        setShowCustomerDropdown(false);
      } finally {
        setSearchLoading(false);
      }
    }, 300);
  };

  const selectCustomer = (row: any) => {
    const record: CustomerRecord = {
      id: row.id,
      customer_name_enc: row.customer_name_enc,
      customer_phone_enc: row.customer_phone_enc ?? null,
      loyalty_points: row.loyalty_points ?? 0,
      total_sessions: row.total_sessions ?? 0,
      last_visit: row.last_visit ?? null,
      active_membership_id: row.active_membership_id ?? null,
      plan_name: row.membership_plan_name ?? row.plan_name ?? null,
    };
    setFoundCustomer(record);
    setSelectedCustomerId(record.id);
    if (record.customer_name_enc) setName(record.customer_name_enc);
    if (record.customer_phone_enc) setPhone(record.customer_phone_enc);
    setCustomerResults([]);
    setShowCustomerDropdown(false);
    setLookupDone(true);
  };

  const memberPlan = planForCustomer(foundCustomer, plans);

  /** Non-blocking lookup: any failure silently falls back to manual entry. */
  const runLookup = async (raw: string) => {
    const digits = raw.replace(/\D/g, "");
    if (digits.length < 10) return;
    setLooking(true);
    try {
      const result: any = await searchCustomerByPhone(digits);
      const row = Array.isArray(result) ? result[0] : result;
      const cust = row?.customer ?? row;
      if (cust?.id) {
        const record: CustomerRecord = {
          ...cust,
          loyalty_points: row?.points_balance ?? cust.loyalty_points ?? 0,
          plan_name: row?.membership?.plan_name ?? cust.plan_name ?? null,
        };
        setFoundCustomer(record);
        if (record.customer_name_enc) setName(record.customer_name_enc);
      } else {
        setFoundCustomer(null);
      }
    } catch {
      setFoundCustomer(null);
    } finally {
      setLookupDone(true);
      setLooking(false);
    }
  };

  /** Price label for a billing option at a head count, straight from the tenant's rate cards. */
  const priceLabelFor = (label: string, count = 1): string => {
    const card = rateCardFor(label, rateCards, station.type);
    const n = clampPlayers(count, maxPlayersForCard(card));
    if (card?.pricing) return priceSummary(card.pricing, false, n, cur);
    const price = resolveUnitPrice(label, undefined, rateCards, n, undefined, station.type);
    if (price == null) return "Rate not set";
    const block = blockMinutesFor(label, rateCardFor(label, rateCards, station.type)?.unit);
    return `${formatMoney(price, cur)}${priceSuffix(block)}`;
  };

  /** Rate cards applicable to this station's device type (excludes rig-slot cards). */
  const applicableRates = useMemo(
    () =>
      rateCards
        .filter((rc) => !rc.label.startsWith("Rig "))
        .filter((rc) => cardAppliesTo(rc, station)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the type matters
    [rateCards, station.type, station.deviceTypeName],
  );

  /**
   * The Players buttons: 1..the most any of this station's cards allows (none
   * when they're all single-player, or for a rig slot). The selected card's
   * own limit disables the buttons above it.
   */
  const playerChoices = useMemo(
    () => (isRig ? [] : playerButtons(applicableRates.map((rc) => maxPlayersForCard(rc)))),
    [applicableRates, isRig],
  );
  const selectedCap =
    billingLabel && billingLabel !== SERVICES_CHOICE
      ? maxPlayersForCard(rateCardFor(billingLabel, rateCards, station.type))
      : 1;
  const headCount = playerChoices.length ? clampPlayers(players, selectedCap) : 1;

  /** Default: services on a service station, else the first applicable card once the list loads. */
  useEffect(() => {
    if (billingLabel) return;
    if (isService) setBillingLabel(SERVICES_CHOICE);
    else if (applicableRates.length > 0) setBillingLabel(applicableRates[0].label);
  }, [applicableRates, billingLabel, isService]);

  const submit = () => {
    const next: typeof errors = {};
    if (!name.trim()) next.name = "Customer name is required";
    if (phone.replace(/\D/g, "").length < 10) next.phone = "10-digit phone number is required";
    if (isRig && !rigSlot) next.slot = "Select a slot";
    if (!isRig && !isService && !billingLabel) next.billing = "Select a rate";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    let label: string;
    if (isService) {
      label = billingLabel ?? SERVICES_CHOICE;
    } else if (isRig) {
      const slot = RIG_SLOTS.find((s) => s.key === rigSlot)!;
      label = `Rig ${slot.label}`;
    } else {
      label = billingLabel!;
    }

    setStarting(true);
    void onStart(
      station.id,
      name.trim(),
      phone.trim(),
      label,
      station.name,
      foundCustomer,
      headCount,
      hasTv ? bookedMinutes : null,
    ).finally(() => setStarting(false));
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Start Session — {station.name}</DialogTitle>
      </DialogHeader>

      <div className="space-y-5 py-2">
        <div className="space-y-1.5">
          <Label htmlFor="customer-lookup">
            Customer phone <span className="text-destructive">*</span>
          </Label>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="customer-lookup"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                setSelectedCustomerId(null);
                setFoundCustomer(null);
                setLookupDone(false);
                if (errors.phone) setErrors((p) => ({ ...p, phone: undefined }));
                handleCustomerSearch(e.target.value, "phone");
                if (e.target.value.replace(/\D/g, "").length >= 10) runLookup(e.target.value);
              }}
              onBlur={() => {
                setTimeout(() => setShowCustomerDropdown(false), 150);
              }}
              placeholder="10-digit phone"
              inputMode="tel"
              className="pl-9"
            />
            {searchLoading && searchField === "phone" && (
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                …
              </span>
            )}
            {showCustomerDropdown && searchField === "phone" && (
              <ul className="absolute z-50 mt-1 max-h-64 w-full overflow-auto rounded-lg border border-border bg-white shadow-lg dark:bg-zinc-900">
                {customerResults.map((row: any) => (
                  <li key={row.id}>
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        selectCustomer(row);
                      }}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{row.customer_name_enc}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {maskPhone(row.customer_phone_enc)}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        {row.membership_plan_name && (
                          <Badge className="rounded-full border-transparent bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
                            {row.membership_plan_name}
                          </Badge>
                        )}
                        {typeof row.loyalty_points === "number" && (
                          <span className="text-[11px] text-muted-foreground">
                            ⭐ {row.loyalty_points} pts
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {errors.phone && <p className="text-xs text-destructive">{errors.phone}</p>}
          {looking && <p className="text-xs text-muted-foreground">Searching…</p>}
          {foundCustomer && (
            <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">{foundCustomer.customer_name_enc}</span>
                {memberPlan && (
                  <Badge
                    className={cn(
                      "rounded-full border-transparent px-2 py-0.5 text-[11px] font-medium",
                      planBadgeClass(memberPlan.name),
                    )}
                  >
                    {memberPlan.name}
                  </Badge>
                )}
              </div>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                <span>{maskPhone(foundCustomer.customer_phone_enc)}</span>
                <span>{foundCustomer.loyalty_points ?? 0} pts</span>
                <span>{foundCustomer.total_sessions ?? 0} visits</span>
                {foundCustomer.last_visit && (
                  <span>Last: {formatLastVisit(foundCustomer.last_visit)}</span>
                )}
              </div>
              {name.trim() &&
                foundCustomer.customer_name_enc &&
                name.trim().toLowerCase() !==
                  String(foundCustomer.customer_name_enc).trim().toLowerCase() && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    This number is {foundCustomer.customer_name_enc}&apos;s. The visit and points go
                    to {foundCustomer.customer_name_enc}; the session keeps the name typed above.
                  </p>
                )}
              {memberPlan && memberPlan.discount_percent > 0 && (
                <p className="mt-1 text-xs text-emerald-600 dark:text-emerald-400">
                  {memberPlan.discount_percent}% member discount will apply at billing
                </p>
              )}
            </div>
          )}
          {!foundCustomer && lookupDone && phone.replace(/\D/g, "").length >= 10 && (
            <p className="text-xs text-muted-foreground">
              New customer — a profile will be created after the session starts.
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="customer-name">
            Customer name <span className="text-destructive">*</span>
          </Label>
          <Input
            id="customer-name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (errors.name) setErrors((p) => ({ ...p, name: undefined }));
              // One phone, one customer: a customer found by this phone number
              // stays linked when the name is edited (clearing it here is how
              // most duplicate customers were made).
              if (!foundCustomer || !samePhone(foundCustomer.customer_phone_enc, phone)) {
                setSelectedCustomerId(null);
                setFoundCustomer(null);
              }
              handleCustomerSearch(e.target.value, "name");
            }}
            onBlur={() => {
              setTimeout(() => setShowCustomerDropdown(false), 150);
            }}
            placeholder="e.g. Rahul M"
            autoFocus
          />
          {searchLoading && searchField === "name" && (
            <p className="text-xs text-muted-foreground">Searching…</p>
          )}
          {showCustomerDropdown && searchField === "name" && (
            <ul className="z-50 mt-1 max-h-64 overflow-auto rounded-lg border border-border bg-white shadow-lg dark:bg-zinc-900">
              {customerResults.map((row: any) => (
                <li key={row.id}>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      selectCustomer(row);
                    }}
                    className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{row.customer_name_enc}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {maskPhone(row.customer_phone_enc)}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      {row.membership_plan_name && (
                        <Badge className="rounded-full border-transparent bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
                          {row.membership_plan_name}
                        </Badge>
                      )}
                      {typeof row.loyalty_points === "number" && (
                        <span className="text-[11px] text-muted-foreground">
                          ⭐ {row.loyalty_points} pts
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {errors.name && <p className="text-xs text-destructive">{errors.name}</p>}
        </div>

        {playerChoices.length > 0 && (
          <div className="space-y-1.5">
            <Label id="players-label">Players</Label>
            <div role="radiogroup" aria-labelledby="players-label" className="flex flex-wrap gap-2">
              {playerChoices.map((n) => {
                const active = headCount === n;
                const allowed = n <= selectedCap;
                return (
                  <button
                    key={n}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    disabled={!allowed}
                    title={allowed ? undefined : `This rate allows up to ${selectedCap}`}
                    onClick={() => setPlayers(n)}
                    className={cn(
                      "h-10 min-w-[3rem] rounded-lg border px-3 text-sm font-semibold tabular-nums transition-colors",
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-foreground hover:border-foreground/40",
                      !allowed && "cursor-not-allowed opacity-40 hover:border-border",
                    )}
                  >
                    {n}P
                  </button>
                );
              })}
            </div>
            {headCount > 1 && (
              <p className="text-xs text-muted-foreground">
                {headCount} players, priced for {headCount} below. You can add or remove people
                later.
              </p>
            )}
          </div>
        )}

        {isService && applicableRates.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border px-3 py-3 text-sm text-muted-foreground">
            This station is billed by service. Start the session, then add services from Session
            Details.
          </div>
        ) : isRig ? (
          <div className="space-y-2">
            <Label>Select Slot</Label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {RIG_SLOTS.map((slot) => {
                const active = rigSlot === slot.key;
                const slotPrice = resolveUnitPrice(`Rig ${slot.label}`, undefined, rateCards);
                return (
                  <button
                    key={slot.key}
                    type="button"
                    onClick={() => {
                      setRigSlot(slot.key);
                      if (errors.slot) setErrors((p) => ({ ...p, slot: undefined }));
                    }}
                    className={cn(
                      "flex flex-col items-center justify-center rounded-lg border px-2 py-3 text-xs font-medium transition-colors",
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-foreground hover:border-foreground/40",
                    )}
                  >
                    <span>{slot.label}</span>
                    <span
                      className={cn(
                        "mt-0.5 text-[11px]",
                        active ? "text-primary-foreground/80" : "text-muted-foreground",
                      )}
                    >
                      {slotPrice != null ? formatMoney(slotPrice, cur) : "Rate not set"}
                    </span>
                  </button>
                );
              })}
            </div>
            {errors.slot && <p className="text-xs text-destructive">{errors.slot}</p>}
          </div>
        ) : (
          <div className="space-y-2">
            <Label>Billing type</Label>
            {applicableRates.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border px-3 py-3 text-sm text-muted-foreground">
                No rates configured for this station type yet — add one in Settings → Rate Cards.
              </p>
            ) : (
              <RadioGroup
                value={billingLabel ?? ""}
                onValueChange={(v) => {
                  setBillingLabel(v);
                  if (errors.billing) setErrors((p) => ({ ...p, billing: undefined }));
                }}
                className="gap-2"
              >
                {isService && (
                  <label
                    htmlFor="bill-services"
                    className="flex cursor-pointer items-center gap-3 rounded-lg border border-border px-3 py-2.5 text-sm hover:border-foreground/30"
                  >
                    <RadioGroupItem id="bill-services" value={SERVICES_CHOICE} />
                    <span>Services</span>
                    <span className="ml-auto text-xs text-muted-foreground">
                      Add them in Session Details
                    </span>
                  </label>
                )}
                {applicableRates.map((rc) => {
                  const isHappy = isCardHappyHourActive(rc);
                  return (
                    <label
                      key={rc.id}
                      htmlFor={`bill-${rc.id}`}
                      className="flex cursor-pointer items-center gap-3 rounded-lg border border-border px-3 py-2.5 text-sm hover:border-foreground/30"
                    >
                      <RadioGroupItem id={`bill-${rc.id}`} value={rc.label} />
                      <span>{rc.label}</span>
                      <span className="ml-auto text-xs font-medium tabular-nums text-muted-foreground">
                        {priceLabelFor(rc.label, headCount)}
                      </span>
                      {isHappy && (
                        <Badge className="rounded-full border-transparent bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-900 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-300">
                          Active
                        </Badge>
                      )}
                    </label>
                  );
                })}
              </RadioGroup>
            )}
            {errors.billing && <p className="text-xs text-destructive">{errors.billing}</p>}
          </div>
        )}

        {hasTv && <BookedTimePicker value={bookedMinutes} onChange={setBookedMinutes} />}
      </div>

      <DialogFooter>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button onClick={submit} disabled={starting}>
          {starting ? "Starting…" : "Start Session"}
        </Button>
      </DialogFooter>
    </>
  );
}
