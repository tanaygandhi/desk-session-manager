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
import { istDayOfWeek, istHour, istMidnightUtc, istStartOfDay, istWallClockNow } from "@/lib/time";
import { currencySymbol } from "@/lib/currency";
import { shapeHourly } from "./heatmap";

export type AnalyticsRange = "1d" | "7d" | "30d" | "90d";

export interface AnalyticsStat {
  label: string;
  value: string;
  /** Percentage change vs the immediately preceding period; null when unknown. */
  change: number | null;
}

export interface AnalyticsData {
  stats: AnalyticsStat[];
  trend: { label: string; revenue: number }[];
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

function pctChange(current: number, prior: number): number | null {
  if (!Number.isFinite(prior) || prior === 0) return null;
  return ((current - prior) / prior) * 100;
}

function fmtMoney(v: number) {
  return `${currencySymbol()}${Math.round(v).toLocaleString("en-IN")}`;
}

function fmtDuration(minutes: number) {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

interface Totals {
  revenue: number;
  sessions: number;
  avgDuration: number;
  occupancy: number;
  newCustomers: number;
  fnbRevenue: number;
  hasRows: boolean;
}

function aggregate(rows: Row[]): Totals {
  let revenue = 0;
  let sessions = 0;
  let durationWeighted = 0;
  let occupancySum = 0;
  let occupancyCount = 0;
  let newCustomers = 0;
  let fnbRevenue = 0;

  for (const r of rows) {
    const s = num(r["total_sessions"]);
    revenue += num(r["total_revenue"]);
    sessions += s;
    durationWeighted += num(r["avg_session_duration"]) * s;
    if (r["avg_occupancy_rate"] != null) {
      occupancySum += num(r["avg_occupancy_rate"]);
      occupancyCount += 1;
    }
    newCustomers += num(r["new_customers"]);
    // Food and drink (session tabs + counter sales). This tile used to show
    // service_revenue (salon / spa sessions) by mistake -- QA C1.
    fnbRevenue += num(r["fnb_revenue"]);
  }

  return {
    revenue,
    sessions,
    avgDuration: sessions > 0 ? durationWeighted / sessions : 0,
    occupancy: occupancyCount > 0 ? occupancySum / occupancyCount : 0,
    newCustomers,
    fnbRevenue,
    hasRows: rows.length > 0,
  };
}

function buildStats(cur: Totals, prior: Totals | null): AnalyticsStat[] {
  const change = (c: number, p: number | undefined) =>
    prior && prior.hasRows && p !== undefined ? pctChange(c, p) : null;

  // Occupancy in the rollup may be stored as 0-1 or 0-100; normalise to percent.
  const asPercent = (v: number) => (v > 0 && v <= 1 ? v * 100 : v);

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
      value: `${Math.round(asPercent(cur.occupancy))}%`,
      change: change(asPercent(cur.occupancy), prior ? asPercent(prior.occupancy) : undefined),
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

export async function fetchAnalytics(range: AnalyticsRange): Promise<AnalyticsData> {
  try {
    const tenantId = await getTenantId();
    const today = istWallClockNow();

    const days = range === "1d" ? 1 : range === "7d" ? 7 : range === "30d" ? 30 : 90;
    const startDate = addDays(today, -(days - 1));
    const priorStart = addDays(startDate, -days);
    const priorEnd = addDays(startDate, -1);

    // ---- daily rows (current + prior period in one query)
    const { data: dailyRaw, error: dailyErr } = await supabase
      .from("daily_metrics")
      .select("*")
      .eq("tenant_id", tenantId)
      .gte("metric_date", toISODate(priorStart))
      .lte("metric_date", toISODate(today))
      .order("metric_date", { ascending: true });
    if (dailyErr) throw dailyErr;

    const daily = (dailyRaw ?? []) as Row[];
    const curStartISO = toISODate(startDate);
    const priorEndISO = toISODate(priorEnd);
    const curDaily = daily.filter((r) => String(r["metric_date"]) >= curStartISO);
    const priorDaily = daily.filter((r) => String(r["metric_date"]) <= priorEndISO);

    const cur = aggregate(curDaily);
    const prior = priorDaily.length > 0 ? aggregate(priorDaily) : null;

    // ---- trend
    let trend: { label: string; revenue: number }[] = [];
    if (range === "1d") {
      const { data: hourlyRaw, error: hourlyErr } = await supabase
        .from("hourly_metrics")
        .select("metric_hour, revenue, hour_of_day")
        .eq("tenant_id", tenantId)
        .gte("metric_hour", istStartOfDay().toISOString())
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
        const iso = toISODate(d);
        const label =
          days === 7
            ? d.toLocaleDateString(undefined, { weekday: "short" })
            : d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
        return { label, revenue: byDate.get(iso) ?? 0 };
      });
    }

    // ---- device mix
    const { data: stationRaw, error: stationErr } = await supabase
      .from("station_daily_metrics")
      .select("station_type, session_count, metric_date")
      .eq("tenant_id", tenantId)
      .gte("metric_date", curStartISO)
      .lte("metric_date", toISODate(today));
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

    return { stats: buildStats(cur, prior), trend, deviceMix, isEmpty };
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

function rangeDays(range: AnalyticsRange) {
  return range === "1d" ? 1 : range === "7d" ? 7 : range === "30d" ? 30 : 90;
}

const PAYMENT_LABELS: Record<string, string> = {
  cash: "Cash",
  upi: "UPI",
  card: "Card",
  free: "Free",
  other: "Other",
};

export async function fetchAnalyticsExtras(range: AnalyticsRange): Promise<AnalyticsExtras> {
  try {
    const tenantId = await getTenantId();
    const today = istWallClockNow();
    const days = rangeDays(range);
    const startDate = addDays(today, -(days - 1));
    // Real instants of IST midnight (today's calendar fields are India's).
    const startOfStart = istMidnightUtc(
      startDate.getFullYear(),
      startDate.getMonth(),
      startDate.getDate(),
    );
    const endExclusive = istMidnightUtc(today.getFullYear(), today.getMonth(), today.getDate() + 1);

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
