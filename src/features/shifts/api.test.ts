import { describe, expect, it } from "vitest";

import { shiftNumbers, type ShiftSummaryPayload } from "./api";

const base: ShiftSummaryPayload = {
  shift_id: "s",
  staff_name: "Ravi",
  started_at: "2026-10-02T14:12:14Z",
  ended_at: null,
  total_sessions: 2,
  total_revenue: 179.1,
  total_fnb_revenue: 2.5,
  total_discount: 0,
  cash_collected: 179.1,
  upi_collected: 0,
  card_collected: 0,
  free_sessions: 0,
  peak_occupancy: 1,
  avg_session_duration_min: 31.5,
};

describe("shiftNumbers", () => {
  it("shows what was billed, without adding F&B on top a second time", () => {
    const s = shiftNumbers(base, "Staff");
    expect(s.revenue).toBe(179.1);
    expect(s.cash).toBe(179.1);
    expect(s.sessions).toBe(2);
    expect(s.totalMinutes).toBe(63);
    expect(s.peakOccupancy).toBe(1);
    expect(s.staffName).toBe("Ravi");
    expect(s.startedAt).toBe(Date.parse("2026-10-02T14:12:14Z"));
  });

  it("copes with numbers sent as text and missing names", () => {
    const s = shiftNumbers(
      {
        ...base,
        staff_name: null,
        total_revenue: "65344.56" as never,
        cash_collected: null as never,
      },
      "Owner",
    );
    expect(s.revenue).toBe(65344.56);
    expect(s.cash).toBe(0);
    expect(s.staffName).toBe("Owner");
  });
});
