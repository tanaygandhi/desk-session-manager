import { type ComponentType } from "react";
import {
  LayoutGrid,
  History,
  Calendar,
  Coffee,
  BarChart3,
  Settings,
  Users,
  Receipt,
  Search,
  Star,
} from "lucide-react";
import { type Booking } from "@/features/shifts/shift-sidebar";

export type NavKey =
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

export interface NavItem {
  key: NavKey;
  label: string;
  icon: ComponentType<{ className?: string }>;
}

export type ModuleKey = Exclude<NavKey, "settings" | "rewards" | "customers">;

interface ModuleDef {
  key: ModuleKey;
  label: string;
  icon: ComponentType<{ className?: string }>;
  description: string;
  locked?: boolean;
}

export const MODULE_DEFS: Record<ModuleKey, ModuleDef> = {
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

export interface ModuleState {
  key: ModuleKey;
  enabled: boolean;
}

export const DEFAULT_MODULES: ModuleState[] = DEFAULT_MODULE_ORDER.map((k) => ({
  key: k,
  enabled: k !== "fnb",
}));

export const SETTINGS_NAV: NavItem = { key: "settings", label: "Settings", icon: Settings };

export const REWARDS_NAV: NavItem = { key: "rewards", label: "Rewards", icon: Star };

export const CUSTOMERS_NAV: NavItem = { key: "customers", label: "Customers", icon: Search };

export const PLACEHOLDER_TITLES: Record<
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

/**
 * Height of the phone bottom bar, home indicator included. Anything else pinned
 * to the bottom on phones (the F&B cart bar) sits on top of it.
 */
export const BOTTOM_NAV_HEIGHT = "calc(4rem + env(safe-area-inset-bottom))";
