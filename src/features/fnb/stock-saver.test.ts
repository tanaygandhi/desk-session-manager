import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createStockSaver } from "./stock-saver";

describe("createStockSaver", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("saves a burst of taps once, with the final count", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const saver = createStockSaver({ save, onError: vi.fn() });
    expect(saver.bump("chips", 5, 1)).toBe(6);
    expect(saver.bump("chips", 6, 1)).toBe(7);
    expect(saver.bump("chips", 7, 1)).toBe(8);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(400);
    expect(save.mock.calls).toEqual([["chips", 8]]);
  });

  it("never goes below zero", () => {
    const saver = createStockSaver({ save: vi.fn(), onError: vi.fn() });
    expect(saver.bump("chips", 0, -1)).toBe(0);
  });

  it("runs one item's saves in order, so a slow save can't undo a newer one", async () => {
    const order: number[] = [];
    let release!: () => void;
    const save = vi.fn((_id: string, n: number) => {
      if (n === 6) return new Promise<void>((r) => (release = () => (order.push(6), r())));
      order.push(n);
      return Promise.resolve();
    });
    const saver = createStockSaver({ save, onError: vi.fn() });
    saver.bump("chips", 5, 1);
    await vi.advanceTimersByTimeAsync(400); // the save of 6 is now in flight
    saver.bump("chips", 6, 1);
    await vi.advanceTimersByTimeAsync(400);
    expect(order).toEqual([]); // 7 waits for 6
    release();
    await saver.settled();
    expect(order).toEqual([6, 7]);
  });

  it("keeps items apart, and flush saves whatever is still waiting", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const saver = createStockSaver({ save, onError: vi.fn() });
    saver.bump("chips", 2, 1);
    saver.bump("water", 9, -1);
    saver.flush();
    await saver.settled();
    expect(save.mock.calls).toEqual([
      ["chips", 3],
      ["water", 8],
    ]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("reports a failed save and keeps going", async () => {
    const onError = vi.fn();
    const save = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
    const saver = createStockSaver({ save, onError });
    saver.bump("chips", 1, 1);
    await vi.advanceTimersByTimeAsync(400);
    saver.bump("chips", 2, 1);
    await vi.advanceTimersByTimeAsync(400);
    await saver.settled();
    expect(onError).toHaveBeenCalledWith("chips", expect.any(Error));
    expect(save).toHaveBeenLastCalledWith("chips", 3);
  });
});
