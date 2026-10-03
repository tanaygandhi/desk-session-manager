import { describe, expect, it } from "vitest";

import { bookingErrorMessage, bookingSlotError } from "./booking-rules";

// 3 Oct 2026, 16:00 India time.
const NOW = new Date(Date.UTC(2026, 9, 3, 10, 30));

describe("bookingSlotError", () => {
  it("accepts a slot later today or another day", () => {
    expect(bookingSlotError("2026-10-03", "18:00", 60, NOW)).toBe(null);
    expect(bookingSlotError("2026-10-04", "10:00", 120, NOW)).toBe(null);
  });

  it("refuses the past (QA: a booking dated 20 Sep went straight to Past)", () => {
    expect(bookingSlotError("2026-09-20", "18:00", 60, NOW)).toBe("That time has already passed");
    expect(bookingSlotError("2026-10-03", "15:30", 60, NOW)).toBe("That time has already passed");
  });

  it("lets staff log a walk-in from the last 15 minutes", () => {
    expect(bookingSlotError("2026-10-03", "15:45", 60, NOW)).toBe(null);
    expect(bookingSlotError("2026-10-03", "15:44", 60, NOW)).toBe("That time has already passed");
  });

  it("refuses a booking that runs past midnight", () => {
    expect(bookingSlotError("2026-10-04", "23:30", 60, NOW)).toMatch(/end by 23:59/);
    expect(bookingSlotError("2026-10-04", "22:30", 60, NOW)).toBe(null);
  });
});

describe("bookingErrorMessage", () => {
  it("passes the server's own reasons through", () => {
    expect(bookingErrorMessage("No PS5 station is free at that time")).toBe(
      "No PS5 station is free at that time",
    );
    expect(bookingErrorMessage("That time has already passed")).toBe(
      "That time has already passed",
    );
    expect(bookingErrorMessage("Station already booked for this time slot")).toBe(
      "That station is already booked for this time",
    );
  });

  it("hides anything else behind a plain message", () => {
    expect(bookingErrorMessage("TypeError: Failed to fetch")).toMatch(/Couldn't save/);
  });
});
