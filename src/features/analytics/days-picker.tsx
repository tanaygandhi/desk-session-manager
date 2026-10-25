/**
 * Pick one day or a from-to run of days on a calendar, for Analytics' Custom
 * range and the two sides of Compare.
 */
import { useEffect, useState } from "react";
import { CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { daysBetween, formatDays, MAX_CUSTOM_DAYS, quickPicks, type DayRange } from "./ranges";

export type { DayRange };

const dayOf = (d: Date, offset = 0) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset);

/** Two months side by side from 640px up; one on phones. */
function useWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 640px)");
    const read = () => setWide(mq.matches);
    read();
    mq.addEventListener("change", read);
    return () => mq.removeEventListener("change", read);
  }, []);
  return wide;
}

export function DaysPicker({
  value,
  onApply,
  today,
  active = false,
  placeholder = "Custom",
  prefix,
  quick = false,
  className,
}: {
  value: DayRange | null;
  onApply: (range: DayRange) => void;
  /** India's calendar day now (`istWallClockNow()`); later days can't be picked. */
  today: Date;
  /** Highlights the button, as the selected range. */
  active?: boolean;
  placeholder?: string;
  /** A short tag before the dates, e.g. "A". */
  prefix?: string;
  /** Show Compare's quick picks above the calendar. */
  quick?: boolean;
  className?: string;
}) {
  const wide = useWide();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DayRange | null>(value);
  // Waiting for the second click of a from-to pick.
  const [picking, setPicking] = useState(false);

  useEffect(() => {
    if (open) {
      setDraft(value);
      setPicking(false);
    }
  }, [open, value]);

  const end = dayOf(today);
  // First click starts a new pick (one day, ready to apply); the second sets
  // the other end. The calendar's own range logic stretches the old range
  // instead, which made starting over awkward.
  const onDay = (d: Date) => {
    const day = dayOf(d);
    if (!picking || !draft) {
      setDraft({ from: day, to: day });
      setPicking(true);
      return;
    }
    const [from, to] = day < draft.from ? [day, draft.from] : [draft.from, day];
    setDraft({ from, to });
    setPicking(false);
  };

  const days = draft ? daysBetween(draft.from, draft.to) + 1 : 0;
  const tooLong = days > MAX_CUSTOM_DAYS;
  const label = value ? formatDays(value.from, value.to, today) : placeholder;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={value ? `${prefix ? `${prefix}: ` : ""}${label}, change dates` : "Pick dates"}
          className={cn(
            "inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-xs font-medium transition-colors",
            active
              ? "border-foreground/20 bg-background text-foreground shadow-sm"
              : "border-border bg-muted/50 text-muted-foreground hover:text-foreground",
            className,
          )}
        >
          <CalendarDays className="h-3.5 w-3.5" aria-hidden />
          {prefix && <span className="font-semibold text-foreground">{prefix}</span>}
          <span className="tabular-nums">{label}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto max-w-[calc(100vw-2rem)] p-0">
        {quick && (
          <div className="flex flex-wrap gap-1.5 border-b border-border p-3">
            {quickPicks(today).map((q) => (
              <button
                key={q.label}
                type="button"
                onClick={() => {
                  setDraft(q.range);
                  setPicking(false);
                }}
                className="rounded-md border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                {q.label}
              </button>
            ))}
          </div>
        )}
        <Calendar
          mode="range"
          numberOfMonths={wide ? 2 : 1}
          defaultMonth={
            draft
              ? wide
                ? new Date(draft.to.getFullYear(), draft.to.getMonth() - 1, 1)
                : draft.to
              : wide
                ? new Date(end.getFullYear(), end.getMonth() - 1, 1)
                : end
          }
          selected={draft ?? undefined}
          onSelect={(_range, d) => onDay(d)}
          disabled={{ after: end }}
          weekStartsOn={1}
        />
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border p-3">
          <p className={cn("text-xs", tooLong ? "text-destructive" : "text-muted-foreground")}>
            {!draft
              ? "Pick a day, or a first and last day"
              : tooLong
                ? `At most ${MAX_CUSTOM_DAYS} days`
                : picking
                  ? `${formatDays(draft.from, draft.to, today)} · pick a last day, or apply`
                  : `${formatDays(draft.from, draft.to, today)} · ${days} ${days === 1 ? "day" : "days"}`}
          </p>
          <div className="flex shrink-0 gap-2">
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={!draft || tooLong}
              onClick={() => {
                if (!draft) return;
                onApply(draft);
                setOpen(false);
              }}
            >
              Apply
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
