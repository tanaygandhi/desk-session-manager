/**
 * Analytics <-> Supabase wiring.
 *
 * Reads the pre-aggregated rollup tables (daily_metrics, hourly_metrics,
 * station_daily_metrics). All queries are explicitly scoped to the current
 * user's tenant_id (looked up from their own profile row), since these tables
 * also restrict SELECT to owner/manager roles.
 */
import { supabase } from "@/lib/supabase";
import { getCurrentUserContext } from "@/lib/tenant-context";
import { istDayOfWeek, istHour, istMidnightUtc, istWallClockNow } from "@/lib/time";
import { formatMoney } from "@/lib/currency";
import { formatUtilization, utilizationPercent } from "./utilization";
import { shapeHourly } from "./heatmap";
import { rangeWindow, type Period } from "./ranges";
import {
  byCategory,
  fnbRevenueBy,
  fnbTotals,
  isBilled,
  topItems,
  type FnbCategoryTotal,
  type FnbItemTotal,
  type FnbOrderRow,
} from "./fnb";

export type AnalyticsRange = Period;

/** One bar of a revenue trend; `date` ("2026-10-25") is set for daily bars. */
export interface TrendPoint {
  label: string;
  revenue: number;
  date?: string;
}

export interface AnalyticsStat {
  label: string;
  value: string;
  /** Percentage change vs the immediately preceding period; null when unknown. */
  change: number | null;
}

export interface AnalyticsData {
  stats: AnalyticsStat[];
  /** The tiles' raw numbers, for F&B's share and the Compare view. */
  totals: AnalyticsTotals;
  trend: TrendPoint[];
  deviceMix: { device: string; sessions: number }[];
  isEmpty: boolean;
}

export class AnalyticsPermissionError extends Error {
  constructor() {
    super("Analytics is only available to owners and managers.");
    this.name = "AnalyticsPermissionError";
  }
}

type Row = Record<string, any>;

const num = (v: unknown) => (v == null ? 0 : Number(v) || 0);

function isPermissionError(err: any) {
  const code = err?.code ?? "";
  const msg = String(err?.message ?? "").toLowerCase();
  return code === "42501" || code === "PGRST301" || msg.includes("permission denied");
}

const PAGE_SIZE = 1000;

/** Every row of a query, fetched PAGE_SIZE at a time (the API caps a request at 1,000). */
async function fetchAllRows(
  page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>,
): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    const batch = (data ?? []) as Row[];
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) return rows;
  }
}

