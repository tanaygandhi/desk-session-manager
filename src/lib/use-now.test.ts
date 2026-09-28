import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createClock } from "./use-now";

describe("createClock", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("ticks every second and notifies every subscriber from one timer", () => {
    let t = 1_000;
    const clock = createClock(() => t, 1000);
    const a = vi.fn();
    const b = vi.fn();
    clock.subscribe(a);
    clock.subscribe(b);
    expect(vi.getTimerCount()).toBe(1);

    t = 2_000;
    vi.advanceTimersByTime(1000);
    expect(clock.getSnapshot()).toBe(2_000);
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it("stops when nothing is watching, and starts fresh when something is again", () => {
    let t = 0;
    const clock = createClock(() => t, 1000);
    const off = clock.subscribe(() => {});
    expect(clock.running).toBe(true);
    off();
    expect(clock.running).toBe(false);
    expect(vi.getTimerCount()).toBe(0);

    t = 50_000;
    clock.subscribe(() => {});
    // No stale time while waiting for the first tick.
    expect(clock.getSnapshot()).toBe(50_000);
  });
});
