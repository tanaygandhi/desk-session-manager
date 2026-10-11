import { describe, expect, it, vi } from "vitest";

import { announceCheckin, checkedInFrom, onCheckin } from "./checkin-flow";

const booking = {
  id: "b1",
  station_id: "st1",
  customer_name: "Rahul M",
  customer_phone: "9876543210",
};

describe("checkedInFrom", () => {
  it("reads checkin_booking's reply", () => {
    expect(
      checkedInFrom(
        { booking_id: "b1", station_id: "st2", customer_name: "Rahul", customer_phone: null },
        booking,
      ),
    ).toEqual({ bookingId: "b1", stationId: "st2", name: "Rahul", phone: "9876543210" });
  });

  it("falls back to the booking row when the reply is older or empty", () => {
    expect(checkedInFrom({ booking_id: "b1" }, booking)).toEqual({
      bookingId: "b1",
      stationId: "st1",
      name: "Rahul M",
      phone: "9876543210",
    });
    expect(checkedInFrom(null, { id: "b2", customer_name: "Walk-in" })).toEqual({
      bookingId: "b2",
      stationId: null,
      name: "Walk-in",
      phone: null,
    });
  });
});

describe("announceCheckin / onCheckin", () => {
  // Tests run in node: give them the one window feature the hand-off uses.
  vi.stubGlobal("window", new EventTarget());

  it("hands the check-in to whoever listens, until they stop", () => {
    const cb = vi.fn();
    const stop = onCheckin(cb);
    const c = { bookingId: "b1", stationId: "st1", name: "Rahul", phone: null };
    announceCheckin(c);
    expect(cb).toHaveBeenCalledWith(c);
    stop();
    announceCheckin(c);
    expect(cb).toHaveBeenCalledTimes(1);
  });
});
