import { describe, expect, it } from "vitest";

import {
  alertEmail,
  customerDriftProblems,
  decideAlert,
  isPermissionDenied,
  istDatePlus,
  randomBookingCode,
  REMINDER_AFTER_MS,
  schemaProblems,
  zeroCheckoutProblems,
} from "./checks";

describe("schemaProblems", () => {
  const clean = { duplicate_functions: [], unexpected_anon_functions: [], tables_without_rls: [] };

  it("is empty for a clean schema", () => {
    expect(schemaProblems(clean)).toEqual([]);
  });

  it("names each kind of problem (the Incident #5 shapes)", () => {
    const out = schemaProblems({
      duplicate_functions: ["public_create_booking_v2"],
      unexpected_anon_functions: ["public_create_booking(text,boolean)"],
      tables_without_rls: ["new_table"],
    });
    expect(out).toHaveLength(3);
    expect(out[0]).toMatch(/public_create_booking_v2/);
    expect(out[1]).toMatch(/without login/);
    expect(out[2]).toMatch(/new_table/);
  });
});

describe("zeroCheckoutProblems", () => {
  it("describes each flagged venue", () => {
    expect(zeroCheckoutProblems([{ tenant: "WAGMI", completed: 4, zero_or_free: 3 }])).toEqual([
      "WAGMI: 3 of 4 checkouts in 24h were ₹0/free",
    ]);
  });
});

describe("istDatePlus", () => {
  it("uses the India date, not UTC", () => {
    // 20:00 UTC on the 23rd is 01:30 on the 24th in India.
    expect(istDatePlus(new Date("2026-09-23T20:00:00Z"), 0)).toBe("2026-09-24");
    expect(istDatePlus(new Date("2026-09-23T10:00:00Z"), 10)).toBe("2026-10-03");
  });
});

describe("randomBookingCode", () => {
  it("always matches the tenants.booking_code format", () => {
    for (let i = 0; i < 200; i++) expect(randomBookingCode()).toMatch(/^[0-9A-Z]{4}$/);
    expect(randomBookingCode(() => 0.9999999)).toBe("ZZZZ");
    expect(randomBookingCode(() => 0)).toBe("0000");
  });
});

describe("isPermissionDenied", () => {
  it("is true only for 401/403 with code 42501", () => {
    expect(isPermissionDenied(401, { code: "42501" })).toBe(true);
    expect(isPermissionDenied(403, { code: "42501" })).toBe(true);
    // Incident #5: PGRST203 is an error too, but NOT proof the function is closed.
    expect(isPermissionDenied(300, { code: "PGRST203" })).toBe(false);
    expect(isPermissionDenied(200, { ok: true })).toBe(false);
    expect(isPermissionDenied(401, null)).toBe(false);
  });
});

describe("decideAlert", () => {
  const now = new Date("2026-09-23T12:00:00Z");
  const ago = (ms: number) => new Date(now.getTime() - ms);

  it("alerts on the first failure, including the very first run", () => {
    expect(decideAlert(true, false, null, now)).toBe("failure");
    expect(decideAlert(null, false, null, now)).toBe("failure");
  });

  it("stays quiet while still failing, then reminds every 12h", () => {
    expect(decideAlert(false, false, ago(3600_000), now)).toBeNull();
    expect(decideAlert(false, false, ago(REMINDER_AFTER_MS), now)).toBe("reminder");
    expect(decideAlert(false, false, null, now)).toBe("reminder");
  });

  it("announces recovery once, and says nothing while healthy", () => {
    expect(decideAlert(false, true, ago(1000), now)).toBe("recovery");
    expect(decideAlert(true, true, null, now)).toBeNull();
    expect(decideAlert(null, true, null, now)).toBeNull();
  });
});

describe("alertEmail", () => {
  const steps = [
    { name: "schema", ok: true, ms: 40 },
    { name: "booking", ok: false, ms: 900, detail: "HTTP 300 PGRST203" },
  ];

  it("names the failing steps in the subject and lists every step", () => {
    const { subject, text } = alertEmail("failure", steps);
    expect(subject).toBe("BYOB smoke test FAILED: booking");
    expect(text).toMatch(/PASS {2}schema/);
    expect(text).toMatch(/FAIL {2}booking \(900 ms\) -- HTTP 300 PGRST203/);
  });

  it("has distinct subjects for reminders and recovery", () => {
    expect(alertEmail("reminder", steps).subject).toMatch(/still failing/);
    expect(alertEmail("recovery", [{ name: "schema", ok: true, ms: 1 }]).subject).toBe(
      "BYOB smoke test: back to passing",
    );
  });
});

describe("customerDriftProblems", () => {
  it("is empty when every venue matches", () => {
    expect(customerDriftProblems([])).toEqual([]);
  });

  it("says which venue, how many customers and by how much", () => {
    expect(
      customerDriftProblems([
        { tenant: "WAGMI", customers: 3, visits_diff: -4, spent_diff: -1200.5 },
        { tenant: "Test Cafe", customers: 1, visits_diff: 2, spent_diff: 300 },
      ]),
    ).toEqual([
      "WAGMI: 3 customers off from billed sessions (visits -4, spend ₹-1200.5)",
      "Test Cafe: 1 customer off from billed sessions (visits +2, spend ₹+300)",
    ]);
  });
});
