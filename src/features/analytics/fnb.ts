/**
 * Analytics F&B view (2026-10-25): food and drink revenue and the best
 * sellers, worked out from the order lines themselves so the items chart and
 * the revenue figure come from the same rows.
 */
import { istDateKey, istHour } from "@/lib/time";

/** One session_orders row, with the session it was put on (null for a counter sale). */
export interface FnbOrderRow {
  itemId: string | null;
  name: string;
  /**
   * The item's category now, else the one saved on the order line, else null.
   * Current first, so a renamed category ("DRINKS" -> "COLD DRINKS") stays one.
   */
  category: string | null;
  sessionId: string | null;
  quantity: number;
  lineTotal: number;
  /** ISO instant. */
  orderedAt: string;
  session: {
    status: string;
    voidedAt: string | null;
    paymentMethod: string | null;
    discountReason: string | null;
  } | null;
}

/**
 * Sold, not just ordered: a counter sale, or a tab on a session that was
 * billed. Open tabs aren't paid yet; a voided session's tab was written off
 * (older voids were marked free + "Ended without billing", see void_safety).
 */
export function isBilled(o: FnbOrderRow): boolean {
  if (!o.session) return true;
  const s = o.session;
  if (s.status !== "completed" || s.voidedAt) return false;
  return !(s.paymentMethod === "free" && s.discountReason === "Ended without billing");
}

export interface FnbItemTotal {
  name: string;
  quantity: number;
  revenue: number;
}

/**
 * The `n` items sold most, by quantity (revenue breaks ties). Lines group by
 * menu item, so a renamed item stays one bar under its latest name; a line
 * with no item id groups by name.
 */
export function topItems(orders: FnbOrderRow[], n = 5): FnbItemTotal[] {
  const by = new Map<string, FnbItemTotal & { at: string }>();
  for (const o of orders) {
    const key = o.itemId ?? `name:${o.name.trim().toLowerCase()}`;
    const prev = by.get(key);
    if (!prev) {
      by.set(key, { name: o.name, quantity: o.quantity, revenue: o.lineTotal, at: o.orderedAt });
      continue;
    }
    prev.quantity += o.quantity;
    prev.revenue += o.lineTotal;
    if (o.orderedAt > prev.at) {
      prev.name = o.name;
      prev.at = o.orderedAt;
    }
  }
  return Array.from(by.values())
    .sort(
      (a, b) => b.quantity - a.quantity || b.revenue - a.revenue || a.name.localeCompare(b.name),
    )
    .slice(0, n)
    .map(({ name, quantity, revenue }) => ({ name, quantity, revenue: Math.round(revenue) }));
}

export interface FnbTotals {
  revenue: number;
  itemsSold: number;
  /** Sold without a session. */
  counterRevenue: number;
  /** On session tabs. */
  tabRevenue: number;
  /** Sessions with at least one item on the tab. */
  sessionsWithFnb: number;
}

export function fnbTotals(orders: FnbOrderRow[]): FnbTotals {
  let revenue = 0;
  let itemsSold = 0;
  let counterRevenue = 0;
  const sessions = new Set<string>();
  for (const o of orders) {
    revenue += o.lineTotal;
    itemsSold += o.quantity;
    if (!o.session) counterRevenue += o.lineTotal;
    else if (o.sessionId) sessions.add(o.sessionId);
  }
  return {
    revenue,
    itemsSold,
    counterRevenue,
    tabRevenue: revenue - counterRevenue,
    sessionsWithFnb: sessions.size,
  };
}

export const UNCATEGORISED = "No category";

export interface FnbCategoryTotal {
  name: string;
  revenue: number;
  quantity: number;
}

/** Revenue and quantity per category, highest revenue first. */
export function byCategory(orders: FnbOrderRow[]): FnbCategoryTotal[] {
  const by = new Map<string, FnbCategoryTotal>();
  for (const o of orders) {
    const raw = o.category?.trim();
    const key = raw ? raw.toLowerCase() : "";
    const prev = by.get(key) ?? { name: raw || UNCATEGORISED, revenue: 0, quantity: 0 };
    prev.revenue += o.lineTotal;
    prev.quantity += o.quantity;
    by.set(key, prev);
  }
  return Array.from(by.values())
    .map((c) => ({ ...c, revenue: Math.round(c.revenue) }))
    .sort((a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name));
}

/** Revenue per India-time day key ("2026-10-25"), or per hour 0-23 when `byHour`. */
export function fnbRevenueBy(orders: FnbOrderRow[], byHour: boolean): Map<string, number> {
  const out = new Map<string, number>();
  for (const o of orders) {
    const key = byHour ? String(istHour(o.orderedAt)) : istDateKey(o.orderedAt);
    out.set(key, (out.get(key) ?? 0) + o.lineTotal);
  }
  return out;
}
