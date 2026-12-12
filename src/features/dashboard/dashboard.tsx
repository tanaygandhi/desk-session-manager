import { type VenueHappyHours, venueHappyHoursFromTenant } from "@/features/pricing/venue-pricing";
import { setHappyHoursOffToday } from "@/features/pricing/api";
import { BookingBell } from "@/features/booking-notifications/booking-bell";
import { ConcurrentLogins } from "@/features/logins/concurrent-logins";
import { loginEnd, loginKeyFor } from "@/features/logins/api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Moon,
  Sun,
  LogOut,
  History,
  Menu,
  Receipt,
  RefreshCw,
  AlertCircle,
  Lightbulb,
} from "lucide-react";
import { toast } from "sonner";
import {
  DEFAULT_RATE_CARDS,
  DEFAULT_STAFF,
  DEFAULT_CAFE_PROFILE,
  type RateCard,
  type StaffMember,
  type CafeProfile,
  type SettingsStation,
} from "@/features/settings/settings-tabs";
import { resolveCardPrice, rateCardFor, maxPlayersForCard } from "@/lib/billing";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { istDayOfWeek } from "@/lib/time";
import { motion, AnimatePresence } from "framer-motion";
import {
  ShiftSidebar,
  newShift,
  type ShiftState,
  type Booking,
} from "@/features/shifts/shift-sidebar";
import { TransferStationModal } from "@/features/stations/transfer-station-modal";
import { supabase } from "@/lib/supabase";
import {
  useAuth,
  displayNameOf,
  avatarUrlOf,
  initialsOf as authInitialsOf,
} from "@/features/auth/auth-provider";
import { shouldShowWelcome } from "@/features/welcome/welcome-toast";
import { identifyPushUser } from "@/features/push/onesignal";
import { WelcomeDialog } from "@/features/welcome/welcome-dialog";
import { shouldShowComfortCheckIn } from "@/features/checkin/comfort-checkin";
import { ComfortCheckInModal } from "@/features/checkin/ComfortCheckInModal";
import { MonthlySheetPrompt } from "@/features/sheet-export/monthly-sheet-prompt";
import { startVersionCheck } from "@/features/version-check/version-check";
import { EmptyStationsState } from "@/features/onboarding/station-setup";
import { cancelSessionNoCharge, type VoidDetails } from "@/features/stations/cancel-session";
import { UNDO_SECONDS } from "@/features/stations/void-rules";
import type { PinOutcome } from "@/features/sessions/void-confirm";
import { transferSession } from "@/features/stations/transfer";
import {
  fetchStationsWithSessions,
  voidSession,
  restoreVoidedSession,
  fetchDeviceTypes,
  setStationStatus,
  transferStationRpc,
  subscribeStations,
} from "@/features/stations/api";
import { fetchInvoiceDetail, generateInvoiceForSession } from "@/features/invoices/api";
import { findOrCreateCustomer, listCustomers, mergeCustomers } from "@/features/customers/api";
import { applyMerge } from "@/features/customers/duplicates";
import {
  listMembershipPlans,
  assignMembership,
  awardPoints,
  redeemPoints as redeemPointsApi,
  createMembershipPlan,
  updateMembershipPlan,
  deleteMembershipPlan,
} from "@/features/membership/api";
import * as settingsApi from "@/features/settings/api";
import { fetchActiveRateCards, mapRateCardRow } from "@/features/settings/api";
import {
  addStartingPlayers,
  fetchSessionHistory,
  startSession,
  stopSession,
  getTodayRevenue,
} from "@/features/sessions/api";
import { sessionBillingMode } from "@/features/sessions/billing-choice";
import { useSessionGuests } from "@/features/sessions/use-session-guests";
import { extraPlayerNames } from "@/features/sessions/players-choice";
import { type Player } from "@/features/sessions/guests";
import {
  billMismatch,
  hasMismatch,
  moveSessionId,
  pausedSecondsAfterResume,
  sessionActionError,
  sessionIdFor,
  settledAmount,
  toPaymentMethod,
} from "@/features/sessions/session-flow";
import { track } from "@/lib/posthog";
import { MotionWrapper } from "@/features/dashboard/motion";
import {
  DEFAULT_MODULES,
  MODULE_DEFS,
  type ModuleKey,
  type ModuleState,
  type NavItem,
  type NavKey,
  PLACEHOLDER_TITLES,
} from "@/features/dashboard/nav-config";
import {
  readScreen,
  sameScreen,
  screenSearch,
  type SettingsTab,
  type StationsTab,
} from "@/features/dashboard/screen-url";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { BranchPill, BranchStrip } from "@/features/branches/branch-pill";
import { PlanMenu } from "@/features/plans/plan-ui";
import { NAV_FEATURE, planAllows } from "@/features/plans/plans";
import { usePlan } from "@/features/plans/use-plan";
import { LongSessionsBanner } from "@/features/sessions/long-sessions-banner";
import { SuggestionsDialog } from "@/features/suggestions/suggestions-dialog";
import { openSuggestions, useSuggestionsOpen } from "@/features/suggestions/store";
import { MobileBottomNav, SidebarNav } from "@/features/dashboard/nav";
import { PlaceholderView } from "@/features/dashboard/placeholder-view";
import { AddItemsModal } from "@/features/fnb/add-items-modal";
import { tabFromOrders } from "@/features/fnb/tab";
import { InvoiceReceipt } from "@/features/invoices/invoice-receipt";
import { type InvoiceRecord, buildLocalInvoice, normalizeInvoice } from "@/features/invoices/model";
import {
  type CustomerRecord,
  DEFAULT_LOYALTY,
  type LoyaltySettings,
  type MembershipPlan,
  planForCustomer,
} from "@/features/membership/model";
import { PlayersModal } from "@/features/sessions/players-modal";
import { SessionDetails } from "@/features/sessions/session-details";
import { StartSessionForm } from "@/features/sessions/start-session-form";
import { TvTimeStrip } from "@/features/tv/tv-time-strip";
import { useStationTvs } from "@/features/tv/use-station-tvs";
import { fetchActiveShift } from "@/features/shifts/api";
import { type CheckedIn, onCheckin } from "@/features/bookings/checkin-flow";
import { linkBookingSession } from "@/features/bookings/api";
import {
  BASE_FILTERS,
  type DeviceType,
  type FnbItem,
  type SessionLogEntry,
  type Station,
  type Status,
  effectiveStart,
  fnbTotal,
  usedStock,
} from "@/features/stations/model";
import { StationBoard } from "@/features/stations/station-board";
import { lazyScreen } from "@/lib/lazy-screen";
import { formatMoney, setCurrencySymbol, useCurrency } from "@/lib/currency";

// Side screens load when first opened (audit structure #2); the station grid,
// session details and checkout stay in this file's bundle.
const AnalyticsView = lazyScreen(
  () => import("@/features/analytics/analytics-view"),
  "AnalyticsView",
);
const CustomerLookupView = lazyScreen(
  () => import("@/features/customers/customer-lookup-view"),
  "CustomerLookupView",
);
const FnbQuickSalePanel = lazyScreen(
  () => import("@/features/fnb/quick-sale-panel"),
  "FnbQuickSalePanel",
);
const InvoicesView = lazyScreen(() => import("@/features/invoices/invoices-view"), "InvoicesView");
const RewardsView = lazyScreen(() => import("@/features/membership/rewards-view"), "RewardsView");
const SessionHistoryView = lazyScreen(
  () => import("@/features/sessions/session-history-view"),
  "SessionHistoryView",
);
const SettingsPage = lazyScreen(() => import("@/features/settings/settings-page"), "SettingsPage");
const StaffView = lazyScreen(() => import("@/features/staff/staff-view"), "StaffView");
const BookingsView = lazyScreen(() => import("@/features/bookings/bookings-view"), "BookingsView");

/** The comfort check-in is considered once per page load, not per dashboard mount. */
let comfortCheckInCheckedThisLoad = false;

