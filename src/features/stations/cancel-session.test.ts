import { describe, expect, it, vi } from "vitest";

import { cancelSessionNoCharge, isAlreadyClosed } from "./cancel-session";

describe("cancelSessionNoCharge", () => {
  it("voids the session (₹0) and reports success", async () => {
    const voidSession = vi.fn().mockResolvedValue(undefined);
    await expect(cancelSessionNoCharge("s1", "st1", voidSession)).resolves.toEqual({
      ok: true,
      alreadyClosed: false,
    });
    expect(voidSession).toHaveBeenCalledWith("s1", "st1");
  });

  it("treats an already-closed session as done, not as an error", async () => {
    const voidSession = vi.fn().mockRejectedValue({ message: "Session is not active" });
    await expect(cancelSessionNoCharge("s1", "st1", voidSession)).resolves.toEqual({
      ok: true,
      alreadyClosed: true,
    });
  });

  it("reports failure instead of falling back to anything", async () => {
    const voidSession = vi.fn().mockRejectedValue(new Error("Session not found"));
    const r = await cancelSessionNoCharge("s1", "st1", voidSession);
    expect(r).toEqual({ ok: false, message: "The session is still running: Session not found" });
    expect(voidSession).toHaveBeenCalledTimes(1);
  });

  it("says plainly when the device is offline", async () => {
    const voidSession = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    const r = await cancelSessionNoCharge("s1", "st1", voidSession);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/No connection/);
  });
});

describe("isAlreadyClosed", () => {
  it("matches only void_session's not-active error", () => {
    expect(isAlreadyClosed(new Error("Session is not active"))).toBe(true);
    expect(isAlreadyClosed(new Error("Session not found"))).toBe(false);
    expect(isAlreadyClosed(null)).toBe(false);
  });
});
