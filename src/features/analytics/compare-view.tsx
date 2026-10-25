/**
 * Analytics Compare: period A next to period B. The headline figures with the
 * change from B to A, revenue day by day for both, and each side's best
 * sellers.
 */
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowLeftRight } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatMoney, useCurrency } from "@/lib/currency";
import { istWallClockNow } from "@/lib/time";
import {
  AnalyticsPermissionError,
  fetchAnalytics,
  fetchFnbAnalytics,
  type AnalyticsData,
  type FnbAnalytics,
} from "./api";
import { ChangeBadge, StateCard } from "./analytics-parts";
import { CHART_BLUE, CHART_TOOLTIP } from "./chart-style";
import { changeAB, pairTrends, sameDaysLastMonth } from "./compare";
import { DaysPicker, type DayRange } from "./days-picker";
import { TopItemsCard } from "./fnb-section";
import { daysBetween, formatDays } from "./ranges";
import { formatUtilization } from "./utilization";

const CHART_B = "#94a3b8";

interface Side {
  data: AnalyticsData;
  fnb: FnbAnalytics | null;
}

async function loadSide(range: DayRange, fnbOn: boolean): Promise<Side> {
  const period = { key: "custom" as const, from: range.from, to: range.to };
  const [data, fnb] = await Promise.all([
    fetchAnalytics(period),
    fnbOn ? fetchFnbAnalytics(period) : Promise.resolve(null),
  ]);
  return { data, fnb };
}

