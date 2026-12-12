import { type ReactNode, useState } from "react";
import { motion } from "framer-motion";
import { AlertCircle, AlertTriangle, Eye, EyeOff, Plus, UserPlus } from "lucide-react";

import { type RateCard } from "@/features/settings/settings-tabs";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { type CustomerRecord } from "@/features/membership/model";
import { AddonsDialog } from "@/features/services/addons-dialog";
import { isPerSession } from "@/features/sessions/billing-choice";
import { formatHours, LONG_SESSION_HOURS, runningMs } from "@/features/sessions/long-running";
import { useStillPlaying } from "@/features/sessions/still-playing";
import { useCurrency } from "@/lib/currency";
import { useNow } from "@/lib/use-now";
import { shiftPill } from "@/features/shifts/shift-rules";
import { cn } from "@/lib/utils";
import {
  type BillContext,
  boardOrder,
  cardState,
  formatAmount,
  formatAmountShort,
  formatRunning,
  formatSoon,
  freeByType,
  nextIncrease,
  blockEnding,
  stationTypeName,
  toCollect,
} from "./board-model";
import { type Station, formatCountdown, isRateRecalculated, typeAccent } from "./model";
import {
  type VenueHappyHours,
  happyHourState,
  happyHoursLabel,
  heldStations,
} from "@/features/pricing/venue-pricing";

/**
 * Live Stations (2026-10-03, Impeccable live variant "Live grid + free
 * strip"): compact cards for sessions in play, most urgent first, with the
 * amount to collect as the biggest thing on each; free stations below, one
 * line of Start buttons per device type. Pure logic lives in board-model.ts.
 */

const STATUS_LABEL: Record<string, string> = { Occupied: "Playing", Available: "Free" };

export interface StationBoardProps {
  stations: Station[];
  filters: string[];
  filter: string;
  onFilter: (f: string) => void;
  booted: boolean;
  error: string | null;
  onRetry: () => void;
  /** Shown when the venue has no stations at all. */
  emptyState: ReactNode;
  todayRevenue?: number | null;
  /** When the open shift started; null when no shift is open. */
  shiftStartedAt: number | null;
  onToggleShift: () => void;
  onTransfer: () => void;
  sessionCustomers: Record<string, CustomerRecord>;
  rateCards: RateCard[];
  graceMinutes: number;
  /** 0 when the venue doesn't charge tax. */
  taxRate: number;
  taxLabel: string;
  playerCount: (stationId: string) => number;
  onOpen: (station: Station) => void;
  onBill: (station: Station) => void;
  onPause: (stationId: string) => void;
  onResume: (stationId: string) => void;
  onAddItem: (stationId: string) => void;
  onAddPlayers: (stationId: string) => void;
  /** What the venue's plan includes (all on when unknown). */
  can?: { shifts: boolean; addons: boolean; fnb: boolean };
  /** Updated Pricing System venues: happy hours today, and the "holiday today" switch. */
  happyHours?: VenueHappyHours | null;
  onToggleHappyHours?: (offToday: boolean) => void;
  /** Booked time left + "+ Time" on a live card (TV timer); nothing when absent. */
  timeStrip?: (station: Station, now: number) => ReactNode;
}

