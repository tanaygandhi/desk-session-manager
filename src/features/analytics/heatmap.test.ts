import { describe, expect, it } from "vitest";

import {
  VENUE_DAY_HOURS,
  heatRow,
  hoursRangeLabel,
  shapeHourly,
  visibleHours,
  type HourlyMetric,
} from "./heatmap";

const row = (dow: number, hour: number, sessions = 1, occupied = 30): HourlyMetric => ({
  dow,
  hour,
  sessions,
  occupiedMinutes: occupied,
  availableMinutes: 60,
});

describe("visibleHours", () => {
  it("shows 10AM-11PM with no activity outside it", () => {
    expect(visibleHours([])).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23]);
    expect(visibleHours([row(5, 15), row(5, 3, 0, 0)])).toHaveLength(14);
  });

  it("widens past midnight for late-night activity", () => {
    const hours = visibleHours([row(6, 2)]);
    expect(hours[0]).toBe(10);
    expect(hours.slice(-3)).toEqual([0, 1, 2]);
  });

  it("widens to the morning for early activity", () => {
    expect(visibleHours([row(1, 7)])[0]).toBe(7);
  });

  it("covers the whole venue day when every hour is busy", () => {
    const all = VENUE_DAY_HOURS.map((h) => row(1, h));
    expect(visibleHours(all)).toEqual(VENUE_DAY_HOURS);
    expect(hoursRangeLabel(visibleHours(all))).toBe("6AM – 5AM");
  });
});

describe("heatRow", () => {
  it("is Monday-first", () => {
    expect(heatRow(1, 15)).toBe(0); // Mon
    expect(heatRow(0, 15)).toBe(6); // Sun
  });

  it("puts after-midnight hours on the night before", () => {
    expect(heatRow(6, 1)).toBe(4); // Sat 1AM -> Fri night
    expect(heatRow(1, 2)).toBe(6); // Mon 2AM -> Sun night
    expect(heatRow(6, 6)).toBe(5); // Sat 6AM is Saturday
  });
});

describe("shapeHourly", () => {
  it("averages occupancy and sessions into the right cells", () => {
    const s = shapeHourly([row(5, 18, 2, 60), row(5, 18, 4, 0), row(6, 1, 3, 30)]);
    const fri = 4;
    expect(s.hours.at(-1)).toBe(1);
    expect(s.heatmap[fri][s.hours.indexOf(18)]).toBe(50);
    expect(s.heatmap[fri][s.hours.indexOf(1)]).toBe(50);
    expect(s.peakHours[s.hours.indexOf(18)]).toEqual({ hour: "6PM", sessions: 3 });
    expect(s.peakHours[s.hours.indexOf(1)]).toEqual({ hour: "1AM", sessions: 3 });
    expect(s.hasHeatmap && s.hasPeakHours).toBe(true);
  });

  it("reports empty data as empty", () => {
    const s = shapeHourly([]);
    expect(s.hasHeatmap || s.hasPeakHours).toBe(false);
    expect(s.heatmap).toHaveLength(7);
    expect(s.heatmap[0]).toHaveLength(14);
  });
});