function toISODate(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function addDays(d: Date, n: number) {
  const c = new Date(d);
  c.setDate(c.getDate() + n);
  return c;
}

function hourLabel(h: number) {
  const suffix = h < 12 ? "a" : "p";
  const base = h % 12 === 0 ? 12 : h % 12;
  return `${base}${suffix}`;
}

/** Trend bar label: weekday for the 7-day range, else "25 Oct". */
function dayLabel(period: AnalyticsRange, d: Date) {
  return period.key === "7d"
    ? d.toLocaleDateString("en-IN", { weekday: "short" })
    : d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function pctChange(current: number, prior: number): number | null {
  if (!Number.isFinite(prior) || prior === 0) return null;
  return ((current - prior) / prior) * 100;
}

function fmtMoney(v: number) {
  return formatMoney(v);
}

function fmtDuration(minutes: number) {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export interface AnalyticsTotals {
  revenue: number;
  sessions: number;
  /** Minutes. */
  avgDuration: number;
  /** Station utilization, 0-100. */
  occupancy: number;
  newCustomers: number;
  fnbRevenue: number;
  hasRows: boolean;
}

type Totals = AnalyticsTotals;

function aggregate(rows: Row[]): Totals {
  let revenue = 0;
  let sessions = 0;
  let durationWeighted = 0;
  let newCustomers = 0;
  let fnbRevenue = 0;

  for (const r of rows) {
    const s = num(r["total_sessions"]);
    revenue += num(r["total_revenue"]);
    sessions += s;
    durationWeighted += num(r["avg_session_duration"]) * s;
    newCustomers += num(r["new_customers"]);
    // Food and drink (session tabs + counter sales). This tile used to show
    // service_revenue (salon / spa sessions) by mistake -- QA C1.
    fnbRevenue += num(r["fnb_revenue"]);
  }

  return {
    revenue,
    sessions,
    avgDuration: sessions > 0 ? durationWeighted / sessions : 0,
    occupancy: utilizationPercent(rows),
    newCustomers,
    fnbRevenue,
    hasRows: rows.length > 0,
  };
}

function buildStats(cur: Totals, prior: Totals | null): AnalyticsStat[] {
  const change = (c: number, p: number | undefined) =>
    prior && prior.hasRows && p !== undefined ? pctChange(c, p) : null;

  return [
    { label: "Revenue", value: fmtMoney(cur.revenue), change: change(cur.revenue, prior?.revenue) },
    {
      label: "Sessions",
      value: cur.sessions.toLocaleString("en-IN"),
      change: change(cur.sessions, prior?.sessions),
    },
    {
      label: "Avg Session Time",
      value: fmtDuration(cur.avgDuration),
      change: change(cur.avgDuration, prior?.avgDuration),
    },
    {
      label: "Station Utilization",
      value: formatUtilization(cur.occupancy),
      change: change(cur.occupancy, prior?.occupancy),
    },
    {
      label: "New Customers",
      value: cur.newCustomers.toLocaleString("en-IN"),
      change: change(cur.newCustomers, prior?.newCustomers),
    },
    {
      label: "F&B Revenue",
      value: fmtMoney(cur.fnbRevenue),
      change: change(cur.fnbRevenue, prior?.fnbRevenue),
    },
  ];
}

async function getTenantId(): Promise<string> {
  const { tenantId, role: rawRole } = await getCurrentUserContext();
  const role = String(rawRole ?? "").toLowerCase();
  if (role && role !== "owner" && role !== "manager" && role !== "admin") {
    throw new AnalyticsPermissionError();
  }
  return tenantId;
}

/** The real instant of 00:00 India time on a window day, `plusDays` later. */
const dayInstant = (d: Date, plusDays = 0) =>
  istMidnightUtc(d.getFullYear(), d.getMonth(), d.getDate() + plusDays);

export async function fetchAnalytics(period: AnalyticsRange): Promise<AnalyticsData> {
  try {
    const tenantId = await getTenantId();
    const {
      start: startDate,
      end,
      days,
      priorStart,
      priorEnd,
    } = rangeWindow(period, istWallClockNow());

    // ---- daily rows (current + prior period in one query)
    const { data: dailyRaw, error: dailyErr } = await supabase
      .from("daily_metrics")
      .select("*")
      .eq("tenant_id", tenantId)
      .gte("metric_date", toISODate(priorStart))
      .lte("metric_date", toISODate(end))
      .order("metric_date", { ascending: true });
    if (dailyErr) throw dailyErr;

    const daily = (dailyRaw ?? []) as Row[];
    const curStartISO = toISODate(startDate);
    const priorEndISO = toISODate(priorEnd);
    const endISO = toISODate(end);
    const curDaily = daily.filter((r) => {
      const d = String(r["metric_date"]);
      return d >= curStartISO && d <= endISO;
    });
    const priorDaily = daily.filter((r) => String(r["metric_date"]) <= priorEndISO);

    const cur = aggregate(curDaily);
    const prior = priorDaily.length > 0 ? aggregate(priorDaily) : null;

    // ---- trend
    let trend: TrendPoint[] = [];
    // One day (today or a picked day) shows its hours.
    if (days === 1) {
      const { data: hourlyRaw, error: hourlyErr } = await supabase
        .from("hourly_metrics")
        .select("metric_hour, revenue, hour_of_day")
        .eq("tenant_id", tenantId)
        .gte("metric_hour", dayInstant(startDate).toISOString())
        .lt("metric_hour", dayInstant(startDate, 1).toISOString())
        .order("metric_hour", { ascending: true });
      if (hourlyErr) throw hourlyErr;
      const byHour = new Map<number, number>();
      for (const r of (hourlyRaw ?? []) as Row[]) {
        const h =
          r["hour_of_day"] != null ? Number(r["hour_of_day"]) : istHour(String(r["metric_hour"]));
        byHour.set(h, (byHour.get(h) ?? 0) + num(r["revenue"]));
      }
      trend = Array.from({ length: 24 }, (_, h) => ({
        label: hourLabel(h),
        revenue: byHour.get(h) ?? 0,
      }));
    } else {
      const byDate = new Map<string, number>();
      for (const r of curDaily) byDate.set(String(r["metric_date"]), num(r["total_revenue"]));
      trend = Array.from({ length: days }, (_, i) => {
        const d = addDays(startDate, i);
        const date = toISODate(d);
        return { label: dayLabel(period, d), revenue: byDate.get(date) ?? 0, date };
      });
    }

    // ---- device mix
    const { data: stationRaw, error: stationErr } = await supabase
      .from("station_daily_metrics")
      .select("station_type, session_count, metric_date")
      .eq("tenant_id", tenantId)
      .gte("metric_date", curStartISO)
      .lte("metric_date", toISODate(end));
    if (stationErr) throw stationErr;

    const byType = new Map<string, number>();
    for (const r of (stationRaw ?? []) as Row[]) {
      const type = String(r["station_type"] ?? "Other");
      byType.set(type, (byType.get(type) ?? 0) + num(r["session_count"]));
    }
    const deviceMix = Array.from(byType.entries())
      .map(([device, sessions]) => ({ device, sessions }))
      .sort((a, b) => b.sessions - a.sessions);

    const isEmpty =
      cur.revenue === 0 &&
      cur.sessions === 0 &&
      deviceMix.length === 0 &&
      trend.every((t) => t.revenue === 0);

    return { stats: buildStats(cur, prior), totals: cur, trend, deviceMix, isEmpty };
  } catch (err) {
    if (err instanceof AnalyticsPermissionError) throw err;
    if (isPermissionError(err)) throw new AnalyticsPermissionError();
    throw err;
  }
}

/* ------------------------------------------------------------------ extras
 * Heatmap, top customers, payment methods and peak hours. Same tenant-scoped
 * pattern as fetchAnalytics above.
 */

export interface TopCustomerRow {
  name: string;
  sessions: number;
  spent: number;
}

export interface PaymentSliceRow {
  name: string;
  amount: number;
  pct: number;
}

export interface AnalyticsExtras {
  /** Heatmap / peak-hours columns, in venue-day order (see heatmap.ts). */
  hours: number[];
  /** 7 (Mon-Sun) x hours.length matrix of occupancy percentages, 0-100. */
  heatmap: number[][];
  hasHeatmap: boolean;
  topCustomers: TopCustomerRow[];
  payments: PaymentSliceRow[];
  peakHours: { hour: string; sessions: number }[];
  hasPeakHours: boolean;
}

const PAYMENT_LABELS: Record<string, string> = {
  cash: "Cash",
  upi: "UPI",
  card: "Card",
  free: "Free",
  other: "Other",
};

export async function fetchAnalyticsExtras(period: AnalyticsRange): Promise<AnalyticsExtras> {
  try {
    const tenantId = await getTenantId();
    const { start, end } = rangeWindow(period, istWallClockNow());
    const startOfStart = dayInstant(start);
    const endExclusive = dayInstant(end, 1);

    // ---- hourly rows drive both the heatmap and peak hours. All 24 hours (the
    // heatmap widens past 10AM-11PM when there's activity), paged: 90 days is
    // ~2,000 rows and the API returns at most 1,000 per request.
    const hourly = await fetchAllRows((from, to) =>
      supabase
        .from("hourly_metrics")
        .select(
          "metric_hour, day_of_week, hour_of_day, session_count, occupied_minutes, available_minutes",
        )
        .eq("tenant_id", tenantId)
        .gte("metric_hour", startOfStart.toISOString())
        .lt("metric_hour", endExclusive.toISOString())
        .order("metric_hour", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    );

    const shaped = shapeHourly(
      hourly.map((r) => {
        const when = r["metric_hour"] ? new Date(String(r["metric_hour"])) : null;
        return {
          dow:
            r["day_of_week"] != null ? Number(r["day_of_week"]) : when ? istDayOfWeek(when) : NaN,
          hour: r["hour_of_day"] != null ? Number(r["hour_of_day"]) : when ? istHour(when) : NaN,
          sessions: num(r["session_count"]),
          occupiedMinutes: num(r["occupied_minutes"]),
          availableMinutes: num(r["available_minutes"]),
        };
      }),
    );

    // ---- completed sessions drive top customers + payment mix
    const sessionRows = await fetchAllRows((from, to) =>
      supabase
        .from("sessions")
        .select("customer_id, total_charged, payment_method")
        .eq("tenant_id", tenantId)
        .eq("status", "completed")
        .gte("ended_at", startOfStart.toISOString())
        .lt("ended_at", endExclusive.toISOString())
        .order("ended_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    );

    const byCustomer = new Map<string, { sessions: number; spent: number }>();
    const byMethod = new Map<string, number>();

    // Counter sales count in the payment mix too (the revenue headline
    // includes them): F&B sold without a session, invoices outside one.
    const counterFnb = await fetchAllRows((from, to) =>
      supabase
        .from("session_orders")
        .select("line_total, payment_method")
        .eq("tenant_id", tenantId)
        .is("session_id", null)
        .gte("ordered_at", startOfStart.toISOString())
        .lt("ordered_at", endExclusive.toISOString())
        .order("ordered_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    );
    const counterInvoices = await fetchAllRows((from, to) =>
      supabase
        .from("invoices")
        .select("total, payment_method")
        .eq("tenant_id", tenantId)
        .is("session_id", null)
        .in("status", ["paid", "issued"])
        .gte("created_at", startOfStart.toISOString())
        .lt("created_at", endExclusive.toISOString())
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    );
    for (const r of counterFnb) {
      const method = String(r["payment_method"] ?? "other").toLowerCase();
      byMethod.set(method, (byMethod.get(method) ?? 0) + num(r["line_total"]));
    }
    for (const r of counterInvoices) {
      const method = String(r["payment_method"] ?? "other").toLowerCase();
      byMethod.set(method, (byMethod.get(method) ?? 0) + num(r["total"]));
    }

    for (const r of sessionRows) {
      const cid = r["customer_id"] ? String(r["customer_id"]) : null;
      const charged = num(r["total_charged"]);
      if (cid) {
        const prev = byCustomer.get(cid) ?? { sessions: 0, spent: 0 };
        byCustomer.set(cid, { sessions: prev.sessions + 1, spent: prev.spent + charged });
      }
      const method = String(r["payment_method"] ?? "other").toLowerCase();
      byMethod.set(method, (byMethod.get(method) ?? 0) + charged);
    }

    const topIds = Array.from(byCustomer.entries())
      .sort((a, b) => b[1].spent - a[1].spent)
      .slice(0, 5);

    const names = new Map<string, string>();
    if (topIds.length > 0) {
      // customer_name_enc is encrypted at rest -- decrypt server-side via RPC
      // rather than selecting the raw (ciphertext) column directly.
      const { data: custRaw, error: custErr } = await supabase.rpc("get_customer_names_by_id", {
        p_ids: topIds.map(([id]) => id),
      });
      if (custErr) throw custErr;
      for (const c of (custRaw ?? []) as Row[]) {
        const name = String(c["name"] ?? "").trim();
        if (name) names.set(String(c["id"]), name);
      }
    }

    const topCustomers: TopCustomerRow[] = topIds.map(([id, agg]) => ({
      name: names.get(id) ?? "Customer",
      sessions: agg.sessions,
      spent: Math.round(agg.spent),
    }));

    const totalCollected = Array.from(byMethod.values()).reduce((s, v) => s + v, 0);
    const order = ["cash", "upi", "card", "free", "other"];
    const payments: PaymentSliceRow[] = order
      .filter((m) => (m === "other" ? (byMethod.get(m) ?? 0) > 0 : byMethod.has(m)))
      .map((m) => {
        const amount = Math.round(byMethod.get(m) ?? 0);
        return {
          name: PAYMENT_LABELS[m] ?? m,
          amount,
          pct: totalCollected > 0 ? Math.round((amount / totalCollected) * 100) : 0,
        };
      });

    return {
      hours: shaped.hours,
      heatmap: shaped.heatmap,
      hasHeatmap: shaped.hasHeatmap,
      topCustomers,
      payments,
      peakHours: shaped.peakHours,
      hasPeakHours: shaped.hasPeakHours,
    };
  } catch (err) {
    if (err instanceof AnalyticsPermissionError) throw err;
    if (isPermissionError(err)) throw new AnalyticsPermissionError();
    throw err;
  }
}

/* --------------------------------------------------------------------- F&B
 * The Analytics F&B view: revenue, items sold, best sellers and the daily
 * trend, from the order lines (see fnb.ts for which lines count as sold).
 */

export interface FnbAnalytics {
  revenue: number;
  /** % vs the prior period; null when it had no F&B. */
  revenueChange: number | null;
  itemsSold: number;
  itemsChange: number | null;
  counterRevenue: number;
  counterChange: number | null;
  /** On session tabs (revenue - counterRevenue). */
  tabRevenue: number;
  /** Billed sessions with at least one item on the tab. */
  sessionsWithFnb: number;
  topItems: FnbItemTotal[];
  categories: FnbCategoryTotal[];
  trend: TrendPoint[];
  isEmpty: boolean;
}

/** The overview's F&B Revenue tile, from the same order lines as the F&B view. */
export function fnbStat(f: FnbAnalytics): AnalyticsStat {
  return { label: "F&B Revenue", value: fmtMoney(f.revenue), change: f.revenueChange };
}

export async function fetchFnbAnalytics(period: AnalyticsRange): Promise<FnbAnalytics> {
  try {
    const tenantId = await getTenantId();
    const { start, end, days, priorStart, priorEnd } = rangeWindow(period, istWallClockNow());
    const curFrom = dayInstant(start);
    const curTo = dayInstant(end, 1);
    const priorFrom = dayInstant(priorStart);
    const priorTo = dayInstant(priorEnd, 1);

    // Prior period through the last day in one query. For This Month the days
    // between (26-30 Sep on 25 Oct) come back too and are left out below.
    const rows = await fetchAllRows((from, to) =>
      supabase
        .from("session_orders")
        .select(
          "item_id, item_name, item_category, session_id, quantity, line_total, ordered_at, fnb_items(fnb_categories(name)), sessions(status, voided_at, payment_method, discount_reason)",
        )
        .eq("tenant_id", tenantId)
        .gte("ordered_at", priorFrom.toISOString())
        .lt("ordered_at", curTo.toISOString())
        .order("ordered_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    );

    const orders: FnbOrderRow[] = rows
      .map((r) => {
        const s = r["sessions"] as Row | null;
        const liveCategory = (r["fnb_items"] as Row | null)?.["fnb_categories"]?.["name"];
        return {
          itemId: r["item_id"] ? String(r["item_id"]) : null,
          name: String(r["item_name"] ?? "Item"),
          category: liveCategory
            ? String(liveCategory)
            : r["item_category"]
              ? String(r["item_category"])
              : null,
          sessionId: r["session_id"] ? String(r["session_id"]) : null,
          quantity: num(r["quantity"]),
          lineTotal: num(r["line_total"]),
          orderedAt: String(r["ordered_at"]),
          session: s
            ? {
                status: String(s["status"] ?? ""),
                voidedAt: s["voided_at"] ? String(s["voided_at"]) : null,
                paymentMethod: s["payment_method"] ? String(s["payment_method"]) : null,
                discountReason: s["discount_reason"] ? String(s["discount_reason"]) : null,
              }
            : null,
        };
      })
      .filter(isBilled);

    const at = (o: FnbOrderRow) => new Date(o.orderedAt).getTime();
    const cur = orders.filter((o) => at(o) >= curFrom.getTime() && at(o) < curTo.getTime());
    const prior = orders.filter((o) => at(o) >= priorFrom.getTime() && at(o) < priorTo.getTime());

    const c = fnbTotals(cur);
    const p = fnbTotals(prior);
    const change = (a: number, b: number) => (prior.length > 0 ? pctChange(a, b) : null);

    let trend: TrendPoint[];
    if (days === 1) {
      const byHour = fnbRevenueBy(cur, true);
      trend = Array.from({ length: 24 }, (_, h) => ({
        label: hourLabel(h),
        revenue: Math.round(byHour.get(String(h)) ?? 0),
      }));
    } else {
      const byDay = fnbRevenueBy(cur, false);
      trend = Array.from({ length: days }, (_, i) => {
        const d = addDays(start, i);
        const date = toISODate(d);
        return { label: dayLabel(period, d), revenue: Math.round(byDay.get(date) ?? 0), date };
      });
    }

    return {
      revenue: c.revenue,
      revenueChange: change(c.revenue, p.revenue),
      itemsSold: c.itemsSold,
      itemsChange: change(c.itemsSold, p.itemsSold),
      counterRevenue: c.counterRevenue,
      counterChange: change(c.counterRevenue, p.counterRevenue),
      tabRevenue: c.tabRevenue,
      sessionsWithFnb: c.sessionsWithFnb,
      topItems: topItems(cur),
      categories: byCategory(cur),
      trend,
      isEmpty: cur.length === 0,
    };
  } catch (err) {
    if (err instanceof AnalyticsPermissionError) throw err;
    if (isPermissionError(err)) throw new AnalyticsPermissionError();
    throw err;
  }
}
