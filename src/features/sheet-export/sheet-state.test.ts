import { describe, expect, it } from "vitest";
import type { SheetConnection } from "./api";
import { istMonthKey, monthlyPromptDue, sheetState } from "./sheet-state";

const conn = (over: Partial<SheetConnection> = {}): SheetConnection => ({
  spreadsheetId: "1tMcmtggsM3eLXKsuksntE4dCydZ6JDOshyU55TPiSZw",
  name: "December Sales",
  googleEmail: "owner@example.com",
  connectedAt: "2026-12-06T07:00:00Z",
  lastTestedAt: "2026-12-06T07:00:05Z",
  lastTestOk: true,
  lastTestMessage: "Connected",
  lastFilledAt: null,
  lastFillMessage: null,
  promptMonth: "2026-12",
  ...over,
});

const ist = (s: string) => new Date(`${s}+05:30`);

describe("sheetState", () => {
  it("connected and tested: FILL SHEET", () => {
    expect(sheetState(true, conn())).toBe("connected");
  });
  it("a failed test asks for attention", () => {
    expect(sheetState(true, conn({ lastTestOk: false }))).toBe("check-failed");
  });
  it("no sheet: connect, or CSV only when Google isn't set up", () => {
    expect(sheetState(true, null)).toBe("not-connected");
    expect(sheetState(false, null)).toBe("unavailable");
  });
});

describe("monthlyPromptDue", () => {
  it("not in the month the sheet was connected or the prompt answered", () => {
    expect(monthlyPromptDue(conn(), "owner", ist("2026-12-31T23:00:00"))).toBe(false);
  });
  it("due from the 1st of the next month, India time", () => {
    expect(monthlyPromptDue(conn(), "owner", ist("2027-01-01T00:10:00"))).toBe(true);
    expect(monthlyPromptDue(conn(), "manager", ist("2027-01-04T11:00:00"))).toBe(true);
    // 31 Dec 20:00 UTC is already 1 Jan in India.
    expect(istMonthKey(new Date("2026-12-31T20:00:00Z"))).toBe("2027-01");
  });
  it("never for staff, or for venues without a sheet", () => {
    expect(monthlyPromptDue(conn(), "staff", ist("2027-01-01T10:00:00"))).toBe(false);
    expect(monthlyPromptDue(null, "owner", ist("2027-01-01T10:00:00"))).toBe(false);
  });
});
