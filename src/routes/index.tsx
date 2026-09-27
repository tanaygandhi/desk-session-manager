import { BookingBell } from "@/features/booking-notifications/booking-bell";
import { ConcurrentLogins } from "@/features/logins/concurrent-logins";
import { loginEnd, loginKeyFor } from "@/features/logins/api";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ComponentType,
} from "react";
import {
  Gamepad2,
  Monitor,
  Car,
  Moon,
  Sun,
  Clock,
  LogOut,
  User as UserIcon,
  LayoutGrid,
  History,
  Calendar,
  Coffee,
  BarChart3,
  Settings,
  Users,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Receipt,
  RefreshCw,
  MapPin,
  Eye,
  EyeOff,
  ChevronDown,
  GripVertical,
  Lock,
  RotateCcw,
  Scissors,
  Building2,
  Heart,
  Wrench,
  Check,
  X,
  Plus,
  ArrowUpRight,
  ArrowDownRight,
  Banknote,
  Smartphone,
  Gift,
  ArrowLeft,
  Minus,
  Trash2,
  Search,
  Sandwich,
  Package,
  Star,
  ShoppingCart,
  ArrowLeftRight,
  CreditCard,
  Flag,
  Construction,
  ShoppingBag,
  Pause,
  Play,
  UtensilsCrossed,
  UserPlus,
  Printer,
  Share2,
  FileText,
  AlertCircle,
  AlertTriangle,
  Timer,
  Loader2,
  Download,
  Mail,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
} from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  RateCardsTab,
  StationsSettingsTab,
  StaffTab,
  BusinessProfileTab,
  DEFAULT_RATE_CARDS,
  DEFAULT_STAFF,
  DEFAULT_CAFE_PROFILE,
  type RateCard,
  type StaffMember,
  type CafeProfile,
  type SettingsStation,
} from "@/components/settings-tabs";
import { FnbSettingsTab } from "@/features/fnb/fnb-settings-tab";
import {
  blockMinutesFor,
  extraPlayerSurcharge,
  resolveCardPrice,
  normalizeGrace,
  blocksWithGrace,
  rateCardFor,
  maxPlayersForCard,
} from "@/lib/billing";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
} from "recharts";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { cn, formatClockTime } from "@/lib/utils";
import {
  APP_TIME_ZONE,
  formatDate,
  formatDateTime,
  formatTime,
  istDateKey,
  istDayOfWeek,
  istHour,
} from "@/lib/time";
import { Skeleton } from "@/components/ui/skeleton";
import { motion, AnimatePresence } from "framer-motion";
import { ShiftSidebar, newShift, type ShiftState, type Booking } from "@/components/shift-sidebar";
import { TransferStationModal } from "@/components/transfer-station-modal";
import {
  supabase,
  signInWithEmail,
  signInWithGoogle,
  signInWithPin,
  signOut,
  resendSignupConfirmation,
  requestPasswordReset,
} from "@/lib/supabase";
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
import { startVersionCheck } from "@/features/version-check/version-check";
import { WhatsNewMenu } from "@/features/whats-new/WhatsNewMenu";
import { BookingsView } from "@/features/bookings/bookings-view";
import {
  fetchAnalytics,
  fetchAnalyticsExtras,
  AnalyticsPermissionError,
  type AnalyticsData,
  type AnalyticsExtras,
} from "@/features/analytics/api";
import {
  fetchStaffData,
  StaffPermissionError,
  type StaffData,
  type PinStatus,
} from "@/features/staff/api";
import { provisionTenant } from "@/features/onboarding/provision";
import { EmptyStationsState, StationSetupStep } from "@/features/onboarding/station-setup";

import { loginWithPin, PIN_MAX_ATTEMPTS, PIN_LOCKOUT_SECONDS } from "@/features/auth/pin-login";
import { cancelSessionNoCharge } from "@/features/stations/cancel-session";
import { transferSession } from "@/features/stations/transfer";
import {
  fetchStationsWithSessions,
  voidSession,
  fetchDeviceTypes,
  setStationStatus,
  transferStationRpc,
  subscribeStations,
} from "@/features/stations/api";
import {
  fetchInvoiceDetail,
  fetchInvoiceForSession,
  generateInvoiceForSession,
  listInvoices,
} from "@/features/invoices/api";
import {
  FNB_MENU,
  loadFnbMenu,
  menuItemId,
  useFnbMenu,
  type MenuCategory,
  soldOutLast,
} from "@/features/fnb/menu-store";
import { computeBill } from "@/features/billing/bill-math";
import { formatLastVisit, maskPhone } from "@/features/customers/format";
import { receiptLines } from "@/features/invoices/receipt-lines";
import { toCsv } from "@/lib/csv";
import {
  addSessionOrder,
  fetchSessionOrders,
  recordStandaloneSale,
  removeSessionOrder,
} from "@/features/fnb/api";
import { addToTab, takeOffTab, tabFromOrders } from "@/features/fnb/tab";
import {
  searchCustomerByPhone,
  searchCustomers,
  listCustomers,
  createCustomer,
} from "@/features/customers/api";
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
import {
  fetchServiceCategories,
  fetchServices,
  fetchActiveRateCards,
  mapRateCardRow,
} from "@/features/settings/api";
import {
  addSessionService,
  removeSessionService,
  fetchSessionServices,
} from "@/features/services/api";
import { ServicePicker, SelectedServices } from "@/features/services/service-picker";
import { ServicesTab } from "@/features/services/services-settings-tab";
import { recordAddonSale } from "@/features/services/api";
import {
  fetchSessionHistory,
  startSession,
  stopSession,
  getTodayRevenue,
} from "@/features/sessions/api";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  filterCustomers,
  nextSort,
  sortCustomers,
  type SortKey,
  type SortState,
} from "@/features/customers/lookup";
import { useSessionGuests } from "@/features/sessions/use-session-guests";
import type { Player } from "@/features/sessions/guests";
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
import {
  addServiceLine,
  applicableServices,
  servicesTotal,
  type Service,
  type ServiceCategory,
  type SessionService,
} from "@/features/services/types";

import { initPostHog, track, resetAnalytics } from "../lib/posthog";
import { GoogleGlyph } from "@/features/auth/google-glyph";
import { SignupForm } from "@/features/auth/signup-form";
import { signInErrorMessage } from "@/features/auth/signup-flow";
import {
  OWNER_MFA_REQUIRED_FROM,
  mfaStep,
  readSnooze,
  snooze,
  useMfaState,
} from "@/features/auth/mfa";
import { MfaEnrollScreen, MfaSettingsCard, MfaVerifyScreen } from "@/features/auth/mfa-screens";

initPostHog();

const pageVariants = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.25, ease: "easeOut" } },
  exit: { opacity: 0, y: -8, transition: { duration: 0.15 } },
} as const;

function MotionWrapper({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <motion.div key={id} variants={pageVariants} initial="initial" animate="animate" exit="exit">
      {children}
    </motion.div>
  );
}

function StationCardSkeleton() {
  return (
    <Card className="overflow-hidden rounded-xl border p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-9 rounded-lg" />
          <div>
            <Skeleton className="mb-1 h-4 w-20" />
            <Skeleton className="h-3 w-12" />
          </div>
        </div>
        <Skeleton className="h-5 w-16 rounded-full" />
      </div>
      <Skeleton className="h-[92px] w-full rounded-lg" />
    </Card>
  );
}

