import { describe, expect, it } from "vitest";

import {
  billMismatch,
  hasMismatch,
  moveSessionId,
  pausedSecondsAfterResume,
  sessionActionError,
  sessionIdFor,
  settledAmount,
  toPaymentMethod,
} from "./session-flow";

describe("session registry", () => {
  it("returns the recorded session, else the station id itself", () => {
    expect(sessionIdFor({ st1: "sess-1" }, "st1")).toBe("sess-1");
    expect(sessionIdFor({}, "st1")).toBe("st1");
  });

  it("moves a session to another station on transfer", () => {
    const reg = { a: "sess-1", other: "sess-2" };
    moveSessionId(reg, "a", "b");
    expect(reg).toEqual({ b: "sess-1", other: "sess-2" });
  });

  it("moving a station with no recorded session carries the station id over", () => {
    const reg: Record<string, string> = {};
    moveSessionId(reg, "a", "b");
    expect(reg).toEqual({ b: "a" });
  });
});

describe("toPaymentMethod", () => {
  it("passes the four real methods through, case-insensitively", () => {
    expect(toPaymentMethod("cash")).toBe("cash");
    expect(toPaymentMethod("UPI")).toBe("upi");
    expect(toPaymentMethod("Card")).toBe("card");
    expect(toPaymentMethod("free")).toBe("free");
  });

  it("stores split and anything unknown as other", () => {
    expect(toPaymentMethod("Split")).toBe("other");
    expect(toPaymentMethod("wallet")).toBe("other");
    expect(toPaymentMethod("")).toBe("other");
  });
});

describe("billMismatch", () => {
  const server = { subtotal: 300, discount_amount: 0, tax_amount: 54, total_charged: 354 };

  it("is clean when every figure agrees (within 50 paise)", () => {
    const m = billMismatch({ subtotal: 300, discount: 0, tax: 54.3, total: 354.4 }, server);
    expect(hasMismatch(m)).toBe(false);
  });

  it("names which figure diverged", () => {
    const m = billMismatch({ subtotal: 150, discount: 0, tax: 27, total: 177 }, server);
    expect(m).toEqual({ subtotal: true, discount: false, tax: true, total: true });
    expect(hasMismatch(m)).toBe(true);
  });

  it("never flags a figure the client didn't compute", () => {
    const m = billMismatch({ total: 354 }, server);
    expect(m.subtotal).toBe(false);
    expect(m.tax).toBe(false);
    expect(hasMismatch(m)).toBe(false);
  });

  it("clamps a discount larger than the subtotal like the server does", () => {
    // Comped visit: client asked for 500 off a 300 subtotal; the server stores 300.
    const comped = { subtotal: 300, discount_amount: 300, tax_amount: 0, total_charged: 0 };
    const m = billMismatch({ subtotal: 300, discount: 500, tax: 0, total: 0 }, comped);
    expect(hasMismatch(m)).toBe(false);
  });

  it("treats a missing server response as nothing to compare, except the discount default", () => {
    expect(
      hasMismatch(billMismatch({ subtotal: 300, discount: 0, tax: 54, total: 354 }, null)),
    ).toBe(false);
    // client discount 100 vs the server's default 0 is a real difference
    expect(billMismatch({ subtotal: 300, discount: 100, total: 254 }, null).discount).toBe(true);
  });
});

describe("pausedSecondsAfterResume", () => {
  it("adds the pause that is ending to what was already banked", () => {
    const pausedAt = new Date(1_000_000);
    expect(pausedSecondsAfterResume(30, pausedAt, 1_000_000 + 90_000)).toBe(120);
  });

  it("copes with no prior total and no open pause", () => {
    expect(pausedSecondsAfterResume(undefined, null, 5_000)).toBe(0);
    expect(pausedSecondsAfterResume(45, undefined, 5_000)).toBe(45);
  });

  it("never goes negative if the clock moved backwards", () => {
    expect(pausedSecondsAfterResume(10, new Date(2_000_000), 1_000_000)).toBe(10);
  });
});

describe("settledAmount", () => {
  it("the server's charge wins over the screen's", () => {
    expect(settledAmount(354, 300)).toBe(300);
    expect(settledAmount(300, 0)).toBe(0); // a genuine free/zero bill is still the server's answer
  });
  it("accepts a numeric string from the API", () => {
    expect(settledAmount(354, "300.00")).toBe(300);
  });
  it("falls back to the screen only when the server gave nothing usable", () => {
    expect(settledAmount(354, undefined)).toBe(354);
    expect(settledAmount(354, null)).toBe(354);
    expect(settledAmount(354, "abc")).toBe(354);
    expect(settledAmount(354, Number.NaN)).toBe(354);
    expect(settledAmount(354, -5)).toBe(354);
  });
});

describe("sessionActionError", () => {
  it("explains the common server refusals in plain words", () => {
    expect(sessionActionError(new Error("Session is not active (status: completed)"))).toMatch(
      /already ended/,
    );
    expect(sessionActionError({ message: "Failed to fetch" })).toMatch(/No connection/);
    expect(sessionActionError(new Error("duplicate key value violates unique constraint"))).toMatch(
      /already has a session/,
    );
  });

  it("falls back to the server's text, or a generic line", () => {
    expect(sessionActionError(new Error("Station not found"))).toBe("Station not found");
    expect(sessionActionError(undefined)).toMatch(/Nothing changed/);
  });
});
