/**
 * The Menu Items stock stepper (QA H3, 2026-10-03). Each tap shows at once;
 * the change is saved once the taps pause, and the saves for one item run one
 * after another. It sends the change (+3, -1), not the number on screen: the
 * screen's number was loaded when the page opened, so saving it overwrote any
 * counter sale made since (audit, adjust_fnb_stock).
 */
export function createStockSaver({
  save,
  onSaved,
  onError,
  delayMs = 400,
}: {
  /** Applies the change on the server; resolves with the stock it now holds. */
  save: (id: string, delta: number) => Promise<number>;
  onSaved?: (id: string, stock: number) => void;
  onError: (id: string, err: unknown) => void;
  delayMs?: number;
}) {
  const pending = new Map<
    string,
    { shown: number; delta: number; timer: ReturnType<typeof setTimeout> }
  >();
  const queues = new Map<string, Promise<void>>();

  const run = (id: string, delta: number) => {
    pending.delete(id);
    if (delta === 0) return;
    const next = (queues.get(id) ?? Promise.resolve())
      .then(() => save(id, delta))
      .then((stock) => {
        // Only settle the screen when no newer taps are waiting.
        if (!pending.has(id)) onSaved?.(id, stock);
      })
      .catch((err: unknown) => onError(id, err));
    queues.set(id, next);
  };

  return {
    /** The count to show after a tap, starting from any change still waiting to save. */
    bump(id: string, current: number, delta: number): number {
      const waiting = pending.get(id);
      if (waiting) clearTimeout(waiting.timer);
      const from = waiting?.shown ?? current;
      const shown = Math.max(0, from + delta);
      const total = (waiting?.delta ?? 0) + (shown - from);
      pending.set(id, { shown, delta: total, timer: setTimeout(() => run(id, total), delayMs) });
      return shown;
    },
    /** Saves whatever is still waiting right away (the tab is closing). */
    flush() {
      for (const [id, { delta, timer }] of pending) {
        clearTimeout(timer);
        run(id, delta);
      }
    },
    /** Resolves once every save started so far has finished. */
    settled(): Promise<void> {
      return Promise.all(queues.values()).then(() => undefined);
    },
  };
}