export function Dashboard({
  dark,
  onToggleDark,
  onLogout,
}: {
  dark: boolean;
  onToggleDark: () => void;
  onLogout: () => void;
}) {
  const cur = useCurrency();
  const { user: authUser, profile: authProfile } = useAuth();
  const [stations, setStations] = useState<Station[]>([]);
  const [stationsError, setStationsError] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>("All");
  const [booted, setBooted] = useState(false);
  const [selected, setSelected] = useState<Station | null>(null);
  // A booking just checked in: Start Session opens for its station, filled in.
  const [checkinStart, setCheckinStart] = useState<CheckedIn | null>(null);
  const [detailsInitialView, setDetailsInitialView] = useState<"details" | "bill">("details");
  // The open screen comes from the address bar (screen-url.ts): refresh keeps
  // it, Back returns to the previous screen.
  const search = useSearch({ from: "/" });
  const navigate = useNavigate();
  // TVs linked to stations (BYOB TV): booked time on Start Session and live cards.
  const { tvs: stationTvs } = useStationTvs();
  const screen = readScreen(search);
  const stationsSubTab = screen.stationsTab;
  const goTo = useCallback(
    (
      nav: NavKey,
      opts: { stationsTab?: StationsTab; settingsTab?: SettingsTab; replace?: boolean } = {},
    ) => {
      const next = screenSearch(nav, opts);
      if (sameScreen(next, search)) return;
      void navigate({ to: "/", search: next, replace: opts.replace });
    },
    [navigate, search],
  );
  const setActiveNav = (nav: NavKey) => goTo(nav);
  const setStationsSubTab = (tab: StationsTab) =>
    goTo("stations", { stationsTab: tab, replace: true });
  const [sessionLog, setSessionLog] = useState<SessionLogEntry[]>([]);

  // Link this device to the signed-in user/tenant for push targeting.
  useEffect(() => {
    if (authUser?.id)
      identifyPushUser(authUser.id, authProfile?.tenant_id ?? null, authProfile?.role ?? null);
  }, [authUser?.id, authProfile?.tenant_id, authProfile?.role]);

  // First-login welcome dialog (once per user).
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const welcomeFired = useRef(false);
  useEffect(() => {
    if (welcomeFired.current) return;
    const uid = authUser?.id ?? null;
    if (!uid) return;
    if (!shouldShowWelcome({ userId: uid, profileCreatedAt: authProfile?.created_at ?? null }))
      return;
    welcomeFired.current = true;
    setWelcomeOpen(true);
  }, [authUser?.id, authProfile?.created_at]);

  // Detect a newer deploy on this long-lived tab and prompt a refresh -- see
  // src/features/version-check for why this matters for a counter/kiosk tab.
  useEffect(() => startVersionCheck(), []);

  // A booking checked in on the Bookings screen or sidebar: open Start Session
  // for its station with the customer filled in (QA round 3, item 6).
  const stationsNow = useRef(stations);
  stationsNow.current = stations;
  useEffect(
    () =>
      onCheckin((c) => {
        const st = c.stationId ? stationsNow.current.find((s) => s.id === c.stationId) : undefined;
        if (st?.status === "Available") {
          setCheckinStart(c);
          setSelected(st);
        } else {
          toast.info(
            st
              ? `${st.name} is in use. Start ${c.name}'s session there when it's free.`
              : `Start ${c.name}'s session on a free station.`,
          );
        }
      }),
    [],
  );

  // "Welcome back" comfort check-in for returning users (skipped for brand-new
  // accounts — the onboarding wizard + welcome toasts already cover those).
  // Once per page load: switching branch re-mounts the dashboard.
  const [comfortCheckInOpen, setComfortCheckInOpen] = useState(false);
  useEffect(() => {
    if (comfortCheckInCheckedThisLoad) return;
    const uid = authUser?.id ?? null;
    if (!uid) return;
    comfortCheckInCheckedThisLoad = true;
    if (
      shouldShowComfortCheckIn({ userId: uid, profileCreatedAt: authProfile?.created_at ?? null })
    ) {
      setComfortCheckInOpen(true);
    }
  }, [authUser?.id, authProfile?.created_at]);
  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  // Opening the suggestions box from the phone menu closes the menu behind it.
  const suggestionsOpen = useSuggestionsOpen();
  useEffect(() => {
    if (suggestionsOpen) setMobileNavOpen(false);
  }, [suggestionsOpen]);
  const [modules, setModules] = useState<ModuleState[]>(DEFAULT_MODULES);
  // Until the venue's modules load, trust the URL (so /?view=fnb doesn't flash
  // Stations); after that a switched-off module's screen falls back to Stations.
  const [modulesLoaded, setModulesLoaded] = useState(false);
  // The venue's plan (Free / Delta / Sigma): a module it doesn't include is
  // hidden like a switched-off one. Unknown plan = nothing hidden.
  const plan = usePlan(!!authUser);
  const navAllowed = (key: NavKey) =>
    (!(key in NAV_FEATURE) || planAllows(plan, NAV_FEATURE[key])) &&
    (!modulesLoaded || !(key in MODULE_DEFS) || modules.some((m) => m.key === key && m.enabled));
  const activeNav: NavKey = navAllowed(screen.nav) ? screen.nav : "stations";
  useEffect(() => {
    if (activeNav !== screen.nav) goTo("stations", { replace: true });
  }, [activeNav, screen.nav, goTo]);
  const [rateCards, setRateCards] = useState<RateCard[]>(DEFAULT_RATE_CARDS);
  const [staff, setStaff] = useState<StaffMember[]>(DEFAULT_STAFF);
  const [cafeProfile, setCafeProfile] = useState<CafeProfile>(DEFAULT_CAFE_PROFILE);
  const sessionIds = useRef<Record<string, string>>({});
  const guests = useSessionGuests({
    sessionIdFor: (stationId) => sessionIdFor(sessionIds.current, stationId),
    // Everyone on the session, primary included, that this station's rate allows.
    capFor: (stationId) => {
      const st = stations.find((x) => x.id === stationId);
      return maxPlayersForCard(rateCardFor(st?.billing, rateCards, st?.type));
    },
  });
  const { sessionPlayers } = guests;
  const [addItemsFor, setAddItemsFor] = useState<string | null>(null);
  const [playersFor, setPlayersFor] = useState<string | null>(null);
  const [activeInvoice, setActiveInvoice] = useState<InvoiceRecord | null>(null);
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [invoiceFetch, setInvoiceFetch] = useState<{
    loading: boolean;
    error: string | null;
    empty: boolean;
    retry: (() => void) | null;
  }>({ loading: false, error: null, empty: false, retry: null });

  const showInvoice = (invoice: InvoiceRecord) => {
    setActiveInvoice(invoice);
    setInvoiceFetch({ loading: false, error: null, empty: false, retry: null });
    setInvoiceOpen(true);
  };

  /** Opens the receipt dialog around an async lookup, with retry on failure. */
  const openInvoiceAsync = (loader: () => Promise<InvoiceRecord | null>) => {
    const run = () => {
      setActiveInvoice(null);
      setInvoiceOpen(true);
      setInvoiceFetch({ loading: true, error: null, empty: false, retry: null });
      void (async () => {
        try {
          const invoice = await loader();
          if (!invoice) {
            setInvoiceFetch({ loading: false, error: null, empty: true, retry: run });
            return;
          }
          setActiveInvoice(invoice);
          setInvoiceFetch({ loading: false, error: null, empty: false, retry: null });
        } catch (err) {
          console.error("[Supabase] Invoice lookup failed:", err);
          setInvoiceFetch({
            loading: false,
            error: (err as Error)?.message || "Could not load the receipt",
            empty: false,
            retry: run,
          });
        }
      })();
    };
    run();
  };
  const [shiftOpen, setShiftOpen] = useState(false);
  const [shift, setShift] = useState<ShiftState | null>(null);
  // The open shift from the server: a reload used to forget it, so the button
  // said "Start shift" while a shift had been open for 20 hours (QA R7).
  useEffect(() => {
    let live = true;
    fetchActiveShift()
      .then((row) => {
        if (!live || !row) return;
        setShift(
          (prev) =>
            prev ?? {
              ...newShift(row.staff_name || "Staff"),
              startedAt: new Date(row.started_at).getTime(),
            },
        );
      })
      .catch((err) => console.warn("[Supabase] Active shift lookup failed:", err));
    return () => {
      live = false;
    };
  }, []);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [transferOpen, setTransferOpen] = useState(false);

  // Load stations (+ active sessions) from Supabase; fall back to mock data on any failure.
  const [deviceTypeNames, setDeviceTypeNames] = useState<string[] | null>(null);

  // Only the newest refetch may write: an older, slower response used to land
  // last and put back a station state (or session id) that had since changed.
  const fetchSeq = useRef(0);
  const refetchStations = useCallback(async () => {
    const seq = ++fetchSeq.current;
    try {
      const { stations: dbStations, sessions } = await fetchStationsWithSessions();
      if (seq !== fetchSeq.current) return;
      const byStation = new Map(sessions.map((s) => [String(s.station_id), s]));
      // Rebuilt from the server every time (audit M6): a session another device
      // closed must not stay mapped here, or pause/bill hit a finished session.
      const nextIds: Record<string, string> = {};
      for (const [stationId, sess] of byStation) nextIds[stationId] = String(sess.id);
      sessionIds.current = nextIds;
      const mapped: Station[] = dbStations.map((s, i) => {
        const rawType: string = s.device_type?.name ?? "PC";
        const type: DeviceType = /ps5|console|playstation/i.test(rawType)
          ? "PS5"
          : /rig|racing|sim/i.test(rawType)
            ? "Racing Rig"
            : "PC";
        const id = String(s.id ?? i);
        const active = byStation.get(id);
        const occupied = Boolean(active) || String(s.status).toLowerCase() === "occupied";
        // An open (unresumed) pause record, if any -- restores the "paused since"
        // timestamp so the timer stays frozen across a reload instead of quietly
        // resuming as if the pause had never happened.
        const openPause = active?.session_pauses?.find((p) => !p.resumed_at);
        return {
          id,
          name: String(s.name ?? `Station ${i + 1}`),
          type,
          deviceTypeName: s.device_type?.name ? String(s.device_type.name) : undefined,
          billingMode: (active?.billing_mode ?? s.billing_mode ?? "time") as
            "time" | "service" | "custom",
          servicesOn: s.billing_mode === "service",
          status: occupied ? "Occupied" : "Available",
          customer: active?.customer_name ?? undefined,
          startedAt: active?.started_at ? new Date(active.started_at).getTime() : undefined,
          billing: active?.rate_label ?? undefined,
          ratePrice:
            active?.rate_price != null && Number.isFinite(Number(active.rate_price))
              ? Number(active.rate_price)
              : undefined,
          rateCardId: active?.rate_card_id ?? undefined,
          happyHour: active?.happy_hour === true,
          totalPausedSeconds: Number(active?.total_paused_seconds ?? 0),
          bookedMinutes: active?.booked_minutes ?? null,
          isPaused: active?.status === "paused",
          pausedAt: openPause ? new Date(openPause.paused_at) : null,
          // The tab's food and drink (QA C3): without it the card's running
          // total dropped F&B after every reload -- a transfer, a refresh,
          // another device -- while the bill still charged it.
          fnb: active?.session_orders?.length ? tabFromOrders(active.session_orders) : undefined,
        };
      });
      setStations(mapped);
      guests.hydrate(byStation);
      setStationsError(null);
    } catch (err: any) {
      if (seq !== fetchSeq.current) return;
      console.warn("[Supabase] Station fetch failed:", err?.message);
      setStations([]);
      setStationsError("Could not load stations. Please check your connection and refresh.");
    } finally {
      // "Loaded" means the first answer arrived (audit M8) -- not a fixed 300 ms,
      // which showed "No stations yet" on slow connections.
      if (seq === fetchSeq.current) setBooted(true);
    }
  }, []);

  useEffect(() => {
    void refetchStations();
    fetchDeviceTypes()
      .then((types) => {
        const names = types.map((t) => String(t.name)).filter(Boolean);
        if (names.length > 0) setDeviceTypeNames(names);
      })
      .catch((err) =>
        console.warn("[Supabase] Device type fetch failed, using defaults:", err?.message),
      );
    return subscribeStations(() => {
      void refetchStations();
    });
  }, [refetchStations]);

  const filters = useMemo<string[]>(
    () =>
      deviceTypeNames && deviceTypeNames.length > 0
        ? ["All", ...deviceTypeNames, "Available", "Occupied"]
        : [...BASE_FILTERS],
    [deviceTypeNames],
  );

  /* ---- Customers, membership & loyalty ---- */
  const [loyalty, setLoyalty] = useState<LoyaltySettings>(DEFAULT_LOYALTY);
  // Updated Pricing System: happy hours today and the "holiday today" switch.
  const [venueHappyHours, setVenueHappyHours] = useState<VenueHappyHours | null>(null);

  // The venue's prices and tax/grace settings. Until they load, the screen has
  // only built-in defaults (no rate cards, 18% GST, 3-min grace); if loading
  // fails, staff are told and can retry, rather than billing on defaults
  // without knowing (audit M10).
  const [venueLoadError, setVenueLoadError] = useState<string | null>(null);
  const [venueRetrying, setVenueRetrying] = useState(false);
  const loadVenueSettings = useCallback(async () => {
    const failed: string[] = [];
    await Promise.all([
      fetchActiveRateCards()
        .then((cards) => {
          if (!cards || cards.length === 0) return;
          setRateCards((cards as any[]).map((c) => mapRateCardRow(c)));
        })
        .catch((err) => {
          console.warn("[Supabase] Rate card fetch failed:", err?.message);
          failed.push("prices");
        }),
      settingsApi
        .fetchTenant()
        .then((t) => {
          if (!t) return;
          // The bill reads tax/grace/currency from cafeProfile. It used to keep the
          // built-in default (tax ON, 18%) until Settings was opened, so a venue with
          // GST switched off still saw 18% on every bill after a page load.
          setCurrencySymbol(t.currency);
          setCafeProfile((prev) => settingsApi.tenantToProfile(t, prev));
          setVenueHappyHours(venueHappyHoursFromTenant(t));
          setLoyalty({
            enabled: t.loyalty_enabled ?? DEFAULT_LOYALTY.enabled,
            pointsPerRupee: Number(t.points_per_rupee ?? DEFAULT_LOYALTY.pointsPerRupee),
            pointValue: Number(t.points_redemption_value ?? DEFAULT_LOYALTY.pointValue),
            minRedeem: Number(t.min_redeem_points ?? DEFAULT_LOYALTY.minRedeem),
          });
        })
        .catch((err) => {
          console.warn("[Supabase] Venue settings fetch failed:", err?.message);
          failed.push("tax settings");
        }),
    ]);
    setVenueLoadError(failed.length > 0 ? failed.join(" and ") : null);
  }, []);

  useEffect(() => {
    void loadVenueSettings();
  }, [loadVenueSettings]);

  // Every amount on screen follows the venue's currency (Settings can change it).
  useEffect(() => {
    setCurrencySymbol(cafeProfile.currency);
  }, [cafeProfile.currency]);
  useEffect(() => () => setCurrencySymbol(null), []);

  // Today's revenue (toolbar badge) from real completed sessions; refreshes periodically.
  const [todayRevenue, setTodayRevenue] = useState<number | null>(null);
  useEffect(() => {
    let cancelled = false;
    const load = () => {
      getTodayRevenue()
        .then((total) => {
          if (!cancelled) setTodayRevenue(total);
        })
        .catch((err) => {
          console.warn("[Supabase] Today revenue fetch failed:", err?.message);
        });
    };
    load();
    const interval = setInterval(load, 60_000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [sessionCustomers, setSessionCustomers] = useState<Record<string, CustomerRecord>>({});

  useEffect(() => {
    listCustomers()
      .then((rows: any) => {
        // Success → always set real rows (even if empty), so brand-new
        // tenants don't keep seeing mock sample customers.
        if (Array.isArray(rows)) setCustomers(rows as CustomerRecord[]);
      })
      .catch((err) =>
        console.warn("[Supabase] Customer fetch failed, fetch failed:", err?.message),
      );
    listMembershipPlans()
      .then((rows: any) => {
        if (Array.isArray(rows)) setPlans(rows as MembershipPlan[]);
      })
      .catch((err) => console.warn("[Supabase] Plan fetch failed, using mock data:", err?.message));
    fetchSessionHistory()
      .then((rows) => {
        if (!Array.isArray(rows)) return;
        setSessionLog(
          rows.map((r) => ({
            id: r.id,
            sessionId: r.session_id,
            stationName: r.station_name,
            deviceType: r.device_type_name ?? "—",
            customer: r.customer_name,
            phone: r.customer_phone ?? undefined,
            billing: r.rate_label ?? r.billing_mode,
            startedAt: new Date(r.started_at).getTime(),
            endedAt: new Date(r.ended_at).getTime(),
            durationMinutes: Math.round(Number(r.duration_minutes) || 0),
            sessionCharge: Math.max(
              0,
              Number(r.subtotal) - Number(r.fnb_total) - Number(r.services_total),
            ),
            fnbCharge: Number(r.fnb_total) + Number(r.services_total),
            total: Number(r.total_charged),
            paymentMethod: r.payment_method,
          })),
        );
      })
      .catch((err) =>
        console.warn("[Supabase] Session history fetch failed, using mock data:", err?.message),
      );
  }, []);

  /** Server first (audit M4): the screen changes only once the membership is saved. */
  /** Owners/managers: merge a duplicate into the customer kept. True once the server has done it. */
  const handleMergeCustomers = async (keepId: string, mergeId: string): Promise<boolean> => {
    try {
      const res = await mergeCustomers(keepId, mergeId);
      setCustomers((prev) => applyMerge(prev, keepId, mergeId));
      track("customers_merged", { moved_sessions: res?.moved_sessions ?? 0 });
      toast.success("Customers merged", {
        description: `${res?.moved_sessions ?? 0} visit${res?.moved_sessions === 1 ? "" : "s"} moved.`,
      });
      return true;
    } catch (err) {
      console.warn("[Supabase] merge_customers failed:", (err as Error)?.message);
      toast.error("Couldn't merge these customers", {
        description: (err as Error)?.message || "Nothing was changed. Try again.",
      });
      return false;
    }
  };

  const handleAssignPlan = async (customerId: string, planId: string | null): Promise<boolean> => {
    if (!planId) {
      // There is no server call to end a membership yet; the old "None" only
      // changed the screen.
      toast.error("Removing a membership isn't available yet", {
        description: "The plan stays active until it expires.",
      });
      return false;
    }
    const plan = plans.find((p) => p.id === planId) ?? null;
    try {
      const result = await assignMembership(customerId, planId);
      setCustomers((prev) =>
        prev.map((c) =>
          c.id === customerId
            ? { ...c, active_membership_id: planId, plan_name: plan?.name ?? null }
            : c,
        ),
      );
      const inv = result?.invoice;
      track("membership_assigned", { plan_name: plan?.name, invoice_number: inv?.invoice_number });
      toast.success(`${plan?.name ?? "Plan"} assigned`, {
        description: inv?.invoice_number ? `Invoice ${inv.invoice_number} generated` : undefined,
      });
      return true;
    } catch (err) {
      console.warn("[Supabase] Membership assign failed:", (err as Error)?.message);
      toast.error("Couldn't assign the membership", {
        description: (err as Error)?.message || "Nothing was changed. Please try again.",
      });
      return false;
    }
  };

  const navItems = useMemo<NavItem[]>(() => {
    // "sessions" is no longer its own nav entry -- it's the History sub-tab
    // inside Stations (see stationsSubTab below), so it's excluded here even
    // though it stays a real, toggleable ModuleKey for persisted configs.
    return modules
      .filter((m) => m.enabled && m.key !== "sessions" && planAllows(plan, NAV_FEATURE[m.key]))
      .map((m) => {
        const def = MODULE_DEFS[m.key];
        return { key: def.key, label: def.label, icon: def.icon };
      });
  }, [modules, plan]);

  const moduleConfigId = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const cfg = await settingsApi.fetchModuleConfig();
        if (cancelled) return;
        if (cfg) {
          moduleConfigId.current = cfg.id;
          if (Array.isArray(cfg.modules) && cfg.modules.length > 0) {
            setModules(cfg.modules as ModuleState[]);
          }
        }
        setModulesLoaded(true);
      } catch (err) {
        console.warn("[Supabase] Module config fetch failed:", (err as Error)?.message);
        // Unknown which modules are on: keep showing whatever the URL asks for.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const persistModules = (next: ModuleState[]) => {
    const id = moduleConfigId.current;
    if (!id) return;
    settingsApi.saveModuleConfig(id, next).catch((err) => {
      console.warn("[Supabase] Module config save failed:", (err as Error)?.message);
    });
  };

  const toggleModule = (key: ModuleKey, enabled: boolean) => {
    setModules((prev) => {
      const next = prev.map((m) => (m.key === key ? { ...m, enabled } : m));
      persistModules(next);
      return next;
    });
    if (!enabled && activeNav === key) goTo("stations", { replace: true });
  };

  const reorderModules = (fromKey: ModuleKey, toKey: ModuleKey) => {
    setModules((prev) => {
      if (fromKey === toKey) return prev;
      if (MODULE_DEFS[fromKey].locked || MODULE_DEFS[toKey].locked) return prev;
      const next = [...prev];
      const fromIdx = next.findIndex((m) => m.key === fromKey);
      const toIdx = next.findIndex((m) => m.key === toKey);
      if (fromIdx < 0 || toIdx < 0) return prev;
      const [item] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, item);
      persistModules(next);
      return next;
    });
  };

  const resetModules = () => {
    setModules(DEFAULT_MODULES);
    persistModules(DEFAULT_MODULES);
  };

  /**
   * Server first (audit H2): the station shows occupied only once the session
   * row exists. A failed start used to leave a running timer on screen for a
   * session that didn't exist -- unbillable, and free on every other device.
   * Resolves true when started (the form closes), false to keep the form open.
   */
  const handleStart = async (
    stationId: string,
    customer: string,
    phone: string,
    billingLabel: string,
    stationName: string,
    found?: CustomerRecord | null,
    players = 1,
    bookedMinutes: number | null = null,
  ): Promise<boolean> => {
    const stationRow = stations.find((s) => s.id === stationId);
    // A service station can run on a rate card too (billing-choice.ts).
    const stationBillingMode = sessionBillingMode(
      stationRow?.servicesOn ? "service" : (stationRow?.billingMode ?? "time"),
      billingLabel,
    );
    const isServiceMode = stationBillingMode === "service";
    const startRateCard = rateCardFor(billingLabel, rateCards, stationRow?.type);
    // A session always starts with exactly one player, so day-of-week
    // pricing is resolved at today's day and player count 1 -- the actual
    // charge-of-record is still recomputed fresh at checkout regardless.
    const startRatePriceRaw = startRateCard
      ? resolveCardPrice(startRateCard, istDayOfWeek(new Date()), 1)
      : undefined;
    const startRatePrice =
      !isServiceMode &&
      typeof startRatePriceRaw === "number" &&
      Number.isFinite(startRatePriceRaw) &&
      startRatePriceRaw > 0
        ? startRatePriceRaw
        : undefined;

    // Every session should link to a real customers row (members, loyalty). A
    // failure here doesn't block play: the session still records the name.
    // One phone, one customer: a phone the venue already has links to that
    // customer instead of creating a second one.
    let linked: CustomerRecord | null = found ?? null;
    if (!found?.id) {
      try {
        const { created, customer: row } = await findOrCreateCustomer(customer, phone || undefined);
        if (row?.id) {
          const existing = customers.find((c) => c.id === row.id);
          linked = existing ?? {
            ...(row as unknown as CustomerRecord),
            id: String(row.id),
            customer_name_enc: String(row.customer_name_enc ?? customer),
            customer_phone_enc: (row.customer_phone_enc as string | null) ?? (phone || null),
            last_visit: created ? "Just now" : ((row.last_visit as string | null) ?? null),
            plan_name: null,
          };
          if (created) setCustomers((prev) => [linked as CustomerRecord, ...prev]);
        }
      } catch (err) {
        console.warn("[Supabase] Customer create failed:", (err as Error)?.message);
      }
    }

    let row: any;
    try {
      row = await startSession({
        station_id: stationId,
        billing_mode: stationBillingMode,
        rate_card_id: isServiceMode ? undefined : startRateCard?.id,
        rate_label: isServiceMode ? undefined : billingLabel,
        rate_price: startRatePrice,
        customer_name: customer,
        customer_id: linked?.id,
        booked_minutes: bookedMinutes,
      });
      if (!row?.id) throw new Error("The server didn't return the new session.");
    } catch (err) {
      console.warn("[Supabase] Session start failed:", (err as Error)?.message);
      toast.error(`Couldn't start the session on ${stationName}`, {
        description: sessionActionError(err),
      });
      void refetchStations();
      return false;
    }

    sessionIds.current[stationId] = String(row.id);
    if (checkinStart?.stationId === stationId) {
      linkBookingSession(checkinStart.bookingId, String(row.id)).catch((err) =>
        console.warn("[Bookings] link to session failed:", (err as Error)?.message),
      );
      setCheckinStart(null);
    }
    if (linked) setSessionCustomers((prev) => ({ ...prev, [stationId]: linked as CustomerRecord }));
    const stored = Number(row.rate_price);
    setStations((prev) =>
      prev.map((s) =>
        s.id === stationId
          ? {
              ...s,
              status: "Occupied",
              customer,
              phone: phone || undefined,
              // The server's clock, so every device shows the same elapsed time.
              startedAt: row.started_at ? new Date(row.started_at).getTime() : Date.now(),
              billing: billingLabel,
              billingMode: stationBillingMode,
              ratePrice:
                row.rate_price != null && Number.isFinite(stored) ? stored : startRatePrice,
              rateCardId: row.rate_card_id ?? undefined,
              // The database decides happy hours when the session starts.
              happyHour: row.happy_hour === true,
              isPaused: false,
              pausedAt: null,
              totalPausedSeconds: 0,
              bookedMinutes: row.booked_minutes ?? bookedMinutes,
              fnb: undefined,
            }
          : s,
      ),
    );
    setStationStatus(stationId, "occupied").catch((err) =>
      console.warn("[Supabase] Station status update failed:", (err as Error)?.message),
    );
    setSelected(null);

    // Players chosen on the form: added on the server first (that's what the
    // bill counts), then shown with their ids so they can be renamed/removed.
    let headCount = 1;
    const extra = extraPlayerNames(players);
    if (extra.length > 0) {
      const { added, failed } = await addStartingPlayers(String(row.id), extra);
      guests.seedGuests(
        stationId,
        added.map((p) => ({ id: p.id, name: p.name, isPrimary: false })),
      );
      headCount = 1 + added.length;
      if (failed > 0) {
        toast.error(`Only ${headCount} of ${players} players were added`, {
          description: "Add the rest with the guests button on the station card.",
        });
      }
    }

    const memberPlan = planForCustomer(linked, plans);
    track("session_started", {
      station_id: stationId,
      station_name: stationName,
      device_type: stationRow?.type,
      billing_type: billingLabel,
      customer_name: customer,
      member_plan: memberPlan?.name ?? null,
      player_count: headCount,
    });
    toast.success("Session started", {
      description: `${stationName} · ${customer} · ${billingLabel}${
        headCount > 1 ? ` · ${headCount} players` : ""
      }${memberPlan ? ` · ${memberPlan.name} member` : ""}`,
    });
    return true;
  };

  const clearStation = (stationId: string) => {
    setStations((prev) =>
      prev.map((s) =>
        s.id === stationId
          ? {
              ...s,
              status: "Available",
              customer: undefined,
              phone: undefined,
              startedAt: undefined,
              billing: undefined,
              fnb: undefined,
              isPaused: false,
              pausedAt: null,
              totalPausedSeconds: 0,
              bookedMinutes: null,
            }
          : s,
      ),
    );
  };

  // Server first (audit H3): the screen used to pause even when the server
  // didn't, so the bill and the screen disagreed about paused time.
  const pendingPauseToggle = useRef(new Set<string>());
  const togglePause = async (stationId: string, action: "pause" | "resume") => {
    if (pendingPauseToggle.current.has(stationId)) return;
    pendingPauseToggle.current.add(stationId);
    const sessionId = sessionIdFor(sessionIds.current, stationId);
    try {
      const { error } = await supabase.rpc(
        action === "pause" ? "pause_session" : "resume_session",
        { p_session_id: sessionId },
      );
      if (error) throw error;
    } catch (err) {
      console.warn(`[Supabase] ${action}_session failed:`, err);
      toast.error(`Couldn't ${action} this session`, { description: sessionActionError(err) });
      void refetchStations();
      return;
    } finally {
      pendingPauseToggle.current.delete(stationId);
    }
    const apply = (st: Station): Station =>
      action === "pause"
        ? { ...st, isPaused: true, pausedAt: new Date() }
        : {
            ...st,
            isPaused: false,
            pausedAt: null,
            totalPausedSeconds: pausedSecondsAfterResume(
              st.totalPausedSeconds,
              st.pausedAt,
              Date.now(),
            ),
          };
    setStations((prev) => prev.map((st) => (st.id === stationId ? apply(st) : st)));
    setSelected((prev) => (prev && prev.id === stationId ? apply(prev) : prev));
    toast.success(action === "pause" ? "Session paused" : "Session resumed");
  };
  const handlePause = (stationId: string) => void togglePause(stationId, "pause");
  const handleResume = (stationId: string) => void togglePause(stationId, "resume");

  const handleAddPlayer = (stationId: string, player: Player) => {
    guests.addGuest(stationId, player);
  };

  const handleRemovePlayer = async (stationId: string, index: number) => {
    const result = await guests.removeGuest(stationId, index);
    if (result === "not-saved") void refetchStations();
  };

  const handleUpdateFnb = (stationId: string, items: FnbItem[]) => {
    const next = items.length > 0 ? items : undefined;
    setStations((prev) => prev.map((s) => (s.id === stationId ? { ...s, fnb: next } : s)));
    setSelected((prev) => (prev && prev.id === stationId ? { ...prev, fnb: next } : prev));
  };

  /** Appends an ended session to the local history log. */
  const logSession = (station: Station | undefined, total: number, method: string) => {
    if (!station) return;
    const endedAt = Date.now();
    const start = station.startedAt ? effectiveStart(station, endedAt) : endedAt;
    const durationMinutes = Math.max(0, Math.round((endedAt - start) / 60000));
    const fnbCharge = fnbTotal(station.fnb);
    setSessionLog((prev) => [
      {
        id: `log-${endedAt}-${station.id}`,
        sessionId: sessionIds.current[station.id] ?? undefined,
        stationName: station.name,
        deviceType: station.type,
        customer: station.customer ?? "Walk-in",
        phone: station.phone,
        billing: station.billing ?? "—",
        startedAt: station.startedAt ?? start,
        endedAt,
        durationMinutes,
        sessionCharge: Math.max(0, total - fnbCharge),
        fnbCharge,
        total,
        paymentMethod: method,
      },
      ...prev,
    ]);
  };

  /**
   * "Cancel Session (no charge)": a ₹0 void, or an error -- never a bill.
   * Returns true when the session is closed, or the server's PIN reply for
   * the confirm screen. A finished cancel offers Undo for UNDO_SECONDS.
   */
  const handleEnd = async (
    stationId: string,
    stationName: string,
    details: VoidDetails,
  ): Promise<true | PinOutcome | false> => {
    const sessionId = sessionIdFor(sessionIds.current, stationId);
    const result = await cancelSessionNoCharge(sessionId, stationId, details, voidSession);
    if (!result.ok) {
      if ("pin" in result) return result.pin;
      toast.error("Couldn't cancel this session", { description: result.message });
      return false;
    }
    if (!result.alreadyClosed)
      logSession(
        stations.find((s) => s.id === stationId),
        0,
        "Unbilled",
      );
    delete sessionIds.current[stationId];
    guests.clearGuests(stationId);
    clearStation(stationId);
    void refetchStations();
    if (result.alreadyClosed) {
      toast.success("Session was already closed", {
        description: `${stationName} is now available.`,
      });
      return true;
    }
    toast.success("Session cancelled", {
      description: `${stationName} is now available. No charge.`,
      duration: UNDO_SECONDS * 1000,
      action: {
        label: "Undo",
        onClick: () => {
          restoreVoidedSession(sessionId)
            .then(() => {
              toast.success("Session restored", {
                description: `${stationName} is running again.`,
              });
              setSessionLog((prev) => prev.filter((r) => r.sessionId !== sessionId));
            })
            .catch((err: unknown) =>
              toast.error("Couldn't undo", {
                description: (err as { message?: string })?.message ?? String(err),
              }),
            )
            .finally(() => void refetchStations());
        },
      },
    });
    return true;
  };

  const handleBill = async (
    stationId: string,
    stationName: string,
    amount: number,
    method: string,
    meta?: {
      pointsEarned: number;
      pointsRedeemed: number;
      discountAmount?: number;
      discountReason?: string;
      clientSubtotal?: number;
      clientTaxAmount?: number;
      paymentReference?: string;
    },
  ): Promise<boolean> => {
    const billed = stations.find((s) => s.id === stationId);
    const sessionId = sessionIdFor(sessionIds.current, stationId);

    // AWAIT the session stop -- must complete before invoice generation,
    // since generate_invoice_from_session requires status = 'completed'.
    let stoppedSession: {
      total_charged?: number;
      subtotal?: number;
      tax_amount?: number;
      discount_amount?: number;
    } | null = null;
    try {
      stoppedSession = await stopSession({
        session_id: sessionId,
        payment_method: toPaymentMethod(method),
        // The DB payment_method enum has no "split" value, so a split payment is
        // stored as "other" -- payment_reference is what carries the actual
        // per-method breakdown through to the invoice instead of losing it.
        payment_reference: meta?.paymentReference,
        // The checkout screen's total already reflects any manual/membership/
        // points discount -- this used to be hardcoded to 0, so the server
        // always billed the full undiscounted amount regardless of what the
        // customer was actually shown and charged.
        discount_amount: meta?.discountAmount ?? 0,
        discount_reason: meta?.discountReason,
      });
    } catch (err) {
      console.error("[Supabase] Session stop failed:", err);
      toast.error("Couldn't bill this session", { description: sessionActionError(err) });
      return false; // Don't proceed to invoice if stop failed; the dialog stays open.
    }

    // The server computes every figure independently -- it never trusts the
    // client's numbers. Comparing each component (not just the bottom line)
    // points straight at *which* figure diverged -- rate card, discount, or
    // tax -- instead of just flagging that something's off and needing a full
    // manual investigation to find where, the way the last one was found.
    // True only when BOTH sides are known numbers and they actually differ --
    // a missing client value (an older caller, a flat-rate flow that never
    // computed it) must never read as a "mismatch"; there's nothing to compare.
    const serverTotal = stoppedSession?.total_charged;
    const mismatch = billMismatch(
      {
        subtotal: meta?.clientSubtotal,
        discount: meta?.discountAmount,
        tax: meta?.clientTaxAmount,
        total: amount,
      },
      stoppedSession,
    );
    const amountMismatch = hasMismatch(mismatch);
    if (amountMismatch) {
      console.warn(`[BillingMismatch] station ${stationId}:`, {
        client: {
          subtotal: meta?.clientSubtotal,
          discount: meta?.discountAmount,
          tax: meta?.clientTaxAmount,
          total: amount,
        },
        server: {
          subtotal: stoppedSession?.subtotal,
          discount: stoppedSession?.discount_amount,
          tax: stoppedSession?.tax_amount,
          total: serverTotal,
        },
        diverged: mismatch,
      });
    }

    // From here on the amount that counts is what the server charged and stored
    // (it is what the invoice, reports and the books show). The screen's figure
    // is only used when the server gave none.
    const finalAmount = settledAmount(amount, serverTotal);
    if (mismatch.total) {
      toast.warning(
        `Billed ${formatMoney(finalAmount, cur)}, but the screen showed ${formatMoney(amount, cur)}`,
        {
          description: "The invoice uses the billed amount. Please check with the customer.",
          duration: 15000,
        },
      );
    }

    // Track only a billing that actually went through -- a session that was
    // already completed by a prior call (e.g. a race from a fast double-tap)
    // fails the stopSession() above and returns before this ever fires.
    track("session_billed", {
      station_id: stationId,
      device_type: billed?.type,
      billing_type: billed?.billing,
      duration_minutes: billed?.startedAt ? Math.round((Date.now() - billed.startedAt) / 60000) : 0,
      amount,
      server_total_charged: serverTotal ?? null,
      amount_mismatch: amountMismatch,
      client_subtotal: meta?.clientSubtotal ?? null,
      server_subtotal: stoppedSession?.subtotal ?? null,
      subtotal_mismatch: mismatch.subtotal,
      client_tax_amount: meta?.clientTaxAmount ?? null,
      server_tax_amount: stoppedSession?.tax_amount ?? null,
      tax_mismatch: mismatch.tax,
      server_discount_amount: stoppedSession?.discount_amount ?? null,
      discount_mismatch: mismatch.discount,
      payment_method: method,
      points_earned: meta?.pointsEarned ?? 0,
      points_redeemed: meta?.pointsRedeemed ?? 0,
      discount_amount: meta?.discountAmount ?? 0,
      discount_reason: meta?.discountReason,
    });

    // Clean up local state only after the session is confirmed stopped.
    delete sessionIds.current[stationId];
    void refetchStations();
    logSession(billed, finalAmount, method);

    // Loyalty: redeem first, then award earned points for this visit.
    const cust = sessionCustomers[stationId];
    if (cust) {
      const earned = meta?.pointsEarned ?? 0;
      const redeemed = meta?.pointsRedeemed ?? 0;
      setCustomers((prev) =>
        prev.map((c) =>
          c.id === cust.id
            ? {
                ...c,
                loyalty_points: Math.max(0, (c.loyalty_points ?? 0) - redeemed + earned),
                total_sessions: (c.total_sessions ?? 0) + 1,
                total_spent: (c.total_spent ?? 0) + finalAmount,
                last_visit: "Just now",
              }
            : c,
        ),
      );
      // The bill is already saved, so these can't block it -- but a failure must
      // be seen (audit M3): an unrecorded redemption is a discount given for free.
      const loyaltyCalls: Promise<unknown>[] = [];
      if (redeemed > 0) loyaltyCalls.push(redeemPointsApi(cust.id, redeemed));
      if (earned > 0) loyaltyCalls.push(awardPoints(cust.id, earned, "session", sessionId));
      if (loyaltyCalls.length > 0) {
        void Promise.allSettled(loyaltyCalls).then((results) => {
          const failed = results.filter((r) => r.status === "rejected");
          if (failed.length === 0) return;
          console.warn("[Supabase] Loyalty update failed:", failed);
          const parts = [
            redeemed > 0 ? `take off ${redeemed} redeemed` : "",
            earned > 0 ? `add ${earned} earned` : "",
          ].filter(Boolean);
          toast.warning("Bill saved, but loyalty points weren't updated", {
            description: `Please ${parts.join(" and ")} points for ${cust.customer_name_enc}.`,
            duration: 20000,
          });
        });
      }
      setSessionCustomers((prev) => {
        const next = { ...prev };
        delete next[stationId];
        return next;
      });
    }

    guests.clearGuests(stationId);
    clearStation(stationId);
    toast.success(`Session ended. ${formatMoney(finalAmount, cur)} collected via ${method}`, {
      description:
        meta && meta.pointsEarned > 0
          ? `${stationName} is now available · +${meta.pointsEarned} loyalty points`
          : `${stationName} is now available.`,
    });

    // NOW generate the invoice -- session is guaranteed completed.
    const shape = buildLocalInvoice(
      billed,
      finalAmount,
      method,
      cafeProfile,
      "", // the real number comes from the server; this is only a fallback shape
      rateCards,
      meta?.paymentReference,
    );
    openInvoiceAsync(async () => {
      const created = await generateInvoiceForSession(sessionId);
      const detail = await fetchInvoiceDetail(created.invoice_id);
      return normalizeInvoice(detail, shape);
    });
    return true;
  };

  const occupiedCount = stations.filter((s) => s.status === "Occupied").length;
  useEffect(() => {
    if (!shift) return;
    setShift((prev) =>
      prev && occupiedCount > prev.peakOccupancy ? { ...prev, peakOccupancy: occupiedCount } : prev,
    );
  }, [occupiedCount, shift?.startedAt]);

  /** Moves the board only after transfer_station confirms (Incident #7). */
  const handleTransfer = async (fromId: string, toId: string, reason: string) => {
    const src = stations.find((s) => s.id === fromId);
    const dest = stations.find((s) => s.id === toId);
    if (!src || !dest) return;
    const result = await transferSession(
      { sessionId: sessionIdFor(sessionIds.current, fromId), toStationId: toId, reason },
      transferStationRpc,
    );
    if (!result.ok) {
      toast.error("Couldn't transfer this session", { description: result.message });
      void refetchStations();
      return;
    }
    setStations((prev) =>
      prev.map((s) => {
        if (s.id === fromId)
          return {
            id: s.id,
            name: s.name,
            type: s.type,
            status: "Available" as Status,
          };
        if (s.id === toId)
          return {
            ...dest,
            status: "Occupied" as Status,
            customer: src.customer,
            phone: src.phone,
            startedAt: src.startedAt,
            billing: src.billing,
            fnb: src.fnb,
            isPaused: src.isPaused,
            pausedAt: src.pausedAt,
            totalPausedSeconds: src.totalPausedSeconds,
            bookedMinutes: src.bookedMinutes,
          };
        return s;
      }),
    );
    moveSessionId(sessionIds.current, fromId, toId);
    guests.moveGuests(fromId, toId);
    setSessionCustomers((prev) => {
      const next = { ...prev };
      if (next[fromId]) next[toId] = next[fromId];
      delete next[fromId];
      return next;
    });
    setTransferOpen(false);
    void refetchStations();
    toast.success(
      `Transferred ${src.customer ?? "session"} from ${src.name} to ${dest.name}`,
      reason ? { description: reason } : undefined,
    );
  };

  useEffect(() => {
    track("$pageview", {
      view: activeNav,
      $current_url: typeof window !== "undefined" ? window.location.href : undefined,
    });
  }, [activeNav]);

  const toggleHappyHours = async (offToday: boolean) => {
    try {
      const date = await setHappyHoursOffToday(offToday);
      setVenueHappyHours((prev) => (prev ? { ...prev, offDate: date } : prev));
      toast.success(offToday ? "Happy hours off for today" : "Happy hours back on", {
        description: offToday
          ? "New sessions today use regular prices. Sessions already running keep theirs."
          : "New sessions in the window get happy-hour prices again.",
        action: { label: "Undo", onClick: () => void toggleHappyHours(!offToday) },
      });
    } catch (err) {
      toast.error("Couldn't change happy hours", { description: sessionActionError(err) });
    }
  };

  const stationsView = (
    <StationBoard
      happyHours={venueHappyHours}
      onToggleHappyHours={(off) => void toggleHappyHours(off)}
      stations={stations}
      filters={filters}
      filter={filter}
      onFilter={setFilter}
      booted={booted}
      error={stationsError}
      onRetry={() => void refetchStations()}
      emptyState={
        <EmptyStationsState
          onRefresh={() => refetchStations()}
          onGoToSettings={() => setActiveNav("settings")}
        />
      }
      todayRevenue={todayRevenue}
      shiftStartedAt={shift?.startedAt ?? null}
      onToggleShift={() => setShiftOpen((v) => !v)}
      onTransfer={() => {
        if (stations.every((s) => s.status !== "Occupied")) {
          toast("No active sessions to transfer");
          return;
        }
        setTransferOpen(true);
      }}
      sessionCustomers={sessionCustomers}
      rateCards={rateCards}
      graceMinutes={cafeProfile.gracePeriodMinutes}
      taxRate={cafeProfile.taxEnabled ? Number(cafeProfile.taxRate) || 0 : 0}
      taxLabel={cafeProfile.taxLabel}
      playerCount={(id) => 1 + (sessionPlayers[id]?.length ?? 0)}
      onOpen={(s) => {
        setDetailsInitialView("details");
        setSelected(s);
      }}
      onBill={(s) => {
        setDetailsInitialView("bill");
        setSelected(s);
      }}
      onPause={handlePause}
      onResume={handleResume}
      onAddItem={setAddItemsFor}
      timeStrip={(s, now) =>
        s.startedAt != null && (
          <TvTimeStrip
            session={{ ...s, startedAt: s.startedAt }}
            sessionId={sessionIdFor(sessionIds.current, s.id)}
            tv={stationTvs[s.id]}
            now={now}
            onChanged={() => void refetchStations()}
          />
        )
      }
      can={{
        shifts: planAllows(plan, "shifts"),
        addons: planAllows(plan, "addons"),
        fnb: planAllows(plan, "fnb"),
      }}
      onAddPlayers={setPlayersFor}
    />
  );

  const handleNavClick = (key: NavKey) => {
    setActiveNav(key);
    setMobileNavOpen(false);
  };

  return (
    <TooltipProvider delayDuration={200}>
      <div className="min-h-screen bg-background text-foreground">
        {/* Top nav */}
        <header className="sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur">
          <BranchStrip className="absolute inset-x-0 top-0" />
          {/* A 375px phone can't fit every control at full size: the theme switch
              moves into the account menu there and the branch name shortens. */}
          <div className="flex items-center justify-between gap-2 px-4 py-3 sm:gap-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-2">
              <Button
                variant="ghost"
                size="icon"
                className="-ml-2 h-11 w-11 shrink-0 md:hidden"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open menu"
              >
                <Menu className="h-5 w-5" />
              </Button>
              {/* On phones the branch pill takes the logo's place. */}
              <div className="hidden h-8 w-8 shrink-0 place-items-center rounded-lg bg-foreground text-background sm:grid">
                <Receipt className="h-4 w-4" />
              </div>
              <div className="hidden min-w-0 sm:block">
                <div className="truncate text-base font-bold tracking-tight">BYOB</div>
              </div>
              <BranchPill onManage={() => goTo("settings", { settingsTab: "branches" })} />
              <PlanMenu onComparePlans={() => goTo("settings", { settingsTab: "plan" })} />
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <WelcomeDialog
                open={welcomeOpen}
                onClose={() => setWelcomeOpen(false)}
                onPrimary={() => {
                  setWelcomeOpen(false);
                  setActiveNav("stations");
                }}
                onSecondary={() => {
                  setWelcomeOpen(false);
                  setActiveNav("settings");
                }}
              />
              <BookingBell userId={authUser?.id} />
              <ConcurrentLogins userId={authUser?.id} />
              <Button
                variant="ghost"
                size="icon"
                className="hidden sm:inline-flex"
                onClick={onToggleDark}
                aria-label="Toggle dark mode"
              >
                {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    className="rounded-full outline-none ring-offset-background focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label="Account menu"
                  >
                    <Avatar className="h-8 w-8">
                      {avatarUrlOf(authUser) && (
                        <AvatarImage
                          src={avatarUrlOf(authUser)}
                          alt={displayNameOf(authUser) || "User"}
                        />
                      )}
                      <AvatarFallback className="text-xs">
                        {authUser ? authInitialsOf(authUser) : "?"}
                      </AvatarFallback>
                    </Avatar>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuLabel className="truncate">
                    {displayNameOf(authUser) || "Account"}
                    {authUser?.email && displayNameOf(authUser) !== authUser.email && (
                      <div className="truncate text-xs font-normal text-muted-foreground">
                        {authUser.email}
                      </div>
                    )}
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem className="sm:hidden" onClick={onToggleDark}>
                    {dark ? <Sun className="mr-2 h-4 w-4" /> : <Moon className="mr-2 h-4 w-4" />}
                    {dark ? "Light mode" : "Dark mode"}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={openSuggestions}>
                    <Lightbulb className="mr-2 h-4 w-4" />
                    Send a suggestion
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => {
                      // Mark this login ended so the list shows "Signed out", then sign out.
                      if (authUser?.id) void loginEnd(loginKeyFor(authUser.id)).catch(() => {});
                      onLogout();
                    }}
                  >
                    <LogOut className="mr-2 h-4 w-4" />
                    Sign Out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </header>

        <div className="flex">
          {/* Desktop sidebar */}
          <aside
            className={cn(
              "sticky top-[57px] hidden h-[calc(100vh-57px)] shrink-0 border-r border-border bg-muted/30 transition-[width] duration-200 ease-out md:block",
              sidebarExpanded ? "w-[220px]" : "w-[60px]",
            )}
          >
            <SidebarNav
              expanded={sidebarExpanded}
              onToggle={() => setSidebarExpanded((v) => !v)}
              active={activeNav}
              onSelect={handleNavClick}
              items={navItems}
              showRewards={planAllows(plan, "rewards")}
              showCustomers={planAllows(plan, "customers")}
            />
          </aside>

          {/* Mobile sidebar via Sheet */}
          <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
            <SheetContent side="left" className="w-[240px] p-0">
              <SidebarNav
                expanded
                mobile
                active={activeNav}
                onSelect={handleNavClick}
                items={navItems}
                showRewards={planAllows(plan, "rewards")}
                showCustomers={planAllows(plan, "customers")}
              />
            </SheetContent>
          </Sheet>

          <main className="min-w-0 flex-1 px-4 py-6 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-8 md:pb-8">
            <div className="mx-auto max-w-7xl">
              <AnimatePresence mode="wait">
                {activeNav === "stations" ? (
                  <MotionWrapper id="stations">
                    {venueLoadError && (
                      <div
                        role="alert"
                        className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200"
                      >
                        <AlertCircle className="h-4 w-4 shrink-0" />
                        <span className="min-w-0 flex-1">
                          Couldn't load your {venueLoadError}. Amounts on screen may be wrong until
                          they load.
                        </span>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={venueRetrying}
                          onClick={async () => {
                            setVenueRetrying(true);
                            await loadVenueSettings();
                            setVenueRetrying(false);
                          }}
                        >
                          {venueRetrying ? "Retrying…" : "Retry"}
                        </Button>
                      </div>
                    )}
                    <LongSessionsBanner
                      stations={stations}
                      onOpen={(st) => {
                        setStationsSubTab("live");
                        setDetailsInitialView("details");
                        setSelected(st);
                      }}
                    />
                    <div className="mb-4 inline-flex gap-1 rounded-lg border border-border bg-muted/40 p-1">
                      <button
                        type="button"
                        onClick={() => setStationsSubTab("live")}
                        className={cn(
                          "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                          stationsSubTab === "live"
                            ? "bg-background text-foreground shadow-sm"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        Live Stations
                      </button>
                      <button
                        type="button"
                        onClick={() => setStationsSubTab("history")}
                        className={cn(
                          "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                          stationsSubTab === "history"
                            ? "bg-background text-foreground shadow-sm"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        Session History
                      </button>
                    </div>
                    {stationsSubTab === "live" ? (
                      stationsView
                    ) : (
                      <SessionHistoryView
                        log={sessionLog}
                        onOpenInvoice={showInvoice}
                        onOpenInvoiceAsync={openInvoiceAsync}
                      />
                    )}
                  </MotionWrapper>
                ) : activeNav === "customers" ? (
                  <MotionWrapper id="customers">
                    <CustomerLookupView
                      customers={customers}
                      plans={plans}
                      onAssignPlan={handleAssignPlan}
                      canExport={["owner", "manager"].includes(authProfile?.role ?? "")}
                      onMerge={
                        ["owner", "manager"].includes(authProfile?.role ?? "")
                          ? handleMergeCustomers
                          : undefined
                      }
                    />
                  </MotionWrapper>
                ) : activeNav === "settings" ? (
                  <MotionWrapper id="settings">
                    <SettingsPage
                      tab={screen.settingsTab}
                      onTabChange={(tab) => goTo("settings", { settingsTab: tab, replace: true })}
                      modules={modules}
                      onToggle={toggleModule}
                      onReorder={reorderModules}
                      onReset={resetModules}
                      rateCards={rateCards}
                      setRateCards={setRateCards}
                      stations={stations as unknown as SettingsStation[]}
                      setStations={
                        setStations as unknown as (
                          fn: (prev: SettingsStation[]) => SettingsStation[],
                        ) => void
                      }
                      staff={staff}
                      setStaff={setStaff}
                      cafeProfile={cafeProfile}
                      setCafeProfile={setCafeProfile}
                    />
                  </MotionWrapper>
                ) : activeNav === "analytics" ? (
                  <MotionWrapper id="analytics">
                    <AnalyticsView fnbOn={navAllowed("fnb")} />
                  </MotionWrapper>
                ) : activeNav === "fnb" ? (
                  <MotionWrapper id="fnb">
                    <FnbQuickSalePanel
                      stations={stations}
                      onUpdateFnb={handleUpdateFnb}
                      sessionIdFor={(id) => sessionIdFor(sessionIds.current, id)}
                    />
                  </MotionWrapper>
                ) : activeNav === "invoices" ? (
                  <MotionWrapper id="invoices">
                    <InvoicesView onOpen={showInvoice} />
                  </MotionWrapper>
                ) : activeNav === "bookings" ? (
                  <MotionWrapper id="bookings">
                    <BookingsView />
                  </MotionWrapper>
                ) : activeNav === "rewards" ? (
                  <MotionWrapper id="rewards">
                    <RewardsView
                      plans={plans}
                      loyalty={loyalty}
                      onSaveLoyalty={async (next) => {
                        try {
                          await settingsApi.saveLoyaltySettings(next);
                          setLoyalty(next);
                          return true;
                        } catch (err) {
                          console.warn(
                            "[Supabase] Loyalty settings save failed:",
                            (err as Error)?.message,
                          );
                          toast.error((err as Error)?.message || "Could not save loyalty settings");
                          return false;
                        }
                      }}
                      onCreatePlan={async (plan) => {
                        const row = await createMembershipPlan(plan);
                        setPlans((prev) => [...prev, row as MembershipPlan]);
                      }}
                      onUpdatePlan={async (plan) => {
                        const { id, ...fields } = plan;
                        const row = await updateMembershipPlan(id, fields);
                        setPlans((prev) =>
                          prev.map((p) => (p.id === id ? (row as MembershipPlan) : p)),
                        );
                      }}
                      onDeletePlan={async (id) => {
                        await deleteMembershipPlan(id);
                        setPlans((prev) => prev.filter((p) => p.id !== id));
                      }}
                    />
                  </MotionWrapper>
                ) : activeNav === "staff" ? (
                  <MotionWrapper id="staff">
                    <StaffView />
                  </MotionWrapper>
                ) : (
                  <MotionWrapper id={activeNav}>
                    <PlaceholderView title={PLACEHOLDER_TITLES[activeNav]} />
                  </MotionWrapper>
                )}
              </AnimatePresence>
            </div>
          </main>
        </div>

        <MobileBottomNav active={activeNav} onSelect={handleNavClick} items={navItems} />

        <SuggestionsDialog />

        <MonthlySheetPrompt />

        {authUser?.id && (
          <ComfortCheckInModal
            open={comfortCheckInOpen}
            onOpenChange={setComfortCheckInOpen}
            userId={authUser.id}
          />
        )}

        <Dialog
          open={!!selected}
          onOpenChange={(o) => {
            if (o) return;
            setSelected(null);
            setCheckinStart(null);
          }}
        >
          <DialogContent className="sm:max-w-lg">
            {selected?.status === "Available" ? (
              <StartSessionForm
                key={`${selected.id}-${checkinStart?.bookingId ?? ""}`}
                station={selected}
                prefill={checkinStart?.stationId === selected.id ? checkinStart : undefined}
                rateCards={rateCards}
                onCancel={() => setSelected(null)}
                onStart={handleStart}
                hasTv={!!stationTvs[selected.id]}
                plans={plans}
              />
            ) : selected ? (
              <SessionDetails
                key={`${selected.id}-${detailsInitialView}`}
                station={selected}
                initialView={detailsInitialView}
                rateCards={rateCards}
                graceMinutes={cafeProfile.gracePeriodMinutes}
                taxRate={cafeProfile.taxEnabled ? Number(cafeProfile.taxRate) || 0 : 0}
                taxLabel={cafeProfile.taxLabel}
                sessionId={sessionIdFor(sessionIds.current, selected.id)}
                players={sessionPlayers[selected.id] ?? []}
                onRemovePlayer={(i) => void handleRemovePlayer(selected.id, i)}
                onResume={() => handleResume(selected.id)}
                onClose={() => setSelected(null)}
                onUpdateFnb={(items) => handleUpdateFnb(selected.id, items)}
                fnbUsed={usedStock(stations)}
                customer={sessionCustomers[selected.id] ?? null}
                plan={planForCustomer(sessionCustomers[selected.id] ?? null, plans)}
                loyalty={loyalty}
                onCancelSession={async (details) => {
                  const r = await handleEnd(selected.id, selected.name, details);
                  if (r === true) setSelected(null);
                  return r === true || r === false ? null : r;
                }}
                onBill={async (amount, method, meta) => {
                  // Stay open when billing failed, so staff can retry (audit M5).
                  if (await handleBill(selected.id, selected.name, amount, method, meta))
                    setSelected(null);
                }}
              />
            ) : null}
          </DialogContent>
        </Dialog>

        <Dialog open={!!addItemsFor} onOpenChange={(o) => !o && setAddItemsFor(null)}>
          <DialogContent className="sm:max-w-lg">
            {(() => {
              const st = stations.find((s) => s.id === addItemsFor);
              if (!st) return null;
              return (
                <AddItemsModal
                  station={st}
                  fnbUsed={usedStock(stations)}
                  onUpdateFnb={(items) => handleUpdateFnb(st.id, items)}
                  onDone={() => setAddItemsFor(null)}
                  sessionId={sessionIdFor(sessionIds.current, st.id)}
                />
              );
            })()}
          </DialogContent>
        </Dialog>

        <Dialog open={!!playersFor} onOpenChange={(o) => !o && setPlayersFor(null)}>
          <DialogContent className="sm:max-w-md">
            {(() => {
              const st = stations.find((s) => s.id === playersFor);
              if (!st) return null;
              return (
                <PlayersModal
                  station={st}
                  maxPlayers={maxPlayersForCard(rateCardFor(st.billing, rateCards, st.type))}
                  players={sessionPlayers[st.id] ?? []}
                  onAdd={(p) => handleAddPlayer(st.id, p)}
                  onRemove={(i) => handleRemovePlayer(st.id, i)}
                  onDone={() => setPlayersFor(null)}
                />
              );
            })()}
          </DialogContent>
        </Dialog>

        <Dialog
          open={invoiceOpen}
          onOpenChange={(o) => {
            if (o) return;
            setInvoiceOpen(false);
            setActiveInvoice(null);
            setInvoiceFetch({ loading: false, error: null, empty: false, retry: null });
          }}
        >
          <DialogContent className="byob-receipt-dialog max-h-[90vh] overflow-y-auto p-0 sm:max-w-md">
            {activeInvoice ? (
              <InvoiceReceipt
                invoice={activeInvoice}
                onClose={() => {
                  setInvoiceOpen(false);
                  setActiveInvoice(null);
                }}
              />
            ) : (
              <div className="p-6">
                <DialogHeader>
                  <DialogTitle>
                    {invoiceFetch.loading
                      ? "Loading receipt…"
                      : invoiceFetch.empty
                        ? "No receipt found"
                        : "Receipt unavailable"}
                  </DialogTitle>
                </DialogHeader>

                {invoiceFetch.loading ? (
                  <div className="mt-5 space-y-3">
                    <div className="h-5 w-1/2 animate-pulse rounded-md bg-muted" />
                    <div className="h-3 w-2/3 animate-pulse rounded-md bg-muted" />
                    <div className="h-24 animate-pulse rounded-lg bg-muted" />
                    <div className="h-3 w-1/3 animate-pulse rounded-md bg-muted" />
                  </div>
                ) : (
                  <>
                    <p className="mt-3 text-sm text-muted-foreground">
                      {invoiceFetch.empty
                        ? "No invoice was generated for this session yet. It may still be processing, or the session was closed without billing."
                        : invoiceFetch.error}
                    </p>
                    <div className="mt-5 flex justify-end gap-2">
                      <Button
                        variant="outline"
                        onClick={() => {
                          setInvoiceOpen(false);
                          setInvoiceFetch({
                            loading: false,
                            error: null,
                            empty: false,
                            retry: null,
                          });
                        }}
                      >
                        Close
                      </Button>
                      {invoiceFetch.retry && (
                        <Button onClick={() => invoiceFetch.retry?.()}>
                          <RefreshCw className="mr-2 h-4 w-4" />
                          Try again
                        </Button>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </DialogContent>
        </Dialog>

        <ShiftSidebar
          open={shiftOpen}
          onClose={() => setShiftOpen(false)}
          shift={shift}
          onStartShift={() => setShift(newShift("Staff"))}
          onEndShift={() => setShift(null)}
          bookings={bookings}
          onAddBooking={(b) => setBookings((prev) => [...prev, b])}
        />

        <TransferStationModal
          open={transferOpen}
          onOpenChange={setTransferOpen}
          stations={stations}
          rateCards={rateCards}
          onTransfer={handleTransfer}
        />
      </div>
    </TooltipProvider>
  );
}
