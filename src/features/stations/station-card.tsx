import {
  Clock,
  User as UserIcon,
  Users,
  Receipt,
  Plus,
  Pause,
  Play,
  UtensilsCrossed,
  UserPlus,
  AlertTriangle,
  Timer,
} from "lucide-react";
import { type RateCard } from "@/components/settings-tabs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn, formatClockTime } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { motion } from "framer-motion";
import {
  type Station,
  effectiveStart,
  fnbTotal,
  formatCountdown,
  formatElapsed,
  isRateRecalculated,
  nextBlockInfo,
  stationTimeCharge,
  typeAccent,
} from "@/features/stations/model";
import { useNow } from "@/lib/use-now";
import {
  formatHours,
  LONG_SESSION_HOURS,
  longLevel,
  runningMs,
} from "@/features/sessions/long-running";
import { useCurrency } from "@/lib/currency";

export function StationCardSkeleton() {
  return (
    <Card className="overflow-hidden rounded-xl border p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-9 rounded-lg" />
          <div>
            <Skeleton className="mb-1 h-4 w-20" />
            <Skeleton className="h-3 w-12" />
          </div>
        </div>
        <Skeleton className="h-5 w-16 rounded-full" />
      </div>
      <Skeleton className="h-[92px] w-full rounded-lg" />
    </Card>
  );
}

