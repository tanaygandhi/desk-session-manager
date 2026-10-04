import { describe, expect, it } from "vitest";

import { formatUtilization, utilizationPercent } from "./utilization";

describe("utilizationPercent", () => {
  it("weighs days by their station time, not one vote per day", () => {
    const rows = [
      {
        total_occupied_minutes: 1505.86,
        total_available_minutes: 11700,
        avg_occupancy_rate: 0.1287,
      },
      { total_occupied_minutes: 0, total_available_minutes: 11700, avg_occupancy_rate: 0 },
    ];
    expect(utilizationPercent(rows)).toBeCloseTo(6.435, 2);
  });

  it("falls back to the stored fraction when minutes are missing", () => {
    expect(
      utilizationPercent([{ avg_occupancy_rate: 0.25 }, { avg_occupancy_rate: 0.15 }]),
    ).toBeCloseTo(20);
    expect(utilizationPercent([])).toBe(0);
  });
});

describe("formatUtilization", () => {
  it("keeps a decimal for small numbers, so a quiet venue isn't shown as 0%", () => {
    expect(formatUtilization(0.14)).toBe("0.1%");
    expect(formatUtilization(0.04)).toBe("0.1%");
    expect(formatUtilization(3.62)).toBe("3.6%");
    expect(formatUtilization(12.87)).toBe("13%");
    expect(formatUtilization(0)).toBe("0%");
  });
});
