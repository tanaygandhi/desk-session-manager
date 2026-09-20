import { describe, expect, it } from "vitest";

import { istDayOfWeek as serverIstDayOfWeek } from "../../supabase/functions/stop-session/billing";
import {
  formatDate,
  formatDateTime,
  formatTime,
  istDateKey,
  istDayOfWeek,
  istFields,
  istHour,
  istStartOfDay,
} from "./time";

// 2026-09-19 15:39:17 UTC == 2026-09-19 21:09:17 IST (a real WAGMI invoice).
const INVOICE = "2026-09-19T15:39:17Z";

describe("IST helpers", () => {
  it("reads the wall clock in India regardless of the machine's timezone", () => {
    const f = istFields(INVOICE);
    expect([f.year, f.month, f.day, f.hour, f.minute, f.second]).toEqual([2026, 9, 19, 21, 9, 17]);
    expect(istHour(INVOICE)).toBe(21);
  });

  it("rolls over to the next IST day after 18:30 UTC", () => {
    // 18:45 UTC on the 19th is 00:15 IST on the 20th.
    expect(istDateKey("2026-09-19T18:45:00Z")).toBe("2026-09-20");
    expect(istDateKey("2026-09-19T18:29:59Z")).toBe("2026-09-19");
    expect(istDayOfWeek("2026-09-19T18:45:00Z")).toBe(0); // Sunday
  });

  it("finds the instant of IST midnight", () => {
    expect(istStartOfDay(INVOICE).toISOString()).toBe("2026-09-18T18:30:00.000Z");
    expect(istStartOfDay("2026-09-19T18:45:00Z").toISOString()).toBe("2026-09-19T18:30:00.000Z");
  });

  it("formats in IST (not UTC)", () => {
    expect(formatTime(INVOICE)).toMatch(/^9:09\s?pm$/i);
    // en-IN spells it "Sept" in newer ICU builds and "Sep" in older ones.
    expect(formatDate(INVOICE)).toMatch(/^19 Sept? 2026$/);
    expect(formatDateTime(INVOICE)).toMatch(/^19 Sept? 2026,\s*9:09\s?pm$/i);
    // Just after midnight IST must show the *next* date.
    expect(formatDate("2026-09-19T18:45:00Z")).toMatch(/^20 Sept? 2026$/);
  });

  it("returns a dash for an invalid date instead of throwing", () => {
    expect(formatDateTime("not a date")).toBe("—");
  });

  it("agrees with the server's day-of-week for every hour of a week", () => {
    const start = Date.parse("2026-09-13T00:00:00Z");
    for (let h = 0; h < 24 * 8; h++) {
      const iso = new Date(start + h * 3600_000).toISOString();
      expect(istDayOfWeek(iso)).toBe(serverIstDayOfWeek(iso));
    }
  });
});