function fmtDuration(minutes: number) {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

/** A defaults to this month so far; B to the same days last month. */
function defaultRanges(today: Date): { a: DayRange; b: DayRange } {
  const a = { from: new Date(today.getFullYear(), today.getMonth(), 1), to: today };
  return { a, b: sameDaysLastMonth(a.from, a.to) };
}

export function CompareView({ fnbOn, onDenied }: { fnbOn: boolean; onDenied: () => void }) {
  const today = useMemo(() => {
    const n = istWallClockNow();
    return new Date(n.getFullYear(), n.getMonth(), n.getDate());
  }, []);
  const [ranges, setRanges] = useState(() => defaultRanges(today));
  const [sides, setSides] = useState<{ a: Side; b: Side } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    Promise.all([loadSide(ranges.a, fnbOn), loadSide(ranges.b, fnbOn)])
      .then(([a, b]) => {
        if (active) setSides({ a, b });
      })
      .catch((err: unknown) => {
        if (!active) return;
        setSides(null);
        if (err instanceof AnalyticsPermissionError) onDenied();
        else setError((err as Error)?.message ?? "Could not load analytics");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [ranges, fnbOn, reloadKey, onDenied]);

  const aDays = daysBetween(ranges.a.from, ranges.a.to) + 1;
  const bDays = daysBetween(ranges.b.from, ranges.b.to) + 1;
  const aText = formatDays(ranges.a.from, ranges.a.to, today);
  const bText = formatDays(ranges.b.from, ranges.b.to, today);

  return (
    <>
      <Card>
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <DaysPicker
              value={ranges.a}
              onApply={(a) => setRanges((r) => ({ ...r, a }))}
              today={today}
              prefix="A"
              quick
              active
            />
            <span className="text-xs text-muted-foreground">vs</span>
            <DaysPicker
              value={ranges.b}
              onApply={(b) => setRanges((r) => ({ ...r, b }))}
              today={today}
              prefix="B"
              quick
              active
            />
            <Button
              variant="ghost"
              size="sm"
              className="h-9 gap-1.5 text-xs"
              onClick={() => setRanges((r) => ({ a: r.b, b: r.a }))}
            >
              <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden />
              Swap
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            {aDays === bDays
              ? `${aDays} ${aDays === 1 ? "day" : "days"} each. Change is from B to A.`
              : `A has ${aDays} days, B has ${bDays}: compare the per-day figures.`}
          </p>
        </CardContent>
      </Card>

      {error ? (
        <StateCard
          icon={AlertTriangle}
          title="Couldn't load the comparison"
          onRetry={() => setReloadKey((k) => k + 1)}
        >
          {error}
        </StateCard>
      ) : loading || !sides ? (
        <>
          <div className="h-96 animate-pulse rounded-xl bg-muted" />
          <div className="h-72 animate-pulse rounded-xl bg-muted" />
        </>
      ) : (
        <>
          <CompareTable
            a={sides.a}
            b={sides.b}
            aDays={aDays}
            bDays={bDays}
            aText={aText}
            bText={bText}
            fnbOn={fnbOn}
          />
          <CompareTrendCard a={sides.a} b={sides.b} aText={aText} bText={bText} />
          {fnbOn && sides.a.fnb && sides.b.fnb && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <TopItemsCard items={sides.a.fnb.topItems} title={`Top 5 Items — A (${aText})`} />
              <TopItemsCard items={sides.b.fnb.topItems} title={`Top 5 Items — B (${bText})`} />
            </div>
          )}
        </>
      )}
      <span className="sr-only" aria-live="polite">
        {loading ? "" : `Comparing ${aText} with ${bText}`}
      </span>
    </>
  );
}

function CompareTable({
  a,
  b,
  aDays,
  bDays,
  aText,
  bText,
  fnbOn,
}: {
  a: Side;
  b: Side;
  aDays: number;
  bDays: number;
  aText: string;
  bText: string;
  fnbOn: boolean;
}) {
  const cur = useCurrency();
  const money = (v: number) => formatMoney(Math.round(v), cur);
  const count = (v: number) => Math.round(v).toLocaleString("en-IN");
  const ta = a.data.totals;
  const tb = b.data.totals;
  const rows: { label: string; a: number; b: number; fmt: (v: number) => string }[] = [
    { label: "Revenue", a: ta.revenue, b: tb.revenue, fmt: money },
    { label: "Revenue per Day", a: ta.revenue / aDays, b: tb.revenue / bDays, fmt: money },
    { label: "Sessions", a: ta.sessions, b: tb.sessions, fmt: count },
    {
      label: "Sessions per Day",
      a: ta.sessions / aDays,
      b: tb.sessions / bDays,
      fmt: (v) => (Math.round(v * 10) / 10).toLocaleString("en-IN"),
    },
    { label: "Avg Session Time", a: ta.avgDuration, b: tb.avgDuration, fmt: fmtDuration },
    { label: "Station Utilization", a: ta.occupancy, b: tb.occupancy, fmt: formatUtilization },
    { label: "New Customers", a: ta.newCustomers, b: tb.newCustomers, fmt: count },
  ];
  if (fnbOn && a.fnb && b.fnb) {
    rows.push(
      { label: "F&B Revenue", a: a.fnb.revenue, b: b.fnb.revenue, fmt: money },
      { label: "Items Sold", a: a.fnb.itemsSold, b: b.fnb.itemsSold, fmt: count },
      { label: "Counter Sales", a: a.fnb.counterRevenue, b: b.fnb.counterRevenue, fmt: money },
    );
  }
  return (
    <Card>
      <CardContent className="p-4 sm:p-6">
        <table className="w-full text-sm">
          <caption className="sr-only">
            A ({aText}) compared with B ({bText})
          </caption>
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="pb-2 font-medium">Figure</th>
              <th className="pb-2 text-right font-medium">
                <span className="font-semibold text-foreground">A</span>
                <span className="hidden sm:inline"> · {aText}</span>
              </th>
              <th className="pb-2 text-right font-medium">
                <span className="font-semibold text-foreground">B</span>
                <span className="hidden sm:inline"> · {bText}</span>
              </th>
              <th className="pb-2 pl-2 text-right font-medium">Change</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const change = changeAB(r.a, r.b);
              return (
                <tr key={r.label} className="border-t border-border">
                  <td className="py-2.5 pr-2 text-muted-foreground">{r.label}</td>
                  <td className="py-2.5 text-right font-medium tabular-nums">{r.fmt(r.a)}</td>
                  <td className="py-2.5 pl-2 text-right tabular-nums text-muted-foreground">
                    {r.fmt(r.b)}
                  </td>
                  <td className="py-2.5 pl-2 text-right">
                    {change == null ? (
                      <span className="text-xs text-muted-foreground">—</span>
                    ) : (
                      <ChangeBadge change={change} />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}

function CompareTrendCard({
  a,
  b,
  aText,
  bText,
}: {
  a: Side;
  b: Side;
  aText: string;
  bText: string;
}) {
  const cur = useCurrency();
  const points = pairTrends(a.data.trend, b.data.trend);
  // A single day comes back hour by hour; next to days it would mean nothing.
  const aHourly = !a.data.trend[0]?.date;
  const bHourly = !b.data.trend[0]?.date;
  const hourly = aHourly && bHourly;
  const mixed = aHourly !== bHourly;
  return (
    <Card>
      <CardContent className="p-6">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Revenue {hourly ? "by Hour" : "by Day"}</h2>
            <p className="text-xs text-muted-foreground">
              {hourly ? "Hour by hour" : "Day 1 of A next to day 1 of B"} ({cur.trim()})
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: CHART_BLUE }} />
              <span className="font-semibold text-foreground">A</span> {aText}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: CHART_B }} />
              <span className="font-semibold text-foreground">B</span> {bText}
            </span>
          </div>
        </div>
        {mixed ? (
          <p className="py-16 text-center text-sm text-muted-foreground">
            Pick one day on both sides, or several days on both, to see them bar by bar.
          </p>
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={points}
                margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
                barGap={2}
              >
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
                  {...CHART_TOOLTIP}
                  labelFormatter={() => ""}
                  formatter={(value: number, name: string, p: { payload?: (typeof points)[0] }) => {
                    const when = name === "a" ? p.payload?.aLabel : p.payload?.bLabel;
                    return [
                      formatMoney(Number(value), cur),
                      `${name.toUpperCase()} · ${when ?? ""}`,
                    ];
                  }}
                />
                <Bar dataKey="a" fill={CHART_BLUE} radius={[3, 3, 0, 0]} />
                <Bar dataKey="b" fill={CHART_B} radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
