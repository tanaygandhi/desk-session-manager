import { useEffect, useState } from "react";
import {
  Sun,
  BarChart3,
  RefreshCw,
  Lock,
  ArrowUpRight,
  ArrowDownRight,
  AlertTriangle,
  Coffee,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  ResponsiveContainer,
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
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import {
  fetchAnalytics,
  fetchAnalyticsExtras,
  fetchFnbAnalytics,
  fnbStat,
  AnalyticsPermissionError,
  type AnalyticsData,
  type AnalyticsExtras,
  type FnbAnalytics,
} from "@/features/analytics/api";
import {
  RANGE_LABEL,
  RANGE_OPTIONS,
  rangeWindow,
  type RangeKey,
} from "@/features/analytics/ranges";
import { Segmented } from "@/features/analytics/segmented";
import { type FnbItemTotal } from "@/features/analytics/fnb";
import { istWallClockNow } from "@/lib/time";
import { hourLabel, hoursRangeLabel, isLateNight, shapeHourly } from "@/features/analytics/heatmap";
import { type Station } from "@/features/stations/model";
import { changeText, changeTone } from "@/features/analytics/change-badge";
import { formatMoney, useCurrency } from "@/lib/currency";

type StatCard = {
  label: string;
  value: string;
  /** Percentage change vs prior period; null hides the badge. */
  change: number | null;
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

const EMPTY_HOURLY = shapeHourly([]);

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

type ViewKey = "overview" | "fnb";

const VIEW_OPTIONS: { key: ViewKey; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "fnb", label: "F&B" },
];

const MONTH_SHORT = (d: Date) => d.toLocaleDateString(undefined, { month: "short" });

/** "Revenue — This Month (1–25 Oct)". */
function trendTitle(range: RangeKey, what: string) {
  if (range === "1d") return `${what} — Today (hourly)`;
  if (range === "mtd") {
    const w = rangeWindow(range, istWallClockNow());
    const span =
      w.days === 1 ? `1 ${MONTH_SHORT(w.end)}` : `1–${w.end.getDate()} ${MONTH_SHORT(w.end)}`;
    return `${what} — This Month (${span})`;
  }
  if (range === "7d") return `${what} — Last 7 Days`;
  if (range === "30d") return `${what} — Last 30 Days`;
  return `${what} — Last 90 Days`;
}

/** "today", "this month", "in the last 7 days". */
const soldWhen = (range: RangeKey) =>
  range === "1d" || range === "mtd" ? RANGE_LABEL[range] : `in ${RANGE_LABEL[range]}`;

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * `fnbOn` is false when the venue has the F&B module off: the view switch is
 * hidden and the overview keeps its rollup F&B tile.
 */
export function AnalyticsView({ fnbOn = true }: { fnbOn?: boolean }) {
  const cur = useCurrency();
  const [range, setRange] = useState<RangeKey>("7d");
  const [view, setView] = useState<ViewKey>("overview");
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [extras, setExtras] = useState<AnalyticsExtras | null>(null);
  const [fnb, setFnb] = useState<FnbAnalytics | null>(null);
  const [fnbError, setFnbError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setDenied(false);
    setLoadError(null);
    setFnbError(null);
    // The F&B numbers load with the rest, so switching views is instant. A
    // failure there only blanks the F&B view, not the overview.
    const fnbLoad: Promise<FnbAnalytics | Error | null> = fnbOn
      ? fetchFnbAnalytics(range).catch((err: unknown) => {
          if (err instanceof AnalyticsPermissionError) throw err;
          return err instanceof Error ? err : new Error("Could not load F&B");
        })
      : Promise.resolve(null);
    Promise.all([fetchAnalytics(range), fetchAnalyticsExtras(range), fnbLoad])
      .then(([res, ext, f]) => {
        if (!active) return;
        setData(res);
        setExtras(ext);
        if (f instanceof Error) {
          setFnb(null);
          setFnbError(f.message);
        } else setFnb(f);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setData(null);
        setExtras(null);
        setFnb(null);
        if (err instanceof AnalyticsPermissionError) setDenied(true);
        else setLoadError((err as Error)?.message ?? "Could not load analytics");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [range, reloadKey, fnbOn]);

  const showFnb = fnbOn && view === "fnb";
  // Same order lines as the F&B view, so the two F&B figures always agree.
  const stats = (data?.stats ?? []).map((s) =>
    s.label === "F&B Revenue" && fnb ? fnbStat(fnb) : s,
  );
  const trend = data?.trend ?? [];
  const deviceMix = data?.deviceMix ?? [];
  const heatHours = extras?.hasHeatmap ? extras.hours : EMPTY_HOURLY.hours;
  const heatmap = extras?.hasHeatmap ? extras.heatmap : EMPTY_HOURLY.heatmap;
  const topCustomers = extras?.topCustomers ?? [];
  const paySlices: PaySlice[] = (extras?.payments ?? []).map((s, i) => ({
    ...s,
    color: PAY_COLORS[i % PAY_COLORS.length],
  }));
  const peakHours = extras?.hasPeakHours ? extras.peakHours : [];
  const peakRange = hoursRangeLabel(extras?.hasPeakHours ? extras.hours : EMPTY_HOURLY.hours);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          {/* The view switch sits with the title, so changing view never moves
              the date range under the pointer. */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="text-2xl font-semibold tracking-tight">Analytics</h1>
            {fnbOn && (
              <Segmented label="View" options={VIEW_OPTIONS} value={view} onChange={setView} />
            )}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {showFnb
              ? `Food and drink sold ${soldWhen(range)}, at the counter and on billed tabs.`
              : `Revenue, sessions and busy hours for ${RANGE_LABEL[range]}.`}
          </p>
        </div>
        <Segmented label="Date range" options={RANGE_OPTIONS} value={range} onChange={setRange} />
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
                  <div className="h-9 w-28 animate-pulse rounded-md bg-muted" />
                  <div className="mt-2 h-4 w-20 animate-pulse rounded-md bg-muted" />
                </CardContent>
              </Card>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {["Revenue trend", "Sessions by station type"].map((title) => (
              <Card key={title}>
                <CardContent className="p-6">
                  <div className="mb-4">
                    <div className="h-4 w-36 animate-pulse rounded-md bg-muted" />
                    <div className="mt-2 h-3 w-24 animate-pulse rounded-md bg-muted" />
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
      ) : showFnb ? (
        <FnbSection
          fnb={fnb}
          error={fnbError}
          totalRevenue={data?.revenue ?? 0}
          range={range}
          onRetry={() => setReloadKey((k) => k + 1)}
        />
      ) : data?.isEmpty ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-16 text-center">
            <BarChart3 className="h-8 w-8 text-muted-foreground/60" />
            <h2 className="text-base font-semibold">No data yet for this period</h2>
            <p className="max-w-sm text-sm text-muted-foreground">
              Metrics appear here once sessions are billed for {RANGE_LABEL[range]}. Numbers refresh
              every 5 minutes, so a bill closed just now can take a few minutes to show.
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
            <RevenueTrendCard id="byob-rev" title={trendTitle(range, "Revenue")} data={trend} />

            <Card>
              <CardContent className="p-6">
                <div className="mb-4">
                  <h2 className="text-base font-semibold">Sessions by Station Type</h2>
                  <p className="text-xs text-muted-foreground">{sentence(RANGE_LABEL[range])}</p>
                </div>
                <div className="h-64 w-full">
                  {deviceMix.every((d) => !Number(d.sessions)) ? (
                    <div className="grid h-full place-items-center rounded-lg border border-dashed border-border text-sm text-muted-foreground">
                      No sessions in this period
                    </div>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={deviceMix}
                        margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
                      >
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
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </>
      )}

      {denied || loadError || showFnb ? null : loading ? (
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
          <UtilizationHeatmap data={heatmap} hours={heatHours} />

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <TopCustomersCard rows={topCustomers} />
            <PaymentMethodsCard slices={paySlices} />
          </div>

          <PeakHoursCard data={peakHours} range={range} hoursLabel={peakRange} />
        </>
      )}
    </div>
  );
}

/** Revenue per day (per hour for Today), as bars. */
function RevenueTrendCard({
  id,
  title,
  data,
}: {
  /** Unique per chart on the page: the bar gradient's id. */
  id: string;
  title: string;
  data: { label: string; revenue: number }[];
}) {
  const cur = useCurrency();
  return (
    <Card>
      <CardContent className="p-6">
        <div className="mb-4">
          <h2 className="text-base font-semibold">{title}</h2>
          <p className="text-xs text-muted-foreground">Revenue ({cur.trim()})</p>
        </div>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            {/* Bars, not a smoothed curve: the curve drew values between
                days that never happened (design step 5). */}
            <BarChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
              <defs>
                <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={CHART_BLUE} stopOpacity={0.95} />
                  <stop offset="100%" stopColor={CHART_INDIGO} stopOpacity={0.7} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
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
                cursor={{ fill: "var(--muted)", opacity: 0.4 }}
                formatter={(value: number) => [formatMoney(Number(value), cur), "Revenue"]}
              />
              <Bar dataKey="revenue" fill={`url(#${id})`} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}

/** The F&B view: revenue, items sold, best sellers and the daily trend. */
function FnbSection({
  fnb,
  error,
  totalRevenue,
  range,
  onRetry,
}: {
  fnb: FnbAnalytics | null;
  error: string | null;
  /** The overview's revenue for the same period, for F&B's share. */
  totalRevenue: number;
  range: RangeKey;
  onRetry: () => void;
}) {
  if (error || !fnb) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-2 py-16 text-center">
          <AlertTriangle className="h-8 w-8 text-muted-foreground/60" />
          <h2 className="text-base font-semibold">Couldn't load F&B sales</h2>
          <p className="max-w-sm text-sm text-muted-foreground">
            {error ?? "Something went wrong."}
          </p>
          <Button variant="outline" size="sm" className="mt-2 gap-1.5" onClick={onRetry}>
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }
  if (fnb.isEmpty) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-2 py-16 text-center">
          <Coffee className="h-8 w-8 text-muted-foreground/60" />
          <h2 className="text-base font-semibold">No food or drink sold {soldWhen(range)}</h2>
          <p className="max-w-sm text-sm text-muted-foreground">
            Sales show here once a counter sale, or a session with items on its tab, is billed.
          </p>
        </CardContent>
      </Card>
    );
  }
  // Capped: the overview total comes from the 5-minute rollup, so right after
  // a sale it can briefly trail the order lines.
  const share =
    totalRevenue > 0 ? Math.min(100, Math.round((fnb.revenue / totalRevenue) * 100)) : null;
  const tiles: StatCard[] = [
    fnbStat(fnb),
    {
      label: "Items Sold",
      value: fnb.itemsSold.toLocaleString("en-IN"),
      change: fnb.itemsChange,
    },
    { label: "Share of Revenue", value: share == null ? "—" : `${share}%`, change: null },
  ];
  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map((stat) => (
          <StatCardTile key={stat.label} stat={stat} />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <TopItemsCard items={fnb.topItems} />
        <RevenueTrendCard id="byob-fnb" title={trendTitle(range, "F&B Revenue")} data={fnb.trend} />
      </div>
    </>
  );
}

/**
 * Best sellers by quantity: name and "41 sold · ₹3,280" on one line, a bar
 * scaled to the top item under it. Plain rows rather than a chart, so the
 * numbers read on a phone without a hover tooltip.
 */
function TopItemsCard({ items }: { items: FnbItemTotal[] }) {
  const cur = useCurrency();
  const most = Math.max(1, ...items.map((i) => i.quantity));
  return (
    <Card>
      <CardContent className="p-6">
        <div className="mb-4">
          <h2 className="text-base font-semibold">Top 5 Items</h2>
          <p className="text-xs text-muted-foreground">By quantity sold</p>
        </div>
        <ol className="flex min-h-64 flex-col justify-center gap-4">
          {items.map((item, i) => (
            <li key={`${item.name}-${i}`} className="grid grid-cols-[1.25rem_1fr] gap-x-2">
              <span className="text-sm tabular-nums text-muted-foreground">{i + 1}</span>
              <div className="min-w-0">
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="truncate font-medium" title={item.name}>
                    {item.name}
                  </span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    <span className="font-medium text-foreground">{item.quantity}</span> sold ·{" "}
                    {formatMoney(item.revenue, cur)}
                  </span>
                </div>
                <div className="mt-1.5 h-2 rounded-full bg-muted">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.max(2, (item.quantity / most) * 100)}%`,
                      background: `linear-gradient(to right, ${CHART_INDIGO}, ${CHART_BLUE})`,
                    }}
                  />
                </div>
              </div>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

function UtilizationHeatmap({ data, hours }: { data: number[][]; hours: number[] }) {
  const dark = useIsDark();
  // Scale the ramp to the busiest slot (floor of 10%) instead of a fixed 0-100%,
  // so a shop running at 5-20% utilization still shows clear contrast. The
  // tooltip and legend keep the real percentages.
  const peak = Math.max(0, ...data.flat());
  const scaleMax = Math.max(10, peak);
  const cols = `40px repeat(${hours.length}, minmax(0, 1fr))`;
  return (
    <Card>
      <CardContent className="p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Station Utilization Heatmap</h2>
            <p className="text-xs text-muted-foreground">
              {hoursRangeLabel(hours)} by day of week
              {hours.some(isLateNight) && " · after-midnight hours count as the night before"}
            </p>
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
          <div style={{ minWidth: 40 + hours.length * 43 }}>
            <div className="mb-1 grid gap-1" style={{ gridTemplateColumns: cols }}>
              <div />
              {hours.map((h) => (
                <div key={h} className="text-center text-[10px] text-muted-foreground">
                  {hourLabel(h)}
                </div>
              ))}
            </div>
            {HEAT_DAYS.map((day, di) => (
              <div
                key={day}
                className="mb-1 grid items-center gap-1"
                style={{ gridTemplateColumns: cols }}
              >
                <div className="text-[11px] text-muted-foreground">{day}</div>
                {hours.map((h, hi) => {
                  const pct = data[di][hi];
                  const when = isLateNight(h)
                    ? `${DAY_FULL[day]} night, ${hourLabel(h)}`
                    : `${DAY_FULL[day]} ${hourLabel(h)}`;
                  return (
                    <Tooltip key={h}>
                      <TooltipTrigger asChild>
                        <div
                          className="h-7 rounded-[4px] transition-transform hover:scale-105"
                          style={{ backgroundColor: heatColor(pct, dark, scaleMax) }}
                          aria-label={`${when} — ${pct}% utilized`}
                        />
                      </TooltipTrigger>
                      <TooltipContent>
                        {when} — {pct}% utilized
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
  const cur = useCurrency();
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
                    {formatMoney(r.spent, cur)}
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
  const cur = useCurrency();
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
                  return [`${value}% · ${formatMoney(slice?.amount ?? 0, cur)}`, name];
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
              <span className="ml-auto font-medium tabular-nums">{formatMoney(s.amount, cur)}</span>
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
  hoursLabel,
}: {
  data: { hour: string; sessions: number }[];
  range: RangeKey;
  hoursLabel: string;
}) {
  if (data.length === 0) {
    return (
      <Card>
        <CardContent className="p-6">
          <div className="mb-4">
            <h2 className="text-base font-semibold">Peak Hours — Average Sessions per Hour</h2>
            <p className="text-xs text-muted-foreground">{hoursLabel}</p>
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
          <p className="text-xs text-muted-foreground">{hoursLabel}</p>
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
  const tone = change == null ? "flat" : changeTone(change);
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
                tone === "up"
                  ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                  : tone === "down"
                    ? "bg-red-500/10 text-red-700 dark:text-red-400"
                    : "bg-muted text-muted-foreground",
              )}
            >
              {tone === "up" && <ArrowUpRight className="h-3 w-3" aria-hidden />}
              {tone === "down" && <ArrowDownRight className="h-3 w-3" aria-hidden />}
              {changeText(change)}
            </span>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
