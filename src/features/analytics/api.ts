/**
 * Analytics <-> Supabase wiring.
 *
 * Reads the pre-aggregated rollup tables (daily_metrics, hourly_metrics,
 * station_daily_metrics). All queries are explicitly scoped to the current
 * user's tenant_id (looked up from their own profile row), since these tables
 * also restrict SELECT to owner/manager roles.
 */
import { supabase } from "@/lib/supabase";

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

/** "10AM" / "11PM" — matches the heatmap axis labels in the dashboard. */
function hourLabel12(h: number) {
  const suffix = h >= 12 ? "PM" : "AM";
  const base = h % 12 === 0 ? 12 : h % 12;
  return `${base}${suffix}`;
}

function pctChange(current: number, prior: number): number | null {
  if (!Number.isFinite(prior) || prior === 0) return null;
  return ((current - prior) / prior) * 100;
}

function fmtMoney(v: number) {
  return `₹${Math.round(v).toLocaleString("en-IN")}`;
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
  serviceRevenue: number;
  hasRows: boolean;
}

function aggregate(rows: Row[]): Totals {
  let revenue = 0;
  let sessions = 0;
  let durationWeighted = 0;
  let occupancySum = 0;
  let occupancyCount = 0;
  let newCustomers = 0;
  let serviceRevenue = 0;

  for (const r of rows) {
    const s = num(r['total_sessions']);
    revenue += num(r['total_revenue']);
    sessions += s;
    durationWeighted += num(r['avg_session_duration']) * s;
    if (r['avg_occupancy_rate'] != null) {
      occupancySum += num(r['avg_occupancy_rate']);
      occupancyCount += 1;
    }
    newCustomers += num(r['new_customers']);
    serviceRevenue += num(r['service_revenue']);
  }

  return {
    revenue,
    sessions,
    avgDuration: sessions > 0 ? durationWeighted / sessions : 0,
    occupancy: occupancyCount > 0 ? occupancySum / occupancyCount : 0,
    newCustomers,
    serviceRevenue,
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
      value: fmtMoney(cur.serviceRevenue),
      change: change(cur.serviceRevenue, prior?.serviceRevenue),
    },
  ];
}

async function getTenantId(): Promise<string> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");
  const { data, error } = await supabase
    .from("profiles")
    .select("tenant_id, role")
    .eq("id", user.id)
    .maybeSingle();
  if (error) throw error;
  const tenantId = (data as Row | null)?.['tenant_id'];
  if (!tenantId) throw new Error("No workspace found for this account");
  const role = String((data as Row | null)?.['role'] ?? "").toLowerCase();
  if (role && role !== "owner" && role !== "manager" && role !== "admin") {
    throw new AnalyticsPermissionError();
  }
  return tenantId as string;
}

