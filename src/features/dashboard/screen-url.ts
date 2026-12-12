import { type NavKey } from "./nav-config";

/**
 * Which dashboard screen is open lives in the address bar (QA 2026-09-29 #12),
 * so a refresh keeps your place, Back goes to the previous screen, and a
 * screen can be bookmarked: /?view=analytics, /?view=settings&tab=rates.
 * Stations (the home screen) has no `view`.
 */

export type StationsTab = "live" | "history";

export const SETTINGS_TABS = [
  "modules",
  "rates",
  "services",
  "stations",
  "fnb",
  "staff",
  "business",
  "branches",
  "security",
  "plan",
] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number];

/** Screens reachable from the URL. "sessions" isn't one: it's Stations → Session History. */
const VIEWS = [
  "bookings",
  "fnb",
  "analytics",
  "invoices",
  "staff",
  "rewards",
  "customers",
  "settings",
] as const satisfies readonly NavKey[];

export interface ScreenSearch {
  view?: string;
  tab?: string;
  /** A TV's pairing code (the QR code on BYOB TV): Settings → Stations opens Add a TV with it. */
  tv?: string;
}

export interface Screen {
  nav: NavKey;
  stationsTab: StationsTab;
  settingsTab: SettingsTab;
}

const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T =>
  typeof v === "string" && (list as readonly string[]).includes(v);

/** Route search validator: keeps only `view` / `tab` strings and a code-shaped `tv`. */
export function validateScreenSearch(raw: Record<string, unknown>): ScreenSearch {
  const out: ScreenSearch = {};
  if (typeof raw.view === "string") out.view = raw.view;
  if (typeof raw.tab === "string") out.tab = raw.tab;
  if (typeof raw.tv === "string" && /^[A-Za-z0-9]{6}$/.test(raw.tv)) out.tv = raw.tv;
  return out;
}

/** The screen a URL asks for; anything unknown falls back to Stations. */
export function readScreen(search: ScreenSearch): Screen {
  const history = search.view === "history";
  return {
    nav: history ? "stations" : isOneOf(VIEWS, search.view) ? search.view : "stations",
    stationsTab: history ? "history" : "live",
    settingsTab:
      search.view === "settings" && isOneOf(SETTINGS_TABS, search.tab) ? search.tab : "modules",
  };
}

/** The URL search for a screen (the defaults are left out, so home is plain "/"). */
export function screenSearch(
  nav: NavKey,
  sub?: { stationsTab?: StationsTab; settingsTab?: SettingsTab },
): ScreenSearch {
  if (nav === "stations" || nav === "sessions")
    return sub?.stationsTab === "history" || nav === "sessions" ? { view: "history" } : {};
  if (nav === "settings" && sub?.settingsTab && sub.settingsTab !== "modules")
    return { view: "settings", tab: sub.settingsTab };
  return { view: nav };
}

export const sameScreen = (a: ScreenSearch, b: ScreenSearch) =>
  (a.view ?? "") === (b.view ?? "") && (a.tab ?? "") === (b.tab ?? "");