function MobileBottomNav({
  active,
  onSelect,
  items,
}: {
  active: NavKey;
  onSelect: (key: NavKey) => void;
  items: NavItem[];
}) {
  return (
    <nav className="fixed inset-x-0 bottom-0 z-50 flex items-center justify-around border-t border-border bg-background/95 px-2 py-2 backdrop-blur-sm md:hidden">
      {items.slice(0, 5).map((item) => {
        const Icon = item.icon;
        const isActive = active === item.key;
        return (
          <button
            key={item.key}
            type="button"
            onClick={() => onSelect(item.key)}
            className={cn(
              "flex flex-col items-center gap-0.5 rounded-lg px-3 py-1 transition-colors",
              isActive ? "text-primary" : "text-muted-foreground",
            )}
          >
            <Icon className="h-5 w-5" />
            <span className="text-[10px] font-medium">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

type NavKey =
  | "stations"
  | "sessions"
  | "bookings"
  | "fnb"
  | "analytics"
  | "invoices"
  | "settings"
  | "staff"
  | "rewards"
  | "customers";

interface NavItem {
  key: NavKey;
  label: string;
  icon: ComponentType<{ className?: string }>;
}

type ModuleKey = Exclude<NavKey, "settings" | "rewards" | "customers">;

interface ModuleDef {
  key: ModuleKey;
  label: string;
  icon: ComponentType<{ className?: string }>;
  description: string;
  locked?: boolean;
}

const MODULE_DEFS: Record<ModuleKey, ModuleDef> = {
  stations: {
    key: "stations",
    label: "Stations",
    icon: LayoutGrid,
    description: "Real-time station management dashboard",
    locked: true,
  },
  sessions: {
    key: "sessions",
    label: "Sessions",
    icon: History,
    description: "Session history and logs",
  },
  bookings: {
    key: "bookings",
    label: "Bookings",
    icon: Calendar,
    description: "Booking management and calendar",
  },
  fnb: {
    key: "fnb",
    label: "F&B",
    icon: Coffee,
    description: "Food & beverage orders and inventory",
  },
  analytics: {
    key: "analytics",
    label: "Analytics",
    icon: BarChart3,
    description: "Revenue charts, utilization, and insights",
  },
  invoices: {
    key: "invoices",
    label: "Invoices",
    icon: Receipt,
    description: "View and manage invoices",
  },
  staff: {
    key: "staff",
    label: "Staff",
    icon: Users,
    description: "Team management and access control",
  },
};

const DEFAULT_MODULE_ORDER: ModuleKey[] = [
  "stations",
  "sessions",
  "bookings",
  "fnb",
  "analytics",
  "invoices",
  "staff",
];

interface ModuleState {
  key: ModuleKey;
  enabled: boolean;
}

const DEFAULT_MODULES: ModuleState[] = DEFAULT_MODULE_ORDER.map((k) => ({
  key: k,
  enabled: k !== "fnb",
}));

const SETTINGS_NAV: NavItem = { key: "settings", label: "Settings", icon: Settings };

const REWARDS_NAV: NavItem = { key: "rewards", label: "Rewards", icon: Star };

const CUSTOMERS_NAV: NavItem = { key: "customers", label: "Search User", icon: Search };

const PLACEHOLDER_TITLES: Record<
  Exclude<NavKey, "stations" | "settings" | "rewards" | "customers">,
  string
> = {
  sessions: "Session History",
  bookings: "Bookings",
  fnb: "F&B Orders",
  analytics: "Analytics",
  invoices: "Invoices",
  staff: "Staff",
};

/* ── Session history ──────────────────────────────────────────────────── */

interface SessionLogEntry {
  id: string;
  /** Supabase session uuid, when the session was persisted. */
  sessionId?: string;
  stationName: string;
  deviceType: string;
  customer: string;
  phone?: string;
  billing: string;
  startedAt: number;
  endedAt: number;
  durationMinutes: number;
  sessionCharge: number;
  fnbCharge: number;
  total: number;
  paymentMethod: string;
}

function formatDurationMins(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m.toString().padStart(2, "0")}m` : `${m}m`;
}

/* ── Invoices ─────────────────────────────────────────────────────────── */

type InvoiceStatus = "paid" | "issued" | "void";

interface InvoiceLine {
  label: string;
  detail?: string;
  qty?: number;
  amount: number;
}

interface InvoiceRecord {
  id: string;
  invoice_number: string;
  business_name: string;
  business_address?: string;
  business_phone?: string;
  gstin?: string;
  customer_name: string;
  issued_at: string; // ISO
  station_label?: string;
  lines: InvoiceLine[];
  subtotal: number;
  discount: number;
  tax: number;
  tax_label: string;
  total: number;
  payment_method: string;
  payment_reference?: string;
  status: InvoiceStatus;
}

const EMPTY_INVOICE: InvoiceRecord = {
  id: "",
  invoice_number: "",
  business_name: "",
  customer_name: "Walk-in",
  issued_at: new Date().toISOString(),
  lines: [],
  subtotal: 0,
  discount: 0,
  tax: 0,
  tax_label: "Tax",
  total: 0,
  payment_method: "Cash",
  status: "issued",
};

function money(n: number): string {
  return `₹${n.toFixed(2)}`;
}

function invoiceStatusClass(status: InvoiceStatus): string {
  if (status === "paid")
    return "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300";
  if (status === "issued")
    return "bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-300";
  return "bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300";
}

/** Map a Supabase invoice row/RPC payload onto the local receipt shape. */
function normalizeInvoice(raw: any, fallback: InvoiceRecord): InvoiceRecord {
  if (!raw) return fallback;
  const payload = Array.isArray(raw) ? raw[0] : raw;
  if (!payload || typeof payload !== "object") return fallback;
  // get_invoice_detail returns { invoice, line_items }
  const row = payload.invoice
    ? { ...payload.invoice, line_items: payload.line_items, gstin: payload.invoice.business_gstin }
    : payload;
  // receiptLines drops the server's tax line (shown in its own row below the
  // subtotal) and merges repeated items -- GST used to appear twice.
  const lines = Array.isArray(row.lines ?? row.line_items)
    ? receiptLines(row.lines ?? row.line_items)
    : fallback.lines;
  return {
    id: String(row.id ?? fallback.id),
    invoice_number: String(row.invoice_number ?? fallback.invoice_number),
    business_name: String(row.business_name ?? fallback.business_name),
    business_address: row.business_address ?? fallback.business_address,
    business_phone: row.business_phone ?? fallback.business_phone,
    gstin: row.gstin ?? fallback.gstin,
    customer_name: String(row.customer_name ?? fallback.customer_name),
    issued_at: String(row.issued_at ?? fallback.issued_at),
    station_label: row.station_label ?? fallback.station_label,
    lines,
    subtotal: Number(row.subtotal ?? fallback.subtotal),
    discount: Number(row.discount ?? row.discount_amount ?? fallback.discount),
    tax: Number(row.tax ?? row.tax_amount ?? fallback.tax),
    tax_label: String(row.tax_label ?? fallback.tax_label),
    total: Number(row.total ?? row.total_amount ?? fallback.total),
    payment_method: String(row.payment_method ?? fallback.payment_method),
    payment_reference: row.payment_reference ?? fallback.payment_reference,
    status: (String(row.status ?? fallback.status).toLowerCase() as InvoiceStatus) ?? "paid",
  };
}

function invoiceToText(inv: InvoiceRecord): string {
  const lines = inv.lines
    .map((l) => `${l.label}${l.qty && l.qty > 1 ? ` x${l.qty}` : ""}  ${money(l.amount)}`)
    .join("\n");
  return [
    inv.business_name,
    `Invoice: ${inv.invoice_number}`,
    `Date: ${formatDateTime(inv.issued_at)}`,
    `Customer: ${inv.customer_name}`,
    "",
    lines,
    "",
    `Subtotal: ${money(inv.subtotal)}`,
    inv.discount > 0 ? `Discount: -${money(inv.discount)}` : "",
    `${inv.tax_label}: ${money(inv.tax)}`,
    `TOTAL: ${money(inv.total)}`,
    `Paid via: ${inv.payment_method}${inv.payment_reference ? ` (${inv.payment_reference})` : ""}`,
  ]
    .filter(Boolean)
    .join("\n");
}

type RigSlotKey = "30" | "60" | "90" | "120";

const RIG_SLOTS: { key: RigSlotKey; label: string }[] = [
  { key: "30", label: "30 min" },
  { key: "60", label: "1 hr" },
  { key: "90", label: "1.5 hr" },
  { key: "120", label: "2 hr" },
];

/**
 * Whether a rate card's own happy-hour window is active right now. Reads
 * the card's real isHappyHour/happyHourDays/happyHourStart/happyHourEnd
 * fields -- these were previously stored but never consulted; the "Active"
 * badge used to come from regex-matching the word "happy" in the card's
 * label against one hardcoded Mon-Fri 10-13 window for every tenant.
 */
function isCardHappyHourActive(card: RateCard, d: Date = new Date()): boolean {
  if (!card.isHappyHour) return false;
  const day = istDayOfWeek(d); // 0 Sun - 6 Sat, IST
  const hour = istHour(d);
  const days = card.happyHourDays ?? [];
  if (days.length > 0 && !days.includes(day)) return false;
  const start = card.happyHourStart ?? 0;
  const end = card.happyHourEnd ?? 24;
  return hour >= start && hour < end;
}

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "BYOB — Build Your Own Billing" },
      {
        name: "description",
        content:
          "BYOB — Build Your Own Billing. Real-time gaming cafe station management with live billing for PS5, PC, and Racing Rigs.",
      },
      { property: "og:title", content: "BYOB — Build Your Own Billing" },
      {
        property: "og:description",
        content:
          "BYOB — Build Your Own Billing. Real-time gaming cafe station management with live billing for PS5, PC, and Racing Rigs.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: RouteRoot,
});

const THEME_KEY = "byob_theme";

/** localStorage that can't take the app down (private mode / blocked site data throw). */
function readLocal(key: string): string | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeLocal(key: string, value: string | null): void {
  try {
    if (typeof window === "undefined") return;
    if (value == null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // storage blocked: nothing to persist
  }
}

function RouteRoot() {
  const {
    user,
    session,
    profile,
    loading: authLoading,
    signOut: ctxSignOut,
    isNewUser,
    profileLoading,
    recovering,
  } = useAuth();
  // Lives above the login/logout branch (and is read from localStorage, not
  // reset to a default) specifically so a purposely-chosen theme survives a
  // refresh and a log out/in -- it used to live inside Dashboard, which
  // remounts fresh on every login and always started back at light.
  const [dark, setDark] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return window.localStorage.getItem(THEME_KEY) === "dark";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  const toggleDark = () => {
    setDark((d) => {
      const next = !d;
      try {
        window.localStorage.setItem(THEME_KEY, next ? "dark" : "light");
      } catch {
        // localStorage unavailable -- toggle still works, just won't persist
      }
      track("theme_toggled", { theme: next ? "dark" : "light" });
      return next;
    });
  };

  const userId = user?.id;

  // Two-factor state for this session (reloaded whenever the session token changes).
  const mfa = useMfaState(user ? (session?.access_token ?? null) : null);
  const [snoozeTick, setSnoozeTick] = useState(0);
  const step =
    userId && mfa.state
      ? mfaStep({
          state: mfa.state,
          role: profile?.role,
          now: new Date(),
          snoozedUntil: snoozeTick >= 0 ? readSnooze(userId) : null,
        })
      : "ok";
  // With 2FA on but not yet passed, the database hides the venue -- including
  // the user's own profile -- so "no profile" must not read as "new user".
  const mfaPending = step === "verify" || (Boolean(userId) && !mfa.state && !mfa.error);

  // Onboarding is needed when:
  // 1. User is authenticated (has a user object)
  // 2. Profile check is complete (profileLoading = false)
  // 3. No profile exists (isNewUser = true)
  // 4. User hasn't completed onboarding in this browser session (per-user key)
  const onboardingKey = userId ? `byob_onboarding_complete_${userId}` : null;
  const onboardingDoneInBrowser = onboardingKey ? readLocal(onboardingKey) === "true" : false;

  // The real signal: authenticated but no profile row, and hasn't completed onboarding locally
  const needsOnboarding =
    Boolean(userId) && !profileLoading && !mfaPending && isNewUser && !onboardingDoneInBrowser;

  const authed = Boolean(user);

  // Once onboarding starts, keep the wizard up until it says it's done. Creating
  // the business refreshes the profile (isNewUser -> false) *before* steps 4-5,
  // which used to swap straight to the dashboard and skip them.
  const [wizardOpen, setWizardOpen] = useState(false);
  useEffect(() => {
    if (needsOnboarding) setWizardOpen(true);
  }, [needsOnboarding]);

  // One-time cleanup of the stale global onboarding key from before this fix.
  useEffect(() => {
    writeLocal("byob_onboarding_complete", null);
  }, []);

  // Show loading spinner while auth or profile is resolving.
  // Keep loading while profileLoading is true (even if user exists) to prevent
  // the dashboard from flashing before we know if onboarding is needed.
  if (authLoading || (Boolean(user) && profileLoading && !wizardOpen))
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div
          role="status"
          aria-label="Loading"
          className="h-8 w-8 animate-spin rounded-full border-2 border-muted border-t-foreground"
        />
      </div>
    );

  // Signed in by a password-reset link: only the set-new-password screen, never
  // the dashboard, until a new password is saved or the user signs out.
  if (user && recovering) return <Navigate to="/reset-password" replace />;

  if (!authed)
    return (
      <LoginScreen
        onAuthed={() => {
          // Nothing to do: the auth listener's new session re-renders this route.
        }}
      />
    );

  const signOutEverywhere = () => {
    void ctxSignOut();
    signOut().catch(() => {});
    resetAnalytics();
  };

  // 2FA comes before anything that needs the venue (onboarding, dashboard).
  if (!wizardOpen && !mfa.state && !mfa.error)
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div
          role="status"
          aria-label="Loading"
          className="h-8 w-8 animate-spin rounded-full border-2 border-muted border-t-foreground"
        />
      </div>
    );
  if (step === "verify" && mfa.state?.factorId)
    return (
      <MfaVerifyScreen
        factorId={mfa.state.factorId}
        email={user?.email}
        onVerified={() => mfa.refresh()}
        onSignOut={signOutEverywhere}
      />
    );

  if (needsOnboarding || wizardOpen)
    return (
      <OnboardingWizard
        onDone={() => {
          if (onboardingKey) writeLocal(onboardingKey, "true");
          setWizardOpen(false);
        }}
      />
    );

  // Owners: set up 2FA (suggested until OWNER_MFA_REQUIRED_FROM, then required).
  if ((step === "enroll-required" || step === "enroll-suggested") && userId)
    return (
      <MfaEnrollScreen
        required={step === "enroll-required"}
        requiredFrom={OWNER_MFA_REQUIRED_FROM}
        onDone={() => mfa.refresh()}
        onSkip={() => {
          snooze(userId);
          setSnoozeTick((t) => t + 1);
        }}
        onSignOut={signOutEverywhere}
      />
    );

  return (
    <Dashboard
      dark={dark}
      onToggleDark={toggleDark}
      onLogout={() => {
        signOutEverywhere();
        track("user_logged_out");
      }}
    />
  );
}

type DeviceType = "PS5" | "PC" | "Racing Rig";
type Status = "Available" | "Occupied";

/* ---------- Membership, loyalty & customers (additive) ---------- */

interface CustomerRecord {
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

interface MembershipPlan {
  id: string;
  name: string;
  price: number;
  duration_days: number;
  discount_percent: number;
  points_multiplier: number;
  free_hours_per_month: number;
  fnb_discount_percent: number;
}

interface LoyaltySettings {
  enabled: boolean;
  pointsPerRupee: number;
  pointValue: number;
  minRedeem: number;
}

const DEFAULT_LOYALTY: LoyaltySettings = {
  enabled: true,
  pointsPerRupee: 1,
  pointValue: 0.5,
  minRedeem: 100,
};

function planBadgeClass(planName?: string | null) {
  const n = (planName ?? "").toLowerCase();
  if (n.includes("platinum"))
    return "bg-purple-100 text-purple-700 dark:bg-purple-500/15 dark:text-purple-300";
  if (n.includes("gold"))
    return "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300";
  if (n.includes("silver")) return "bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300";
  if (n) return "bg-muted text-muted-foreground";
  return "";
}

function planForCustomer(c: CustomerRecord | null, plans: MembershipPlan[]) {
  if (!c?.plan_name) return null;
  return plans.find((p) => p.name === c.plan_name) ?? null;
}

interface FnbItem {
  name: string;
  qty: number;
  price: number; // total price for the line
  /** fnb_items.id, so the line can be removed even if the item left the menu. */
  itemId?: string;
}

interface Station {
  id: string;
  name: string;
  type: DeviceType;
  /** Raw device type name from the database (used for filter pills). */
  deviceTypeName?: string;
  /** How this station bills: fixed time blocks vs. itemized services. */
  billingMode?: "time" | "service" | "custom";
  status: Status;
  customer?: string;
  phone?: string;
  startedAt?: number; // ms timestamp
  billing?: string;
  fnb?: FnbItem[];
  isPaused?: boolean;
  pausedAt?: Date | null;
  totalPausedSeconds?: number;
  /** Per-unit price snapshotted onto the session row when it started. */
  ratePrice?: number;
}

function menuStock(name: string): number {
  return FNB_MENU.find((m) => m.name === name)?.stock ?? Infinity;
}

/** Units of each menu item already committed across all sessions. */
function usedStock(stations: Station[]): Record<string, number> {
  const used: Record<string, number> = {};
  for (const s of stations) {
    for (const i of s.fnb ?? []) used[i.name] = (used[i.name] ?? 0) + i.qty;
  }
  return used;
}

function unitPrice(item: FnbItem): number {
  const menu = FNB_MENU.find((m) => m.name === item.name);
  if (menu) return menu.unit;
  return item.qty > 0 ? Math.round(item.price / item.qty) : 0;
}

const RIG_SLOT_LABEL: Record<string, string> = {
  "Rig 30 min": "30 min slot",
  "Rig 1 hr": "1 hr slot",
  "Rig 1.5 hr": "1.5 hr slot",
  "Rig 2 hr": "2 hr slot",
};

/**
 * Per-unit price for a billing label. The tenant's *live* rate card wins so that
 * edits made in Settings while a session is running immediately flow into live
 * totals and receipts; the session's snapshotted `rate_price` is only a fallback
 * for labels that no longer exist as a rate card. Never a hardcoded constant.
 *
 * extraPlayerSurcharge/resolveCardPrice themselves live in @/lib/billing now
 * (pure math, unit-tested there against a shared fixture table with the
 * edge function's copy) -- this file only does the RateCard[] lookup.
 */
function resolvePriceInfo(
  label: string | undefined,
  ratePrice: number | undefined,
  rateCards: RateCard[] = [],
  playerCount = 1,
  day: number = istDayOfWeek(new Date()),
  deviceType?: string,
): { price: number | null; source: "live" | "snapshot" | "none" } {
  const card = rateCardFor(label, rateCards, deviceType);
  if (card && Number.isFinite(card.pricePerUnit) && card.pricePerUnit > 0) {
    return { price: resolveCardPrice(card, day, playerCount), source: "live" };
  }
  if (typeof ratePrice === "number" && Number.isFinite(ratePrice) && ratePrice > 0) {
    return { price: ratePrice, source: "snapshot" };
  }
  return { price: null, source: "none" };
}

function resolveUnitPrice(
  label: string | undefined,
  ratePrice: number | undefined,
  rateCards: RateCard[] = [],
  playerCount = 1,
  day: number = istDayOfWeek(new Date()),
  deviceType?: string,
): number | null {
  return resolvePriceInfo(label, ratePrice, rateCards, playerCount, day, deviceType).price;
}

/** True when the session row has no usable `rate_price` and pricing is derived live. */
function isRateRecalculated(station: Station, rateCards: RateCard[] = []): boolean {
  if (!station.billing) return false;
  const hasSnapshot =
    typeof station.ratePrice === "number" &&
    Number.isFinite(station.ratePrice) &&
    station.ratePrice > 0;
  return (
    !hasSnapshot &&
    resolvePriceInfo(station.billing, undefined, rateCards, 1, undefined, station.type).price !=
      null
  );
}

function calcCharge(
  billing: string | undefined,
  startedAt: number | undefined,
  now: number,
  opts: {
    ratePrice?: number;
    rateCards?: RateCard[];
    graceMinutes?: number;
    playerCount?: number;
    /**
     * The session's real start time, for day-of-week pricing only. Defaults
     * to `startedAt` -- but `startedAt` itself is sometimes a pause-adjusted
     * "effective" start (see stationTimeCharge), which can land on a
     * different calendar day than when the session truly began after a
     * long overnight pause. Pass the real `station.startedAt` here so day
     * pricing reflects the day the customer actually walked in.
     */
    trueStartedAt?: number;
    /** Station device type, to pick the right card when labels are shared. */
    deviceType?: string;
  } = {},
): number {
  if (!billing || !startedAt) return 0;
  const cards = opts.rateCards ?? [];
  // Day-of-week is locked to when the session actually started, not "now"
  // -- a session that runs past midnight bills at the day it began, same
  // as block/grace math already anchors everything to startedAt.
  const day = istDayOfWeek(opts.trueStartedAt ?? startedAt);
  const card = rateCardFor(billing, cards, opts.deviceType);
  const price = resolveUnitPrice(
    billing,
    opts.ratePrice,
    cards,
    opts.playerCount ?? 1,
    day,
    opts.deviceType,
  );
  if (price == null) return 0;
  const block = blockMinutesFor(billing, card?.unit);
  if (block == null) return price; // flat slot price
  const mins = Math.max(0, (now - startedAt) / 60000);
  const grace = normalizeGrace(card?.gracePeriodMinutes ?? opts.graceMinutes);
  // Same blocksWithGrace formula as supabase/functions/stop-session --
  // cross-check-tested in src/lib/billing.cross-check.test.ts.
  const blocks = blocksWithGrace(mins, block, grace);
  return blocks * price;
}

/** Live time charge for a station, using its stored rate price / live rate cards. */
function stationTimeCharge(
  station: Station,
  now: number,
  rateCards: RateCard[] = [],
  graceMinutes = 0,
  playerCount = 1,
): number {
  const start = station.startedAt ? effectiveStart(station, now) : undefined;
  return calcCharge(station.billing, start, now, {
    ratePrice: station.ratePrice,
    rateCards,
    graceMinutes,
    playerCount,
    trueStartedAt: station.startedAt,
    deviceType: station.type,
  });
}

/**
 * When the next billing block starts for an occupied station.
 * Returns null for flat/slot rates or when there is no usable price.
 */
function nextBlockInfo(
  station: Station,
  now: number,
  rateCards: RateCard[] = [],
  graceMinutes = 0,
  playerCount = 1,
): { block: number; at: number; secondsLeft: number } | null {
  if (!station.billing || !station.startedAt) return null;
  const day = istDayOfWeek(station.startedAt);
  const card = rateCardFor(station.billing, rateCards, station.type);
  const price = resolveUnitPrice(
    station.billing,
    station.ratePrice,
    rateCards,
    playerCount,
    day,
    station.type,
  );
  if (price == null) return null;
  const block = blockMinutesFor(station.billing, card?.unit);
  if (block == null) return null;
  const start = effectiveStart(station, now);
  const graceMs = normalizeGrace(card?.gracePeriodMinutes ?? graceMinutes) * 60000;
  const elapsedMs = Math.max(0, now - start);
  const blockMs = block * 60000;
  const blocksUsed = Math.max(1, Math.ceil(Math.max(0, elapsedMs - graceMs) / blockMs));
  const at = start + graceMs + blocksUsed * blockMs;
  return { block, at, secondsLeft: Math.max(0, Math.round((at - now) / 1000)) };
}

function formatCountdown(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function fnbTotal(items?: FnbItem[]): number {
  return (items ?? []).reduce((sum, i) => sum + i.price, 0);
}

function minutesAgo(mins: number): number {
  return Date.now() - mins * 60 * 1000;
}

const BASE_FILTERS = ["All", "Available", "Occupied"] as const;

function formatElapsed(startedAt: number, now: number): string {
  const diffMs = Math.max(0, now - startedAt);
  const totalMin = Math.floor(diffMs / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  const s = Math.floor((diffMs % 60000) / 1000);
  if (h > 0) return `${h}h ${m.toString().padStart(2, "0")}m ${s.toString().padStart(2, "0")}s`;
  return `${m}m ${s.toString().padStart(2, "0")}s`;
}

/**
 * Start timestamp shifted forward by all paused time, so elapsed/charge
 * calculations ignore pauses. formatElapsed/calcCharge stay untouched.
 */
function effectiveStart(station: Station, now: number): number {
  if (!station.startedAt) return 0;
  const currentPauseSecs =
    station.isPaused && station.pausedAt ? (now - station.pausedAt.getTime()) / 1000 : 0;
  const pausedSecs = (station.totalPausedSeconds ?? 0) + Math.max(0, currentPauseSecs);
  return Math.min(now, station.startedAt + pausedSecs * 1000);
}

/** F&B tab total for a single session. */
function sessionFnbTotal(station: Station): number {
  return fnbTotal(station.fnb);
}

function typeAccent(type: DeviceType) {
  switch (type) {
    case "PS5":
      return {
        icon: Gamepad2,
        dotClass: "bg-station-ps5-accent",
        ringClass: "ring-station-ps5-accent/20",
        tintClass:
          "bg-station-ps5-accent/10 text-station-ps5-accent dark:text-station-ps5-accent/80",
        bgClass: "bg-gradient-to-br from-station-ps5-from to-station-ps5-to",
        borderClass: "border-l-4 border-l-station-ps5-accent",
        label: "PS5",
      };
    case "PC":
      return {
        icon: Monitor,
        dotClass: "bg-station-pc-accent",
        ringClass: "ring-station-pc-accent/20",
        tintClass: "bg-station-pc-accent/10 text-station-pc-accent dark:text-station-pc-accent/80",
        bgClass: "bg-gradient-to-br from-station-pc-from to-station-pc-to",
        borderClass: "border-l-4 border-l-station-pc-accent",
        label: "PC",
      };
    case "Racing Rig":
      return {
        icon: Car,
        dotClass: "bg-station-rig-accent",
        ringClass: "ring-station-rig-accent/20",
        tintClass:
          "bg-station-rig-accent/10 text-station-rig-accent dark:text-station-rig-accent/80",
        bgClass: "bg-gradient-to-br from-station-rig-from to-station-rig-to",
        borderClass: "border-l-4 border-l-station-rig-accent",
        label: "Rig",
      };
  }
}

function Dashboard({
  dark,
  onToggleDark,
  onLogout,
}: {
  dark: boolean;
  onToggleDark: () => void;
  onLogout: () => void;
}) {
  const { user: authUser, profile: authProfile } = useAuth();
  const [stations, setStations] = useState<Station[]>([]);
  const [stationsError, setStationsError] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>("All");
  const [booted, setBooted] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [selected, setSelected] = useState<Station | null>(null);
  const [detailsInitialView, setDetailsInitialView] = useState<"details" | "bill">("details");
  const [activeNav, setActiveNav] = useState<NavKey>("stations");
  const [stationsSubTab, setStationsSubTab] = useState<"live" | "history">("live");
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

  // "Welcome back" comfort check-in for returning users (skipped for brand-new
  // accounts — the onboarding wizard + welcome toasts already cover those).
  const [comfortCheckInOpen, setComfortCheckInOpen] = useState(false);
  const comfortCheckInChecked = useRef(false);
  useEffect(() => {
    if (comfortCheckInChecked.current) return;
    const uid = authUser?.id ?? null;
    if (!uid) return;
    comfortCheckInChecked.current = true;
    if (
      shouldShowComfortCheckIn({ userId: uid, profileCreatedAt: authProfile?.created_at ?? null })
    ) {
      setComfortCheckInOpen(true);
    }
  }, [authUser?.id, authProfile?.created_at]);
  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [modules, setModules] = useState<ModuleState[]>(DEFAULT_MODULES);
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
  const invoiceSeq = useRef(42);
  const [shiftOpen, setShiftOpen] = useState(false);
  const [shift, setShift] = useState<ShiftState | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [transferOpen, setTransferOpen] = useState(false);
  const nextInvoiceNumber = () => `INV-${String(invoiceSeq.current++).padStart(4, "0")}`;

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
          status: occupied ? "Occupied" : "Available",
          customer: active?.customer_name ?? undefined,
          startedAt: active?.started_at ? new Date(active.started_at).getTime() : undefined,
          billing: active?.rate_label ?? undefined,
          ratePrice:
            active?.rate_price != null && Number.isFinite(Number(active.rate_price))
              ? Number(active.rate_price)
              : undefined,
          totalPausedSeconds: Number(active?.total_paused_seconds ?? 0),
          isPaused: active?.status === "paused",
          pausedAt: openPause ? new Date(openPause.paused_at) : null,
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

  // Load rate cards from Supabase; keep defaults on failure.
  useEffect(() => {
    let cancelled = false;
    fetchActiveRateCards()
      .then((cards) => {
        if (cancelled || !cards || cards.length === 0) return;
        setRateCards((cards as any[]).map((c) => mapRateCardRow(c)));
      })
      .catch((err) => {
        console.warn("[Supabase] Rate card fetch failed, using mock data:", err?.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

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

  /* ---- Customers, membership & loyalty ---- */
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [loyalty, setLoyalty] = useState<LoyaltySettings>(DEFAULT_LOYALTY);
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
    settingsApi
      .fetchTenant()
      .then((t) => {
        if (!t) return;
        // The bill reads tax/grace/currency from cafeProfile. It used to keep the
        // built-in default (tax ON, 18%) until Settings was opened, so a venue with
        // GST switched off still saw 18% on every bill after a page load.
        setCafeProfile((prev) => settingsApi.tenantToProfile(t, prev));
        setLoyalty({
          enabled: t.loyalty_enabled ?? DEFAULT_LOYALTY.enabled,
          pointsPerRupee: Number(t.points_per_rupee ?? DEFAULT_LOYALTY.pointsPerRupee),
          pointValue: Number(t.points_redemption_value ?? DEFAULT_LOYALTY.pointValue),
          minRedeem: Number(t.min_redeem_points ?? DEFAULT_LOYALTY.minRedeem),
        });
      })
      .catch((err) =>
        console.warn("[Supabase] Loyalty settings fetch failed, using defaults:", err?.message),
      );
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
      .filter((m) => m.enabled && m.key !== "sessions")
      .map((m) => {
        const def = MODULE_DEFS[m.key];
        return { key: def.key, label: def.label, icon: def.icon };
      });
  }, [modules]);

  const moduleConfigId = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const cfg = await settingsApi.fetchModuleConfig();
        if (!cfg || cancelled) return;
        moduleConfigId.current = cfg.id;
        if (Array.isArray(cfg.modules) && cfg.modules.length > 0) {
          setModules(cfg.modules as ModuleState[]);
        }
      } catch (err) {
        console.warn("[Supabase] Module config fetch failed:", (err as Error)?.message);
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
    if (!enabled && activeNav === key) setActiveNav("stations");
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
  ): Promise<boolean> => {
    const stationRow = stations.find((s) => s.id === stationId);
    const stationBillingMode = stationRow?.billingMode ?? "time";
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
    let linked: CustomerRecord | null = found ?? null;
    if (!found?.id) {
      try {
        const created: any = await createCustomer(customer, phone || undefined);
        if (created?.id) {
          linked = {
            id: String(created.id),
            customer_name_enc: customer,
            customer_phone_enc: phone || null,
            total_sessions: 0,
            total_spent: 0,
            loyalty_points: 0,
            last_visit: "Just now",
            active_membership_id: null,
            plan_name: null,
          };
          setCustomers((prev) => [linked as CustomerRecord, ...prev]);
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
              ratePrice:
                row.rate_price != null && Number.isFinite(stored) ? stored : startRatePrice,
              isPaused: false,
              pausedAt: null,
              totalPausedSeconds: 0,
              fnb: undefined,
            }
          : s,
      ),
    );
    setStationStatus(stationId, "occupied").catch((err) =>
      console.warn("[Supabase] Station status update failed:", (err as Error)?.message),
    );
    setSelected(null);
    const memberPlan = planForCustomer(linked, plans);
    track("session_started", {
      station_id: stationId,
      station_name: stationName,
      device_type: stationRow?.type,
      billing_type: billingLabel,
      customer_name: customer,
      member_plan: memberPlan?.name ?? null,
    });
    toast.success("Session started", {
      description: `${stationName} · ${customer} · ${billingLabel}${
        memberPlan ? ` · ${memberPlan.name} member` : ""
      }`,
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

  /** "Cancel Session (no charge)": a ₹0 void, or an error -- never a bill. */
  const handleEnd = async (stationId: string, stationName: string): Promise<boolean> => {
    const sessionId = sessionIdFor(sessionIds.current, stationId);
    const result = await cancelSessionNoCharge(sessionId, stationId, voidSession);
    if (!result.ok) {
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
    toast.success(result.alreadyClosed ? "Session was already closed" : "Session cancelled", {
      description: `${stationName} is now available. No charge.`,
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
      toast.warning(`Billed ₹${finalAmount}, but the screen showed ₹${amount}`, {
        description: "The invoice uses the billed amount. Please check with the customer.",
        duration: 15000,
      });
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
    toast.success(`Session ended. ₹${finalAmount} collected via ${method}`, {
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
      nextInvoiceNumber(),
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

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const filtered = useMemo(() => {
    return stations.filter((s) => {
      if (filter === "All") return true;
      if (filter === "Available" || filter === "Occupied") return s.status === filter;
      return (s.deviceTypeName ?? s.type) === filter;
    });
  }, [stations, filter]);

  const stationsView = (
    <>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Stations</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {stations.filter((s) => s.status === "Occupied").length} of {stations.length} in use
        </p>
      </div>

      {/* Filter bar */}
      <div className="sticky top-14 z-20 -mx-4 mb-6 flex gap-1.5 overflow-x-auto border-b border-border/60 bg-background/80 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/60 sm:static sm:mx-0 sm:flex-wrap sm:overflow-visible sm:border-0 sm:bg-transparent sm:px-0 sm:py-0 sm:backdrop-blur-none">
        {filters.map((f) => {
          const active = filter === f;
          return (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className="relative z-10 min-h-9 shrink-0 rounded-full px-4 py-2 text-sm font-medium transition-colors"
            >
              {active && (
                <motion.div
                  layoutId="station-filter"
                  className="absolute inset-0 rounded-full bg-foreground"
                  transition={{ type: "spring", stiffness: 400, damping: 30 }}
                />
              )}
              <span
                className={cn(
                  "relative",
                  active ? "text-background" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {f}
              </span>
            </button>
          );
        })}
      </div>

      <StationStatBar
        stations={stations}
        todayRevenue={todayRevenue}
        shiftActive={!!shift}
        sessionCustomers={sessionCustomers}
        onToggleShift={() => setShiftOpen((v) => !v)}
        onTransfer={() => {
          if (stations.every((s) => s.status !== "Occupied")) {
            toast("No active sessions to transfer");
            return;
          }
          setTransferOpen(true);
        }}
      />

      {/* Grid */}
      {booted && stationsError ? (
        <div className="mt-12 flex flex-col items-center gap-3 text-center">
          <AlertCircle className="h-8 w-8 text-muted-foreground" />
          <p className="max-w-sm text-sm text-muted-foreground">{stationsError}</p>
          <Button variant="outline" size="sm" onClick={() => void refetchStations()}>
            Retry
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {!booted
            ? Array.from({ length: 8 }).map((_, i) => <StationCardSkeleton key={i} />)
            : filtered.map((s) => (
                <motion.div
                  key={s.id}
                  layout
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  whileHover={{ y: -4, transition: { duration: 0.15 } }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                >
                  <StationCard
                    station={s}
                    now={now}
                    rateCards={rateCards}
                    graceMinutes={cafeProfile.gracePeriodMinutes}
                    playerCount={1 + (sessionPlayers[s.id]?.length ?? 0)}
                    taxLabel={
                      cafeProfile.taxEnabled && Number(cafeProfile.taxRate) > 0
                        ? cafeProfile.taxLabel || "tax"
                        : undefined
                    }
                    onClick={() => {
                      setDetailsInitialView("details");
                      setSelected(s);
                    }}
                    onBill={() => {
                      setDetailsInitialView("bill");
                      setSelected(s);
                    }}
                    onPause={() => handlePause(s.id)}
                    onResume={() => handleResume(s.id)}
                    onAddItem={() => setAddItemsFor(s.id)}
                    onAddPlayers={() => setPlayersFor(s.id)}
                  />
                </motion.div>
              ))}
        </div>
      )}

      {booted &&
        !stationsError &&
        filtered.length === 0 &&
        (stations.length === 0 ? (
          <EmptyStationsState
            onRefresh={() => refetchStations()}
            onGoToSettings={() => setActiveNav("settings")}
          />
        ) : (
          <div className="mt-12 text-center text-sm text-muted-foreground">
            No stations match this filter.
          </div>
        ))}
    </>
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
          <div className="flex items-center justify-between gap-4 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="icon"
                className="md:hidden"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open menu"
              >
                <Menu className="h-4 w-4" />
              </Button>
              <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-foreground text-background">
                <Receipt className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-base font-bold tracking-tight">BYOB</div>
              </div>
            </div>
            <div className="flex items-center gap-2">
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
              />
            </SheetContent>
          </Sheet>

          <main className="min-w-0 flex-1 px-4 py-6 pb-24 sm:px-6 sm:py-8 md:pb-8">
            <div className="mx-auto max-w-7xl">
              <AnimatePresence mode="wait">
                {activeNav === "stations" ? (
                  <MotionWrapper id="stations">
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
                    />
                  </MotionWrapper>
                ) : activeNav === "settings" ? (
                  <MotionWrapper id="settings">
                    <SettingsPage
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
                    <AnalyticsView />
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

        {authUser?.id && (
          <ComfortCheckInModal
            open={comfortCheckInOpen}
            onOpenChange={setComfortCheckInOpen}
            userId={authUser.id}
          />
        )}

        <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
          <DialogContent className="sm:max-w-lg">
            {selected?.status === "Available" ? (
              <StartSessionForm
                station={selected}
                rateCards={rateCards}
                onCancel={() => setSelected(null)}
                onStart={handleStart}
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
                now={now}
                players={sessionPlayers[selected.id] ?? []}
                onRemovePlayer={(i) => void handleRemovePlayer(selected.id, i)}
                onResume={() => handleResume(selected.id)}
                onClose={() => setSelected(null)}
                onUpdateFnb={(items) => handleUpdateFnb(selected.id, items)}
                fnbUsed={usedStock(stations)}
                customer={sessionCustomers[selected.id] ?? null}
                plan={planForCustomer(sessionCustomers[selected.id] ?? null, plans)}
                loyalty={loyalty}
                onCancelSession={async () => {
                  if (await handleEnd(selected.id, selected.name)) setSelected(null);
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
                    <div className="h-5 w-1/2 animate-pulse rounded bg-muted" />
                    <div className="h-3 w-2/3 animate-pulse rounded bg-muted" />
                    <div className="h-24 animate-pulse rounded-lg bg-muted" />
                    <div className="h-3 w-1/3 animate-pulse rounded bg-muted" />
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
          now={now}
          onTransfer={handleTransfer}
        />
      </div>
    </TooltipProvider>
  );
}

function SidebarNav({
  expanded,
  mobile = false,
  onToggle,
  active,
  onSelect,
  items,
}: {
  expanded: boolean;
  mobile?: boolean;
  onToggle?: () => void;
  active: NavKey;
  onSelect: (key: NavKey) => void;
  items: NavItem[];
}) {
  return (
    <nav className="flex h-full flex-col py-3">
      {!mobile && onToggle && (
        <div className={cn("mb-2 flex px-2", expanded ? "justify-end" : "justify-center")}>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={onToggle}
            aria-label={expanded ? "Collapse sidebar" : "Expand sidebar"}
          >
            {expanded ? (
              <PanelLeftClose className="h-4 w-4" />
            ) : (
              <PanelLeftOpen className="h-4 w-4" />
            )}
          </Button>
        </div>
      )}

      <div className="flex-1 space-y-1 px-2">
        {items.map((item) => (
          <SidebarItem
            key={item.key}
            item={item}
            expanded={expanded}
            active={active === item.key}
            onClick={() => onSelect(item.key)}
          />
        ))}
        <SidebarItem
          item={REWARDS_NAV}
          expanded={expanded}
          active={active === REWARDS_NAV.key}
          onClick={() => onSelect(REWARDS_NAV.key)}
        />
      </div>

      <div className="my-2 mx-2 border-t border-border" />

      <div className="space-y-1 px-2">
        <SidebarItem
          item={CUSTOMERS_NAV}
          expanded={expanded}
          active={active === CUSTOMERS_NAV.key}
          onClick={() => onSelect(CUSTOMERS_NAV.key)}
        />
        <WhatsNewMenu expanded={expanded} />
        <SidebarItem
          item={SETTINGS_NAV}
          expanded={expanded}
          active={active === SETTINGS_NAV.key}
          onClick={() => onSelect(SETTINGS_NAV.key)}
        />
      </div>
    </nav>
  );
}

function SidebarItem({
  item,
  expanded,
  active,
  onClick,
}: {
  item: NavItem;
  expanded: boolean;
  active: boolean;
  onClick: () => void;
}) {
  const Icon = item.icon;
  const button = (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "relative flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors",
        expanded ? "justify-start" : "justify-center",
        active ? "text-primary" : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
      )}
      aria-label={item.label}
      aria-current={active ? "page" : undefined}
    >
      {active && (
        <motion.div
          layoutId="sidebar-active"
          className="absolute inset-0 rounded-lg bg-primary/10"
          transition={{ type: "spring", stiffness: 350, damping: 30 }}
        />
      )}
      <Icon className="relative h-4 w-4 shrink-0" />
      {expanded && <span className="relative truncate">{item.label}</span>}
    </button>
  );

  if (expanded) return button;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent side="right">{item.label}</TooltipContent>
    </Tooltip>
  );
}

function StationStatBar({
  stations,
  todayRevenue,
  shiftActive,
  onToggleShift,
  onTransfer,
  sessionCustomers = {},
}: {
  stations: Station[];
  todayRevenue?: number | null;
  shiftActive?: boolean;
  onToggleShift?: () => void;
  onTransfer?: () => void;
  sessionCustomers?: Record<string, CustomerRecord>;
}) {
  const [showRevenue, setShowRevenue] = useState(false);
  const [addonOpen, setAddonOpen] = useState(false);
  const typeColors: Record<string, string> = {
    PS5: "#3b82f6",
    PC: "#f97316",
    "Racing Rig": "#8b5cf6",
  };
  const fallbackPalette = ["#10b981", "#ec4899", "#eab308", "#06b6d4", "#f43f5e"];
  const counts = Array.from(new Set(stations.map((s) => s.deviceTypeName || s.type))).map(
    (t, i) => ({
      type: t,
      count: stations.filter((s) => (s.deviceTypeName || s.type) === t).length,
      color: typeColors[t] ?? fallbackPalette[i % fallbackPalette.length],
    }),
  );

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/40 bg-card/80 px-5 py-3 shadow-sm backdrop-blur-sm">
      <div className="flex flex-wrap items-center gap-2">
        {counts.map((c) => (
          <span
            key={c.type}
            className="inline-flex items-center gap-1.5 rounded-full bg-muted/50 px-3 py-1 text-xs font-medium text-muted-foreground"
          >
            <span className="h-2 w-2 rounded-full" style={{ background: c.color }} />
            {c.type}: <span className="font-semibold tabular-nums text-foreground">{c.count}</span>
          </span>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setShowRevenue((v) => !v)}
          className="flex items-center gap-2 rounded-full px-3 py-1 transition-colors hover:bg-muted"
        >
          <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Revenue
          </span>
          <span className="text-sm font-semibold tabular-nums">
            {showRevenue
              ? todayRevenue != null
                ? `₹${todayRevenue.toLocaleString("en-IN")}`
                : "…"
              : "₹*****"}
          </span>
          {showRevenue ? (
            <EyeOff className="h-4 w-4 text-muted-foreground" />
          ) : (
            <Eye className="h-4 w-4 text-muted-foreground" />
          )}
        </button>

        <div className="h-5 w-px bg-border" />

        <Button
          variant="outline"
          size="sm"
          className={cn(
            "h-8 gap-1.5 rounded-full text-xs",
            !shiftActive && "animate-pulse border-amber-500/40 text-amber-600 dark:text-amber-400",
          )}
          onClick={() => onToggleShift?.()}
        >
          <Clock className="h-3.5 w-3.5" />
          Shift
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="h-8 gap-1.5 rounded-full border-emerald-500/30 text-xs text-emerald-600 hover:bg-emerald-500/10 dark:border-emerald-400/30 dark:text-emerald-400"
          onClick={() => setAddonOpen(true)}
        >
          <ShoppingBag className="h-3.5 w-3.5" />
          Add-Ons
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="h-8 gap-1.5 rounded-full text-xs"
          onClick={() => (onTransfer ? onTransfer() : toast("Transfer Stations coming soon"))}
        >
          <ArrowLeftRight className="h-3.5 w-3.5" />
          Transfer
        </Button>
      </div>

      <AddonsDialog
        open={addonOpen}
        onOpenChange={setAddonOpen}
        stations={stations}
        sessionCustomers={sessionCustomers}
      />
    </div>
  );
}

/** Standalone add-on sale dialog (tenant services, not F&B). */
function AddonsDialog({
  open,
  onOpenChange,
  stations,
  sessionCustomers = {},
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  stations: Station[];
  sessionCustomers?: Record<string, CustomerRecord>;
}) {
  const [cats, setCats] = useState<ServiceCategory[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lines, setLines] = useState<SessionService[]>([]);
  const [attachStation, setAttachStation] = useState<string>("");
  const [method, setMethod] = useState<"cash" | "upi" | "card">("cash");
  const [busy, setBusy] = useState(false);

  // Reset transient state whenever the dialog opens.
  useEffect(() => {
    if (!open) return;
    setLines([]);
    setAttachStation("");
    setMethod("cash");
    setLoadError(null);
    setLoading(true);
    let active = true;
    Promise.all([fetchServiceCategories(), fetchServices()])
      .then(([c, s]) => {
        if (!active) return;
        setCats(c);
        setServices(s);
      })
      .catch((err) => {
        if (!active) return;
        console.error("[Supabase] add-on services fetch failed:", err);
        setLoadError("Could not load your services.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open]);

  const occupied = stations.filter((s) => s.status === "Occupied");
  const linkedCustomer = attachStation ? sessionCustomers[attachStation] : undefined;
  const customerId = linkedCustomer?.id ?? null;
  const total = servicesTotal(lines);

  const handleAdd = (service: Service) => {
    setLines((prev) => addServiceLine(prev, service));
  };
  const handleRemove = (serviceId: string) => {
    setLines((prev) => prev.filter((l) => l.serviceId !== serviceId));
  };

  const handleConfirm = async () => {
    if (lines.length === 0 || busy) return;
    setBusy(true);
    try {
      const result = await recordAddonSale(
        lines.map((l) => ({ serviceId: l.serviceId, quantity: l.quantity })),
        method,
        customerId,
      );
      track("fnb_checkout", {
        source: "addons_dialog",
        item_count: lines.length,
        total,
        payment_method: method,
        attached_to_session: !!attachStation,
      });
      toast.success("Add-on sale complete", {
        description: result?.invoice_number
          ? `Invoice ${result.invoice_number} · ₹${result.total}`
          : `₹${total} (${method})`,
      });
      onOpenChange(false);
    } catch (err) {
      console.error("[Supabase] record_addon_sale failed:", err);
      toast.error((err as Error)?.message || "Could not complete the add-on sale");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add-On Sale</DialogTitle>
          <DialogDescription>
            Sell tenant add-on services. A standalone invoice is generated on confirm.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center justify-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : loadError ? (
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <AlertCircle className="h-7 w-7 text-muted-foreground" />
            <p className="max-w-sm text-sm text-muted-foreground">{loadError}</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setLoadError(null);
                setLoading(true);
                Promise.all([fetchServiceCategories(), fetchServices()])
                  .then(([c, s]) => {
                    setCats(c);
                    setServices(s);
                  })
                  .catch(() => setLoadError("Could not load your services."))
                  .finally(() => setLoading(false));
              }}
            >
              Retry
            </Button>
          </div>
        ) : services.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <ShoppingBag className="h-7 w-7 text-muted-foreground" />
            <p className="max-w-sm text-sm text-muted-foreground">
              You haven't set up any add-on services yet.
            </p>
            <p className="text-xs text-muted-foreground">
              Add services under <span className="font-medium">Settings → Services</span> to start
              selling add-ons here.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <SelectedServices items={lines} onRemove={handleRemove} />
            <ServicePicker categories={cats} services={services} onAdd={handleAdd} />

            {occupied.length > 0 && (
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">
                  Attach to active session (optional)
                </Label>
                <Select
                  value={attachStation}
                  onValueChange={(v) => setAttachStation(v === "none" ? "" : v)}
                >
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder="Walk-in (no session)" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Walk-in (no session)</SelectItem>
                    {occupied.map((s) => {
                      const cust = sessionCustomers[s.id];
                      const label = cust
                        ? `${s.name} · ${cust.customer_name_enc}`
                        : `${s.name} · ${s.customer ?? "Walk-in"}`;
                      return (
                        <SelectItem key={s.id} value={s.id}>
                          {label}
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
                {linkedCustomer && (
                  <p className="text-xs text-muted-foreground">
                    Customer: {linkedCustomer.customer_name_enc}
                    {linkedCustomer.customer_phone_enc
                      ? ` · ${maskPhone(linkedCustomer.customer_phone_enc)}`
                      : ""}
                    {linkedCustomer.plan_name ? ` · ${linkedCustomer.plan_name}` : ""}
                  </p>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Payment method</Label>
              <div className="flex flex-wrap gap-1.5">
                {(["cash", "upi", "card"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMethod(m)}
                    className={cn(
                      "min-h-8 rounded-full px-3 py-1.5 text-xs font-medium capitalize transition-colors",
                      method === m
                        ? "bg-foreground text-background"
                        : "bg-muted text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm font-semibold">
              <span>Total</span>
              <span className="tabular-nums">₹{total}</span>
            </div>
          </div>
        )}

        {!loading && !loadError && services.length > 0 && (
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={handleConfirm} disabled={busy || lines.length === 0}>
              {busy ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Processing…
                </>
              ) : (
                `Confirm · ₹${total}`
              )}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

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

function RewardsView({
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
  const [tab, setTab] = useState("plans");
  const [editing, setEditing] = useState<MembershipPlan | null>(null);
  const [draft, setDraft] = useState<LoyaltySettings>(loyalty);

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
    if (!editing.name.trim()) {
      toast.error("Plan name is required");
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
                      <span className="text-lg font-semibold tabular-nums">₹{p.price}</span>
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
                        onClick={async () => {
                          if (!window.confirm(`Delete the ${p.name} plan?`)) return;
                          try {
                            await onDeletePlan(p.id);
                            toast.success(`${p.name} removed`);
                          } catch (err) {
                            toast.error((err as Error)?.message || "Could not remove plan");
                          }
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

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
                        ["price", "Price ₹"],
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
                    ["pointsPerRupee", "Points per ₹1 spent", 0.1],
                    ["pointValue", "₹ value per point", 0.1],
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
                  A ₹500 bill earns{" "}
                  <span className="font-medium text-foreground">
                    {Math.floor(500 * draft.pointsPerRupee)} pts
                  </span>{" "}
                  (worth ₹{Math.round(500 * draft.pointsPerRupee * draft.pointValue)}).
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

              <div className="flex justify-end">
                <Button
                  onClick={async () => {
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

const CATEGORY_ICONS: Record<string, ComponentType<{ className?: string }>> = {
  All: LayoutGrid,
  Beverages: Coffee,
  Snacks: Sandwich,
  Combos: Package,
};

function categoryIcon(key: string): ComponentType<{ className?: string }> {
  return CATEGORY_ICONS[key] ?? Package;
}

type QuickSaleMethod = "Cash" | "UPI" | "Free";

function FnbQuickSalePanel({
  stations,
  onUpdateFnb,
  sessionIdFor,
}: {
  stations: Station[];
  onUpdateFnb: (stationId: string, items: FnbItem[]) => void;
  sessionIdFor?: (stationId: string) => string;
}) {
  const { menu, loading: menuLoading, error: menuError, reload } = useFnbMenu();
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<"menu" | "checkout" | "done">("menu");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<"All" | MenuCategory>("All");
  const [attachTo, setAttachTo] = useState<string>("standalone");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [method, setMethod] = useState<QuickSaleMethod>("Cash");
  const [receipt, setReceipt] = useState<{
    total: number;
    method: QuickSaleMethod | null;
    station?: string;
  } | null>(null);

  const occupied = stations.filter((s) => s.status === "Occupied");
  const attachedStation = occupied.find((s) => s.id === attachTo);

  const categories: ("All" | MenuCategory)[] = [
    "All",
    ...Array.from(new Set(menu.map((m) => m.category))),
  ];

  // menuStock is the database's remaining stock, already net of every open tab;
  // only this cart is still unsaved (audit M9: open tabs used to be subtracted twice).
  const availableFor = (name: string) => Math.max(0, menuStock(name) - (cart[name] ?? 0));

  const visible = soldOutLast(
    menu.filter(
      (m) =>
        (category === "All" || m.category === category) &&
        m.name.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  );

  const cartLines = Object.entries(cart)
    .filter(([, q]) => q > 0)
    .map(([name, qty]) => {
      const entry = menu.find((m) => m.name === name);
      const unit = entry?.unit ?? 0;
      return {
        name,
        qty,
        unit,
        total: unit * qty,
        id: entry?.id ?? "",
        stock: entry?.stock ?? 0,
        category: entry?.category ?? "Other",
      };
    });
  const cartCount = cartLines.reduce((a, l) => a + l.qty, 0);
  const cartTotal = cartLines.reduce((a, l) => a + l.total, 0);

  const add = (name: string) => {
    if (availableFor(name) <= 0) {
      toast.error(`${name} is out of stock`);
      return;
    }
    setCart((c) => ({ ...c, [name]: (c[name] ?? 0) + 1 }));
  };

  const dec = (name: string) =>
    setCart((c) => {
      const next = { ...c, [name]: (c[name] ?? 0) - 1 };
      if (next[name] <= 0) delete next[name];
      return next;
    });

  const resetOrder = () => {
    setCart({});
    setMethod("Cash");
    setView("menu");
  };

  const confirm = async () => {
    if (cartLines.length === 0 || busy) return;
    setBusy(true);
    try {
      if (attachedStation) {
        const sessionId = sessionIdFor?.(attachedStation.id) ?? attachedStation.id;
        for (const line of cartLines) {
          if (!line.id) throw new Error(`${line.name} is missing from the menu`);
          await addSessionOrder(sessionId, line.id, line.qty);
        }
        const existing = attachedStation.fnb ?? [];
        const merged: FnbItem[] = [...existing.map((i) => ({ ...i }))];
        for (const line of cartLines) {
          const hit = merged.find((i) => i.name === line.name);
          if (hit) {
            hit.qty += line.qty;
            hit.price = hit.qty * line.unit;
          } else {
            merged.push({ name: line.name, qty: line.qty, price: line.total });
          }
        }
        onUpdateFnb(attachedStation.id, merged);
        setReceipt({ total: cartTotal, method: null, station: attachedStation.name });
        toast.success(`₹${cartTotal} added to ${attachedStation.name}`);
      } else {
        await recordStandaloneSale(
          cartLines.map((l) => ({
            id: l.id,
            name: l.name,
            category: l.category,
            quantity: l.qty,
            price: l.unit,
            currentStock: l.stock,
          })),
          method.toLowerCase() as "cash" | "upi" | "card",
        );
        setReceipt({ total: cartTotal, method });
        toast.success("Order complete!", { description: `₹${cartTotal} (${method})` });
      }
      track("fnb_checkout", {
        item_count: cartLines.length,
        total: cartTotal,
        payment_method: attachedStation ? null : method,
        attached_to_session: !!attachedStation,
        items: cartLines.map((l) => ({ name: l.name, qty: l.qty, price: l.total })),
      });
      setCart({});
      setView("done");
      await reload();
    } catch (err) {
      console.error("[Supabase] F&B checkout failed:", err);
      toast.error((err as Error)?.message || "Could not complete the order");
    } finally {
      setBusy(false);
    }
  };

  if (view === "done" && receipt) {
    return (
      <div className="mx-auto max-w-md py-10 text-center animate-fade-in">
        <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-500/15 text-emerald-500 animate-scale-in">
          <Check className="h-8 w-8" />
        </div>
        <h2 className="mt-4 text-xl font-semibold tracking-tight">
          {receipt.station ? "Added to session!" : "Sale complete!"}
        </h2>
        <p className="mt-2 text-3xl font-bold tabular-nums">₹{receipt.total}</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {receipt.station ? `Charged to ${receipt.station}` : `Paid by ${receipt.method}`}
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <Button onClick={resetOrder}>New Order</Button>
          <Button variant="outline" onClick={resetOrder}>
            Back to Menu
          </Button>
        </div>
      </div>
    );
  }

  if (view === "checkout") {
    return (
      <div className="mx-auto max-w-2xl animate-fade-in">
        <button
          type="button"
          onClick={() => setView("menu")}
          className="flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> Back to menu
        </button>

        <h1 className="mt-4 text-2xl font-semibold tracking-tight">Checkout</h1>
        {attachedStation && (
          <p className="mt-1 text-sm text-muted-foreground">
            Adding to {attachedStation.name} — {attachedStation.customer}
          </p>
        )}

        <Card className="mt-5">
          <CardContent className="p-0">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-2.5 font-medium">Item</th>
                  <th className="px-4 py-2.5 text-center font-medium">Qty</th>
                  <th className="px-4 py-2.5 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody>
                {cartLines.map((l) => (
                  <tr key={l.name} className="border-t border-border">
                    <td className="px-4 py-2.5">{l.name}</td>
                    <td className="px-4 py-2.5 text-center tabular-nums">{l.qty}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">₹{l.total}</td>
                  </tr>
                ))}
                <tr className="border-t border-border bg-muted/30">
                  <td className="px-4 py-3 font-medium" colSpan={2}>
                    Total
                  </td>
                  <td className="px-4 py-3 text-right text-lg font-bold tabular-nums">
                    ₹{cartTotal}
                  </td>
                </tr>
              </tbody>
            </table>
          </CardContent>
        </Card>

        {!attachedStation && (
          <div className="mt-5 space-y-2">
            <Label>Payment method</Label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { key: "Cash", icon: Banknote },
                  { key: "UPI", icon: Smartphone },
                  { key: "Free", icon: Gift },
                ] as const
              ).map(({ key, icon: Icon }) => {
                const active = method === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setMethod(key)}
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
        )}

        <Button
          className="mt-6 w-full"
          size="lg"
          onClick={() => void confirm()}
          disabled={cartLines.length === 0 || busy}
        >
          {attachedStation ? "Add to session" : `Confirm — ₹${cartTotal}`}
        </Button>
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">F&amp;B Quick Sale</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Sell snacks and drinks, standalone or add to an active session
        </p>
      </div>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search items…"
            className="pl-9"
            aria-label="Search menu items"
          />
        </div>
        <Select value={attachTo} onValueChange={setAttachTo}>
          <SelectTrigger className="sm:w-[260px]" aria-label="Attach to">
            <SelectValue placeholder="Attach to" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="standalone">Standalone sale</SelectItem>
            {occupied.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                Add to {s.name} ({s.customer})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="mb-5 flex flex-wrap gap-2">
        {categories.map((key) => {
          const Icon = categoryIcon(key);
          const active = category === key;
          const count = key === "All" ? menu.length : menu.filter((m) => m.category === key).length;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setCategory(key)}
              className={cn(
                "relative z-10 flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-medium transition-colors",
                active
                  ? "border-primary"
                  : "border-border bg-background hover:border-foreground/40",
              )}
            >
              {active && (
                <motion.div
                  layoutId="fnb-category"
                  className="absolute inset-0 rounded-full bg-primary"
                  transition={{ type: "spring", stiffness: 400, damping: 30 }}
                />
              )}
              <Icon
                className={cn(
                  "relative h-4 w-4",
                  active ? "text-primary-foreground" : "text-muted-foreground",
                )}
              />
              <span
                className={cn(
                  "relative",
                  active ? "text-primary-foreground" : "text-muted-foreground",
                )}
              >
                {key}
              </span>
              <span
                className={cn(
                  "relative rounded-full px-1.5 text-[10px] tabular-nums",
                  active
                    ? "bg-primary-foreground/20 text-primary-foreground"
                    : "bg-muted text-muted-foreground",
                )}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex gap-6">
        <div className="min-w-0 flex-1">
          {menuError && (
            <div className="mb-4 flex items-center justify-between rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm">
              <span className="text-destructive">{menuError}</span>
              <Button size="sm" variant="outline" onClick={() => void reload()}>
                Retry
              </Button>
            </div>
          )}
          {menuLoading && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="h-24 animate-pulse rounded-xl bg-muted" />
              ))}
            </div>
          )}
          {!menuLoading && !menuError && menu.length === 0 && (
            <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
              No menu items yet. Add items to your F&amp;B menu to start selling.
            </div>
          )}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {visible.map((m, index) => {
              const inCart = cart[m.name] ?? 0;
              const left = availableFor(m.name);
              const soldOut = menuStock(m.name) <= 0;
              const maxedInCart = !soldOut && left <= 0;
              const disabled = soldOut || maxedInCart;
              const lowStock = !disabled && left <= 3;
              return (
                <motion.div
                  key={m.name}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.03 }}
                  whileHover={disabled ? undefined : { scale: 1.02 }}
                  whileTap={disabled ? undefined : { scale: 0.98 }}
                >
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => add(m.name)}
                    title={
                      soldOut
                        ? `${m.name} is out of stock`
                        : maxedInCart
                          ? `All remaining ${m.name} is already in the cart`
                          : undefined
                    }
                    className={cn(
                      "relative h-full w-full rounded-xl border border-border bg-card p-4 text-left transition-all",
                      disabled
                        ? "cursor-not-allowed opacity-50"
                        : "hover:border-foreground/30 hover:shadow-md",
                      lowStock && "border-amber-500/50",
                    )}
                  >
                    {(soldOut || maxedInCart) && (
                      <span
                        className={cn(
                          "absolute right-2 top-2 rotate-6 rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
                          soldOut
                            ? "bg-destructive/15 text-destructive"
                            : "bg-amber-500/15 text-amber-600 dark:text-amber-400",
                        )}
                      >
                        {soldOut ? "Out of stock" : "Max in cart"}
                      </span>
                    )}
                    {inCart > 0 && (
                      <span className="absolute -right-2 -top-2 grid h-6 w-6 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                        {inCart}
                      </span>
                    )}
                    <div className="text-sm font-medium">{m.name}</div>
                    <div className="mt-1 text-base font-semibold tabular-nums text-primary">
                      ₹{m.unit}
                    </div>
                    <div
                      className={cn(
                        "mt-1 text-xs tabular-nums",
                        soldOut
                          ? "text-destructive"
                          : lowStock || maxedInCart
                            ? "text-amber-600 dark:text-amber-400"
                            : "text-muted-foreground",
                      )}
                    >
                      {soldOut
                        ? "Out of stock"
                        : maxedInCart
                          ? "All stock in cart"
                          : lowStock
                            ? `Only ${left} left`
                            : `${left} left`}
                    </div>
                  </button>
                </motion.div>
              );
            })}
          </div>

          {visible.length === 0 && (
            <p className="mt-12 text-center text-sm text-muted-foreground">No items match.</p>
          )}
        </div>

        <div className="hidden w-[280px] shrink-0 lg:block">
          <Card className="sticky top-20">
            <CardContent className="p-4">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold">Cart</h2>
                <motion.span
                  key={cartCount}
                  initial={{ scale: 1.5 }}
                  animate={{ scale: 1 }}
                  className="rounded-full bg-primary px-2 py-0.5 text-xs tabular-nums text-primary-foreground"
                >
                  {cartCount}
                </motion.span>
                {cartLines.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCart({})}
                    className="ml-auto text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                  >
                    Clear
                  </button>
                )}
              </div>

              {attachedStation && (
                <p className="mt-2 rounded-md bg-muted/50 px-2 py-1.5 text-xs text-muted-foreground">
                  Adding to {attachedStation.name}
                </p>
              )}

              <div className="mt-3 space-y-3">
                {cartLines.length === 0 && (
                  <p className="py-6 text-center text-sm text-muted-foreground">Cart is empty</p>
                )}
                {cartLines.map((l) => (
                  <div key={l.name} className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{l.name}</div>
                      <div className="text-xs text-muted-foreground tabular-nums">
                        ₹{l.unit} × {l.qty}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-6 w-6"
                        onClick={() => dec(l.name)}
                        aria-label={`Remove one ${l.name}`}
                      >
                        <Minus className="h-3 w-3" />
                      </Button>
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-6 w-6"
                        onClick={() => add(l.name)}
                        disabled={availableFor(l.name) <= 0}
                        aria-label={`Add one ${l.name}`}
                      >
                        <Plus className="h-3 w-3" />
                      </Button>
                    </div>
                    <div className="w-12 text-right text-sm tabular-nums">₹{l.total}</div>
                  </div>
                ))}
              </div>

              <div className="mt-4 border-t border-border pt-3">
                <div className="flex items-baseline justify-between">
                  <span className="text-sm text-muted-foreground">Total</span>
                  <span className="text-xl font-bold tabular-nums">₹{cartTotal}</span>
                </div>
                <Button
                  className="mt-3 w-full"
                  disabled={cartLines.length === 0}
                  onClick={() => setView("checkout")}
                >
                  Checkout
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {cartLines.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 border-t border-border bg-background/95 px-4 py-3 backdrop-blur lg:hidden">
          <div className="min-w-0 flex-1 text-sm">
            <div className="font-medium">{cartCount} items</div>
            <div className="text-muted-foreground tabular-nums">₹{cartTotal}</div>
          </div>
          <Button onClick={() => setView("checkout")}>Checkout</Button>
        </div>
      )}
    </div>
  );
}

function PlaceholderView({ title }: { title: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex flex-col items-center justify-center py-24 text-center"
    >
      <div className="mb-4 rounded-2xl bg-muted/50 p-5">
        <Construction className="h-10 w-10 text-muted-foreground/50" />
      </div>
      <h2 className="mb-2 text-xl font-semibold">{title}</h2>
      <p className="max-w-sm text-sm text-muted-foreground">
        This module is coming soon. We're building it right now.
      </p>
    </motion.div>
  );
}

type StatCard = {
  label: string;
  value: string;
  /** Percentage change vs prior period; null hides the badge. */
  change: number | null;
};

type RangeKey = "1d" | "7d" | "30d" | "90d";

const RANGE_OPTIONS: { key: RangeKey; label: string }[] = [
  { key: "1d", label: "Today" },
  { key: "7d", label: "7 Days" },
  { key: "30d", label: "30 Days" },
  { key: "90d", label: "90 Days" },
];

const RANGE_LABEL: Record<RangeKey, string> = {
  "1d": "today",
  "7d": "last 7 days",
  "30d": "last 30 days",
  "90d": "last 90 days",
};

// Stats, revenue trend, and device mix are loaded from Supabase rollup tables
// (see src/features/analytics/api.ts). The remaining sections below are mock.

const CHART_BLUE = "#3b82f6";
const CHART_INDIGO = "#6366f1";

/* ---------- Heatmap ---------- */

const HEAT_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const DAY_FULL: Record<string, string> = {
  Mon: "Monday",
  Tue: "Tuesday",
  Wed: "Wednesday",
  Thu: "Thursday",
  Fri: "Friday",
  Sat: "Saturday",
  Sun: "Sunday",
};
const HEAT_HOURS = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23];

function hourLabel(h: number) {
  const suffix = h >= 12 ? "PM" : "AM";
  const base = h % 12 === 0 ? 12 : h % 12;
  return `${base}${suffix}`;
}

const EMPTY_HEATMAP: number[][] = HEAT_DAYS.map(() => HEAT_HOURS.map(() => 0));

// Sequential "heat" ramp with rising luminance, so more usage always reads as
// hotter: cold -> blue -> violet -> orange -> yellow (dark theme) / red (light
// theme). The old ramp started at near-white gray, which on the dark theme
// made every low-utilization cell look blank.
const HEAT_STOPS_DARK = [
  [30, 41, 59], // slate-800 (empty)
  [37, 99, 235], // blue-600
  [168, 85, 247], // purple-500
  [249, 115, 22], // orange-500
  [253, 224, 71], // yellow-300
];
const HEAT_STOPS_LIGHT = [
  [238, 242, 247], // near-white (empty)
  [147, 197, 253], // blue-300
  [192, 132, 252], // purple-400
  [249, 115, 22], // orange-500
  [220, 38, 38], // red-600
];

function heatColor(pct: number, dark = false, scaleMax = 100) {
  const stops = dark ? HEAT_STOPS_DARK : HEAT_STOPS_LIGHT;
  const t = Math.max(0, Math.min(1, pct / Math.max(1, scaleMax)));
  if (pct <= 0) return `rgb(${stops[0].join(", ")})`;
  const x = t * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x));
  const f = x - i;
  const c = stops[i].map((v, k) => Math.round(v + (stops[i + 1][k] - v) * f));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

/** True while the app is in dark theme (tracks the class on <html>). */
function useIsDark() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const el = document.documentElement;
    const read = () => setDark(el.classList.contains("dark"));
    read();
    const mo = new MutationObserver(read);
    mo.observe(el, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);
  return dark;
}

/* ---------- Top customers ---------- */

type TopCustomer = { name: string; sessions: number; spent: number };

/* ---------- Payment methods ---------- */

type PaySlice = { name: string; pct: number; amount: number; color: string };

const PAY_COLORS = ["#3b82f6", "#6366f1", "#818cf8", "#c7d2fe", "#a5b4fc"];

function AnalyticsView() {
  const [range, setRange] = useState<RangeKey>("7d");
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [extras, setExtras] = useState<AnalyticsExtras | null>(null);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setDenied(false);
    setLoadError(null);
    Promise.all([fetchAnalytics(range), fetchAnalyticsExtras(range)])
      .then(([res, ext]) => {
        if (!active) return;
        setData(res);
        setExtras(ext);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setData(null);
        setExtras(null);
        if (err instanceof AnalyticsPermissionError) setDenied(true);
        else setLoadError((err as Error)?.message ?? "Could not load analytics");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [range, reloadKey]);

  const stats = data?.stats ?? [];
  const trend = data?.trend ?? [];
  const deviceMix = data?.deviceMix ?? [];
  const heatmap = extras?.hasHeatmap ? extras.heatmap : EMPTY_HEATMAP;
  const topCustomers = extras?.topCustomers ?? [];
  const paySlices: PaySlice[] = (extras?.payments ?? []).map((s, i) => ({
    ...s,
    color: PAY_COLORS[i % PAY_COLORS.length],
  }));
  const peakHours = extras?.hasPeakHours ? extras.peakHours : [];

  const trendTitle =
    range === "1d"
      ? "Revenue — Today (hourly)"
      : range === "7d"
        ? "Revenue — Last 7 Days"
        : range === "30d"
          ? "Revenue — Last 30 Days"
          : "Revenue — Last 90 Days (weekly)";

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Analytics</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Overview of your cafe performance for {RANGE_LABEL[range]}.
          </p>
        </div>
        <div
          role="tablist"
          aria-label="Date range"
          className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/50 p-1"
        >
          {RANGE_OPTIONS.map((opt) => {
            const active = range === opt.key;
            return (
              <button
                key={opt.key}
                role="tab"
                aria-selected={active}
                onClick={() => setRange(opt.key)}
                className={cn(
                  "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                  active
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
      {denied ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-16 text-center">
            <Lock className="h-8 w-8 text-muted-foreground/60" />
            <h2 className="text-base font-semibold">
              Analytics is only available to owners and managers
            </h2>
            <p className="max-w-sm text-sm text-muted-foreground">
              Ask a workspace owner to upgrade your role if you need access.
            </p>
          </CardContent>
        </Card>
      ) : loadError ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-16 text-center">
            <AlertTriangle className="h-8 w-8 text-muted-foreground/60" />
            <h2 className="text-base font-semibold">Couldn't load analytics</h2>
            <p className="max-w-sm text-sm text-muted-foreground">{loadError}</p>
            <Button
              variant="outline"
              size="sm"
              className="mt-2 gap-1.5"
              onClick={() => setReloadKey((k) => k + 1)}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : loading ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Card key={i}>
                <CardContent className="p-6">
                  <div className="h-9 w-28 animate-pulse rounded bg-muted" />
                  <div className="mt-2 h-4 w-20 animate-pulse rounded bg-muted" />
                </CardContent>
              </Card>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {["Revenue trend", "Sessions by device"].map((title) => (
              <Card key={title}>
                <CardContent className="p-6">
                  <div className="mb-4">
                    <div className="h-4 w-36 animate-pulse rounded bg-muted" />
                    <div className="mt-2 h-3 w-24 animate-pulse rounded bg-muted" />
                  </div>
                  <div className="flex h-64 w-full items-end gap-2 px-2 pb-2">
                    {[40, 65, 30, 80, 55, 70, 45, 90, 60, 35].map((h, i) => (
                      <div
                        key={i}
                        className="flex-1 animate-pulse rounded-t bg-muted"
                        style={{ height: `${h}%` }}
                      />
                    ))}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      ) : data?.isEmpty ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-16 text-center">
            <BarChart3 className="h-8 w-8 text-muted-foreground/60" />
            <h2 className="text-base font-semibold">No data yet for this period</h2>
            <p className="max-w-sm text-sm text-muted-foreground">
              Metrics appear here once sessions are billed for {RANGE_LABEL[range]}.
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {stats.map((stat) => (
              <StatCardTile key={stat.label} stat={stat} />
            ))}
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card>
              <CardContent className="p-6">
                <div className="mb-4">
                  <h2 className="text-base font-semibold">{trendTitle}</h2>
                  <p className="text-xs text-muted-foreground">Revenue (₹)</p>
                </div>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={trend} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                      <defs>
                        <linearGradient id="byob-rev" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={CHART_BLUE} stopOpacity={0.45} />
                          <stop offset="100%" stopColor={CHART_INDIGO} stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="var(--border)"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="label"
                        stroke="var(--muted-foreground)"
                        fontSize={12}
                        tickLine={false}
                        axisLine={false}
                      />
                      <YAxis
                        stroke="var(--muted-foreground)"
                        fontSize={12}
                        tickLine={false}
                        axisLine={false}
                      />
                      <RechartsTooltip
                        contentStyle={{
                          background: "var(--popover)",
                          border: "1px solid var(--border)",
                          borderRadius: 8,
                          fontSize: 12,
                        }}
                        labelStyle={{ color: "var(--foreground)" }}
                        formatter={(value: number) => [`₹${value.toLocaleString()}`, "Revenue"]}
                      />
                      <Area
                        type="monotone"
                        dataKey="revenue"
                        stroke={CHART_BLUE}
                        strokeWidth={2}
                        fill="url(#byob-rev)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-6">
                <div className="mb-4">
                  <h2 className="text-base font-semibold">Sessions by Device</h2>
                  <p className="text-xs text-muted-foreground">{RANGE_LABEL[range]}</p>
                </div>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={deviceMix} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                      <defs>
                        <linearGradient id="byob-bar" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={CHART_BLUE} stopOpacity={0.95} />
                          <stop offset="100%" stopColor={CHART_INDIGO} stopOpacity={0.7} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="var(--border)"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="device"
                        stroke="var(--muted-foreground)"
                        fontSize={12}
                        tickLine={false}
                        axisLine={false}
                      />
                      <YAxis
                        stroke="var(--muted-foreground)"
                        fontSize={12}
                        tickLine={false}
                        axisLine={false}
                      />
                      <RechartsTooltip
                        cursor={{ fill: "var(--muted)", opacity: 0.4 }}
                        contentStyle={{
                          background: "var(--popover)",
                          border: "1px solid var(--border)",
                          borderRadius: 8,
                          fontSize: 12,
                        }}
                        labelStyle={{ color: "var(--foreground)" }}
                      />
                      <Bar dataKey="sessions" fill="url(#byob-bar)" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          </div>
        </>
      )}

      {denied ? null : loading ? (
        <>
          <div className="h-72 animate-pulse rounded-xl bg-muted" />
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="h-64 animate-pulse rounded-xl bg-muted" />
            <div className="h-64 animate-pulse rounded-xl bg-muted" />
          </div>
          <div className="h-72 animate-pulse rounded-xl bg-muted" />
        </>
      ) : (
        <>
          <UtilizationHeatmap data={heatmap} />

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <TopCustomersCard rows={topCustomers} />
            <PaymentMethodsCard slices={paySlices} />
          </div>

          <PeakHoursCard data={peakHours} range={range} />
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Staff view

const staffMoney = (v: number) => `₹${Math.round(v).toLocaleString("en-IN")}`;

function staffDuration(min: number | null) {
  if (min == null) return "—";
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function staffDateTime(iso: string | null) {
  if (!iso) return "—";
  return formatDateTime(iso, { year: undefined });
}

function StaffEmpty({
  icon: Icon,
  title,
  hint,
}: {
  icon: ComponentType<any>;
  title: string;
  hint: string;
}) {
  return (
    <div className="flex flex-col items-center gap-2 py-12 text-center">
      <Icon className="h-7 w-7 text-muted-foreground/60" />
      <p className="text-sm font-medium">{title}</p>
      <p className="max-w-sm text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

function PinStatusBadge({ status }: { status: PinStatus }) {
  if (status === "unknown") return <span className="text-xs text-muted-foreground">—</span>;
  const tone =
    status === "Active"
      ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
      : status === "Locked"
        ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
        : "bg-muted text-muted-foreground";
  return <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", tone)}>{status}</span>;
}

function StaffView() {
  const [range, setRange] = useState<RangeKey>("7d");
  const [data, setData] = useState<StaffData | null>(null);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setDenied(false);
    setLoadError(null);
    fetchStaffData(range)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setData(null);
        if (err instanceof StaffPermissionError) setDenied(true);
        else setLoadError((err as Error)?.message ?? "Could not load staff data");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [range, reloadKey]);

  const header = (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Staff</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Roster, performance and shift history for {RANGE_LABEL[range]}.
        </p>
      </div>
      <div
        role="tablist"
        aria-label="Date range"
        className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/50 p-1"
      >
        {RANGE_OPTIONS.map((opt) => {
          const isActive = range === opt.key;
          return (
            <button
              key={opt.key}
              role="tab"
              aria-selected={isActive}
              onClick={() => setRange(opt.key)}
              className={cn(
                "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                isActive
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );

  if (denied) {
    return (
      <div className="space-y-6">
        {header}
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-16 text-center">
            <Lock className="h-8 w-8 text-muted-foreground/60" />
            <h2 className="text-base font-semibold">
              Staff performance is only available to owners and managers
            </h2>
            <p className="max-w-sm text-sm text-muted-foreground">
              Ask a workspace owner to upgrade your role if you need access.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="space-y-6">
        {header}
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-16 text-center">
            <AlertTriangle className="h-8 w-8 text-muted-foreground/60" />
            <h2 className="text-base font-semibold">Couldn't load staff data</h2>
            <p className="max-w-sm text-sm text-muted-foreground">{loadError}</p>
            <Button
              variant="outline"
              size="sm"
              className="mt-2 gap-1.5"
              onClick={() => setReloadKey((k) => k + 1)}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="space-y-6">
        {header}
        {[0, 1, 2].map((i) => (
          <Card key={i}>
            <CardContent className="space-y-3 p-6">
              <Skeleton className="h-4 w-40" />
              {Array.from({ length: 4 }).map((_, j) => (
                <Skeleton key={j} className="h-10 w-full" />
              ))}
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  const roster = data?.roster ?? [];
  const performance = data?.performance ?? [];
  const shifts = data?.shifts ?? [];

  return (
    <div className="space-y-6">
      {header}

      {/* Roster */}
      <Card>
        <CardContent className="p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold">Roster</h2>
              <p className="text-xs text-muted-foreground">Everyone in this workspace</p>
            </div>
            {data?.pinsUnavailable && (
              <span className="text-xs text-muted-foreground">
                Contact details visible to owners only
              </span>
            )}
          </div>
          {roster.length === 0 ? (
            <StaffEmpty
              icon={Users}
              title="No team members yet"
              hint="Add team members from Settings → Staff to see them here."
            />
          ) : (
            <div className="space-y-2">
              {roster.map((m) => (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3"
                >
                  <Avatar className="h-9 w-9">
                    {m.avatarUrl && <AvatarImage src={m.avatarUrl} alt="" />}
                    <AvatarFallback>
                      {m.name.trim().slice(0, 2).toUpperCase() || "?"}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{m.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {m.phone ? m.phone : "No contact on file"}
                    </div>
                  </div>
                  <Badge variant="secondary" className="capitalize">
                    {m.role}
                  </Badge>
                  <PinStatusBadge status={m.pinStatus} />
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Performance */}
      <Card>
        <CardContent className="p-6">
          <div className="mb-4">
            <h2 className="text-base font-semibold">Performance summary</h2>
            <p className="text-xs text-muted-foreground">
              Transactions handled and revenue attributed for {RANGE_LABEL[range]}
            </p>
          </div>
          {performance.length === 0 ? (
            <StaffEmpty
              icon={BarChart3}
              title="No activity in this period"
              hint="Performance appears once transactions are completed for the selected range."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Member</th>
                    <th className="py-2 pr-3 text-right font-medium">Handled</th>
                    <th className="py-2 pr-3 text-right font-medium">Revenue</th>
                    <th className="py-2 pr-3 text-right font-medium">F&amp;B revenue</th>
                    <th className="py-2 text-right font-medium">Avg transaction</th>
                  </tr>
                </thead>
                <tbody>
                  {performance.map((p) => (
                    <tr key={p.staffId} className="border-b border-border/60 last:border-0">
                      <td className="py-2.5 pr-3">
                        <div className="font-medium">{p.name}</div>
                        <div className="text-xs capitalize text-muted-foreground">{p.role}</div>
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{p.sessions}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">
                        {staffMoney(p.revenue)}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">
                        {staffMoney(p.fnbRevenue)}
                      </td>
                      <td className="py-2.5 text-right tabular-nums">
                        {staffMoney(p.avgTransaction)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Shift history */}
      <Card>
        <CardContent className="p-6">
          <div className="mb-4">
            <h2 className="text-base font-semibold">Shift history</h2>
            <p className="text-xs text-muted-foreground">50 most recent closed shifts</p>
          </div>
          {shifts.length === 0 ? (
            <StaffEmpty
              icon={Clock}
              title="No closed shifts yet"
              hint="Shifts appear here once a shift has been started and ended."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Member</th>
                    <th className="py-2 pr-3 font-medium">Started</th>
                    <th className="py-2 pr-3 font-medium">Ended</th>
                    <th className="py-2 pr-3 text-right font-medium">Duration</th>
                    <th className="py-2 pr-3 text-right font-medium">Handled</th>
                    <th className="py-2 pr-3 text-right font-medium">Revenue</th>
                    <th className="py-2 pr-3 text-right font-medium">Cash / UPI / Card</th>
                    <th className="py-2 text-right font-medium">Discounts</th>
                  </tr>
                </thead>
                <tbody>
                  {shifts.map((s) => (
                    <tr key={s.id} className="border-b border-border/60 last:border-0">
                      <td className="py-2.5 pr-3 font-medium">{s.staffName}</td>
                      <td className="py-2.5 pr-3 text-muted-foreground">
                        {staffDateTime(s.startedAt)}
                      </td>
                      <td className="py-2.5 pr-3 text-muted-foreground">
                        {staffDateTime(s.endedAt)}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">
                        {staffDuration(s.durationMinutes)}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{s.totalSessions}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">
                        {staffMoney(s.totalRevenue)}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums text-xs">
                        {staffMoney(s.cash)} / {staffMoney(s.upi)} / {staffMoney(s.card)}
                      </td>
                      <td className="py-2.5 text-right tabular-nums">
                        {staffMoney(s.totalDiscount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function UtilizationHeatmap({ data }: { data: number[][] }) {
  const dark = useIsDark();
  // Scale the ramp to the busiest slot (floor of 10%) instead of a fixed 0-100%,
  // so a shop running at 5-20% utilization still shows clear contrast. The
  // tooltip and legend keep the real percentages.
  const peak = Math.max(0, ...data.flat());
  const scaleMax = Math.max(10, peak);
  return (
    <Card>
      <CardContent className="p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Station Utilization Heatmap</h2>
            <p className="text-xs text-muted-foreground">10AM – 11PM by day of week</p>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>0%</span>
            <div
              className="h-2 w-28 rounded-full"
              style={{
                background: `linear-gradient(to right, ${[0, 25, 50, 75, 100]
                  .map((p) => heatColor(Math.max(p, 1) * (scaleMax / 100), dark, scaleMax))
                  .join(", ")})`,
              }}
            />
            <span>{scaleMax}%</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <div className="min-w-[640px]">
            <div className="mb-1 grid grid-cols-[40px_repeat(14,minmax(0,1fr))] gap-1">
              <div />
              {HEAT_HOURS.map((h) => (
                <div key={h} className="text-center text-[10px] text-muted-foreground">
                  {hourLabel(h)}
                </div>
              ))}
            </div>
            {HEAT_DAYS.map((day, di) => (
              <div
                key={day}
                className="mb-1 grid grid-cols-[40px_repeat(14,minmax(0,1fr))] items-center gap-1"
              >
                <div className="text-[11px] text-muted-foreground">{day}</div>
                {HEAT_HOURS.map((h, hi) => {
                  const pct = data[di][hi];
                  return (
                    <Tooltip key={h}>
                      <TooltipTrigger asChild>
                        <div
                          className="h-7 rounded-[4px] transition-transform hover:scale-105"
                          style={{ backgroundColor: heatColor(pct, dark, scaleMax) }}
                          aria-label={`${DAY_FULL[day]} ${hourLabel(h)} — ${pct}% utilized`}
                        />
                      </TooltipTrigger>
                      <TooltipContent>
                        {DAY_FULL[day]} {hourLabel(h)} — {pct}% utilized
                      </TooltipContent>
                    </Tooltip>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function TopCustomersCard({ rows }: { rows: TopCustomer[] }) {
  return (
    <Card>
      <CardContent className="p-6">
        <div className="mb-4">
          <h2 className="text-base font-semibold">Top Customers</h2>
          <p className="text-xs text-muted-foreground">By total spend</p>
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="pb-2 font-medium">#</th>
              <th className="pb-2 font-medium">Name</th>
              <th className="pb-2 text-right font-medium">Sessions</th>
              <th className="pb-2 text-right font-medium">Total Spent</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr className="border-t border-border">
                <td colSpan={4} className="py-8 text-center text-muted-foreground">
                  No customer activity in this period.
                </td>
              </tr>
            ) : (
              rows.map((r, i) => (
                <tr key={`${r.name}-${i}`} className="border-t border-border">
                  <td className="py-2.5 text-muted-foreground tabular-nums">{i + 1}</td>
                  <td className="py-2.5 font-medium">{r.name}</td>
                  <td className="py-2.5 text-right tabular-nums">{r.sessions}</td>
                  <td className="py-2.5 text-right font-medium tabular-nums">
                    ₹{r.spent.toLocaleString("en-IN")}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}

function PaymentMethodsCard({ slices }: { slices: PaySlice[] }) {
  if (slices.length === 0 || slices.every((s) => s.amount === 0)) {
    return (
      <Card>
        <CardContent className="p-6">
          <div className="mb-4">
            <h2 className="text-base font-semibold">Payment Methods</h2>
            <p className="text-xs text-muted-foreground">Share of collected revenue</p>
          </div>
          <p className="py-16 text-center text-sm text-muted-foreground">
            No payments collected in this period.
          </p>
        </CardContent>
      </Card>
    );
  }
  return (
    <Card>
      <CardContent className="p-6">
        <div className="mb-4">
          <h2 className="text-base font-semibold">Payment Methods</h2>
          <p className="text-xs text-muted-foreground">Share of collected revenue</p>
        </div>

        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={slices}
                dataKey="pct"
                nameKey="name"
                innerRadius={55}
                outerRadius={85}
                paddingAngle={2}
                stroke="none"
              >
                {slices.map((s) => (
                  <Cell key={s.name} fill={s.color} />
                ))}
              </Pie>
              <RechartsTooltip
                contentStyle={{
                  background: "var(--popover)",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  fontSize: 12,
                }}
                labelStyle={{ color: "var(--foreground)" }}
                formatter={(value: number, name: string) => {
                  const slice = slices.find((s) => s.name === name);
                  return [`${value}% · ₹${slice?.amount.toLocaleString("en-IN")}`, name];
                }}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
          {slices.map((s) => (
            <div key={s.name} className="flex items-center gap-2">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: s.color }}
              />
              <span className="text-muted-foreground">{s.name}</span>
              <span className="ml-auto font-medium tabular-nums">
                ₹{s.amount.toLocaleString("en-IN")}
              </span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function PeakHoursCard({
  data,
  range,
}: {
  data: { hour: string; sessions: number }[];
  range: RangeKey;
}) {
  if (data.length === 0) {
    return (
      <Card>
        <CardContent className="p-6">
          <div className="mb-4">
            <h2 className="text-base font-semibold">Peak Hours — Average Sessions per Hour</h2>
            <p className="text-xs text-muted-foreground">10AM – 11PM</p>
          </div>
          <p className="py-10 text-center text-sm text-muted-foreground">
            No hourly activity recorded for {RANGE_LABEL[range]}.
          </p>
        </CardContent>
      </Card>
    );
  }
  return (
    <Card>
      <CardContent className="p-6">
        <div className="mb-4">
          <h2 className="text-base font-semibold">Peak Hours — Average Sessions per Hour</h2>
          <p className="text-xs text-muted-foreground">10AM – 11PM</p>
        </div>

        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
              <defs>
                <linearGradient id="byob-peak" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={CHART_BLUE} stopOpacity={0.95} />
                  <stop offset="100%" stopColor={CHART_INDIGO} stopOpacity={0.7} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
              <XAxis
                dataKey="hour"
                stroke="var(--muted-foreground)"
                fontSize={11}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                stroke="var(--muted-foreground)"
                fontSize={12}
                tickLine={false}
                axisLine={false}
              />
              <RechartsTooltip
                cursor={{ fill: "var(--muted)", opacity: 0.4 }}
                contentStyle={{
                  background: "var(--popover)",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  fontSize: 12,
                }}
                labelStyle={{ color: "var(--foreground)" }}
                formatter={(value: number) => [`${value}`, "Avg sessions"]}
              />
              <Bar dataKey="sessions" fill="url(#byob-peak)" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}

function StatCardTile({ stat }: { stat: StatCard }) {
  const change = stat.change;
  const positive = (change ?? 0) >= 0;
  return (
    <Card className="transition-shadow hover:shadow-md">
      <CardContent className="p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-3xl font-semibold tracking-tight tabular-nums">{stat.value}</div>
            <div className="mt-1 text-sm text-muted-foreground">{stat.label}</div>
          </div>
          {change != null && (
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
                positive
                  ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                  : "bg-red-500/10 text-red-600 dark:text-red-400",
              )}
            >
              {positive ? (
                <ArrowUpRight className="h-3 w-3" />
              ) : (
                <ArrowDownRight className="h-3 w-3" />
              )}
              {positive ? "+" : ""}
              {change.toFixed(1)}%
            </span>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function SettingsPage({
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
}: {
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
  // Owned here rather than lifted to Dashboard -- nothing outside Settings
  // needs this particular copy (the live checkout flow already fetches its
  // own service/category state where it's used).
  const [serviceCategories, setServiceCategories] = useState<ServiceCategory[]>([]);
  const [services, setServices] = useState<Service[]>([]);

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Configure modules, rate cards, stations, menu items, staff, and your business profile.
        </p>
      </div>

      <Tabs
        defaultValue="modules"
        onValueChange={(v) => track("settings_tab_viewed", { tab: v })}
        className="w-full"
      >
        <TabsList className="mb-6 flex-wrap">
          <TabsTrigger value="modules">Modules</TabsTrigger>
          <TabsTrigger value="rates">Rate Cards</TabsTrigger>
          <TabsTrigger value="services">Services</TabsTrigger>
          <TabsTrigger value="stations">Stations</TabsTrigger>
          <TabsTrigger value="fnb">Menu Items</TabsTrigger>
          <TabsTrigger value="staff">Staff</TabsTrigger>
          <TabsTrigger value="business">Business Profile</TabsTrigger>
          <TabsTrigger value="security">Security</TabsTrigger>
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
                              checked={m.enabled}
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
          <FnbSettingsTab />
        </TabsContent>
        <TabsContent value="staff" className="mt-0">
          <StaffTab staff={staff} setStaff={setStaff} />
        </TabsContent>
        <TabsContent value="business" className="mt-0">
          <BusinessProfileTab profile={cafeProfile} setProfile={setCafeProfile} />
        </TabsContent>
        <TabsContent value="security" className="mt-0">
          <SecuritySettings />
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

function StartSessionForm({
  station,
  onCancel,
  onStart,
  plans = [],
  rateCards = [],
}: {
  station: Station;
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
  ) => Promise<boolean>;
  plans?: MembershipPlan[];
}) {
  const [starting, setStarting] = useState(false);
  const isService = station.billingMode === "service";
  const isRig = !isService && station.type === "Racing Rig";

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [billingLabel, setBillingLabel] = useState<string | null>(null);
  const [rigSlot, setRigSlot] = useState<RigSlotKey | null>(null);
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

  /** Price label for a billing option, straight from the tenant's rate cards. */
  const priceLabelFor = (label: string): string => {
    const price = resolveUnitPrice(label, undefined, rateCards, 1, undefined, station.type);
    if (price == null) return "Rate not set";
    const block = blockMinutesFor(label, rateCardFor(label, rateCards, station.type)?.unit);
    if (block == null) return `₹${price}`;
    return block === 60 ? `₹${price}/hr` : `₹${price}/${block} min`;
  };

  /** Rate cards applicable to this station's device type (excludes rig-slot cards). */
  const applicableRates = useMemo(
    () =>
      rateCards
        .filter((rc) => !rc.label.startsWith("Rig "))
        .filter(
          (rc) =>
            !rc.applicableTo ||
            rc.applicableTo.length === 0 ||
            rc.applicableTo.includes(station.type),
        ),
    [rateCards, station.type],
  );

  /** Default-select the first applicable card once the list loads. */
  useEffect(() => {
    if (billingLabel || applicableRates.length === 0) return;
    setBillingLabel(applicableRates[0].label);
  }, [applicableRates, billingLabel]);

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
      label = "Services";
    } else if (isRig) {
      const slot = RIG_SLOTS.find((s) => s.key === rigSlot)!;
      label = `Rig ${slot.label}`;
    } else {
      label = billingLabel!;
    }

    setStarting(true);
    void onStart(station.id, name.trim(), phone.trim(), label, station.name, foundCustomer).finally(
      () => setStarting(false),
    );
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
              setSelectedCustomerId(null);
              setFoundCustomer(null);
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

        {isService ? (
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
                      {slotPrice != null ? `₹${slotPrice}` : "Rate not set"}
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
                        {priceLabelFor(rc.label)}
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

type PayMethod = "Cash" | "UPI" | "Card" | "Free" | "Split";

/**
 * Server first (audit H1): take F&B off a session's tab. The −/remove/Clear all
 * buttons used to change only the screen while checkout billed the stored
 * orders, so a drink taken off was still charged. Returns the new tab; on a
 * failure it says why and returns the tab as the server has it.
 */
async function removeFromSessionTab(
  sessionId: string | undefined,
  items: FnbItem[],
  name: string,
  quantity: number | null,
): Promise<FnbItem[]> {
  const itemId = items.find((i) => i.name === name)?.itemId ?? menuItemId(name);
  if (!sessionId || !itemId) {
    toast.error(`Couldn't remove ${name}`, { description: "This session isn't saved yet." });
    return items;
  }
  try {
    await removeSessionOrder(sessionId, itemId, quantity);
    void loadFnbMenu(); // stock came back
    return takeOffTab(items, name, quantity);
  } catch (err) {
    console.error("[Supabase] remove_session_order failed:", err);
    toast.error(`Couldn't remove ${name}`, { description: sessionActionError(err) });
    try {
      return tabFromOrders(await fetchSessionOrders(sessionId));
    } catch {
      return items;
    }
  }
}

/** "Clear all": each item off in turn; stops at the first refusal. */
async function clearSessionTab(
  sessionId: string | undefined,
  items: FnbItem[],
): Promise<FnbItem[]> {
  let tab = items;
  for (const line of items) {
    tab = await removeFromSessionTab(sessionId, tab, line.name, null);
    if (tab.some((l) => l.name === line.name)) break;
  }
  return tab;
}

type SplitPayment = { method: "cash" | "upi" | "card"; amount: number };

function SessionDetails({
  station,
  sessionId,
  now,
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
  now: number;
  players?: Player[];
  /** Remove the guest at this index (server first, then screen). */
  onRemovePlayer?: (index: number) => void;
  initialView?: "details" | "bill";
  onResume?: () => void;
  onClose: () => void;
  onUpdateFnb: (items: FnbItem[]) => void;
  fnbUsed: Record<string, number>;
  onCancelSession: () => Promise<void>;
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
  const [view, setView] = useState<"details" | "bill">(initialView);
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
  const [cancelling, setCancelling] = useState(false);

  const items = station.fnb ?? [];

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
    const menu = FNB_MENU.find((m) => m.name === name);
    if (!menu) return;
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
        onUpdateFnb(addToTab(items, name, menu.unit, itemId));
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
          : `Manual ₹${discountValue} off`,
      );
    }
    if (memberDiscount > 0 && plan) parts.push(`${plan.name} member discount`);
    if (redeemValue > 0) parts.push(`${redeemPoints} pts redeemed (₹${redeemValue})`);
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
      {view === "details" ? (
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
                  ? `₹${sessionCharge} — ${RIG_SLOT_LABEL[station.billing] ?? "slot"}`
                  : `₹${sessionCharge}`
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
                              ₹{unitPrice(item)} ea
                            </span>
                            <span
                              className={cn(
                                "ml-1 text-xs",
                                left <= 0 ? "text-destructive" : "text-muted-foreground",
                              )}
                            >
                              · {left <= 0 ? "max stock" : `${left} left`}
                            </span>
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

                          <td className="px-3 py-2 text-right tabular-nums">₹{item.price}</td>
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
                      <td className="px-3 py-2 text-right tabular-nums">₹{fnbCharge}</td>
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
                  {soldOutLast(FNB_MENU).map((m) => {
                    const left =
                      availableFor(m.name) - (items.find((i) => i.name === m.name)?.qty ?? 0);
                    return (
                      <SelectItem key={m.name} value={m.name} disabled={left <= 0}>
                        {m.name} — ₹{m.unit}
                        <span className="ml-1 text-xs text-muted-foreground">
                          {left <= 0 ? "· out of stock" : `· ${left} left`}
                        </span>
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
              <span className="tabular-nums">₹{sessionCharge}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">F&B charge</span>
              <span className="tabular-nums">₹{fnbCharge}</span>
            </div>
            <div className="flex items-baseline justify-between border-t border-border pt-2">
              <span className="font-semibold">Total</span>
              <span className="text-2xl font-bold tabular-nums">₹{total}</span>
            </div>
          </div>

          <DialogFooter className="mt-4 gap-2 sm:justify-between">
            <Button
              variant="ghost"
              disabled={cancelling}
              onClick={async () => {
                setCancelling(true);
                try {
                  await onCancelSession();
                } finally {
                  setCancelling(false);
                }
              }}
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
            >
              {cancelling ? "Cancelling…" : "Cancel Session (no charge)"}
            </Button>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button
                onClick={() => setView("bill")}
                size="lg"
                className="bg-emerald-600 text-white hover:bg-emerald-700"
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
                    Remaining: ₹{splitRemaining}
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
                      {m === "fixed" ? "₹" : "%"}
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
                  {discountPercent}% = ₹{discountValue.toFixed(2)}
                </p>
              )}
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
                          = ₹{redeemValue} off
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
                  <span className="tabular-nums">₹{sessionCharge}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">F&B charge</span>
                  <span className="tabular-nums">₹{fnbCharge}</span>
                </div>
                {memberDiscount > 0 && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{plan?.name ?? "Member"} discount</span>
                    <span className="tabular-nums">−₹{memberDiscount}</span>
                  </div>
                )}
                {redeemValue > 0 && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">
                      Points redeemed ({redeemPoints} pts)
                    </span>
                    <span className="tabular-nums">−₹{redeemValue}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    Discount{discountMode === "percent" ? ` (${discountPercent}% of session)` : ""}
                  </span>
                  <span className="tabular-nums">−₹{discountValue}</span>
                </div>
                {effectiveTaxRate > 0 && (
                  <>
                    <div className="flex justify-between border-t border-border/60 pt-1.5">
                      <span className="text-muted-foreground">Taxable amount</span>
                      <span className="tabular-nums">₹{netAmount.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">
                        {taxLabel || "Tax"} ({effectiveTaxRate}%)
                      </span>
                      <span className="tabular-nums">+₹{taxAmount.toFixed(2)}</span>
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
                        <span className="capitalize text-muted-foreground">{sp.method}</span>
                        <span className="tabular-nums">₹{sp.amount}</span>
                      </div>
                    ))}
                    <div className="flex justify-between border-t border-border pt-1 font-semibold">
                      <span>Total</span>
                      <span className="tabular-nums">₹{finalAmount}</span>
                    </div>
                  </div>
                ) : (
                  <div className="mt-1 text-3xl font-bold tabular-nums">₹{finalAmount}</div>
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
                                `${sp.method === "upi" ? "UPI" : sp.method[0].toUpperCase() + sp.method.slice(1)} ₹${(Number(sp.amount) || 0).toFixed(2)}`,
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
              {submittingBill ? "Processing…" : `Confirm Payment — ₹${finalAmount}`}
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

function AddItemsModal({
  station,
  fnbUsed,
  onUpdateFnb,
  onDone,
  sessionId,
}: {
  station: Station;
  fnbUsed: Record<string, number>;
  onUpdateFnb: (items: FnbItem[]) => void;
  onDone: () => void;
  sessionId: string;
}) {
  const { menu, loading: menuLoading, error: menuError, reload } = useFnbMenu();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<"All" | MenuCategory>("All");
  const items = station.fnb ?? [];

  const availableFor = (name: string) => {
    const mine = items.find((i) => i.name === name)?.qty ?? 0;
    return mine + Math.max(0, menuStock(name));
  };

  // Server first: the tab only grows once the order is saved (it used to show
  // the item immediately and keep it on screen, unbilled, if the save failed).
  const [adding, setAdding] = useState<string | null>(null);
  const addOne = async (name: string) => {
    const itemId = menuItemId(name);
    if (!itemId) {
      toast.error(`${name} is missing from the menu`);
      return;
    }
    if (adding) return;
    setAdding(name);
    try {
      await addSessionOrder(sessionId, itemId, 1);
      const unit = menu.find((m) => m.name === name)?.unit ?? 0;
      onUpdateFnb(addToTab(items, name, unit, itemId));
      void reload();
    } catch (err) {
      console.error("[Supabase] add_session_order failed:", err);
      toast.error((err as Error)?.message || `Could not add ${name}`);
    } finally {
      setAdding(null);
    }
  };

  const removeOne = async (name: string, quantity: number | null) => {
    if (adding) return;
    setAdding(name);
    try {
      onUpdateFnb(await removeFromSessionTab(sessionId, items, name, quantity));
      void reload();
    } finally {
      setAdding(null);
    }
  };

  const visible = soldOutLast(
    menu.filter(
      (m) =>
        (category === "All" || m.category === category) &&
        m.name.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  );
  const modalCategories: ("All" | MenuCategory)[] = [
    "All",
    ...Array.from(new Set(menu.map((m) => m.category))),
  ];
  const tabTotal = sessionFnbTotal(station);

  return (
    <div>
      <DialogHeader>
        <DialogTitle>Add Items — {station.name}</DialogTitle>
      </DialogHeader>

      <div className="mt-4 space-y-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search items…"
            className="pl-9"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {modalCategories.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              className={cn(
                "min-h-8 rounded-full px-3 py-1 text-xs font-medium transition-colors",
                category === c
                  ? "bg-foreground text-background"
                  : "bg-muted text-muted-foreground hover:text-foreground",
              )}
            >
              {c}
            </button>
          ))}
        </div>

        {menuError && (
          <div className="flex items-center justify-between rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs">
            <span className="text-destructive">{menuError}</span>
            <Button size="sm" variant="outline" onClick={() => void reload()}>
              Retry
            </Button>
          </div>
        )}
        {menuLoading && <div className="h-24 animate-pulse rounded-lg bg-muted" />}

        <div className="max-h-56 space-y-1 overflow-y-auto pr-1">
          {visible.map((m) => {
            const inTab = items.find((i) => i.name === m.name)?.qty ?? 0;
            const left = availableFor(m.name) - inTab;
            return (
              <div
                key={m.name}
                className={cn(
                  "flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm",
                  left <= 0
                    ? "border-destructive/40 bg-destructive/5 opacity-70"
                    : left <= 3
                      ? "border-amber-500/50"
                      : "border-border",
                )}
              >
                <div className="min-w-0">
                  <div className="truncate font-medium">{m.name}</div>
                  <div
                    className={cn(
                      "text-xs",
                      left <= 0
                        ? "text-destructive"
                        : left <= 3
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-muted-foreground",
                    )}
                  >
                    ₹{m.unit} ·{" "}
                    {left <= 0 ? "Out of stock" : left <= 3 ? `Only ${left} left` : `${left} left`}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {inTab > 0 && (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-7 w-7"
                        aria-label={`Decrease ${m.name}`}
                        disabled={adding !== null}
                        onClick={() => void removeOne(m.name, 1)}
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </Button>
                      <span className="w-5 text-center tabular-nums">{inTab}</span>
                    </>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-7 w-7"
                    disabled={left <= 0 || adding !== null}
                    aria-label={`Add ${m.name}`}
                    onClick={() => void addOne(m.name)}
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            );
          })}
          {visible.length === 0 && (
            <div className="rounded-lg border border-dashed border-border py-6 text-center text-sm text-muted-foreground">
              No items match your search.
            </div>
          )}
        </div>

        <div className="border-t border-border pt-3">
          <div className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Session tab
          </div>
          {items.length > 0 ? (
            <div className="space-y-1 text-sm">
              {items.map((i) => (
                <div key={i.name} className="flex items-center justify-between gap-3">
                  <span className="truncate">
                    {i.name} <span className="text-muted-foreground">x{i.qty}</span>
                  </span>
                  <span className="flex items-center gap-2 tabular-nums">
                    ₹{i.price}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 text-muted-foreground hover:text-destructive"
                      aria-label={`Remove ${i.name}`}
                      disabled={adding !== null}
                      onClick={() => void removeOne(i.name, null)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </span>
                </div>
              ))}
              <div className="flex items-center justify-between border-t border-border pt-2 font-medium">
                <span>Tab total</span>
                <span className="tabular-nums">₹{tabTotal}</span>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-border py-4 text-center text-sm text-muted-foreground">
              Nothing on this tab yet.
            </div>
          )}
        </div>

        <Button type="button" className="w-full" onClick={onDone}>
          Done
        </Button>
      </div>
    </div>
  );
}

function PlayersModal({
  station,
  maxPlayers = Number.POSITIVE_INFINITY,
  players,
  onAdd,
  onRemove,
  onDone,
}: {
  station: Station;
  /** Most people this session's rate allows (primary included). */
  maxPlayers?: number;
  players: Player[];
  onAdd: (p: Player) => void;
  onRemove: (index: number) => void;
  onDone: () => void;
}) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");

  const full = 1 + players.length >= maxPlayers;

  const add = () => {
    if (full) return;
    const trimmed = name.trim();
    if (!trimmed) {
      toast.error("Enter a guest name");
      return;
    }
    onAdd({ name: trimmed, phone: phone.trim() || undefined, isPrimary: false });
    setName("");
    setPhone("");
  };

  return (
    <div>
      <DialogHeader>
        <DialogTitle>Guests — {station.name}</DialogTitle>
        {Number.isFinite(maxPlayers) && (
          <p className="text-xs text-muted-foreground">
            {1 + players.length} of {maxPlayers} {maxPlayers === 1 ? "person" : "people"} on this
            rate
            {full ? " — limit reached" : ""}
          </p>
        )}
      </DialogHeader>

      <div className="mt-4 space-y-3">
        <div className="space-y-1.5 text-sm">
          <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
            <span>
              1. {station.customer ?? "Guest 1"}{" "}
              <span className="text-xs text-muted-foreground">(primary)</span>
            </span>
          </div>
          {players.map((p, i) => (
            <div
              key={`${p.name}-${i}`}
              className="flex items-center justify-between rounded-lg border border-border px-3 py-2"
            >
              <span className="min-w-0 truncate">
                {i + 2}. {p.name}
                {p.phone ? (
                  <span className="ml-1 text-xs text-muted-foreground">{p.phone}</span>
                ) : null}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-muted-foreground hover:text-destructive"
                aria-label={`Remove ${p.name}`}
                onClick={() => onRemove(i)}
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Guest name"
            className="flex-1"
          />
          <Button type="button" onClick={add} disabled={full}>
            Add
          </Button>
        </div>
        <Input
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="Phone (optional)"
        />

        <Button type="button" variant="outline" className="w-full" onClick={onDone}>
          Done
        </Button>
      </div>
    </div>
  );
}

function StationCard({
  station,
  now,
  rateCards = [],
  graceMinutes = 0,
  playerCount = 1,
  taxLabel,
  onClick,
  onBill,
  onPause,
  onResume,
  onAddItem,
  onAddPlayers,
}: {
  station: Station;
  now: number;
  rateCards?: RateCard[];
  graceMinutes?: number;
  playerCount?: number;
  /** Set when the venue charges tax: the running total is before it. */
  taxLabel?: string;
  onClick: () => void;
  onBill: () => void;
  onPause?: () => void;
  onResume?: () => void;
  onAddItem?: () => void;
  onAddPlayers?: () => void;
}) {
  const accent = typeAccent(station.type);
  const Icon = accent.icon;
  const occupied = station.status === "Occupied";
  const paused = occupied && !!station.isPaused;
  const liveTotal =
    stationTimeCharge(station, now, rateCards, graceMinutes, playerCount) + fnbTotal(station.fnb);
  const rateRecalculated = occupied && isRateRecalculated(station, rateCards);
  const nextBlock =
    occupied && !paused ? nextBlockInfo(station, now, rateCards, graceMinutes, playerCount) : null;

  return (
    <Card
      onClick={onClick}
      className={cn(
        "group relative h-full cursor-pointer overflow-hidden rounded-xl border border-border p-5 shadow-sm transition-all",
        "hover:shadow-lg hover:border-foreground/20",
        occupied && !paused && "ring-1 ring-amber-500/20",
        paused && "ring-1 ring-amber-500/50 shadow-amber-500/10",
        accent.bgClass,
        accent.borderClass,
      )}
    >
      <span className={cn("absolute inset-x-0 top-0 h-1", accent.dotClass)} aria-hidden />
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-lg", accent.tintClass)}
          >
            <Icon className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-base font-semibold tracking-tight">{station.name}</div>
            <div className="text-xs text-muted-foreground">
              {station.deviceTypeName ?? accent.label}
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {occupied && (
            <span className="relative flex h-2.5 w-2.5">
              {!paused && (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-75" />
              )}
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-amber-500" />
            </span>
          )}
          <Badge
            variant="outline"
            className={cn(
              "shrink-0 rounded-full border-transparent px-2.5 py-0.5 text-xs font-medium",
              occupied
                ? "bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-300"
                : "bg-emerald-100 text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-300",
            )}
          >
            <span
              className={cn(
                "mr-1.5 inline-block h-1.5 w-1.5 rounded-full",
                occupied ? "bg-amber-500" : "bg-emerald-500",
              )}
            />
            {station.status}
          </Badge>
        </div>
      </div>

      {occupied && station.startedAt ? (
        <div className="mt-5 space-y-2.5">
          <div className="flex items-center gap-2 text-sm">
            <UserIcon className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="truncate font-medium">{station.customer}</span>
          </div>
          <div className="flex items-center gap-2 text-sm tabular-nums">
            <Clock className="h-3.5 w-3.5 text-muted-foreground" />
            <span
              className={cn(
                "font-mono text-sm tabular-nums tracking-tight",
                paused ? "text-amber-600 dark:text-amber-400" : "text-foreground",
              )}
            >
              {formatElapsed(effectiveStart(station, now), now)}
            </span>
            {paused && (
              <span className="animate-pulse text-xs font-medium text-amber-600 dark:text-amber-400">
                (Paused)
              </span>
            )}
          </div>
          {playerCount > 1 && (
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Users className="h-3.5 w-3.5" />
              <span>Players: {playerCount}</span>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                {station.billing}
              </span>
              {rateRecalculated && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-900 dark:bg-amber-500/15 dark:text-amber-300">
                      <AlertTriangle className="h-3 w-3" />
                      Live rate
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>
                    No price was stored on this session — billing is recalculated from the current
                    rate card for “{station.billing}”.
                  </TooltipContent>
                </Tooltip>
              )}
            </span>
            <span className="text-right">
              <span className="block text-[10px] uppercase tracking-wide text-muted-foreground">
                Running total{taxLabel ? ` · before ${taxLabel}` : ""}
              </span>
              <span className="block font-mono text-sm font-semibold tabular-nums text-foreground">
                ₹{liveTotal}
              </span>
            </span>
          </div>
          {nextBlock && (
            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground tabular-nums">
              <Timer className="h-3.5 w-3.5" />
              <span>
                Next {nextBlock.block}-min block at {formatClockTime(nextBlock.at)} · in{" "}
                {formatCountdown(nextBlock.secondsLeft)}
              </span>
            </div>
          )}

          <div className="flex items-center gap-1.5 pt-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (paused) onResume?.();
                    else onPause?.();
                  }}
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-background/60 px-2.5 py-1 text-xs font-medium text-foreground/80 ring-1 ring-border transition-colors hover:bg-background"
                >
                  {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                  {paused ? "Resume" : "Pause"}
                </motion.button>
              </TooltipTrigger>
              <TooltipContent>{paused ? "Resume session" : "Pause session"}</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onAddItem?.();
                  }}
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-background/60 px-2.5 py-1 text-xs font-medium text-foreground/80 ring-1 ring-border transition-colors hover:bg-background"
                >
                  <UtensilsCrossed className="h-3.5 w-3.5" />
                  Add
                </motion.button>
              </TooltipTrigger>
              <TooltipContent>Add F&B items to this tab</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <motion.button
                  type="button"
                  aria-label="Add guests"
                  whileTap={{ scale: 0.95 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onAddPlayers?.();
                  }}
                  className="inline-flex min-h-8 items-center justify-center rounded-full bg-background/60 px-2.5 py-1 text-foreground/80 ring-1 ring-border transition-colors hover:bg-background"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                </motion.button>
              </TooltipTrigger>
              <TooltipContent>Add guests</TooltipContent>
            </Tooltip>
          </div>
          <Button
            size="sm"
            className="mt-1 w-full bg-emerald-600 text-xs text-white hover:bg-emerald-700"
            onClick={(e) => {
              e.stopPropagation();
              onBill();
            }}
          >
            <Receipt className="mr-1.5 h-3.5 w-3.5" />
            Generate Bill
          </Button>
        </div>
      ) : (
        <div className="mt-5 flex h-[92px] flex-col items-center justify-center rounded-lg border border-dashed border-border text-muted-foreground/60">
          <Plus className="mb-2 h-8 w-8 opacity-40 transition-opacity group-hover:opacity-70" />
          <span className="text-sm">Start session</span>
        </div>
      )}
    </Card>
  );
}

const LOGIN_FEATURES: {
  icon: ComponentType<{ className?: string }>;
  title: string;
  subtitle: string;
}[] = [
  {
    icon: LayoutGrid,
    title: "Real-Time Station Dashboard",
    subtitle:
      "Monitor all your gaming stations at a glance. PS5, PC, Racing Rigs — see who's playing, for how long, and what they owe.",
  },
  {
    icon: Receipt,
    title: "Smart Billing Engine",
    subtitle:
      "Block-based pricing that handles regular sessions, happy hours, and racing rig slots automatically. No manual math.",
  },
  {
    icon: BarChart3,
    title: "Analytics That Drive Decisions",
    subtitle:
      "Revenue trends, peak hour heatmaps, device utilization — know exactly how your cafe performs.",
  },
  {
    icon: MapPin,
    title: "Multi-Location Ready",
    subtitle:
      "One dashboard for all your outlets. Manage staff, rates, and inventory across locations.",
  },
];

function LoginScreen({ onAuthed }: { onAuthed: (isNewUser: boolean) => void }) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [showPassword, setShowPassword] = useState(false);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [checkingVerification, setCheckingVerification] = useState(false);
  const [resending, setResending] = useState(false);
  const [resettingPassword, setResettingPassword] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);
  const [slide, setSlide] = useState(0);
  const [digits, setDigits] = useState<string[]>(["", "", "", ""]);
  const inputs = useRef<Array<HTMLInputElement | null>>([]);
  const [pinAttempts, setPinAttempts] = useState(0);
  const [pinSlug, setPinSlug] = useState(() => {
    if (typeof window === "undefined") return "";
    try {
      return localStorage.getItem("byob_tenant_slug") ?? "";
    } catch {
      return "";
    }
  });
  const [lockedUntil, setLockedUntil] = useState(0);
  const [lockRemaining, setLockRemaining] = useState(0);
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  // Email to prefill on Sign In after "I've verified" finds no session in this browser.
  const [prefillEmail, setPrefillEmail] = useState<string | null>(null);

  useEffect(() => {
    if (!lockedUntil) return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((lockedUntil - Date.now()) / 1000));
      setLockRemaining(left);
      if (left === 0) setLockedUntil(0);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [lockedUntil]);

  useEffect(() => {
    const id = setInterval(() => setSlide((s) => (s + 1) % LOGIN_FEATURES.length), 5000);
    return () => clearInterval(id);
  }, []);

  const updatePinSlug = (v: string) => {
    const clean = v.replace(/\s+/g, "").toLowerCase();
    setPinSlug(clean);
    try {
      if (clean) localStorage.setItem("byob_tenant_slug", clean);
      else localStorage.removeItem("byob_tenant_slug");
    } catch {
      /* ignore */
    }
  };

  const setDigit = (i: number, v: string) => {
    const clean = v.replace(/\D/g, "").slice(-1);
    setDigits((prev) => {
      const next = [...prev];
      next[i] = clean;
      return next;
    });
    if (clean && i < 3) inputs.current[i + 1]?.focus();
  };

  const handlePinKey = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !digits[i] && i > 0) {
      inputs.current[i - 1]?.focus();
    }
  };

  const handleGoogle = async () => {
    // No separate Terms checkbox gate here -- Google's own sign-up/consent
    // screen already has the account holder accept Google's terms, and the
    // checkbox below is part of the email/password form beneath this
    // button, not something a Google sign-up flow ever shows.
    try {
      await signInWithGoogle();
      // Redirect flow; auth listener completes sign-in on return.
    } catch (err) {
      console.warn("[Supabase] Google sign-in failed:", (err as Error)?.message);
      toast.error("Could not sign in with Google");
    }
  };

  // Sign-in only; sign-up is SignupForm (src/features/auth/signup-form.tsx).
  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const form = e.currentTarget as HTMLFormElement;
    const email = (form.querySelector("#email") as HTMLInputElement | null)?.value ?? "";
    const password = (form.querySelector("#password") as HTMLInputElement | null)?.value ?? "";
    try {
      await signInWithEmail(email, password);
      toast.success("Welcome back");
      // Identity (tenant_id, business name/type) is set centrally in AuthProvider
      // once the real session + profile resolve — not here, and not keyed on email.
      track("user_logged_in", { method: "email" });
      onAuthed(false);
    } catch (err) {
      console.warn("[Supabase] Email auth failed:", (err as Error)?.message ?? "");
      toast.error(signInErrorMessage((err as Error)?.message ?? ""));
    }
  };

  /** Re-checks the session after the user claims to have clicked the confirmation
   *  link — Supabase persists the session to localStorage once that link's redirect
   *  completes, even if it happened in a different tab, so this tab can pick it up. */
  const handleCheckVerification = async () => {
    setCheckingVerification(true);
    try {
      const { data } = await supabase.auth.getSession();
      if (data.session) {
        toast.success("Email verified");
        track("user_logged_in", { method: "email" });
        onAuthed(true);
      } else {
        // Confirming the email in another browser or on a phone signs in *there*,
        // not here -- so send them to Sign In instead of a dead end (reported
        // 2026-09-27). Not confirmed yet? Sign In will say so.
        setPrefillEmail(pendingEmail);
        setPendingEmail(null);
        setMode("signin");
        toast.info("Confirmed on another device? Sign in here with your password.", {
          duration: 8000,
        });
      }
    } finally {
      setCheckingVerification(false);
    }
  };

  const handleResendConfirmation = async () => {
    if (!pendingEmail) return;
    setResending(true);
    try {
      await resendSignupConfirmation(pendingEmail);
      toast.success("Confirmation email resent");
    } catch (err) {
      toast.error((err as Error)?.message || "Could not resend email");
    } finally {
      setResending(false);
    }
  };

  const handleForgotPassword = async () => {
    const emailInput = document.getElementById("email") as HTMLInputElement | null;
    const email = emailInput?.value.trim() ?? "";
    if (!email) {
      toast.error("Enter your email first");
      emailInput?.focus();
      return;
    }
    setResettingPassword(true);
    try {
      await requestPasswordReset(email);
      toast.success(`Password reset link sent to ${email}`);
    } catch (err) {
      toast.error((err as Error)?.message || "Could not send reset link");
    } finally {
      setResettingPassword(false);
    }
  };

  const handlePin = async () => {
    setPinError(null);
    if (lockedUntil > 0) {
      setPinError(`Too many attempts. Try again in ${lockRemaining}s.`);
      toast.error(`Too many attempts. Try again in ${lockRemaining}s`);
      return;
    }
    const slug = pinSlug.trim().toLowerCase();
    if (!slug) {
      const msg =
        "Workspace ID is required — enter the ID your cafe was created with (e.g. your-cafe).";
      setPinError(msg);
      toast.error("Enter your workspace ID");
      return;
    }
    const pin = digits.join("");
    if (!digits.every((d) => d !== "") || pin.length !== 4) {
      const msg = "A 4-digit PIN is required — enter all four digits your staff was assigned.";
      setPinError(msg);
      toast.error("Enter a 4-digit PIN");
      return;
    }
    setPinBusy(true);
    const result = await loginWithPin(slug, pin);
    setPinBusy(false);
    if (result.ok) {
      setPinError(null);
      try {
        localStorage.setItem("byob_tenant_slug", slug);
      } catch {
        /* ignore */
      }
      setPinAttempts(0);
      toast.success("Logged in");
      // Identity is set centrally in AuthProvider once the real (shadow-account)
      // session + profile resolve — not here. The raw PIN was never a safe identity
      // key: two tenants sharing a PIN would have collided into one PostHog person.
      track("user_logged_in", { method: "pin" });
      onAuthed(false);
      return;
    }

    const attempts = pinAttempts + 1;
    setPinAttempts(attempts);
    setDigits(["", "", "", ""]);
    if (attempts >= PIN_MAX_ATTEMPTS) {
      setLockedUntil(Date.now() + PIN_LOCKOUT_SECONDS * 1000);
      setPinAttempts(0);
      const lockMsg = `Too many failed attempts. Locked for ${PIN_LOCKOUT_SECONDS}s. Wait, then re-enter your Workspace ID and PIN.`;
      setPinError(lockMsg);
      toast.error(`Too many attempts. Locked for ${PIN_LOCKOUT_SECONDS}s`);
    } else {
      const remaining = PIN_MAX_ATTEMPTS - attempts;
      const baseErr = result.error || "Incorrect PIN";
      const hint = /workspace|tenant|slug|not found|invalid|missing/i.test(baseErr)
        ? "Check your Workspace ID and try again."
        : "Re-enter your PIN. If it still fails, confirm your Workspace ID with your manager.";
      setPinError(`${baseErr} ${hint} (${remaining} attempt${remaining === 1 ? "" : "s"} left)`);
      toast.error(baseErr);
    }
  };

  return (
    <div className="flex min-h-screen w-full bg-background text-foreground">
      {/* LEFT — showcase */}
      <div className="relative hidden w-[55%] flex-col overflow-hidden byob-animated-gradient p-10 text-white lg:flex">
        <div className="pointer-events-none absolute -left-24 -top-24 h-96 w-96 rounded-full bg-indigo-500/30 blur-3xl byob-blob-a" />
        <div className="pointer-events-none absolute bottom-0 right-0 h-96 w-96 rounded-full bg-blue-500/30 blur-3xl byob-blob-b" />
        <div
          className="pointer-events-none absolute top-1/3 right-1/4 h-72 w-72 rounded-full bg-violet-500/20 blur-3xl byob-blob-a"
          style={{ animationDelay: "-4s" }}
        />

        <div className="relative flex items-center gap-2">
          <div className="grid h-9 w-9 place-items-center rounded-lg bg-white/10 backdrop-blur">
            <Receipt className="h-5 w-5" />
          </div>
          <div className="leading-tight">
            <div className="text-lg font-bold tracking-tight">BYOB</div>
            <div className="text-[10px] uppercase tracking-widest text-white/60">
              Build Your Own Billing
            </div>
          </div>
        </div>

        <div className="relative flex flex-1 items-center">
          <div className="w-full max-w-lg">
            {LOGIN_FEATURES.map((f, i) => {
              const Icon = f.icon;
              const active = i === slide;
              return (
                <div
                  key={f.title}
                  className={cn(
                    "transition-opacity duration-700 ease-out",
                    active ? "relative opacity-100" : "pointer-events-none absolute opacity-0",
                  )}
                  aria-hidden={!active}
                >
                  <div className="mb-6 grid h-14 w-14 place-items-center rounded-2xl bg-white/10 ring-1 ring-white/15 backdrop-blur">
                    <Icon className="h-7 w-7" />
                  </div>
                  <h2 className="text-3xl font-semibold leading-tight tracking-tight">{f.title}</h2>
                  <p className="mt-4 max-w-md text-base leading-relaxed text-white/70">
                    {f.subtitle}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="relative">
          <div className="mb-8 flex gap-2">
            {LOGIN_FEATURES.map((_, i) => (
              <button
                key={i}
                onClick={() => setSlide(i)}
                aria-label={`Show feature ${i + 1}`}
                className={cn(
                  "h-1.5 rounded-full transition-all",
                  i === slide ? "w-8 bg-white" : "w-4 bg-white/25 hover:bg-white/40",
                )}
              />
            ))}
          </div>
          <blockquote className="max-w-md text-sm text-white/60">
            <p className="italic">
              "BYOB cut our billing errors to zero and saved us 2 hours daily."
            </p>
            <footer className="mt-2 text-xs text-white/50">— Tanay G., Cafe Owner</footer>
          </blockquote>
        </div>
      </div>

      {/* RIGHT — auth */}
      <div className="flex w-full flex-col items-center justify-center overflow-y-auto bg-background px-6 py-10 sm:px-10 lg:w-[45%]">
        <div className="w-full max-w-sm animate-fade-in">
          {/* Mobile brand — mini animated hero */}
          <div className="relative mb-8 overflow-hidden rounded-2xl byob-animated-gradient p-5 text-white shadow-lg lg:hidden">
            <div className="pointer-events-none absolute -top-10 -right-10 h-40 w-40 rounded-full bg-blue-500/30 blur-2xl byob-blob-a" />
            <div className="pointer-events-none absolute -bottom-10 -left-10 h-40 w-40 rounded-full bg-indigo-500/30 blur-2xl byob-blob-b" />
            <div className="relative flex items-center gap-3">
              <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/10 ring-1 ring-white/15 backdrop-blur">
                <Receipt className="h-5 w-5" />
              </div>
              <div className="min-w-0 leading-tight">
                <div className="text-xl font-bold tracking-tight">BYOB</div>
                <div className="text-[11px] uppercase tracking-widest text-white/70">
                  Build Your Own Billing
                </div>
              </div>
            </div>
          </div>

          {mode === "signup" && pendingEmail ? (
            <div className="animate-fade-in py-4 text-center">
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-primary/10">
                <Mail className="h-7 w-7 text-primary" />
              </div>
              <h1 className="mt-5 text-2xl font-semibold tracking-tight">Check your inbox</h1>
              <p className="mx-auto mt-2 max-w-xs text-sm text-muted-foreground">
                Click the link we sent to{" "}
                <span className="font-medium text-foreground">{pendingEmail}</span> to finish
                setting up your account.
              </p>

              <Button
                className="mt-6 w-full min-h-12 text-base"
                onClick={handleCheckVerification}
                disabled={checkingVerification}
              >
                {checkingVerification && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {checkingVerification ? "Checking…" : "I've verified my email"}
              </Button>

              <p className="mt-4 text-xs text-muted-foreground">
                Didn't receive an email?{" "}
                <button
                  type="button"
                  onClick={handleResendConfirmation}
                  disabled={resending}
                  className="font-medium text-foreground hover:underline disabled:opacity-50"
                >
                  {resending ? "Sending…" : "Resend"}
                </button>
              </p>

              <button
                type="button"
                onClick={() => setPendingEmail(null)}
                className="mt-6 text-xs text-muted-foreground hover:text-foreground"
              >
                ← Use a different email
              </button>
            </div>
          ) : (
            <>
              {/* Tabs */}
              <div className="mb-6 inline-flex rounded-lg border border-border bg-muted/40 p-1 text-sm">
                <button
                  onClick={() => setMode("signin")}
                  className={cn(
                    "rounded-md px-4 py-1.5 font-medium transition-colors",
                    mode === "signin"
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  Sign In
                </button>
                <button
                  onClick={() => setMode("signup")}
                  className={cn(
                    "rounded-md px-4 py-1.5 font-medium transition-colors",
                    mode === "signup"
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  Sign Up
                </button>
              </div>

              {mode === "signup" ? (
                <SignupForm
                  onGoogle={handleGoogle}
                  onNeedsConfirmation={setPendingEmail}
                  onAuthed={() => onAuthed(true)}
                  onSwitchToSignin={() => setMode("signin")}
                />
              ) : (
                <>
                  <h1 className="text-2xl font-semibold tracking-tight">Welcome to BYOB</h1>
                  <p className="mt-1 text-sm text-muted-foreground">Sign in to your BYOB account</p>

                  <button
                    onClick={handleGoogle}
                    className="mt-6 flex w-full items-center justify-center gap-3 rounded-lg border border-border bg-white px-4 py-2.5 text-sm font-medium text-slate-800 shadow-sm transition-colors hover:bg-slate-50"
                  >
                    <GoogleGlyph />
                    <span>Sign in with Google</span>
                  </button>
                  {/* A first Google sign-in creates the account, so Terms belong here too. */}
                  <p className="mt-2 text-center text-[11px] leading-relaxed text-muted-foreground">
                    By continuing with Google, you agree to BYOB&apos;s{" "}
                    <a
                      href="/terms"
                      target="_blank"
                      rel="noreferrer"
                      className="underline hover:text-foreground"
                    >
                      Terms &amp; Conditions
                    </a>
                    .
                  </p>

                  <div className="my-5 flex items-center gap-3">
                    <div className="h-px flex-1 bg-border" />
                    <span className="text-xs uppercase tracking-widest text-muted-foreground">
                      or
                    </span>
                    <div className="h-px flex-1 bg-border" />
                  </div>

                  <form onSubmit={handleSignIn} className="space-y-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="email">Email</Label>
                      <Input
                        key={prefillEmail ?? "email"}
                        id="email"
                        type="email"
                        autoComplete="email"
                        placeholder="you@cafe.com"
                        defaultValue={prefillEmail ?? undefined}
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="password">Password</Label>
                        <button
                          type="button"
                          className="text-xs text-muted-foreground hover:text-foreground disabled:opacity-50"
                          disabled={resettingPassword}
                          onClick={(e) => {
                            e.preventDefault();
                            void handleForgotPassword();
                          }}
                        >
                          {resettingPassword ? "Sending…" : "Forgot password?"}
                        </button>
                      </div>
                      <div className="relative">
                        <Input
                          id="password"
                          type={showPassword ? "text" : "password"}
                          autoComplete="current-password"
                          placeholder="••••••••"
                          required
                          className="pr-10"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? "Hide password" : "Show password"}
                          className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
                        >
                          {showPassword ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <Button type="submit" className="w-full min-h-12 text-base">
                      Sign In
                    </Button>
                  </form>
                </>
              )}

              <p className="mt-5 text-center text-sm text-muted-foreground">
                {mode === "signin" ? (
                  <>
                    Don't have an account?{" "}
                    <button
                      onClick={() => setMode("signup")}
                      className="font-medium text-foreground hover:underline"
                    >
                      Sign Up
                    </button>
                  </>
                ) : (
                  <>
                    Already have an account?{" "}
                    <button
                      onClick={() => setMode("signin")}
                      className="font-medium text-foreground hover:underline"
                    >
                      Sign In
                    </button>
                  </>
                )}
              </p>

              {/* Staff PIN collapsible */}
              <div className="mt-6 rounded-lg border border-border bg-muted/20">
                <button
                  onClick={() => setPinOpen((v) => !v)}
                  className="flex w-full items-center justify-between px-4 py-3 text-sm font-medium text-foreground"
                  aria-expanded={pinOpen}
                >
                  <span className="flex items-center gap-2">
                    <UserIcon className="h-4 w-4 text-muted-foreground" />
                    Staff? Use PIN login
                  </span>
                  <ChevronDown
                    className={cn(
                      "h-4 w-4 text-muted-foreground transition-transform",
                      pinOpen && "rotate-180",
                    )}
                  />
                </button>
                {pinOpen && (
                  <div className="border-t border-border p-4">
                    <Label className="text-xs uppercase tracking-widest text-muted-foreground">
                      Workspace ID
                    </Label>
                    <Input
                      value={pinSlug}
                      onChange={(e) => {
                        updatePinSlug(e.target.value);
                        if (pinError) setPinError(null);
                      }}
                      placeholder="your-cafe"
                      autoCapitalize="none"
                      spellCheck={false}
                      disabled={lockedUntil > 0 || pinBusy}
                      aria-invalid={!!pinError}
                      className="mt-2 min-h-12"
                    />
                    <Label className="mt-4 block text-xs uppercase tracking-widest text-muted-foreground">
                      Staff PIN
                    </Label>
                    <div className="mt-2 flex gap-2 sm:gap-3">
                      {digits.map((d, i) => (
                        <input
                          key={i}
                          ref={(el) => {
                            inputs.current[i] = el;
                          }}
                          value={d ? "•" : ""}
                          onChange={(e) => {
                            const raw = e.target.value.replace("•", "");
                            setDigit(i, raw);
                            if (pinError) setPinError(null);
                          }}
                          onKeyDown={(e) => handlePinKey(i, e)}
                          onFocus={(e) => e.target.select()}
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          maxLength={1}
                          disabled={lockedUntil > 0 || pinBusy}
                          aria-label={`PIN digit ${i + 1}`}
                          className="h-16 w-full rounded-xl border border-border bg-background text-center text-2xl font-semibold tabular-nums outline-none transition-colors focus:border-foreground/60 focus:ring-2 focus:ring-foreground/10 disabled:opacity-50 sm:h-14 sm:text-xl"
                        />
                      ))}
                    </div>
                    {pinError && !lockedUntil && (
                      <div
                        role="alert"
                        className="mt-3 flex gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2.5"
                      >
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                        <div className="text-xs leading-relaxed text-destructive">
                          <p className="font-semibold">Login failed</p>
                          <p>{pinError}</p>
                        </div>
                      </div>
                    )}
                    {lockedUntil > 0 && (
                      <p className="mt-3 text-center text-xs font-medium text-destructive">
                        Too many failed attempts — try again in {lockRemaining}s
                      </p>
                    )}
                    <Button
                      className="mt-4 w-full min-h-12 text-base"
                      onClick={handlePin}
                      disabled={lockedUntil > 0 || pinBusy}
                    >
                      {pinBusy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                      {pinBusy ? "Verifying…" : "Login"}
                    </Button>
                  </div>
                )}
              </div>
            </>
          )}

          <p className="mt-6 text-center text-xs text-muted-foreground">
            Learn more at{" "}
            <a
              href="https://getbyob.com"
              className="font-medium text-foreground hover:underline"
              target="_blank"
              rel="noreferrer"
            >
              getbyob.com
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}

// ============ Onboarding Wizard ============

type BizKey = "gaming" | "barber" | "coworking" | "spa" | "repair" | "other";

interface BizType {
  key: BizKey;
  title: string;
  desc: string;
  icon: ComponentType<{ className?: string }>;
  accent: string; // tailwind text color
  ring: string; // tailwind ring color
  billingMode: "time" | "service" | "custom";
  tagline: string;
  stations: { name: string; type: string }[];
  types: string[];
}

const BIZ_TYPES: BizType[] = [
  {
    key: "gaming",
    title: "Gaming Cafe",
    desc: "PCs, consoles, racing rigs — bill by time",
    icon: Gamepad2,
    accent: "text-blue-500",
    ring: "ring-blue-500/40",
    billingMode: "time",
    tagline: "Manage your stations, sessions, and billing — all in one place",
    stations: [
      { name: "PS5-1", type: "PS5" },
      { name: "PS5-2", type: "PS5" },
      { name: "PC-1", type: "PC" },
      { name: "PC-2", type: "PC" },
      { name: "PC-3", type: "PC" },
      { name: "RIG-1", type: "Racing Rig" },
    ],
    types: ["PS5", "PC", "Racing Rig"],
  },
  {
    key: "barber",
    title: "Barbershop / Salon",
    desc: "Chairs and stations — bill by service",
    icon: Scissors,
    accent: "text-pink-500",
    ring: "ring-pink-500/40",
    billingMode: "service",
    tagline: "Track chairs, services, and stylists — bill in seconds",
    stations: [
      { name: "Chair 1", type: "Chair" },
      { name: "Chair 2", type: "Chair" },
      { name: "Chair 3", type: "Chair" },
      { name: "Chair 4", type: "Chair" },
    ],
    types: ["Chair"],
  },
  {
    key: "coworking",
    title: "Coworking Space",
    desc: "Desks, meeting rooms — bill by time",
    icon: Building2,
    accent: "text-emerald-500",
    ring: "ring-emerald-500/40",
    billingMode: "time",
    tagline: "Hot desks, meeting rooms, and members — one clean dashboard",
    stations: [
      { name: "Desk 1", type: "Desk" },
      { name: "Desk 2", type: "Desk" },
      { name: "Desk 3", type: "Desk" },
      { name: "Meeting Room 1", type: "Meeting Room" },
    ],
    types: ["Desk", "Meeting Room"],
  },
  {
    key: "spa",
    title: "Spa / Wellness",
    desc: "Treatment rooms — bill by service",
    icon: Heart,
    accent: "text-rose-500",
    ring: "ring-rose-500/40",
    billingMode: "service",
    tagline: "Rooms, therapists, and treatments — booking made simple",
    stations: [
      { name: "Room 1", type: "Treatment Room" },
      { name: "Room 2", type: "Treatment Room" },
      { name: "Room 3", type: "Treatment Room" },
    ],
    types: ["Treatment Room"],
  },
  {
    key: "repair",
    title: "Repair Shop",
    desc: "Service bays — bill by service",
    icon: Wrench,
    accent: "text-amber-500",
    ring: "ring-amber-500/40",
    billingMode: "service",
    tagline: "Bays, jobs, and invoices — from intake to pickup",
    stations: [
      { name: "Bay 1", type: "Service Bay" },
      { name: "Bay 2", type: "Service Bay" },
      { name: "Bay 3", type: "Service Bay" },
    ],
    types: ["Service Bay"],
  },
  {
    key: "other",
    title: "Other",
    desc: "Custom station-based business",
    icon: LayoutGrid,
    accent: "text-violet-500",
    ring: "ring-violet-500/40",
    billingMode: "custom",
    tagline: "Build billing your way — flexible stations for any business",
    stations: [
      { name: "Station 1", type: "Station" },
      { name: "Station 2", type: "Station" },
      { name: "Station 3", type: "Station" },
    ],
    types: ["Station"],
  },
];

const WIZ_COUNTRIES = [
  {
    code: "IN",
    label: "India",
    currency: "INR",
    language: "English",
    taxRate: "18",
    taxLabel: "GST",
  },
  {
    code: "US",
    label: "United States",
    currency: "USD",
    language: "English",
    taxRate: "0",
    taxLabel: "Sales Tax",
  },
  {
    code: "UK",
    label: "United Kingdom",
    currency: "GBP",
    language: "English",
    taxRate: "20",
    taxLabel: "VAT",
  },
  { code: "AE", label: "UAE", currency: "AED", language: "Arabic", taxRate: "5", taxLabel: "VAT" },
  {
    code: "SG",
    label: "Singapore",
    currency: "SGD",
    language: "English",
    taxRate: "9",
    taxLabel: "GST",
  },
  {
    code: "AU",
    label: "Australia",
    currency: "AUD",
    language: "English",
    taxRate: "10",
    taxLabel: "GST",
  },
  {
    code: "CA",
    label: "Canada",
    currency: "CAD",
    language: "English",
    taxRate: "5",
    taxLabel: "GST",
  },
  {
    code: "DE",
    label: "Germany",
    currency: "EUR",
    language: "German",
    taxRate: "19",
    taxLabel: "VAT",
  },
  {
    code: "JP",
    label: "Japan",
    currency: "JPY",
    language: "Japanese",
    taxRate: "10",
    taxLabel: "Consumption Tax",
  },
  {
    code: "BR",
    label: "Brazil",
    currency: "BRL",
    language: "Portuguese",
    taxRate: "17",
    taxLabel: "ICMS",
  },
] as const;

const WIZ_CURRENCIES = ["INR", "USD", "GBP", "AED", "SGD", "AUD", "CAD", "EUR", "JPY", "BRL"];
/** tenants.currency holds the symbol the app prints (default "₹"). */
const CURRENCY_SYMBOLS: Record<string, string> = {
  INR: "₹",
  USD: "$",
  GBP: "£",
  AED: "AED",
  SGD: "S$",
  AUD: "A$",
  CAD: "C$",
  EUR: "€",
  JPY: "¥",
  BRL: "R$",
};
const WIZ_LANGUAGES = ["English", "Hindi", "Arabic", "German", "Japanese", "Portuguese"];

const WIZ_STEPS = [
  { n: 1, label: "You" },
  { n: 2, label: "Business" },
  { n: 3, label: "Customize" },
  { n: 4, label: "Stations" },
  { n: 5, label: "Done" },
];

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

function initialsOf(value: string): string {
  const parts = value.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  return (parts[0][0] + (parts[1]?.[0] ?? "")).toUpperCase();
}

function OnboardingWizard({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(1);

  // Step 1 — owner
  const [ownerName, setOwnerName] = useState("");
  const [email, setEmail] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [authProvider, setAuthProvider] = useState<string>("email");
  const [phone, setPhone] = useState("");
  const [ownerError, setOwnerError] = useState("");
  // Google sign-ups never saw the sign-up form's Terms checkbox, yet creating
  // the business records terms_accepted_at -- so they accept here, first.
  const [termsAccepted, setTermsAccepted] = useState(false);
  const needsTerms = authProvider !== "email";

  // Step 2 — business
  const [bizKey, setBizKey] = useState<BizKey | null>(null);
  const [bizName, setBizName] = useState("");
  const [nameError, setNameError] = useState("");

  // Step 3 — customization (defaults: India)
  const [country, setCountry] = useState("IN");
  const [currency, setCurrency] = useState("INR");
  const [language, setLanguage] = useState("English");
  const [taxRate, setTaxRate] = useState("18");
  const [taxLabel, setTaxLabel] = useState("GST");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [creating, setCreating] = useState(false);
  const { user: authUser, refreshProfile } = useAuth();

  const biz = bizKey ? BIZ_TYPES.find((b) => b.key === bizKey)! : null;

  const countryInfo = WIZ_COUNTRIES.find((c) => c.code === country) ?? WIZ_COUNTRIES[0];
  const pct = (step / WIZ_STEPS.length) * 100;
  const firstName = ownerName.trim().split(/\s+/)[0] || "there";
  const timezone = APP_TIME_ZONE;

  // Prefill identity from the signed-in Google account when available.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data } = await supabase.auth.getUser();
        const user = data?.user;
        if (cancelled || !user) return;
        const meta = (user.user_metadata ?? {}) as Record<string, string>;
        if (meta.full_name || meta.name) setOwnerName(meta.full_name || meta.name);
        if (user.email) setEmail(user.email);
        if (meta.avatar_url || meta.picture) setAvatarUrl(meta.avatar_url || meta.picture);
        setAuthProvider(user.app_metadata?.provider ?? "email");
      } catch (err) {
        console.warn("[Supabase] Onboarding profile prefill failed:", (err as Error)?.message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const applyCountry = (code: string) => {
    const info = WIZ_COUNTRIES.find((c) => c.code === code) ?? WIZ_COUNTRIES[0];
    setCountry(info.code);
    setCurrency(info.currency);
    setLanguage(info.language);
    setTaxRate(info.taxRate);
    setTaxLabel(info.taxLabel);
  };

  const goNext = () => {
    if (step === 1) {
      if (!ownerName.trim()) {
        setOwnerError("Your name is required");
        return;
      }
      if (!/^\d{10}$/.test(phone)) {
        setOwnerError("Enter a valid 10-digit phone number");
        return;
      }
      if (needsTerms && !termsAccepted) {
        setOwnerError("Please accept the Terms & Conditions to continue");
        return;
      }
      setOwnerError("");
      setStep(2);
      return;
    }
    if (step === 2) {
      if (!bizKey) return;
      if (!bizName.trim()) {
        setNameError("Business name is required");
        return;
      }
      setNameError("");
      if (!slugTouched) setSlug(slugify(bizName));
      setStep(3);
      return;
    }
    if (step === 3) {
      void createBusiness();
    }
  };

  const goBack = () => setStep((s) => Math.max(1, s - 1));

  /** Creates the tenant + seeds defaults, then advances to the success step. */
  const createBusiness = async () => {
    if (creating) return;
    setCreating(true);
    try {
      if (authUser?.id) {
        await provisionTenant({
          userId: authUser.id,
          businessName: bizName.trim(),
          businessType: bizKey ?? "other",
          // The country used to be saved as the city ("India").
          city: null,
          billingMode: biz?.billingMode === "service" ? "service" : "time",
        });
        await refreshProfile();
        await saveWizardSettings();
      }
      setStep(4);
    } catch (err) {
      console.error("[Onboarding] Business setup failed:", err);
      // The RPC may have actually succeeded server-side (e.g. on a slow/timeout
      // response) — re-fetch the profile and check whether a tenant_id now
      // exists. If it does, treat this as success instead of leaving the user
      // stuck on an error screen with an already-created business.
      let recovered = false;
      if (authUser?.id) {
        try {
          const profile = await refreshProfile();
          if (profile?.tenant_id) {
            recovered = true;
            setStep(4);
          }
        } catch {
          // refresh itself failed — fall through to the error toast below
        }
      }
      if (!recovered) {
        toast.error("Couldn't set up your business", {
          description: (err as Error)?.message ?? "Please try again.",
        });
      }
    } finally {
      setCreating(false);
    }
  };

  /**
   * Save what steps 1 and 3 ask for (audit H4). Currency, tax rate/label and the
   * owner's phone used to be collected and dropped, so every venue billed in ₹
   * at 18% GST whatever it chose. The business already exists by now, so a
   * failure here only warns.
   */
  const saveWizardSettings = async () => {
    try {
      const tenant = await settingsApi.fetchTenant();
      if (!tenant) return;
      const rate = Math.max(0, Number(taxRate) || 0);
      await settingsApi.saveTenantProfile({
        ...settingsApi.tenantToProfile(tenant, DEFAULT_CAFE_PROFILE),
        currency: CURRENCY_SYMBOLS[currency] ?? currency,
        taxEnabled: rate > 0,
        taxRate: rate,
        taxLabel: taxLabel.trim() || "Tax",
        contactPhone: phone ? `+91 ${phone}` : "",
      });
    } catch (err) {
      console.warn("[Onboarding] Saving tax/currency failed:", (err as Error)?.message);
      toast.warning("Your business is set up, but tax and currency weren't saved", {
        description: "Please set them in Settings → Business Profile.",
      });
    }
  };

  const skipCustomize = () => {
    applyCountry("IN");
    if (!slugTouched) setSlug(slugify(bizName));
    void createBusiness();
  };

  const finish = () => {
    toast.success(`Welcome to BYOB, ${bizName}!`, {
      description: `${countryInfo.label} · ${currency} · ${timezone}`,
    });
    onDone();
  };

  return (
    <div className="min-h-screen w-full bg-gradient-to-b from-muted/30 to-background px-4 py-8 sm:py-12">
      <div className="mx-auto w-full max-w-[720px]">
        {/* Brand */}
        <div className="mb-8 flex items-center gap-2">
          <div className="grid h-8 w-8 place-items-center rounded-lg bg-primary text-primary-foreground">
            <Receipt className="h-4 w-4" />
          </div>
          <div className="text-lg font-bold tracking-tight">BYOB</div>
        </div>

        {/* Numbered step indicator */}
        <div className="mb-3 flex items-center justify-between">
          {WIZ_STEPS.map((s, i) => {
            const done = step > s.n;
            const active = step === s.n;
            return (
              <div key={s.n} className="flex flex-1 items-center gap-2 last:flex-none">
                <div className="flex items-center gap-2">
                  <div
                    className={cn(
                      "grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-semibold transition-colors",
                      done || active
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    {done ? <Check className="h-3.5 w-3.5" /> : s.n}
                  </div>
                  <span
                    className={cn(
                      "hidden text-xs font-medium sm:block",
                      active ? "text-foreground" : "text-muted-foreground",
                    )}
                  >
                    {s.label}
                  </span>
                </div>
                {i < WIZ_STEPS.length - 1 && (
                  <div
                    className={cn("mx-2 h-px flex-1", step > s.n ? "bg-primary" : "bg-border")}
                  />
                )}
              </div>
            );
          })}
        </div>
        <div className="mb-10 h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary transition-all duration-500 ease-out"
            style={{ width: `${pct}%` }}
          />
        </div>

        <div key={step} className="animate-fade-in">
          {/* Step 1 — You */}
          {step === 1 && (
            <div>
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                Let's start with you
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                We'll use this for your account, receipts, and notifications.
              </p>

              <div className="mt-8 space-y-4">
                <div className="flex items-center gap-4 rounded-xl border border-border bg-card p-4 shadow-sm">
                  <Avatar className="h-14 w-14">
                    {avatarUrl && <AvatarImage src={avatarUrl} alt={ownerName} />}
                    <AvatarFallback className="text-sm font-semibold">
                      {initialsOf(ownerName)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">{email}</div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {authProvider === "google" ? "Verified via Google" : "Verified via email"} —
                      used for login and notifications
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="owner-name">Your name</Label>
                  <Input
                    id="owner-name"
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    maxLength={80}
                    className="h-11"
                    placeholder="Full name"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="owner-phone">Phone number</Label>
                  <div className="flex items-center gap-2">
                    <span className="grid h-11 w-14 shrink-0 place-items-center rounded-md border border-input bg-muted text-sm font-medium text-muted-foreground">
                      +91
                    </span>
                    <Input
                      id="owner-phone"
                      value={phone}
                      inputMode="numeric"
                      maxLength={10}
                      onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                      className="h-11"
                      placeholder="9876543210"
                    />
                  </div>
                </div>

                {needsTerms && (
                  <div className="flex items-start gap-2 pt-1">
                    <Checkbox
                      id="owner-terms"
                      checked={termsAccepted}
                      onCheckedChange={(v) => {
                        setTermsAccepted(v === true);
                        if (ownerError) setOwnerError("");
                      }}
                      className="mt-0.5"
                    />
                    <Label
                      htmlFor="owner-terms"
                      className="text-xs font-normal leading-relaxed text-muted-foreground"
                    >
                      I agree to BYOB&apos;s{" "}
                      <a
                        href="/terms"
                        target="_blank"
                        rel="noreferrer"
                        className="font-medium text-foreground hover:underline"
                      >
                        Terms &amp; Conditions
                      </a>
                    </Label>
                  </div>
                )}

                {ownerError && <p className="text-xs text-destructive">{ownerError}</p>}
              </div>
            </div>
          )}

          {/* Step 2 — Business */}
          {step === 2 && (
            <div>
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                Tell us about your business
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                Pick one — we'll set up sensible defaults you can tweak later.
              </p>
              <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
                {BIZ_TYPES.map((b) => {
                  const Icon = b.icon;
                  const selected = bizKey === b.key;
                  return (
                    <button
                      key={b.key}
                      onClick={() => setBizKey(b.key)}
                      className={cn(
                        "group relative flex h-full flex-col items-start rounded-xl border bg-card p-4 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md",
                        selected
                          ? "border-primary ring-2 ring-primary/30"
                          : "border-border hover:border-foreground/20",
                      )}
                    >
                      {selected && (
                        <div className="absolute right-3 top-3 grid h-5 w-5 place-items-center rounded-full bg-primary text-primary-foreground">
                          <Check className="h-3 w-3" />
                        </div>
                      )}
                      <div
                        className={cn(
                          "mb-3 grid h-10 w-10 place-items-center rounded-lg bg-muted",
                          b.accent,
                        )}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="text-sm font-semibold">{b.title}</div>
                      <div className="mt-1 text-xs leading-relaxed text-muted-foreground">
                        {b.desc}
                      </div>
                    </button>
                  );
                })}
              </div>

              {biz && (
                <div className="mt-6 animate-fade-in space-y-1.5">
                  <Label htmlFor="biz-name">Business name</Label>
                  <Input
                    id="biz-name"
                    value={bizName}
                    maxLength={80}
                    onChange={(e) => {
                      setBizName(e.target.value);
                      if (!slugTouched) setSlug(slugify(e.target.value));
                    }}
                    placeholder={`e.g. ${biz.title === "Other" ? "My Business" : biz.title}`}
                    className="h-11"
                  />
                  <p className="text-xs text-muted-foreground">{biz.tagline}</p>
                  {nameError && <p className="text-xs text-destructive">{nameError}</p>}
                </div>
              )}
            </div>
          )}

          {/* Step 3 — Customize */}
          {step === 3 && (
            <div>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                    Customize your setup
                  </h1>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Optional — you can change any of this later in Settings.
                  </p>
                </div>
                <Button variant="ghost" onClick={skipCustomize} className="text-muted-foreground">
                  Skip for now
                </Button>
              </div>

              <div className="mt-8 space-y-4">
                <div className="space-y-1.5">
                  <Label>Country / region</Label>
                  <Select value={country} onValueChange={applyCountry}>
                    <SelectTrigger className="h-11">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {WIZ_COUNTRIES.map((c) => (
                        <SelectItem key={c.code} value={c.code}>
                          {c.label} ({c.currency})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Currency</Label>
                    <Select value={currency} onValueChange={setCurrency}>
                      <SelectTrigger className="h-11">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {WIZ_CURRENCIES.map((c) => (
                          <SelectItem key={c} value={c}>
                            {c}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Language</Label>
                    <Select value={language} onValueChange={setLanguage}>
                      <SelectTrigger className="h-11">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {WIZ_LANGUAGES.map((l) => (
                          <SelectItem key={l} value={l}>
                            {l}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="wiz-slug">Workspace URL</Label>
                  <div className="flex items-center gap-2">
                    <span className="grid h-11 shrink-0 place-items-center rounded-md border border-input bg-muted px-3 text-sm font-medium text-muted-foreground">
                      getbyob.com/
                    </span>
                    <Input
                      id="wiz-slug"
                      value={slug}
                      maxLength={40}
                      onChange={(e) => {
                        setSlugTouched(true);
                        setSlug(slugify(e.target.value));
                      }}
                      className="h-11"
                      placeholder="my-business"
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Your public booking link will use this slug.
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="wiz-tax-rate">Tax rate (%)</Label>
                    <Input
                      id="wiz-tax-rate"
                      value={taxRate}
                      inputMode="numeric"
                      onChange={(e) =>
                        setTaxRate(e.target.value.replace(/[^\d.]/g, "").slice(0, 5))
                      }
                      className="h-11"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="wiz-tax-label">Tax label</Label>
                    <Input
                      id="wiz-tax-label"
                      value={taxLabel}
                      maxLength={24}
                      onChange={(e) => setTaxLabel(e.target.value)}
                      className="h-11"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Step 4 — Your Stations */}
          {step === 4 && <StationSetupStep onContinue={() => setStep(5)} />}

          {/* Step 5 — Summary */}
          {step === 5 && (
            <div className="text-center">
              <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-500/15 text-emerald-500 animate-scale-in">
                <Check className="h-8 w-8" strokeWidth={3} />
              </div>
              <h1 className="mt-6 text-2xl font-semibold tracking-tight sm:text-3xl">
                You're all set, {firstName}!
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {biz?.tagline ?? "Your workspace is ready."}
              </p>

              <div className="mx-auto mt-8 max-w-md rounded-xl border border-border bg-card p-5 text-left shadow-sm">
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">
                      Owner
                    </div>
                    <div className="mt-0.5 font-semibold">{ownerName || "—"}</div>
                    {phone && <div className="text-xs text-muted-foreground">+91 {phone}</div>}
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">
                      Business
                    </div>
                    <div className="mt-0.5 font-semibold">{bizName || "—"}</div>
                    <div className="text-xs text-muted-foreground">{biz?.title ?? "—"}</div>
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">
                      Region
                    </div>
                    <div className="mt-0.5 font-semibold">{countryInfo.label}</div>
                    <div className="text-xs text-muted-foreground">{currency}</div>
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">Tax</div>
                    <div className="mt-0.5 font-semibold">{taxRate || "0"}%</div>
                    <div className="text-xs text-muted-foreground">{taxLabel}</div>
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">
                      Billing mode
                    </div>
                    <div className="mt-0.5 font-semibold">
                      {biz?.billingMode === "time"
                        ? "Time-based"
                        : biz?.billingMode === "service"
                          ? "Service-based"
                          : "Custom"}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">
                      Workspace
                    </div>
                    <div className="mt-0.5 break-all font-semibold text-primary">
                      {slug || slugify(bizName) || "workspace"}
                    </div>
                  </div>
                </div>
              </div>

              <p className="mx-auto mt-4 max-w-md text-xs leading-relaxed text-muted-foreground">
                Stations, rate cards, and modules have been pre-configured for your business type.
                You can customize everything in Settings.
              </p>

              <Button onClick={finish} className="mt-8 h-11 w-full max-w-xs text-base">
                Go to Dashboard
              </Button>
            </div>
          )}
        </div>

        {/* Footer nav (hidden on final step) */}
        {step < 4 && (
          <div className="mt-10 flex items-center justify-between">
            <Button
              variant="ghost"
              onClick={goBack}
              disabled={step === 1}
              className="text-muted-foreground"
            >
              Back
            </Button>
            <Button
              onClick={goNext}
              disabled={(step === 2 && !bizKey) || creating}
              className="min-w-28"
            >
              {creating ? "Setting up..." : step === 3 ? "Finish" : "Next"}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ── Invoice generation, receipt, and history ─────────────────────────── */

/** Build a receipt locally when the backend is unreachable. */
function buildLocalInvoice(
  station: Station | undefined,
  amount: number,
  method: string,
  profile: CafeProfile,
  invoiceNumber: string,
  rateCards: RateCard[] = [],
  paymentReference?: string,
): InvoiceRecord {
  const now = Date.now();
  const adjustedStart = station?.startedAt ? effectiveStart(station, now) : undefined;
  const minutes = adjustedStart ? Math.max(0, Math.round((now - adjustedStart) / 60000)) : 0;
  const timeCharge = station
    ? calcCharge(station.billing, adjustedStart, now, {
        ratePrice: station.ratePrice,
        rateCards,
        graceMinutes: profile.gracePeriodMinutes,
        trueStartedAt: station.startedAt,
        deviceType: station.type,
      })
    : 0;
  const lines: InvoiceLine[] = [];
  if (station?.billing) {
    lines.push({
      label: station.billing,
      detail: `${station.name} · ${minutes} min`,
      amount: timeCharge,
    });
  }
  for (const item of station?.fnb ?? []) {
    lines.push({ label: item.name, qty: item.qty, amount: item.price });
  }
  const subtotal = lines.reduce((sum, l) => sum + l.amount, 0);
  const total = Math.max(0, amount);
  const discount = Math.max(0, subtotal - total);
  const rate = profile.taxEnabled ? Number(profile.taxRate) || 0 : 0;
  const tax = rate > 0 ? total - total / (1 + rate / 100) : 0;
  return {
    id: `local-${now}`,
    invoice_number: invoiceNumber,
    business_name: profile.businessName || "Demo Cafe",
    business_address: profile.address,
    business_phone: profile.contactPhone,
    gstin: undefined,
    customer_name: station?.customer || "Walk-in",
    issued_at: new Date(now).toISOString(),
    station_label: station ? `${station.name} — ${minutes} min` : undefined,
    lines,
    subtotal,
    discount,
    tax,
    tax_label: `${profile.taxLabel || "Tax"} (${rate}%)`,
    total,
    payment_method: method,
    payment_reference: paymentReference,
    status: total === 0 ? "issued" : "paid",
  };
}

function InvoiceReceipt({ invoice, onClose }: { invoice: InvoiceRecord; onClose: () => void }) {
  const issued = new Date(invoice.issued_at);

  const handleShare = async () => {
    const text = invoiceToText(invoice);
    try {
      if (typeof navigator !== "undefined" && navigator.share) {
        await navigator.share({ title: invoice.invoice_number, text });
        return;
      }
      await navigator.clipboard.writeText(text);
      toast.success("Invoice copied to clipboard");
    } catch {
      toast.error("Could not share invoice");
    }
  };

  return (
    <motion.div
      initial={{ y: 40, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ type: "spring", stiffness: 320, damping: 28 }}
    >
      <DialogHeader className="sr-only">
        <DialogTitle>Invoice {invoice.invoice_number}</DialogTitle>
      </DialogHeader>

      <div className="byob-receipt m-4 rounded-xl bg-white p-5 text-neutral-900 shadow-sm">
        <div className="text-center">
          <div className="text-lg font-semibold tracking-tight">{invoice.business_name}</div>
          {invoice.business_address && (
            <div className="mt-0.5 text-[11px] text-neutral-500">{invoice.business_address}</div>
          )}
          {invoice.gstin && (
            <div className="text-[11px] text-neutral-500">GSTIN: {invoice.gstin}</div>
          )}
          {invoice.business_phone && (
            <div className="text-[11px] text-neutral-500">Phone: {invoice.business_phone}</div>
          )}
        </div>

        <div className="my-3 border-t border-dashed border-neutral-300" />

        <div className="space-y-0.5 text-xs">
          <div className="font-semibold">INVOICE: {invoice.invoice_number}</div>
          <div className="text-neutral-600">
            Date: {formatDate(issued)}, {formatTime(issued)}
          </div>
          <div className="text-neutral-600">Customer: {invoice.customer_name}</div>
        </div>

        <div className="my-3 border-t border-dashed border-neutral-300" />

        <div className="space-y-2">
          {invoice.lines.length === 0 && (
            <div className="text-xs text-neutral-500">No line items.</div>
          )}
          {invoice.lines.map((line, i) => (
            <div key={i} className="flex items-start justify-between gap-3 text-xs">
              <div className="min-w-0">
                <div className="truncate font-medium">
                  {line.label}
                  {line.qty && line.qty > 1 ? ` x${line.qty}` : ""}
                </div>
                {line.detail && <div className="text-[11px] text-neutral-500">{line.detail}</div>}
              </div>
              <div className="shrink-0 font-mono tabular-nums">{money(line.amount)}</div>
            </div>
          ))}
        </div>

        <div className="my-3 border-t border-dashed border-neutral-300" />

        <div className="space-y-1 text-xs">
          <div className="flex justify-between">
            <span className="text-neutral-600">Subtotal</span>
            <span className="font-mono tabular-nums">{money(invoice.subtotal)}</span>
          </div>
          {invoice.discount > 0 && (
            <div className="flex justify-between">
              <span className="text-neutral-600">Discount</span>
              <span className="font-mono tabular-nums">-{money(invoice.discount)}</span>
            </div>
          )}
          {invoice.tax > 0 && (
            <div className="flex justify-between">
              <span className="text-neutral-600">{invoice.tax_label}</span>
              <span className="font-mono tabular-nums">{money(invoice.tax)}</span>
            </div>
          )}
        </div>

        <div className="my-3 border-t border-dashed border-neutral-300" />

        <div className="flex items-center justify-between">
          <span className="text-sm font-bold">TOTAL</span>
          <span className="font-mono text-lg font-bold tabular-nums">{money(invoice.total)}</span>
        </div>

        <div className="my-3 border-t border-dashed border-neutral-300" />

        <div className="flex items-center justify-between text-xs">
          <span className="text-neutral-600">
            Paid via: {invoice.payment_method}
            {invoice.payment_reference ? ` (${invoice.payment_reference})` : ""}
          </span>
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase",
              invoice.status === "paid"
                ? "bg-emerald-100 text-emerald-800"
                : invoice.status === "issued"
                  ? "bg-amber-100 text-amber-900"
                  : "bg-red-100 text-red-800",
            )}
          >
            {invoice.status}
          </span>
        </div>
      </div>

      <div className="byob-no-print flex gap-2 px-4 pb-4">
        <Button
          variant="outline"
          className="flex-1"
          onClick={() => {
            if (typeof window !== "undefined") {
              track("invoice_printed", { invoice_number: invoice.invoice_number });
              window.print();
            }
          }}
        >
          <Printer className="mr-2 h-4 w-4" /> Print
        </Button>
        <Button variant="outline" className="flex-1" onClick={handleShare}>
          <Share2 className="mr-2 h-4 w-4" /> Share
        </Button>
        <Button className="flex-1" onClick={onClose}>
          Close
        </Button>
      </div>
    </motion.div>
  );
}

function invoiceDayLabel(iso: string): string {
  const today = new Date();
  const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1000);
  const key = istDateKey(iso);
  if (key === istDateKey(today)) return "Today";
  if (key === istDateKey(yesterday)) return "Yesterday";
  return formatDate(iso);
}

function InvoicesView({ onOpen }: { onOpen: (invoice: InvoiceRecord) => void }) {
  const [invoiceList, setInvoiceList] = useState<InvoiceRecord[]>([]);
  const [query, setQuery] = useState("");

  // Tracks whether the real fetch succeeded (even with zero rows) so the
  // render can distinguish "empty tenant" from "fetch failed → mock fallback".
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let cancelled = false;
    listInvoices(100)
      .then((rows) => {
        if (cancelled) return;
        setLoaded(true);
        const mapped = (Array.isArray(rows) ? rows : []).map((r, i) =>
          normalizeInvoice(r, { ...EMPTY_INVOICE, id: `remote-${i}` }),
        );
        setInvoiceList(mapped);
      })
      .catch((err) => {
        console.warn("[Supabase] Invoice fetch failed:", err?.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return invoiceList;
    return invoiceList.filter(
      (inv) =>
        inv.invoice_number.toLowerCase().includes(q) || inv.customer_name.toLowerCase().includes(q),
    );
  }, [invoiceList, query]);

  const groups = useMemo(() => {
    const map = new Map<string, InvoiceRecord[]>();
    for (const inv of filtered) {
      const key = invoiceDayLabel(inv.issued_at);
      map.set(key, [...(map.get(key) ?? []), inv]);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const revenue = filtered.filter((i) => i.status !== "void").reduce((sum, i) => sum + i.total, 0);
  const avg = filtered.length > 0 ? revenue / filtered.length : 0;

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Invoices</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Billing history and receipts from completed sessions
          </p>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search invoice or customer"
            className="pl-9"
          />
        </div>
      </div>

      <Card className="overflow-hidden">
        <CardContent className="p-0">
          {groups.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <FileText className="h-10 w-10 text-muted-foreground/40" />
              <p className="mt-3 text-sm font-medium">
                {invoiceList.length === 0 && loaded
                  ? "No invoices yet"
                  : "No invoices match this search."}
              </p>
              {invoiceList.length === 0 && loaded && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Invoices will show up here once you bill your first session.
                </p>
              )}
            </div>
          ) : (
            groups.map(([label, rows]) => (
              <div key={label}>
                <div className="border-b border-border/60 bg-muted/40 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {label}
                </div>
                {rows.map((inv) => (
                  <button
                    key={inv.id}
                    type="button"
                    onClick={() => onOpen(inv)}
                    className="flex w-full items-center gap-3 border-b border-border/40 px-4 py-3 text-left text-sm transition-colors hover:bg-accent/40"
                  >
                    <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="w-20 shrink-0 font-mono text-xs">{inv.invoice_number}</span>
                    <span className="min-w-0 flex-1 truncate">{inv.customer_name}</span>
                    <span className="hidden w-16 shrink-0 text-xs text-muted-foreground sm:block">
                      {inv.payment_method}
                    </span>
                    <span
                      className={cn(
                        "hidden shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium capitalize sm:block",
                        invoiceStatusClass(inv.status),
                      )}
                    >
                      {inv.status}
                    </span>
                    <span className="w-20 shrink-0 text-right font-mono tabular-nums">
                      {money(inv.total)}
                    </span>
                    <span className="hidden w-16 shrink-0 text-right text-xs text-muted-foreground sm:block">
                      {formatTime(inv.issued_at)}
                    </span>
                  </button>
                ))}
              </div>
            ))
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs text-muted-foreground">
            <span>{filtered.length} invoices</span>
            <span>
              {money(revenue)} total · {money(avg)} avg
            </span>
          </div>
        </CardContent>
      </Card>
    </>
  );
}

/* ── Session history view ─────────────────────────────────────────────── */

function SessionHistoryView({
  log,
  onOpenInvoice,
  onOpenInvoiceAsync,
}: {
  log: SessionLogEntry[];
  onOpenInvoice: (invoice: InvoiceRecord) => void;
  onOpenInvoiceAsync: (loader: () => Promise<InvoiceRecord | null>) => void;
}) {
  const [query, setQuery] = useState("");
  const [stationFilter, setStationFilter] = useState("all");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [receiptFilter, setReceiptFilter] = useState("all");

  const openReceiptFor = (entry: SessionLogEntry) => {
    if (!entry.sessionId) return;
    onOpenInvoiceAsync(async () => {
      const summary = await fetchInvoiceForSession(entry.sessionId!);
      if (!summary) return null;
      const detail = await fetchInvoiceDetail(summary.id);
      const fallback: InvoiceRecord = {
        id: summary.id,
        invoice_number: summary.invoice_number,
        business_name: "",
        customer_name: entry.customer,
        issued_at: new Date(entry.endedAt).toISOString(),
        station_label: entry.stationName,
        lines: [],
        subtotal: entry.total,
        discount: 0,
        tax: 0,
        tax_label: "Tax",
        total: Number(summary.total ?? entry.total),
        payment_method: entry.paymentMethod,
        status: (summary.status as InvoiceStatus) ?? "issued",
      };
      return normalizeInvoice(detail, fallback);
    });
  };

  const stationOptions = useMemo(
    () => Array.from(new Set(log.map((e) => e.stationName))).sort(),
    [log],
  );
  const paymentOptions = useMemo(
    () => Array.from(new Set(log.map((e) => e.paymentMethod))).sort(),
    [log],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return log.filter((e) => {
      if (stationFilter !== "all" && e.stationName !== stationFilter) return false;
      if (paymentFilter !== "all" && e.paymentMethod !== paymentFilter) return false;
      if (receiptFilter === "with" && !e.sessionId) return false;
      if (receiptFilter === "without" && e.sessionId) return false;
      if (!q) return true;
      return (
        e.customer.toLowerCase().includes(q) ||
        e.stationName.toLowerCase().includes(q) ||
        e.paymentMethod.toLowerCase().includes(q) ||
        (e.phone ?? "").toLowerCase().includes(q)
      );
    });
  }, [log, query, stationFilter, paymentFilter, receiptFilter]);

  const groups = useMemo(() => {
    const map = new Map<string, SessionLogEntry[]>();
    for (const e of filtered) {
      const key = invoiceDayLabel(new Date(e.endedAt).toISOString());
      map.set(key, [...(map.get(key) ?? []), e]);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const revenue = filtered.reduce((s, e) => s + e.total, 0);
  const minutes = filtered.reduce((s, e) => s + e.durationMinutes, 0);

  return (
    <>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Session History</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Every ended session with customer, station, duration, charges, and payment
        </p>
      </div>

      <Tabs defaultValue="history">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="history">Sessions</TabsTrigger>
            <TabsTrigger value="invoices">Invoices</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="history" className="mt-0">
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <Card>
              <CardContent className="p-4">
                <div className="text-xs uppercase tracking-wider text-muted-foreground">
                  Sessions
                </div>
                <div className="mt-1 text-2xl font-semibold tabular-nums">{filtered.length}</div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-xs uppercase tracking-wider text-muted-foreground">
                  Collected
                </div>
                <div className="mt-1 text-2xl font-semibold tabular-nums">{money(revenue)}</div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-xs uppercase tracking-wider text-muted-foreground">
                  Play time
                </div>
                <div className="mt-1 text-2xl font-semibold tabular-nums">
                  {formatDurationMins(minutes)}
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="mb-4 flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search customer, station, payment"
                className="pl-9"
              />
            </div>

            <Select value={stationFilter} onValueChange={setStationFilter}>
              <SelectTrigger className="w-[150px]" aria-label="Filter by station">
                <SelectValue placeholder="Station" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All stations</SelectItem>
                {stationOptions.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={paymentFilter} onValueChange={setPaymentFilter}>
              <SelectTrigger className="w-[150px]" aria-label="Filter by payment method">
                <SelectValue placeholder="Payment" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All payments</SelectItem>
                {paymentOptions.map((p) => (
                  <SelectItem key={p} value={p}>
                    {p}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={receiptFilter} onValueChange={setReceiptFilter}>
              <SelectTrigger className="w-[150px]" aria-label="Filter by receipt status">
                <SelectValue placeholder="Receipt" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Any receipt</SelectItem>
                <SelectItem value="with">Has receipt</SelectItem>
                <SelectItem value="without">No receipt</SelectItem>
              </SelectContent>
            </Select>

            {(query ||
              stationFilter !== "all" ||
              paymentFilter !== "all" ||
              receiptFilter !== "all") && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setQuery("");
                  setStationFilter("all");
                  setPaymentFilter("all");
                  setReceiptFilter("all");
                }}
              >
                Clear
              </Button>
            )}
          </div>

          <Card className="overflow-hidden">
            <CardContent className="p-0">
              {groups.length === 0 ? (
                <div className="py-12 text-center text-sm text-muted-foreground">
                  No sessions logged yet.
                </div>
              ) : (
                groups.map(([label, rows]) => (
                  <div key={label}>
                    <div className="border-b border-border/60 bg-muted/40 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      {label}
                    </div>
                    {rows.map((e) => (
                      <div
                        key={e.id}
                        className="border-b border-border/40 px-4 py-3 text-sm transition-colors hover:bg-accent/30"
                      >
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span className="w-20 shrink-0 font-medium">{e.stationName}</span>
                          <span className="min-w-0 flex-1 truncate">{e.customer}</span>
                          <span className="shrink-0 text-xs text-muted-foreground">
                            {formatDurationMins(e.durationMinutes)}
                          </span>
                          <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                            {e.paymentMethod}
                          </span>
                          <span className="w-20 shrink-0 text-right font-mono tabular-nums">
                            {money(e.total)}
                          </span>
                          {e.sessionId && (
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7 shrink-0"
                              aria-label={`View receipt for ${e.stationName}`}
                              onClick={() => openReceiptFor(e)}
                            >
                              <Receipt className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                          <span>{e.deviceType}</span>
                          <span>{e.billing}</span>
                          <span>
                            {formatClockTime(e.startedAt)} – {formatClockTime(e.endedAt)}
                          </span>
                          <span>Session {money(e.sessionCharge)}</span>
                          {e.fnbCharge > 0 && <span>F&B {money(e.fnbCharge)}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="invoices" className="mt-0">
          <InvoicesView onOpen={onOpenInvoice} />
        </TabsContent>
      </Tabs>
    </>
  );
}

function CustomerLookupView({
  customers,
  plans,
  onAssignPlan,
  canExport = false,
}: {
  customers: CustomerRecord[];
  plans: MembershipPlan[];
  /** Resolves true once the server has saved the change. */
  onAssignPlan: (customerId: string, planId: string | null) => Promise<boolean>;
  /** Owners and managers only: the export has every customer's full phone number. */
  canExport?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<CustomerRecord | null>(null);

  const [sort, setSort] = useState<SortState | null>(null);

  const filtered = sortCustomers(filterCustomers(customers, query), sort);

  /** A sortable column header: shows the active direction, click to sort/flip. */
  const SortHead = ({
    label,
    sortKey,
    align = "left",
  }: {
    label: string;
    sortKey: SortKey;
    align?: "left" | "right";
  }) => {
    const active = sort?.key === sortKey;
    const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
    return (
      <TableHead
        className={cn("h-9 px-3 text-xs", align === "right" && "text-right")}
        aria-sort={!active ? "none" : sort.dir === "asc" ? "ascending" : "descending"}
      >
        <button
          type="button"
          onClick={() => setSort((cur) => nextSort(cur, sortKey))}
          className={cn(
            "inline-flex items-center gap-1 font-medium uppercase tracking-wide hover:text-foreground",
            active ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {label}
          <Icon className={cn("h-3 w-3", !active && "opacity-40")} />
        </button>
      </TableHead>
    );
  };

  const downloadAllCustomersCsv = () => {
    const rows = customers.map((c) => {
      const plan = planForCustomer(c, plans);
      return [
        c.customer_name_enc,
        c.customer_phone_enc ?? "",
        c.total_sessions ?? 0,
        c.total_spent ?? 0,
        c.loyalty_points ?? 0,
        plan?.name ?? "",
        c.last_visit ?? "",
      ];
    });
    const header = [
      "Name",
      "Phone",
      "Total Visits",
      "Total Spent",
      "Loyalty Points",
      "Membership Plan",
      "Last Visit",
    ];
    // toCsv quotes every cell and neutralises spreadsheet formulas (names come
    // from the public booking page).
    const csv = toCsv([header, ...rows]);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `customers-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    track("customers_exported", { count: customers.length });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-100 dark:bg-indigo-500/15">
            <Search className="h-5 w-5 text-indigo-600 dark:text-indigo-300" />
          </span>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Search User</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Look up any customer by name or mobile number
            </p>
          </div>
        </div>
        {canExport && (
          <Button
            variant="outline"
            size="sm"
            disabled={customers.length === 0}
            onClick={downloadAllCustomersCsv}
          >
            <Download className="mr-2 h-4 w-4" />
            Download all customers
          </Button>
        )}
      </div>

      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name or mobile number"
          className="pl-9"
        />
      </div>

      {filtered.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            {customers.length === 0 ? "No customers yet." : "No matching customers found."}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            {filtered.length === customers.length
              ? `${customers.length} customers`
              : `${filtered.length} of ${customers.length} customers`}
          </p>
          <Card>
            <CardContent className="p-0">
              <div className="max-h-[70vh] overflow-auto">
                <Table>
                  <TableHeader className="sticky top-0 z-10 bg-card shadow-[0_1px_0_0_var(--border)]">
                    <TableRow className="hover:bg-transparent">
                      <SortHead label="Name" sortKey="name" />
                      <TableHead className="h-9 px-3 text-xs font-medium uppercase tracking-wide">
                        Phone
                      </TableHead>
                      <TableHead className="h-9 px-3 text-xs font-medium uppercase tracking-wide">
                        Plan
                      </TableHead>
                      <SortHead label="Visits" sortKey="visits" align="right" />
                      <SortHead label="Spent" sortKey="spent" align="right" />
                      <SortHead label="Points" sortKey="points" align="right" />
                      <TableHead className="h-9 px-3 text-xs font-medium uppercase tracking-wide">
                        Last visit
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtered.map((c) => (
                      <TableRow
                        key={c.id}
                        tabIndex={0}
                        onClick={() => setSelected(c)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelected(c);
                          }
                        }}
                        className="cursor-pointer even:bg-muted/30 focus-visible:bg-muted focus-visible:outline-none"
                      >
                        <TableCell className="max-w-[16rem] truncate px-3 py-2 font-medium">
                          {c.customer_name_enc}
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-3 py-2 tabular-nums text-muted-foreground">
                          {maskPhone(c.customer_phone_enc)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-3 py-2">
                          {c.plan_name ?? <span className="text-muted-foreground">—</span>}
                        </TableCell>
                        <TableCell className="px-3 py-2 text-right tabular-nums">
                          {c.total_sessions ?? 0}
                        </TableCell>
                        <TableCell className="px-3 py-2 text-right tabular-nums">
                          ₹{(c.total_spent ?? 0).toLocaleString("en-IN")}
                        </TableCell>
                        <TableCell className="px-3 py-2 text-right tabular-nums">
                          {c.loyalty_points ?? 0}
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-3 py-2 text-muted-foreground">
                          {formatLastVisit(c.last_visit)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="sm:max-w-lg">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle>{selected.customer_name_enc}</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 py-1">
                <div className="grid grid-cols-2 gap-3 text-sm">
                  {[
                    ["Phone", maskPhone(selected.customer_phone_enc)],
                    ["Last visit", formatLastVisit(selected.last_visit)],
                    ["Total visits", String(selected.total_sessions ?? 0)],
                    ["Total spent", `₹${selected.total_spent ?? 0}`],
                    ["Loyalty points", `${selected.loyalty_points ?? 0} pts`],
                  ].map(([k, v]) => (
                    <div key={k} className="rounded-lg border border-border bg-muted/40 p-3">
                      <div className="text-xs uppercase tracking-wider text-muted-foreground">
                        {k}
                      </div>
                      <div className="mt-0.5 font-medium tabular-nums">{v}</div>
                    </div>
                  ))}
                </div>
                <div className="space-y-1.5">
                  <Label>Membership plan</Label>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant={selected.active_membership_id ? "outline" : "default"}
                      onClick={async () => {
                        if (await onAssignPlan(selected.id, null))
                          setSelected({ ...selected, active_membership_id: null, plan_name: null });
                      }}
                    >
                      None
                    </Button>
                    {plans.map((p) => (
                      <Button
                        key={p.id}
                        size="sm"
                        variant={selected.plan_name === p.name ? "default" : "outline"}
                        onClick={async () => {
                          if (await onAssignPlan(selected.id, p.id))
                            setSelected({
                              ...selected,
                              active_membership_id: p.id,
                              plan_name: p.name,
                            });
                        }}
                      >
                        {p.name}
                      </Button>
                    ))}
                  </div>
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setSelected(null)}>
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
