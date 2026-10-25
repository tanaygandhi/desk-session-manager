import { describe, expect, it } from "vitest";

import {
  advanceLocal,
  bookingErrorMessage,
  cleanPhone,
  dateOptions,
  formatDateLabel,
  formatTime12,
  isValidName,
  isValidPhone,
  groupTimes,
  parseBookingCode,
  relativeDayLabel,
  slotOptions,
} from "./slots";

describe("parseBookingCode", () => {
  it("accepts book + 4 alphanumerics and upper-cases the code", () => {
    expect(parseBookingCode("book233A")).toBe("233A");
    expect(parseBookingCode("book2a3b")).toBe("2A3B");
  });
  it("rejects anything else", () => {
    for (const s of ["233A", "book23", "book23333", "Book233A", "book23-A", "booking", ""]) {
      expect(parseBookingCode(s)).toBeNull();
    }
  });
});

describe("advanceLocal / dateOptions", () => {
  it("rolls over midnight and month ends", () => {
    expect(advanceLocal("2026-09-30T23:50", 20 * 60_000)).toBe("2026-10-01T00:10");
  });
  it("lists today plus N days", () => {
    const d = dateOptions("2026-09-20T20:27", 14);
    expect(d).toHaveLength(15);
    expect(d[0]).toBe("2026-09-20");
    expect(d[14]).toBe("2026-10-04");
  });
});

describe("slotOptions", () => {
  it("offers the whole grid on a future day, ending inside closing time", () => {
    const s = slotOptions("2026-09-21", "10:00", "23:00", 60, "2026-09-20T20:27");
    expect(s[0]).toBe("10:00");
    expect(s[s.length - 1]).toBe("22:00");
    expect(s).toContain("15:15");
  });
  it("enforces the 15-minute lead today", () => {
    const s = slotOptions("2026-09-20", "10:00", "23:00", 60, "2026-09-20T20:27");
    expect(s[0]).toBe("20:45"); // 20:27 + 15 (+1 margin) = 20:43 -> next grid slot
    expect(slotOptions("2026-09-20", "10:00", "23:00", 60, "2026-09-20T20:29")[0]).toBe("20:45");
    expect(slotOptions("2026-09-20", "10:00", "23:00", 60, "2026-09-20T20:30")[0]).toBe("21:00");
    expect(slotOptions("2026-09-20", "10:00", "23:00", 60, "2026-09-20T20:31")[0]).toBe("21:00");
  });
  it("offers nothing when the day is over or in the past", () => {
    expect(slotOptions("2026-09-20", "10:00", "23:00", 60, "2026-09-20T22:10")).toEqual([]);
    expect(slotOptions("2026-09-19", "10:00", "23:00", 60, "2026-09-20T08:00")).toEqual([]);
  });
  it("longer bookings have fewer late slots", () => {
    const s = slotOptions("2026-09-21", "10:00", "23:00", 180, "2026-09-20T20:00");
    expect(s[s.length - 1]).toBe("20:00");
  });
  it("caps an overnight close at end of day like the server", () => {
    const s = slotOptions("2026-09-21", "18:00", "02:00", 60, "2026-09-20T08:00");
    expect(s[s.length - 1]).toBe("22:45");
  });
});

describe("formatting", () => {
  it("formats 12-hour times", () => {
    expect(formatTime12("00:00")).toBe("12:00 AM");
    expect(formatTime12("12:30")).toBe("12:30 PM");
    expect(formatTime12("15:00")).toBe("3:00 PM");
    expect(formatTime12("21:45")).toBe("9:45 PM");
  });
  it("formats a date label independent of the device zone", () => {
    expect(formatDateLabel("2026-09-22")).toMatch(/Tue/);
    expect(formatDateLabel("2026-09-22")).toMatch(/22/);
  });
});

describe("input rules (mirror the server)", () => {
  it("phones", () => {
    expect(cleanPhone("+91 98765-43210")).toBe("+919876543210");
    expect(isValidPhone("98765 43210")).toBe(true);
    expect(isValidPhone("12345")).toBe(false);
    expect(isValidPhone("98765abcde")).toBe(false);
  });
  it("names", () => {
    expect(isValidName("Aaryan")).toBe(true);
    expect(isValidName("  ")).toBe(false);
    expect(isValidName("12345")).toBe(false);
    expect(isValidName("A")).toBe(false);
  });
  it("has a message for every server error and a fallback", () => {
    for (const c of [
      "slot_taken",
      "too_soon",
      "too_far",
      "outside_hours",
      "closed",
      "bad_phone",
      "rate_limited",
      "not_found",
    ]) {
      expect(bookingErrorMessage(c)).not.toMatch(/went wrong/);
    }
    expect(bookingErrorMessage("???")).toMatch(/went wrong/);
  });
});

describe("day and time grouping", () => {
  it("labels today and tomorrow", () => {
    expect(relativeDayLabel("2026-09-20", "2026-09-20")).toBe("Today");
    expect(relativeDayLabel("2026-09-21", "2026-09-20")).toBe("Tomorrow");
    expect(relativeDayLabel("2026-09-22", "2026-09-20")).toMatch(/Tue/);
    expect(relativeDayLabel("2026-10-01", "2026-09-30")).toBe("Tomorrow");
  });
  it("groups start times by part of day, in order", () => {
    expect(groupTimes(["10:00", "11:45", "12:00", "16:45", "17:00", "22:00"])).toEqual([
      { label: "Morning", times: ["10:00", "11:45"] },
      { label: "Afternoon", times: ["12:00", "16:45"] },
      { label: "Evening", times: ["17:00", "22:00"] },
    ]);
    expect(groupTimes([])).toEqual([]);
  });
});