export function StationBoard(p: StationBoardProps) {
  const cur = useCurrency();
  const now = useNow();
  const { stillPlaying, isSnoozed } = useStillPlaying();
  const shift = shiftPill(p.shiftStartedAt, now);
  const [addonOpen, setAddonOpen] = useState(false);
  const [showRevenue, setShowRevenue] = useState(false);
  const ctx: BillContext = {
    rateCards: p.rateCards,
    graceMinutes: p.graceMinutes,
    taxRate: p.taxRate,
  };

  const typeOf = stationTypeName;
  const typeFilter = p.filter !== "All" && !STATUS_LABEL[p.filter] ? p.filter : null;
  // Stations another session is holding (PS5-VR during Sim + VR): busy, but
  // nobody is playing on them, so they sit in the free strip, greyed out.
  const held = heldStations(p.stations, p.rateCards);
  const heldOnly = (s: Station) => held.has(s.id) && !s.startedAt;
  const playing = (s: Station) => s.status === "Occupied" && !heldOnly(s);
  const inType = p.stations.filter((s) => !typeFilter || typeOf(s) === typeFilter);
  const live = p.filter === "Available" ? [] : boardOrder(inType.filter(playing), now);
  const free = p.filter === "Occupied" ? [] : inType.filter((s) => !playing(s));
  const hh = happyHourState(p.happyHours ?? null, new Date(now));

  const playingCount = p.stations.filter(playing).length;
  const collectTotal = p.stations
    .filter(playing)
    .reduce((sum, s) => sum + toCollect(s, now, ctx, p.playerCount(s.id)).total, 0);
  const countFor = (f: string) =>
    f === "All"
      ? p.stations.length
      : f === "Occupied"
        ? playingCount
        : f === "Available"
          ? p.stations.length - playingCount
          : null;
  // All / Playing / Free, then the device types.
  const statusFilters = ["All", "Occupied", "Available"].filter((f) => p.filters.includes(f));
  const typeFilters = p.filters.filter((f) => !statusFilters.includes(f));

  const filterButton = (f: string) => {
    const active = p.filter === f;
    const count = countFor(f);
    return (
      <button
        key={f}
        type="button"
        aria-pressed={active}
        onClick={() => p.onFilter(f)}
        className="relative z-10 h-9 shrink-0 rounded-full px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {active && (
          <motion.span
            layoutId="station-filter"
            className="absolute inset-0 rounded-full bg-foreground"
            transition={{ type: "spring", stiffness: 400, damping: 30 }}
          />
        )}
        <span
          className={cn(
            "relative",
            active ? "text-background" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {STATUS_LABEL[f] ?? f}
          {count != null && <span className="ml-1 tabular-nums">{count}</span>}
        </span>
      </button>
    );
  };

  const pill =
    "inline-flex h-11 items-center gap-2 rounded-full border border-border bg-background px-3.5 sm:px-4 text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <div className="stations-board flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Stations</h1>
          <p className="flex flex-wrap items-center gap-x-1 text-sm text-muted-foreground">
            <span>
              <span className="font-medium text-foreground">
                {playingCount} of {p.stations.length}
              </span>{" "}
              in use
            </span>
            {playingCount > 0 && (
              <span>
                {"· "}
                <span className="font-medium tabular-nums text-foreground">
                  {formatAmount(cur, collectTotal)}
                </span>{" "}
                to collect
              </span>
            )}
            <span className="inline-flex items-center">
              <span aria-hidden>·</span>
              <button
                type="button"
                onClick={() => setShowRevenue((v) => !v)}
                aria-label={showRevenue ? "Hide today's revenue" : "Show today's revenue"}
                className="-my-2 inline-flex h-9 items-center gap-1.5 rounded-full px-2 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                today
                <span className="font-medium tabular-nums text-foreground">
                  {showRevenue
                    ? p.todayRevenue != null
                      ? formatAmountShort(cur, p.todayRevenue)
                      : "…"
                    : `${cur}*****`}
                </span>
                {showRevenue ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </span>
          </p>
        </div>
        <div className="flex items-center gap-2 sm:ml-auto">
          {hh !== "none" && p.happyHours && p.onToggleHappyHours && (
            <button
              type="button"
              className={cn(
                pill,
                hh === "off-today" && "border-amber-500/60 text-amber-800 dark:text-amber-200",
              )}
              onClick={() => p.onToggleHappyHours?.(hh !== "off-today")}
              title={
                hh === "off-today"
                  ? "Switched off for today (holiday). Tap to turn happy hours back on."
                  : "New sessions in this window get happy-hour prices. Tap if today is a public holiday."
              }
            >
              <span
                className={cn(
                  "h-2 w-2 rounded-full",
                  hh === "on"
                    ? "bg-emerald-600"
                    : hh === "off-today"
                      ? "bg-amber-500"
                      : "bg-muted-foreground/40",
                )}
                aria-hidden
              />
              {hh === "off-today"
                ? "Happy hours off today"
                : `Happy hours ${hh === "on" ? "now · " : ""}${happyHoursLabel(p.happyHours)}`}
            </button>
          )}
          {(p.can?.shifts ?? true) && (
            <button
              type="button"
              className={cn(
                pill,
                shift.long && "border-amber-500/60 text-amber-800 dark:text-amber-200",
              )}
              onClick={p.onToggleShift}
              title={shift.long ? "This shift may have been left open overnight" : undefined}
            >
              <span
                className={cn(
                  "h-2 w-2 rounded-full",
                  p.shiftStartedAt == null || shift.long
                    ? "animate-pulse bg-amber-500"
                    : "bg-emerald-600",
                )}
                aria-hidden
              />
              {shift.label}
            </button>
          )}
          {(p.can?.addons ?? true) && (
            <button type="button" className={pill} onClick={() => setAddonOpen(true)}>
              Add-ons
            </button>
          )}
          {/* Moves a live session; nothing to move until someone is playing. */}
          {playingCount > 0 && (
            <button type="button" className={pill} onClick={p.onTransfer}>
              Transfer
            </button>
          )}
        </div>
      </div>

      <div className="sticky top-14 z-20 -mx-4 flex gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden border-b border-border/60 bg-background/90 px-4 py-2 backdrop-blur sm:static sm:mx-0 sm:flex-wrap sm:overflow-visible sm:border-0 sm:bg-transparent sm:px-0 sm:py-0 sm:backdrop-blur-none">
        {statusFilters.map(filterButton)}
        {typeFilters.length > 0 && (
          <span className="mx-1 w-px shrink-0 self-stretch bg-border" aria-hidden />
        )}
        {typeFilters.map(filterButton)}
      </div>

      {p.booted && p.error ? (
        <div className="mt-8 flex flex-col items-center gap-3 text-center">
          <AlertCircle className="h-8 w-8 text-muted-foreground" />
          <p className="max-w-sm text-sm text-muted-foreground">{p.error}</p>
          <Button variant="outline" size="sm" onClick={p.onRetry}>
            Retry
          </Button>
        </div>
      ) : !p.booted ? (
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(232px,1fr))]">
          {Array.from({ length: 8 }).map((_, i) => (
            <LiveCardSkeleton key={i} />
          ))}
        </div>
      ) : p.stations.length === 0 ? (
        p.emptyState
      ) : live.length === 0 && free.length === 0 ? (
        <p className="mt-8 text-center text-sm text-muted-foreground">
          No stations match this filter.
        </p>
      ) : (
        <>
          {live.length > 0 ? (
            <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(232px,1fr))]">
              {live.map((s) => (
                <LiveCard
                  key={s.id}
                  station={s}
                  now={now}
                  ctx={ctx}
                  taxLabel={p.taxRate > 0 ? p.taxLabel || "tax" : null}
                  players={p.playerCount(s.id)}
                  snoozed={isSnoozed(s, now)}
                  onStillPlaying={() => stillPlaying(s)}
                  onOpen={() => p.onOpen(s)}
                  onBill={() => p.onBill(s)}
                  onPause={() => p.onPause(s.id)}
                  onResume={() => p.onResume(s.id)}
                  onAddItem={p.can?.fnb === false ? undefined : () => p.onAddItem(s.id)}
                  onAddPlayers={() => p.onAddPlayers(s.id)}
                  timeStrip={p.timeStrip?.(s, now)}
                />
              ))}
            </div>
          ) : (
            p.filter !== "Available" && (
              <p className="text-sm text-muted-foreground">
                No one is playing right now. Start a session from a free station.
              </p>
            )
          )}

          {free.length > 0 && (
            <section
              aria-labelledby="free-now"
              className="rounded-xl border border-dashed border-border"
            >
              <h2
                id="free-now"
                className="px-3 pb-1 pt-2.5 text-sm font-medium text-muted-foreground"
              >
                Free now <span className="tabular-nums">· {free.length}</span>
              </h2>
              <ul className="divide-y divide-border/60">
                {freeByType(free, typeFilters).map((g) => (
                  <li
                    key={g.type}
                    className="grid items-center gap-x-4 gap-y-1.5 px-3 py-2.5 sm:grid-cols-[10rem_minmax(0,1fr)]"
                  >
                    <div className="flex min-w-0 items-baseline gap-2">
                      <span
                        className={cn(
                          "h-2.5 w-2.5 shrink-0 translate-y-px self-center rounded-full",
                          typeAccent(g.stations[0].type).dotClass,
                        )}
                        aria-hidden
                      />
                      <span className="truncate text-sm font-semibold">{g.type}</span>
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                        {g.stations.filter((s) => !heldOnly(s)).length} free
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {g.stations.map((s) =>
                        heldOnly(s) ? (
                          <span
                            key={s.id}
                            className="inline-flex h-11 items-center gap-2 rounded-lg border border-dashed border-border px-3 text-sm font-semibold text-muted-foreground"
                          >
                            {s.name}
                            <span className="font-medium">In use · {held.get(s.id)}</span>
                          </span>
                        ) : (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => p.onOpen(s)}
                            aria-label={`Start a session on ${s.name}`}
                            className="inline-flex h-11 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm font-semibold transition-colors hover:border-foreground/30 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {s.name}
                            <span className="inline-flex items-center gap-0.5 font-medium text-muted-foreground">
                              <Plus className="h-3.5 w-3.5" aria-hidden />
                              Start
                            </span>
                          </button>
                        ),
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      <AddonsDialog
        open={addonOpen}
        onOpenChange={setAddonOpen}
        stations={p.stations}
        sessionCustomers={p.sessionCustomers}
        taxRate={p.taxRate}
        taxLabel={p.taxLabel || "Tax"}
      />
    </div>
  );
}

function LiveCardSkeleton() {
  return (
    <div className="rounded-xl border border-border bg-card p-3.5 shadow-sm">
      <div className="flex justify-between">
        <Skeleton className="h-4 w-16" />
        <Skeleton className="h-4 w-12" />
      </div>
      <Skeleton className="mt-1.5 h-4 w-32" />
      <Skeleton className="mt-3 h-7 w-28" />
      <Skeleton className="mt-1 h-3 w-24" />
      <Skeleton className="mt-3 h-11 w-full rounded-lg" />
    </div>
  );
}

const btn =
  "inline-flex h-11 items-center justify-center gap-1 rounded-lg border px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function LiveCard({
  station: s,
  now,
  ctx,
  taxLabel,
  players,
  snoozed,
  onStillPlaying,
  onOpen,
  onBill,
  onPause,
  onResume,
  onAddItem,
  onAddPlayers,
  timeStrip,
}: {
  station: Station;
  now: number;
  ctx: BillContext;
  taxLabel: string | null;
  players: number;
  snoozed: boolean;
  onStillPlaying: () => void;
  onOpen: () => void;
  onBill: () => void;
  onPause: () => void;
  onResume: () => void;
  /** Absent when the plan has no food and drink: the button is hidden. */
  onAddItem?: () => void;
  onAddPlayers: () => void;
  timeStrip?: ReactNode;
}) {
  const cur = useCurrency();
  const state = cardState(s, now);
  const long = state === "long" || state === "very-long";
  const paused = !!s.isPaused;
  const running = runningMs(s, now);
  const money = toCollect(s, now, ctx, players);
  const next = nextIncrease(s, now, ctx, players);
  // Last minute of the block (and its grace): check before the next one is charged.
  const ending = blockEnding(next);
  const service = s.billingMode === "service";
  // A fixed card charges once: no next block, and pausing changes nothing.
  const flat = !service && isPerSession(s.billing, ctx.rateCards, s.type);
  const accent = typeAccent(s.type);
  const fnb = (s.fnb ?? []).map((i) => `${i.qty} ${i.name}`).join(", ");
  // Colours that read on the card's own tint (never plain grey on rose/amber).
  const soft = long
    ? state === "very-long"
      ? "text-red-950/75 dark:text-red-100/75"
      : "text-rose-950/75 dark:text-rose-100/75"
    : paused
      ? "text-amber-950/75 dark:text-amber-100/75"
      : "text-muted-foreground";
  const outline = long
    ? "border-rose-300 bg-background hover:bg-rose-100/60 dark:border-rose-500/40 dark:hover:bg-rose-950/60"
    : paused
      ? "border-amber-300 bg-background hover:bg-amber-100/60 dark:border-amber-500/40 dark:hover:bg-amber-500/15"
      : "border-border hover:bg-muted";
  const stop = (fn: () => void) => (e: React.MouseEvent) => {
    e.stopPropagation();
    fn();
  };

  return (
    <motion.article
      layout="position"
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      onClick={onOpen}
      aria-label={`${s.name}, ${s.customer ?? "session"}`}
      className={cn(
        "relative cursor-pointer overflow-hidden rounded-xl p-3.5 shadow-sm transition-shadow hover:shadow-md",
        ending && "block-ending",
        state === "very-long"
          ? "border-2 border-red-500 bg-red-50 dark:border-red-500/70 dark:bg-red-950/50"
          : state === "long"
            ? "border-2 border-rose-400 bg-rose-50 dark:border-rose-500/60 dark:bg-rose-950/40"
            : paused
              ? "border border-amber-300 bg-amber-50 dark:border-amber-500/40 dark:bg-amber-500/10"
              : "border border-border bg-card",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={stop(onOpen)}
          className="-m-1 flex min-w-0 items-center gap-1.5 rounded-md p-1 text-left text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className={cn("h-2 w-2 shrink-0 rounded-full", accent.dotClass)} aria-hidden />
          <span className="truncate">{s.name}</span>
        </button>
        <span
          className={cn(
            "shrink-0 font-mono text-sm tabular-nums",
            state === "very-long"
              ? "font-semibold text-red-700 dark:text-red-300"
              : state === "long"
                ? "font-semibold text-rose-700 dark:text-rose-300"
                : paused
                  ? "text-amber-800 dark:text-amber-300"
                  : "text-muted-foreground",
          )}
        >
          {formatRunning(running)}
          {paused && " · paused"}
        </span>
      </div>

      <div className={cn("mt-0.5 flex items-center gap-1 text-sm", soft)}>
        <span className="min-w-0 flex-1 truncate">
          {s.customer || "Walk-in"}
          {players > 1 && ` + ${players - 1}`}
          {s.billing && ` · ${s.billing}`}
          {fnb && ` · ${fnb}`}
        </span>
        {s.happyHour && (
          <span className="shrink-0 rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-300">
            Happy hrs
          </span>
        )}
        {isRateRecalculated(s, ctx.rateCards) && (
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="shrink-0 rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-900 dark:bg-amber-500/15 dark:text-amber-300">
                Live rate
              </span>
            </TooltipTrigger>
            <TooltipContent>
              No price was stored on this session — billing is recalculated from the current rate
              card for “{s.billing}”.
            </TooltipContent>
          </Tooltip>
        )}
        <button
          type="button"
          onClick={stop(onAddPlayers)}
          aria-label={`Add guests to ${s.name}`}
          className="-my-2 -mr-2 grid h-9 w-9 shrink-0 place-items-center rounded-lg transition-colors hover:bg-foreground/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <UserPlus className="h-4 w-4" />
        </button>
      </div>

      {long && (
        <div
          role="status"
          data-testid="long-session-warning"
          className={cn(
            "mt-2 flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold",
            snoozed
              ? state === "very-long"
                ? "bg-red-100 text-red-900 dark:bg-red-500/15 dark:text-red-200"
                : "bg-rose-100 text-rose-900 dark:bg-rose-500/15 dark:text-rose-200"
              : state === "very-long"
                ? "bg-red-600 text-white"
                : "bg-rose-600 text-white",
          )}
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {snoozed
            ? `Running ${formatHours(running)} · marked still playing`
            : state === "very-long"
              ? `Running ${formatHours(running)} — check this session`
              : `Over ${LONG_SESSION_HOURS} hours — still playing?`}
        </div>
      )}

      {timeStrip}

      <div className="mt-3 flex items-end justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[1.725rem] font-semibold leading-[1.05] tracking-[-0.02em] tabular-nums">
            {formatAmount(cur, money.total)}
          </div>
          <div className={cn("mt-0.5 text-xs", soft)}>
            {service
              ? "F&B so far · services added on bill"
              : s.servicesOn
                ? "so far · services added on bill"
                : taxLabel
                  ? `to collect · incl. ${taxLabel}`
                  : "to collect"}
          </div>
        </div>
        <div
          className={cn(
            "shrink-0 text-right text-xs tabular-nums",
            ending ? "font-semibold text-red-600 dark:text-red-400" : soft,
          )}
        >
          {paused
            ? "clock stopped"
            : flat
              ? "per session"
              : next &&
                `+${formatAmountShort(cur, next.amount)} in ${
                  ending ? formatCountdown(next.secondsLeft) : formatSoon(next.secondsLeft)
                }`}
        </div>
      </div>

      {long && !snoozed ? (
        <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
          <BillButton onClick={stop(onBill)}>Bill {formatAmountShort(cur, money.total)}</BillButton>
          <button type="button" onClick={stop(onStillPlaying)} className={cn(btn, outline)}>
            Still playing
          </button>
        </div>
      ) : paused ? (
        <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
          <BillButton onClick={stop(onBill)}>Bill</BillButton>
          <button type="button" onClick={stop(onResume)} className={cn(btn, outline)}>
            Resume
          </button>
        </div>
      ) : (
        <div className={cn("mt-3 grid gap-2", ACTION_COLS[Number(!flat) + Number(!!onAddItem)])}>
          <BillButton onClick={stop(onBill)}>Bill</BillButton>
          {!flat && (
            <button type="button" onClick={stop(onPause)} className={cn(btn, outline)}>
              Pause
            </button>
          )}
          {onAddItem && (
            <button
              type="button"
              onClick={stop(onAddItem)}
              aria-label={`Add food or drink to ${s.name}`}
              className={cn(btn, outline)}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden />
              F&amp;B
            </button>
          )}
        </div>
      )}
    </motion.article>
  );
}

/** Bill plus 0-2 smaller buttons (Pause, + F&B). */
const ACTION_COLS = ["grid-cols-1", "grid-cols-[1fr_auto]", "grid-cols-[1fr_auto_auto]"];

function BillButton({
  onClick,
  children,
}: {
  onClick: (e: React.MouseEvent) => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-11 min-w-0 items-center justify-center rounded-lg bg-emerald-700 px-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
    >
      <span className="truncate">{children}</span>
    </button>
  );
}
