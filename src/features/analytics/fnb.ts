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
}

export function fnbTotals(orders: FnbOrderRow[]): FnbTotals {
  let revenue = 0;
  let itemsSold = 0;
  let counterRevenue = 0;
  for (const o of orders) {
    revenue += o.lineTotal;
    itemsSold += o.quantity;
    if (!o.session) counterRevenue += o.lineTotal;
  }
  return { revenue, itemsSold, counterRevenue };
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
