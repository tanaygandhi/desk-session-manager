import { useState } from "react";
import { Clock, Eye, EyeOff, ArrowLeftRight, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { type CustomerRecord } from "@/features/membership/model";
import { AddonsDialog } from "@/features/services/addons-dialog";
import { type Station } from "@/features/stations/model";
import { useCurrency } from "@/lib/currency";

export function StationStatBar({
  stations,
  todayRevenue,
  shiftActive,
  onToggleShift,
  onTransfer,
  sessionCustomers = {},
}: {
  stations: Station[];
  todayRevenue?: number | null;
  shiftActive?: boolean;
  onToggleShift?: () => void;
  onTransfer?: () => void;
  sessionCustomers?: Record<string, CustomerRecord>;
}) {
  const cur = useCurrency();
  const [showRevenue, setShowRevenue] = useState(false);
  const [addonOpen, setAddonOpen] = useState(false);
  const typeColors: Record<string, string> = {
    PS5: "#3b82f6",
    PC: "#f97316",
    "Racing Rig": "#8b5cf6",
  };
  const fallbackPalette = ["#10b981", "#ec4899", "#eab308", "#06b6d4", "#f43f5e"];
  const counts = Array.from(new Set(stations.map((s) => s.deviceTypeName || s.type))).map(
    (t, i) => ({
      type: t,
      count: stations.filter((s) => (s.deviceTypeName || s.type) === t).length,
      color: typeColors[t] ?? fallbackPalette[i % fallbackPalette.length],
    }),
  );

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/40 bg-card/80 px-5 py-3 shadow-sm backdrop-blur-sm">
      <div className="flex flex-wrap items-center gap-2">
        {counts.map((c) => (
          <span
            key={c.type}
            className="inline-flex items-center gap-1.5 rounded-full bg-muted/50 px-3 py-1 text-xs font-medium text-muted-foreground"
          >
            <span className="h-2 w-2 rounded-full" style={{ background: c.color }} />
            {c.type}: <span className="font-semibold tabular-nums text-foreground">{c.count}</span>
          </span>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setShowRevenue((v) => !v)}
          className="flex items-center gap-2 rounded-full px-3 py-1 transition-colors hover:bg-muted"
        >
          <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Revenue
          </span>
          <span className="text-sm font-semibold tabular-nums">
            {showRevenue
              ? todayRevenue != null
                ? `${cur}${todayRevenue.toLocaleString("en-IN")}`
                : "…"
              : `${cur}*****`}
          </span>
          {showRevenue ? (
            <EyeOff className="h-4 w-4 text-muted-foreground" />
          ) : (
            <Eye className="h-4 w-4 text-muted-foreground" />
          )}
        </button>

        <div className="h-5 w-px bg-border" />

        <Button
          variant="outline"
          size="sm"
          className={cn(
            "h-8 gap-1.5 rounded-full text-xs",
            !shiftActive && "animate-pulse border-amber-500/40 text-amber-600 dark:text-amber-400",
          )}
          onClick={() => onToggleShift?.()}
        >
          <Clock className="h-3.5 w-3.5" />
          Shift
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="h-8 gap-1.5 rounded-full border-emerald-500/30 text-xs text-emerald-600 hover:bg-emerald-500/10 dark:border-emerald-400/30 dark:text-emerald-400"
          onClick={() => setAddonOpen(true)}
        >
          <ShoppingBag className="h-3.5 w-3.5" />
          Add-Ons
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="h-8 gap-1.5 rounded-full text-xs"
          onClick={() => (onTransfer ? onTransfer() : toast("Transfer Stations coming soon"))}
        >
          <ArrowLeftRight className="h-3.5 w-3.5" />
          Transfer
        </Button>
      </div>

      <AddonsDialog
        open={addonOpen}
        onOpenChange={setAddonOpen}
        stations={stations}
        sessionCustomers={sessionCustomers}
      />
    </div>
  );
}
