import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

import { BOOKED_CHOICES, bookedLabel } from "./time-left";

/**
 * "Time on the TV" at Start Session (stations with a TV only). Open is the
 * default: no end time, exactly like a session without a TV. Doesn't change
 * the price; billing still runs on the clock.
 */
export function BookedTimePicker({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (minutes: number | null) => void;
}) {
  return (
    <div className="space-y-1.5">
      <Label id="tv-time-label">Time on the TV</Label>
      <div role="radiogroup" aria-labelledby="tv-time-label" className="flex flex-wrap gap-2">
        {BOOKED_CHOICES.map((m) => {
          const active = value === m;
          return (
            <button
              key={m ?? "open"}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(m)}
              className={cn(
                "h-10 min-w-[3rem] rounded-lg border px-3 text-sm font-semibold tabular-nums transition-colors",
                active
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background text-foreground hover:border-foreground/40",
              )}
            >
              {bookedLabel(m)}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        {value == null
          ? "No end time. You can set one later from the station card."
          : `The TV counts down and locks at the end. Billing still runs on the clock.`}
      </p>
    </div>
  );
}
