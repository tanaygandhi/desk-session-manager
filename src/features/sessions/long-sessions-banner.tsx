import { AlertTriangle } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { type Station } from "@/features/stations/model";
import { readLocal, writeLocal } from "@/lib/local-storage";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";
import {
  formatHours,
  LONG_SESSION_HOURS,
  longRunningSessions,
  sessionKey,
  STILL_PLAYING_SNOOZE_MS,
} from "./long-running";

const SNOOZE_KEY = "byob_still_playing";

function readSnoozes(): Record<string, number> {
  try {
    const raw = JSON.parse(readLocal(SNOOZE_KEY) ?? "{}") as Record<string, unknown>;
    const now = Date.now();
    // Keep only live snoozes, so the stored list never grows.
    return Object.fromEntries(
      Object.entries(raw).filter(
        (e): e is [string, number] => typeof e[1] === "number" && e[1] > now,
      ),
    );
  } catch {
    return {};
  }
}

/**
 * Top of Stations: sessions running past LONG_SESSION_HOURS (pauses excluded),
 * longest first, so a forgotten stop is caught before it becomes a 20-hour
 * bill. "Open" goes to the session (end, bill or cancel it there); "Still
 * playing" hides it from this banner for 2 hours on this device -- the card
 * keeps its warning.
 */
export function LongSessionsBanner({
  stations,
  onOpen,
}: {
  stations: Station[];
  onOpen: (station: Station) => void;
}) {
  const now = useNow();
  const [snoozes, setSnoozes] = useState(readSnoozes);
  const rows = longRunningSessions(stations, now, snoozes);
  if (rows.length === 0) return null;

  const urgent = rows.some((r) => r.level === "very-long");
  const stillPlaying = (station: Station) => {
    const next = { ...readSnoozes(), [sessionKey(station)]: Date.now() + STILL_PLAYING_SNOOZE_MS };
    writeLocal(SNOOZE_KEY, JSON.stringify(next));
    setSnoozes(next);
  };

  return (
    <div
      role="alert"
      data-testid="long-sessions-banner"
      className={cn(
        // Rose/red, not amber: amber already means occupied / paused / settings warnings.
        "mb-4 rounded-lg border-2 border-l-[6px] px-4 py-3 text-sm",
        urgent
          ? "border-red-500 bg-red-50 text-red-950 dark:border-red-500/70 dark:bg-red-950/50 dark:text-red-100"
          : "border-rose-400 bg-rose-50 text-rose-950 dark:border-rose-500/60 dark:bg-rose-950/40 dark:text-rose-100",
      )}
    >
      <div className="flex items-start gap-2 font-medium">
        <AlertTriangle
          className={cn(
            "mt-0.5 h-4 w-4 shrink-0",
            urgent ? "text-red-600 dark:text-red-400" : "text-rose-600 dark:text-rose-400",
          )}
        />
        <span>
          {rows.length === 1
            ? `A session has been running over ${LONG_SESSION_HOURS} hours.`
            : `${rows.length} sessions have been running over ${LONG_SESSION_HOURS} hours.`}{" "}
          <span className="font-normal">
            If the customer has left, end it now so they aren&apos;t billed for the extra time.
          </span>
        </span>
      </div>
      <ul className="mt-2 space-y-1.5">
        {rows.map(({ station, ms, level }) => (
          <li key={station.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pl-6">
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              <span className="font-medium">{station.name}</span>
              {station.customer && ` · ${station.customer}`}
              {" · "}
              <span className={cn("tabular-nums", level === "very-long" && "font-semibold")}>
                {formatHours(ms)}
              </span>
            </span>
            <span className="flex gap-2">
              <Button
                size="sm"
                className={cn(
                  "h-7 text-white",
                  level === "very-long"
                    ? "bg-red-600 hover:bg-red-700"
                    : "bg-rose-600 hover:bg-rose-700",
                )}
                onClick={() => onOpen(station)}
              >
                Open
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-7"
                onClick={() => stillPlaying(station)}
              >
                Still playing
              </Button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
