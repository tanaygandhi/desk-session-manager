/**
 * The current time, ticking once a second, for the components that show it
 * (station cards, session details, the transfer dialog).
 *
 * It used to be state in Dashboard, which re-rendered the whole dashboard --
 * every card, dialog and form -- every second (audit structure #3). Now there's
 * one shared timer, and only the components that call useNow() re-render.
 */
import { useSyncExternalStore } from "react";

const TICK_MS = 1000;

type Listener = () => void;

/** A clock that runs only while something is subscribed. Exported for tests. */
export function createClock(read: () => number = Date.now, tickMs = TICK_MS) {
  const listeners = new Set<Listener>();
  let current = read();
  let timer: ReturnType<typeof setInterval> | null = null;

  return {
    subscribe(listener: Listener) {
      listeners.add(listener);
      if (!timer) {
        current = read();
        timer = setInterval(() => {
          current = read();
          listeners.forEach((l) => l());
        }, tickMs);
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && timer) {
          clearInterval(timer);
          timer = null;
        }
      };
    },
    getSnapshot: () => current,
    get running() {
      return timer !== null;
    },
  };
}

const clock = createClock();

export function useNow(): number {
  // Server render: a fixed time; the client takes over on hydration.
  return useSyncExternalStore(clock.subscribe, clock.getSnapshot, clock.getSnapshot);
}
