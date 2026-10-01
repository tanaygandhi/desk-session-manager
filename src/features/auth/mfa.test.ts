import { describe, expect, it } from "vitest";

import { mfaErrorMessage, mfaStep, normalizeCode, type MfaState } from "./mfa";

const none: MfaState = { currentLevel: "aal1", nextLevel: "aal1", hasVerifiedFactor: false };
const enrolledNotPassed: MfaState = {
  currentLevel: "aal1",
  nextLevel: "aal2",
  hasVerifiedFactor: true,
};
const enrolledPassed: MfaState = {
  currentLevel: "aal2",
  nextLevel: "aal2",
  hasVerifiedFactor: true,
};
const deadline = new Date("2026-10-12T00:00:00+05:30");
const before = new Date("2026-10-01T10:00:00+05:30");
const after = new Date("2026-10-13T10:00:00+05:30");

describe("mfaStep", () => {
  it("asks for the code whenever 2FA is set up but not passed -- any role", () => {
    for (const role of ["owner", "manager", "staff", null]) {
      expect(mfaStep({ state: enrolledNotPassed, role, now: before, requiredFrom: deadline })).toBe(
        "verify",
      );
    }
  });

  it("lets a session that passed 2FA through", () => {
    expect(
      mfaStep({ state: enrolledPassed, role: "owner", now: after, requiredFrom: deadline }),
    ).toBe("ok");
  });

  it("suggests set-up to owners before the deadline, and honours Not now", () => {
    expect(mfaStep({ state: none, role: "owner", now: before, requiredFrom: deadline })).toBe(
      "enroll-suggested",
    );
    const snoozedUntil = before.getTime() + 60_000;
    expect(
      mfaStep({ state: none, role: "owner", now: before, requiredFrom: deadline, snoozedUntil }),
    ).toBe("ok");
    expect(
      mfaStep({
        state: none,
        role: "owner",
        now: new Date(snoozedUntil + 1),
        requiredFrom: deadline,
        snoozedUntil,
      }),
    ).toBe("enroll-suggested");
  });

  it("requires set-up for owners from the deadline -- snoozing no longer helps", () => {
    expect(
      mfaStep({
        state: none,
        role: "owner",
        now: after,
        requiredFrom: deadline,
        snoozedUntil: after.getTime() + 1e9,
      }),
    ).toBe("enroll-required");
  });

  it("never forces managers, staff or not-yet-onboarded users", () => {
    for (const role of ["manager", "staff", "cashier", null, undefined]) {
      expect(mfaStep({ state: none, role, now: after, requiredFrom: deadline })).toBe("ok");
    }
  });
});

describe("normalizeCode", () => {
  it("accepts 6 digits typed with spaces or dashes", () => {
    expect(normalizeCode("123456")).toBe("123456");
    expect(normalizeCode("123 456")).toBe("123456");
    expect(normalizeCode("123-456")).toBe("123456");
  });

  it("rejects anything else", () => {
    expect(normalizeCode("12345")).toBe(null);
    expect(normalizeCode("1234567")).toBe(null);
    expect(normalizeCode("12a456")).toBe(null);
  });
});

describe("mfaErrorMessage", () => {
  it("explains a wrong or stale code", () => {
    expect(mfaErrorMessage({ message: "Invalid TOTP code entered" })).toMatch(/didn't match/);
  });
  it("explains rate limits and network failures", () => {
    expect(mfaErrorMessage(new Error("Too many requests"))).toMatch(/Too many tries/);
    expect(mfaErrorMessage(new TypeError("Failed to fetch"))).toMatch(/No connection/);
  });
});
