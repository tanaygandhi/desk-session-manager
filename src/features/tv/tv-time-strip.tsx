import { useState } from "react";
import { Plus, Tv } from "lucide-react";
import { toast } from "sonner";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatTime } from "@/lib/time";
import { cn } from "@/lib/utils";

import { type StationTv, extendSessionTime, makeSessionOpen } from "./api";
import {
  type BookedSession,
  EXTEND_CHOICES,
  bookedLabel,
  formatLeft,
  timeLeft,
  tvStatus,
} from "./time-left";

/**
 * One line on a live station card: booked time left (what the TV counts down)
 * and "+ Time". Shown for booked sessions, and for open ones on a station with
 * a TV (so staff can set an end time). Renders nothing otherwise.
 */
export function TvTimeStrip({
  session,
  sessionId,
  tv,
  now,
  onChanged,
}: {
  session: BookedSession;
  sessionId: string | undefined;
  tv: StationTv | undefined;
  now: number;
  /** After extending or making open: reload the board. */
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const t = timeLeft(session, now);
  if (t.kind === "open" && !tv) return null;

  const offline = tv && t.kind !== "open" && tvStatus(tv.last_seen_at, now) === "offline";
  const run = async (fn: () => Promise<unknown>, done: string) => {
    if (!sessionId) return;
    setBusy(true);
    try {
      await fn();
      toast.success(done);
      setOpen(false);
      onChanged();
    } catch (err) {
      toast.error("Couldn't change the time", { description: (err as Error)?.message });
    } finally {
      setBusy(false);
    }
  };

  const tone =
    t.kind === "up"
      ? "bg-red-600 text-white"
      : t.kind === "soon"
        ? "bg-amber-100 text-amber-950 dark:bg-amber-500/15 dark:text-amber-200"
        : "bg-muted/70 text-muted-foreground";

  return (
    <div
      className={cn("mt-2 flex items-center gap-1.5 rounded-md py-1 pl-2 pr-1 text-xs", tone)}
      data-testid="tv-time-strip"
    >
      <Tv className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 truncate tabular-nums">
        <span className={cn(t.kind !== "running" && t.kind !== "open" && "font-semibold")}>
          {t.kind === "open" ? "Open · no end time" : formatLeft(t)}
        </span>
        {/* Offline is the more urgent thing to read on a narrow card. */}
        {t.kind !== "open" && t.kind !== "up" && !offline && ` · ends ${formatTime(t.endsAt)}`}
        {t.kind === "up" && " · TV locked"}
        {offline && <span className="font-semibold"> · TV offline</span>}
      </span>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            onClick={(e) => e.stopPropagation()}
            disabled={!sessionId}
            aria-label={t.kind === "open" ? "Set an end time" : "Add time"}
            className={cn(
              "inline-flex h-7 shrink-0 items-center gap-0.5 rounded px-2 font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
              t.kind === "up" ? "bg-white/20 hover:bg-white/30" : "hover:bg-foreground/10",
            )}
          >
            <Plus className="h-3 w-3" aria-hidden />
            {t.kind === "open" ? "Set time" : "Time"}
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-56 p-2" onClick={(e) => e.stopPropagation()}>
          <p className="px-1 pb-2 text-xs text-muted-foreground">
            {t.kind === "open"
              ? "End time from now. The TV counts down to it."
              : t.kind === "up"
                ? "Adds time from now and unlocks the TV."
                : "Adds to the booked time."}
          </p>
          <div className="grid grid-cols-3 gap-1.5">
            {EXTEND_CHOICES.map((m) => (
              <button
                key={m}
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(() => extendSessionTime(sessionId!, m), `Added ${bookedLabel(m)}`)
                }
                className="h-10 rounded-lg border border-border text-sm font-semibold tabular-nums transition-colors hover:border-foreground/40 hover:bg-muted disabled:opacity-50"
              >
                +{bookedLabel(m)}
              </button>
            ))}
          </div>
          {t.kind !== "open" && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void run(() => makeSessionOpen(sessionId!), "No end time now")}
              className="mt-1.5 h-9 w-full rounded-lg text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
            >
              Make open (no end time)
            </button>
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}
