import { describe, expect, it } from "vitest";

import {
  canAddMore,
  gstinError,
  priceError,
  starterCounts,
  stationNames,
  taxRateError,
  totalStations,
} from "./venue-setup-model";

const gaming = [
  { name: "PS5-1", type: "PS5" },
  { name: "PS5-2", type: "PS5" },
  { name: "PC-1", type: "PC" },
  { name: "PC-2", type: "PC" },
  { name: "PC-3", type: "PC" },
  { name: "RIG-1", type: "Racing Rig" },
];
const salon = [
  { name: "Chair 1", type: "Chair" },
  { name: "Chair 2", type: "Chair" },
];

describe("starterCounts", () => {
  it("starts from the business type's usual set", () => {
    expect(starterCounts(gaming, ["PS5", "PC", "Racing Rig"])).toEqual({
      PS5: 2,
      PC: 3,
      "Racing Rig": 1,
    });
  });
  it("gives types without a usual count zero", () => {
    expect(starterCounts(salon, ["Chair", "Wash Basin"])).toEqual({ Chair: 2, "Wash Basin": 0 });
  });
});

describe("stationNames", () => {
  it("follows the type's pattern", () => {
    expect(stationNames("PS5", 3, gaming)).toEqual(["PS5-1", "PS5-2", "PS5-3"]);
    expect(stationNames("Racing Rig", 2, gaming)).toEqual(["RIG-1", "RIG-2"]);
    expect(stationNames("Chair", 2, salon)).toEqual(["Chair 1", "Chair 2"]);
  });
  it("names a type with no pattern after the type", () => {
    expect(stationNames("VR", 2, gaming)).toEqual(["VR 1", "VR 2"]);
  });
  it("skips names already taken", () => {
    expect(stationNames("PS5", 2, gaming, ["ps5-1"])).toEqual(["PS5-2", "PS5-3"]);
  });
  it("makes none for a zero count", () => {
    expect(stationNames("PC", 0, gaming)).toEqual([]);
  });
});

describe("plan limit", () => {
  it("stops at the plan's station limit", () => {
    expect(totalStations({ PS5: 2, PC: 3, "Racing Rig": 1 })).toBe(6);
    expect(canAddMore({ PS5: 2, PC: 3, "Racing Rig": 1 }, 6)).toBe(false);
    expect(canAddMore({ PS5: 2, PC: 3 }, 6)).toBe(true);
  });
  it("has no limit when the plan has none", () => {
    expect(canAddMore({ PS5: 40 }, null)).toBe(true);
  });
});

describe("field checks", () => {
  it("accepts prices above zero with up to 2 decimals", () => {
    expect(priceError("150")).toBeNull();
    expect(priceError("99.50")).toBeNull();
    expect(priceError("")).toBe("Enter a price");
    expect(priceError("0")).toBe("Must be more than 0");
    expect(priceError("1,500")).toBe("Numbers only, e.g. 150");
  });
  it("checks a GSTIN only when one is typed", () => {
    expect(gstinError("")).toBeNull();
    expect(gstinError("29abcde1234f1z5")).toBeNull();
    expect(gstinError("29ABCDE1234F1Z")).toBe("A GSTIN has 15 characters");
    expect(gstinError("29ABCDE1234F1X5")).toMatch(/doesn't look like a GSTIN/);
  });
  it("keeps the tax rate within GST slabs", () => {
    expect(taxRateError("18")).toBeNull();
    expect(taxRateError("0")).toBeNull();
    expect(taxRateError("40")).toBe("GST is at most 28%");
    expect(taxRateError("")).toBe("Enter a rate, e.g. 18");
  });
});
