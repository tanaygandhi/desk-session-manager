import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createStockSaver } from "./stock-saver";

describe("createStockSaver", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("saves a burst of taps once, as the total change", async () => {
    const save = vi.fn().mockResolvedValue(8);
    const saver = createStockSaver({ save, onError: vi.fn() });
    expect(saver.bump("chips", 5, 1)).toBe(6);
    expect(saver.bump("chips", 6, 1)).toBe(7);
    expect(saver.bump("chips", 7, 1)).toBe(8);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(400);
    expect(save.mock.calls).toEqual([["chips", 3]]);
  });

  it("sends a change, so a counter sale made meanwhile isn't overwritten", async () => {
    // Loaded 10; 3 sold at the counter (server: 7); owner taps + once.
    let server = 7;
    const save = vi.fn(async (_id: string, d: number) => (server += d));
    const onSaved = vi.fn();
    const saver = createStockSaver({ save, onSaved, onError: vi.fn() });
    expect(saver.bump("chips", 10, 1)).toBe(11);
    await vi.advanceTimersByTimeAsync(400);
    await saver.settled();
    expect(server).toBe(8);
    expect(onSaved).toHaveBeenCalledWith("chips", 8);
  });

  it("never goes below zero, and a tap that changes nothing saves nothing", async () => {
    const save = vi.fn().mockResolvedValue(0);
    const saver = createStockSaver({ save, onError: vi.fn() });
    expect(saver.bump("chips", 1, -1)).toBe(0);
    expect(saver.bump("chips", 0, -1)).toBe(0);
    await vi.advanceTimersByTimeAsync(400);
    expect(save.mock.calls).toEqual([["chips", -1]]);
    saver.bump("water", 0, -1);
    await vi.advanceTimersByTimeAsync(400);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("runs one item's saves in order", async () => {
    const order: number[] = [];
    let release!: () => void;
    const save = vi.fn((_id: string, d: number) => {
      if (order.length === 0 && !release) {
        return new Promise<number>((r) => (release = () => (order.push(d), r(6))));
      }
      order.push(d);
      return Promise.resolve(7);
    });
    const saver = createStockSaver({ save, onError: vi.fn() });
    saver.bump("chips", 5, 1);
    await vi.advanceTimersByTimeAsync(400); // the +1 is in flight
    saver.bump("chips", 6, 1);
    await vi.advanceTimersByTimeAsync(400);
    expect(order).toEqual([]); // the second +1 waits for the first
    release();
    await saver.settled();
    expect(order).toEqual([1, 1]);
  });

  it("keeps items apart, and flush saves whatever is still waiting", async () => {
    const save = vi.fn().mockResolvedValue(0);
    const saver = createStockSaver({ save, onError: vi.fn() });
    saver.bump("chips", 2, 1);
    saver.bump("water", 9, -1);
    saver.flush();
    await saver.settled();
    expect(save.mock.calls).toEqual([
      ["chips", 1],
      ["water", -1],
    ]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("reports a failed save and keeps going", async () => {
    const onError = vi.fn();
    const save = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(3);
    const saver = createStockSaver({ save, onError });
    saver.bump("chips", 1, 1);
    await vi.advanceTimersByTimeAsync(400);
    saver.bump("chips", 2, 1);
    await vi.advanceTimersByTimeAsync(400);
    await saver.settled();
    expect(onError).toHaveBeenCalledWith("chips", expect.any(Error));
    expect(save).toHaveBeenLastCalledWith("chips", 1);
  });
});
