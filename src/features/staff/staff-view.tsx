import { useEffect, useState, type ComponentType } from "react";
import { Clock, BarChart3, Settings, Users, RefreshCw, Lock, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { formatDateTime } from "@/lib/time";
import { Skeleton } from "@/components/ui/skeleton";
import {
  fetchStaffData,
  StaffPermissionError,
  type StaffData,
  type PinStatus,
} from "@/features/staff/api";
import { RANGE_LABEL, RANGE_OPTIONS, type RangeKey } from "@/features/analytics/ranges";
import { currencySymbol } from "@/lib/currency";

// ---------------------------------------------------------------- Staff view

/** "₹1,250" or "€2.50": paise are kept (€2.50 of F&B used to read €3, QA round 3). */
const staffMoney = (v: number) => {
  const r = Math.round(v * 100) / 100;
  const paise = Number.isInteger(r) ? 0 : 2;
  return `${currencySymbol()}${r.toLocaleString("en-IN", { minimumFractionDigits: paise, maximumFractionDigits: paise })}`;
};

function staffDuration(min: number | null) {
  if (min == null) return "—";
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function staffDateTime(iso: string | null) {
  if (!iso) return "—";
  return formatDateTime(iso, { year: undefined });
}

function StaffEmpty({
  icon: Icon,
  title,
  hint,
}: {
  icon: ComponentType<any>;
  title: string;
  hint: string;
}) {
  return (
    <div className="flex flex-col items-center gap-2 py-12 text-center">
      <Icon className="h-7 w-7 text-muted-foreground/60" />
      <p className="text-sm font-medium">{title}</p>
      <p className="max-w-sm text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

function PinStatusBadge({ status }: { status: PinStatus }) {
  if (status === "unknown") return <span className="text-xs text-muted-foreground">—</span>;
  const tone =
    status === "Active"
      ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
      : status === "Locked"
        ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
        : "bg-muted text-muted-foreground";
  return <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", tone)}>{status}</span>;
}

export function StaffView() {
  const [range, setRange] = useState<RangeKey>("7d");
  const [data, setData] = useState<StaffData | null>(null);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setDenied(false);
    setLoadError(null);
    fetchStaffData(range)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setData(null);
        if (err instanceof StaffPermissionError) setDenied(true);
        else setLoadError((err as Error)?.message ?? "Could not load staff data");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [range, reloadKey]);

  const header = (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Staff</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Roster, performance and shift history for {RANGE_LABEL[range]}.
        </p>
      </div>
      <div
        role="tablist"
        aria-label="Date range"
        className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/50 p-1"
      >
        {RANGE_OPTIONS.map((opt) => {
          const isActive = range === opt.key;
          return (
            <button
              key={opt.key}
              role="tab"
              aria-selected={isActive}
              onClick={() => setRange(opt.key)}
              className={cn(
                "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                isActive
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );

  if (denied) {
    return (
      <div className="space-y-6">
        {header}
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-16 text-center">
            <Lock className="h-8 w-8 text-muted-foreground/60" />
            <h2 className="text-base font-semibold">
              Staff performance is only available to owners and managers
            </h2>
            <p className="max-w-sm text-sm text-muted-foreground">
              Ask a workspace owner to upgrade your role if you need access.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="space-y-6">
        {header}
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-16 text-center">
            <AlertTriangle className="h-8 w-8 text-muted-foreground/60" />
            <h2 className="text-base font-semibold">Couldn't load staff data</h2>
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
      </div>
    );
  }

  if (loading) {
    return (
      <div className="space-y-6">
        {header}
        {[0, 1, 2].map((i) => (
          <Card key={i}>
            <CardContent className="space-y-3 p-6">
              <Skeleton className="h-4 w-40" />
              {Array.from({ length: 4 }).map((_, j) => (
                <Skeleton key={j} className="h-10 w-full" />
              ))}
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  const roster = data?.roster ?? [];
  const performance = data?.performance ?? [];
  const shifts = data?.shifts ?? [];

  return (
    <div className="space-y-6">
      {header}

      {/* Roster */}
      <Card>
        <CardContent className="p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold">Roster</h2>
              <p className="text-xs text-muted-foreground">Everyone in this workspace</p>
            </div>
            {data?.pinsUnavailable && (
              <span className="text-xs text-muted-foreground">
                Contact details visible to owners only
              </span>
            )}
          </div>
          {roster.length === 0 ? (
            <StaffEmpty
              icon={Users}
              title="No team members yet"
              hint="Add team members from Settings → Staff to see them here."
            />
          ) : (
            <div className="space-y-2">
              {roster.map((m) => (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3"
                >
                  <Avatar className="h-9 w-9">
                    {m.avatarUrl && <AvatarImage src={m.avatarUrl} alt="" />}
                    <AvatarFallback>
                      {m.name.trim().slice(0, 2).toUpperCase() || "?"}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{m.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {m.phone ? m.phone : "No contact on file"}
                    </div>
                  </div>
                  <Badge variant="secondary" className="capitalize">
                    {m.role}
                  </Badge>
                  <PinStatusBadge status={m.pinStatus} />
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Performance */}
      <Card>
        <CardContent className="p-6">
          <div className="mb-4">
            <h2 className="text-base font-semibold">Performance summary</h2>
            <p className="text-xs text-muted-foreground">
              Transactions handled and revenue attributed for {RANGE_LABEL[range]}
            </p>
          </div>
          {performance.length === 0 ? (
            <StaffEmpty
              icon={BarChart3}
              title="No activity in this period"
              hint="Performance appears once transactions are completed for the selected range."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Member</th>
                    <th className="py-2 pr-3 text-right font-medium">Handled</th>
                    <th className="py-2 pr-3 text-right font-medium">Revenue</th>
                    <th className="py-2 pr-3 text-right font-medium">F&amp;B revenue</th>
                    <th className="py-2 text-right font-medium">Avg transaction</th>
                  </tr>
                </thead>
                <tbody>
                  {performance.map((p) => (
                    <tr key={p.staffId} className="border-b border-border/60 last:border-0">
                      <td className="py-2.5 pr-3">
                        <div className="font-medium">{p.name}</div>
                        <div className="text-xs capitalize text-muted-foreground">{p.role}</div>
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{p.sessions}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">
                        {staffMoney(p.revenue)}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">
                        {staffMoney(p.fnbRevenue)}
                      </td>
                      <td className="py-2.5 text-right tabular-nums">
                        {staffMoney(p.avgTransaction)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Shift history */}
      <Card>
        <CardContent className="p-6">
          <div className="mb-4">
            <h2 className="text-base font-semibold">Shift history</h2>
            <p className="text-xs text-muted-foreground">50 most recent closed shifts</p>
          </div>
          {shifts.length === 0 ? (
            <StaffEmpty
              icon={Clock}
              title="No closed shifts yet"
              hint="Shifts appear here once a shift has been started and ended."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Member</th>
                    <th className="py-2 pr-3 font-medium">Started</th>
                    <th className="py-2 pr-3 font-medium">Ended</th>
                    <th className="py-2 pr-3 text-right font-medium">Duration</th>
                    <th className="py-2 pr-3 text-right font-medium">Handled</th>
                    <th className="py-2 pr-3 text-right font-medium">Revenue</th>
                    <th className="py-2 pr-3 text-right font-medium">Cash / UPI / Card</th>
                    <th className="py-2 text-right font-medium">Discounts</th>
                  </tr>
                </thead>
                <tbody>
                  {shifts.map((s) => (
                    <tr key={s.id} className="border-b border-border/60 last:border-0">
                      <td className="py-2.5 pr-3 font-medium">{s.staffName}</td>
                      <td className="py-2.5 pr-3 text-muted-foreground">
                        {staffDateTime(s.startedAt)}
                      </td>
                      <td className="py-2.5 pr-3 text-muted-foreground">
                        {staffDateTime(s.endedAt)}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">
                        {staffDuration(s.durationMinutes)}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{s.totalSessions}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">
                        {staffMoney(s.totalRevenue)}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums text-xs">
                        {staffMoney(s.cash)} / {staffMoney(s.upi)} / {staffMoney(s.card)}
                      </td>
                      <td className="py-2.5 text-right tabular-nums">
                        {staffMoney(s.totalDiscount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
