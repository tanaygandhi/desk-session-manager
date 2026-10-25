/**
 * Pieces shared by the Analytics views (Overview, F&B, Compare): stat tiles,
 * the revenue bars, labelled bar rows and the full-card states.
 */
import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, RefreshCw, type LucideIcon } from "lucide-react";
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
import { cn } from "@/lib/utils";
import { formatMoney, useCurrency } from "@/lib/currency";
import { changeText, changeTone } from "./change-badge";
import { CHART_BLUE, CHART_INDIGO, CHART_TOOLTIP } from "./chart-style";

export type StatCard = {
  label: string;
  value: string;
  /** Percentage change vs prior period; null hides the badge. */
  change: number | null;
  /** A short line under the label, e.g. "of 117 sessions". */
  hint?: string;
};

export function StatCardTile({ stat }: { stat: StatCard }) {
  const change = stat.change;
  const tone = change == null ? "flat" : changeTone(change);
  return (
    <Card className="transition-shadow hover:shadow-md">
      <CardContent className="p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-3xl font-semibold tracking-tight tabular-nums">{stat.value}</div>
            <div className="mt-1 text-sm text-muted-foreground">{stat.label}</div>
            {stat.hint && (
              <div className="mt-0.5 text-xs text-muted-foreground/80">{stat.hint}</div>
            )}
          </div>
          {change != null && <ChangeBadge change={change} tone={tone} />}
        </div>
      </CardContent>
    </Card>
  );
}

export function ChangeBadge({
  change,
  tone = changeTone(change),
}: {
  change: number;
  tone?: ReturnType<typeof changeTone> | "flat";
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums",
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
  );
}

/** Revenue per day (per hour for a single day), as bars. */
export function RevenueTrendCard({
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
                {...CHART_TOOLTIP}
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

export interface BarRow {
  key: string;
  name: string;
  /** Sets the bar's length, relative to the largest row. */
  value: number;
  /** Right-hand figures, e.g. "41 sold · ₹3,280". */
  detail: ReactNode;
}

/**
 * Ranked rows: name and figures on one line, a bar scaled to the top row
 * under it. Plain rows rather than a chart, so the numbers read on a phone
 * without a hover tooltip.
 */
export function BarRows({ rows, ranked = true }: { rows: BarRow[]; ranked?: boolean }) {
  const most = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ol className="flex flex-col gap-4">
      {rows.map((row, i) => (
        <li
          key={row.key}
          className={cn("grid gap-x-2", ranked ? "grid-cols-[1.25rem_1fr]" : "grid-cols-1")}
        >
          {ranked && <span className="text-sm tabular-nums text-muted-foreground">{i + 1}</span>}
          <div className="min-w-0">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="truncate font-medium" title={row.name}>
                {row.name}
              </span>
              <span className="shrink-0 tabular-nums text-muted-foreground">{row.detail}</span>
            </div>
            <div className="mt-1.5 h-2 rounded-full bg-muted">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${Math.max(2, (row.value / most) * 100)}%`,
                  background: `linear-gradient(to right, ${CHART_INDIGO}, ${CHART_BLUE})`,
                }}
              />
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** A whole-card message: empty, no access, or an error with Retry. */
export function StateCard({
  icon: Icon,
  title,
  children,
  onRetry,
}: {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
  onRetry?: () => void;
}) {
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-2 py-16 text-center">
        <Icon className="h-8 w-8 text-muted-foreground/60" />
        <h2 className="text-base font-semibold">{title}</h2>
        {children && <p className="max-w-sm text-sm text-muted-foreground">{children}</p>}
        {onRetry && (
          <Button variant="outline" size="sm" className="mt-2 gap-1.5" onClick={onRetry}>
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
