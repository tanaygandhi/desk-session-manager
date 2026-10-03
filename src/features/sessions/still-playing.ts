import { useCallback, useEffect, useState } from "react";

import { type Station } from "@/features/stations/model";
import { readLocal, writeLocal } from "@/lib/local-storage";
import { sessionKey, STILL_PLAYING_SNOOZE_MS } from "./long-running";

/**
 * "Still playing" on a session left running: hides it from the banner and
 * calms its card for 2 hours, on this device. The banner and the station
 * board share it, so tapping either one updates both.
 */
const SNOOZE_KEY = "byob_still_playing";
const CHANGED = "byob:still-playing";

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

export function useStillPlaying() {
  const [snoozes, setSnoozes] = useState(readSnoozes);

  useEffect(() => {
    const sync = () => setSnoozes(readSnoozes());
    window.addEventListener(CHANGED, sync);
    return () => window.removeEventListener(CHANGED, sync);
  }, []);

  const stillPlaying = useCallback((station: Station) => {
    const next = { ...readSnoozes(), [sessionKey(station)]: Date.now() + STILL_PLAYING_SNOOZE_MS };
    writeLocal(SNOOZE_KEY, JSON.stringify(next));
    setSnoozes(next);
    window.dispatchEvent(new Event(CHANGED));
  }, []);

  const isSnoozed = useCallback(
    (station: Station, now: number) => (snoozes[sessionKey(station)] ?? 0) > now,
    [snoozes],
  );

  return { snoozes, stillPlaying, isSnoozed };
}
