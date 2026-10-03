/**
 * The Menu Items stock stepper (QA H3, 2026-10-03). Each tap shows at once;
 * the count is saved once the taps pause, and the saves for one item run one
 * after another. It used to send a save per tap, so a slow save could land
 * after a newer one and put the old count back.
 */
export function createStockSaver({
  save,
  onError,
  delayMs = 400,
}: {
  save: (id: string, stock: number) => Promise<void>;
  onError: (id: string, err: unknown) => void;
  delayMs?: number;
}) {
  const pending = new Map<string, { value: number; timer: ReturnType<typeof setTimeout> }>();
  const queues = new Map<string, Promise<void>>();

  const run = (id: string, value: number) => {
    pending.delete(id);
    const next = (queues.get(id) ?? Promise.resolve())
      .then(() => save(id, value))
      .catch((err: unknown) => onError(id, err));
    queues.set(id, next);
  };

  return {
    /** The count after a tap, starting from any count still waiting to save. */
    bump(id: string, current: number, delta: number): number {
      const waiting = pending.get(id);
      if (waiting) clearTimeout(waiting.timer);
      const value = Math.max(0, (waiting?.value ?? current) + delta);
      pending.set(id, { value, timer: setTimeout(() => run(id, value), delayMs) });
      return value;
    },
    /** Saves whatever is still waiting right away (the tab is closing). */
    flush() {
      for (const [id, { value, timer }] of pending) {
        clearTimeout(timer);
        run(id, value);
      }
    },
    /** Resolves once every save started so far has finished. */
    settled(): Promise<void> {
      return Promise.all(queues.values()).then(() => undefined);
    },
  };
}