export function StationCard({
  station,
  rateCards = [],
  graceMinutes = 0,
  playerCount = 1,
  taxLabel,
  onClick,
  onBill,
  onPause,
  onResume,
  onAddItem,
  onAddPlayers,
}: {
  station: Station;
  rateCards?: RateCard[];
  graceMinutes?: number;
  playerCount?: number;
  /** Set when the venue charges tax: the running total is before it. */
  taxLabel?: string;
  onClick: () => void;
  onBill: () => void;
  onPause?: () => void;
  onResume?: () => void;
  onAddItem?: () => void;
  onAddPlayers?: () => void;
}) {
  const cur = useCurrency();
  const now = useNow();
  const accent = typeAccent(station.type);
  const Icon = accent.icon;
  const occupied = station.status === "Occupied";
  const paused = occupied && !!station.isPaused;
  // Left running? (pauses excluded, like the bill) -- see sessions/long-running.ts
  const running = runningMs(station, now);
  const longRun = longLevel(running);
  const liveTotal =
    stationTimeCharge(station, now, rateCards, graceMinutes, playerCount) + fnbTotal(station.fnb);
  const rateRecalculated = occupied && isRateRecalculated(station, rateCards);
  const nextBlock =
    occupied && !paused ? nextBlockInfo(station, now, rateCards, graceMinutes, playerCount) : null;

  return (
    <Card
      onClick={onClick}
      className={cn(
        "group relative h-full cursor-pointer overflow-hidden rounded-xl border border-border p-5 shadow-sm transition-all",
        "hover:shadow-lg hover:border-foreground/20",
        occupied && !paused && !longRun && "ring-1 ring-amber-500/20",
        paused && "ring-1 ring-amber-500/50 shadow-amber-500/10",
        accent.bgClass,
        accent.borderClass,
        // Left running: its own rose/red look (amber already means occupied / paused).
        longRun === "long" &&
          "border-rose-400 bg-rose-50 ring-2 ring-rose-500 dark:border-rose-500/60 dark:bg-rose-950/40",
        longRun === "very-long" &&
          "border-red-500 bg-red-50 ring-[3px] ring-red-600 dark:border-red-500/70 dark:bg-red-950/50",
      )}
    >
      {longRun ? (
        <span
          className="absolute inset-x-0 top-0 h-1.5"
          style={{
            backgroundImage: `repeating-linear-gradient(135deg, ${
              longRun === "very-long" ? "#dc2626" : "#f43f5e"
            } 0 8px, transparent 8px 16px)`,
          }}
          aria-hidden
        />
      ) : (
        <span className={cn("absolute inset-x-0 top-0 h-1", accent.dotClass)} aria-hidden />
      )}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-lg", accent.tintClass)}
          >
            <Icon className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-base font-semibold tracking-tight">{station.name}</div>
            <div className="text-xs text-muted-foreground">
              {station.deviceTypeName ?? accent.label}
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {occupied && (
            <span className="relative flex h-2.5 w-2.5">
              {!paused && (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-75" />
              )}
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-amber-500" />
            </span>
          )}
          <Badge
            variant="outline"
            className={cn(
              "shrink-0 rounded-full border-transparent px-2.5 py-0.5 text-xs font-medium",
              occupied
                ? "bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-300"
                : "bg-emerald-100 text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-300",
            )}
          >
            <span
              className={cn(
                "mr-1.5 inline-block h-1.5 w-1.5 rounded-full",
                occupied ? "bg-amber-500" : "bg-emerald-500",
              )}
            />
            {station.status}
          </Badge>
        </div>
      </div>

      {occupied && station.startedAt ? (
        <div className="mt-5 space-y-2.5">
          <div className="flex items-center gap-2 text-sm">
            <UserIcon className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="truncate font-medium">{station.customer}</span>
          </div>
          <div className="flex items-center gap-2 text-sm tabular-nums">
            <Clock className="h-3.5 w-3.5 text-muted-foreground" />
            <span
              className={cn(
                "font-mono text-sm tabular-nums tracking-tight",
                longRun === "very-long"
                  ? "font-semibold text-red-600 dark:text-red-400"
                  : longRun === "long"
                    ? "font-semibold text-rose-600 dark:text-rose-400"
                    : paused
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-foreground",
              )}
            >
              {formatElapsed(effectiveStart(station, now), now)}
            </span>
            {paused && (
              <span className="animate-pulse text-xs font-medium text-amber-600 dark:text-amber-400">
                (Paused)
              </span>
            )}
          </div>
          {longRun && (
            <div
              role="status"
              data-testid="long-session-warning"
              className={cn(
                "flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-semibold text-white shadow-sm",
                longRun === "very-long" ? "bg-red-600" : "bg-rose-600",
              )}
            >
              <AlertTriangle
                className={cn("h-3.5 w-3.5 shrink-0", longRun === "very-long" && "animate-pulse")}
              />
              {longRun === "very-long"
                ? `Running ${formatHours(running)} — check this session`
                : `Over ${LONG_SESSION_HOURS} hours — still playing?`}
            </div>
          )}
          {playerCount > 1 && (
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Users className="h-3.5 w-3.5" />
              <span>Players: {playerCount}</span>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                {station.billing}
              </span>
              {rateRecalculated && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-900 dark:bg-amber-500/15 dark:text-amber-300">
                      <AlertTriangle className="h-3 w-3" />
                      Live rate
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>
                    No price was stored on this session — billing is recalculated from the current
                    rate card for “{station.billing}”.
                  </TooltipContent>
                </Tooltip>
              )}
            </span>
            <span className="text-right">
              <span className="block text-[10px] uppercase tracking-wide text-muted-foreground">
                Running total{taxLabel ? ` · before ${taxLabel}` : ""}
              </span>
              <span className="block font-mono text-sm font-semibold tabular-nums text-foreground">
                {cur}
                {liveTotal}
              </span>
            </span>
          </div>
          {nextBlock && (
            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground tabular-nums">
              <Timer className="h-3.5 w-3.5" />
              <span>
                Next {nextBlock.block}-min block at {formatClockTime(nextBlock.at)} · in{" "}
                {formatCountdown(nextBlock.secondsLeft)}
              </span>
            </div>
          )}

          <div className="flex items-center gap-1.5 pt-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (paused) onResume?.();
                    else onPause?.();
                  }}
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-background/60 px-2.5 py-1 text-xs font-medium text-foreground/80 ring-1 ring-border transition-colors hover:bg-background"
                >
                  {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                  {paused ? "Resume" : "Pause"}
                </motion.button>
              </TooltipTrigger>
              <TooltipContent>{paused ? "Resume session" : "Pause session"}</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onAddItem?.();
                  }}
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-background/60 px-2.5 py-1 text-xs font-medium text-foreground/80 ring-1 ring-border transition-colors hover:bg-background"
                >
                  <UtensilsCrossed className="h-3.5 w-3.5" />
                  Add
                </motion.button>
              </TooltipTrigger>
              <TooltipContent>Add F&B items to this tab</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <motion.button
                  type="button"
                  aria-label="Add guests"
                  whileTap={{ scale: 0.95 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onAddPlayers?.();
                  }}
                  className="inline-flex min-h-8 items-center justify-center rounded-full bg-background/60 px-2.5 py-1 text-foreground/80 ring-1 ring-border transition-colors hover:bg-background"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                </motion.button>
              </TooltipTrigger>
              <TooltipContent>Add guests</TooltipContent>
            </Tooltip>
          </div>
          <Button
            size="sm"
            className="mt-1 w-full bg-emerald-600 text-xs text-white hover:bg-emerald-700"
            onClick={(e) => {
              e.stopPropagation();
              onBill();
            }}
          >
            <Receipt className="mr-1.5 h-3.5 w-3.5" />
            Generate Bill
          </Button>
        </div>
      ) : (
        <div className="mt-5 flex h-[92px] flex-col items-center justify-center rounded-lg border border-dashed border-border text-muted-foreground/60">
          <Plus className="mb-2 h-8 w-8 opacity-40 transition-opacity group-hover:opacity-70" />
          <span className="text-sm">Start session</span>
        </div>
      )}
    </Card>
  );
}