export async function fetchAnalytics(range: AnalyticsRange): Promise<AnalyticsData> {
  try {
    const tenantId = await getTenantId();
    const today = new Date();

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
    const curDaily = daily.filter((r) => String(r['metric_date']) >= curStartISO);
    const priorDaily = daily.filter((r) => String(r['metric_date']) <= priorEndISO);

    const cur = aggregate(curDaily);
    const prior = priorDaily.length > 0 ? aggregate(priorDaily) : null;

    // ---- trend
    let trend: { label: string; revenue: number }[] = [];
    if (range === "1d") {
      const { data: hourlyRaw, error: hourlyErr } = await supabase
        .from("hourly_metrics")
        .select("metric_hour, revenue, hour_of_day")
        .eq("tenant_id", tenantId)
        .gte("metric_hour", new Date(today.getFullYear(), today.getMonth(), today.getDate()).toISOString())
        .order("metric_hour", { ascending: true });
      if (hourlyErr) throw hourlyErr;
      const byHour = new Map<number, number>();
      for (const r of (hourlyRaw ?? []) as Row[]) {
        const h =
          r['hour_of_day'] != null
            ? Number(r['hour_of_day'])
            : new Date(String(r['metric_hour'])).getHours();
        byHour.set(h, (byHour.get(h) ?? 0) + num(r['revenue']));
      }
      trend = Array.from({ length: 24 }, (_, h) => ({
        label: hourLabel(h),
        revenue: byHour.get(h) ?? 0,
      }));
    } else {
      const byDate = new Map<string, number>();
      for (const r of curDaily) byDate.set(String(r['metric_date']), num(r['total_revenue']));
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
      const type = String(r['station_type'] ?? "Other");
      byType.set(type, (byType.get(type) ?? 0) + num(r['session_count']));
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

export const HEATMAP_HOURS = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23];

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
  /** 7 (Mon-Sun) x 14 (10AM-11PM) matrix of occupancy percentages, 0-100. */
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

/** Postgres EXTRACT(dow): 0 = Sunday. HEAT_DAYS is Mon-first. */
function dowToRowIndex(dow: number) {
  const d = ((Math.trunc(dow) % 7) + 7) % 7;
  return d === 0 ? 6 : d - 1;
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
    const today = new Date();
    const days = rangeDays(range);
    const startDate = addDays(today, -(days - 1));
    const startOfStart = new Date(
      startDate.getFullYear(),
      startDate.getMonth(),
      startDate.getDate(),
    );
    const endExclusive = addDays(
      new Date(today.getFullYear(), today.getMonth(), today.getDate()),
      1,
    );

    // ---- hourly rows drive both the heatmap and peak hours
    const { data: hourlyRaw, error: hourlyErr } = await supabase
      .from("hourly_metrics")
      .select("metric_hour, day_of_week, hour_of_day, session_count, occupied_minutes, available_minutes")
      .eq("tenant_id", tenantId)
      .gte("metric_hour", startOfStart.toISOString())
      .lt("metric_hour", endExclusive.toISOString())
      .gte("hour_of_day", 10)
      .lte("hour_of_day", 23);
    if (hourlyErr) throw hourlyErr;

    const hourly = (hourlyRaw ?? []) as Row[];

    const heatSum: number[][] = Array.from({ length: 7 }, () =>
      Array.from({ length: HEATMAP_HOURS.length }, () => 0),
    );
    const heatCount: number[][] = Array.from({ length: 7 }, () =>
      Array.from({ length: HEATMAP_HOURS.length }, () => 0),
    );
    const peakSum = new Map<number, number>();
    const peakCount = new Map<number, number>();

    for (const r of hourly) {
      const when = r['metric_hour'] ? new Date(String(r['metric_hour'])) : null;
      const hour = r['hour_of_day'] != null ? Number(r['hour_of_day']) : when ? when.getHours() : NaN;
      const hi = HEATMAP_HOURS.indexOf(hour);
      if (hi === -1) continue;

      const dow =
        r['day_of_week'] != null ? Number(r['day_of_week']) : when ? when.getDay() : null;
      if (dow != null && Number.isFinite(dow)) {
        const di = dowToRowIndex(dow);
        const available = num(r['available_minutes']);
        const occupancy = available > 0 ? (num(r['occupied_minutes']) / available) * 100 : 0;
        heatSum[di][hi] += Math.max(0, Math.min(100, occupancy));
        heatCount[di][hi] += 1;
      }

      peakSum.set(hour, (peakSum.get(hour) ?? 0) + num(r['session_count']));
      peakCount.set(hour, (peakCount.get(hour) ?? 0) + 1);
    }

    const heatmap = heatSum.map((row, di) =>
      row.map((sum, hi) => (heatCount[di][hi] > 0 ? Math.round(sum / heatCount[di][hi]) : 0)),
    );
    const hasHeatmap = heatCount.some((row) => row.some((c) => c > 0));

    const peakHours = HEATMAP_HOURS.map((h) => {
      const c = peakCount.get(h) ?? 0;
      const avg = c > 0 ? (peakSum.get(h) ?? 0) / c : 0;
      return { hour: hourLabel12(h), sessions: Math.round(avg * 10) / 10 };
    });
    const hasPeakHours = peakHours.some((p) => p.sessions > 0);

    // ---- completed sessions drive top customers + payment mix
    const { data: sessionRaw, error: sessionErr } = await supabase
      .from("sessions")
      .select("customer_id, total_charged, payment_method")
      .eq("tenant_id", tenantId)
      .eq("status", "completed")
      .gte("ended_at", startOfStart.toISOString())
      .lt("ended_at", endExclusive.toISOString());
    if (sessionErr) throw sessionErr;

    const sessionRows = (sessionRaw ?? []) as Row[];

    const byCustomer = new Map<string, { sessions: number; spent: number }>();
    const byMethod = new Map<string, number>();

    for (const r of sessionRows) {
      const cid = r['customer_id'] ? String(r['customer_id']) : null;
      const charged = num(r['total_charged']);
      if (cid) {
        const prev = byCustomer.get(cid) ?? { sessions: 0, spent: 0 };
        byCustomer.set(cid, { sessions: prev.sessions + 1, spent: prev.spent + charged });
      }
      const method = String(r['payment_method'] ?? "other").toLowerCase();
      byMethod.set(method, (byMethod.get(method) ?? 0) + charged);
    }

    const topIds = Array.from(byCustomer.entries())
      .sort((a, b) => b[1].spent - a[1].spent)
      .slice(0, 5);

    const names = new Map<string, string>();
    if (topIds.length > 0) {
      const { data: custRaw, error: custErr } = await supabase
        .from("customers")
        .select("id, customer_name_enc")
        .in("id", topIds.map(([id]) => id));
      if (custErr) throw custErr;
      for (const c of (custRaw ?? []) as Row[]) {
        const name = String(c['customer_name_enc'] ?? "").trim();
        if (name) names.set(String(c['id']), name);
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

    return { heatmap, hasHeatmap, topCustomers, payments, peakHours, hasPeakHours };
  } catch (err) {
    if (err instanceof AnalyticsPermissionError) throw err;
    if (isPermissionError(err)) throw new AnalyticsPermissionError();
    throw err;
  }
}
