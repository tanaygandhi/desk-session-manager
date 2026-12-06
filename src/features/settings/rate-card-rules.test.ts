import { describe, expect, it } from "vitest";

import { type RateCard } from "@/features/settings/settings-tabs";
import { cardAppliesTo, rateCardError } from "./rate-card-rules";

const card: RateCard = {
  id: "rc",
  label: "Regular 60",
  description: "",
  pricePerUnit: 100,
  unit: "per hour",
  applicableTo: ["PS5"],
};

describe("rateCardError", () => {
  it("accepts a normal card", () => {
    expect(rateCardError(card)).toBe(null);
  });

  it("names the field as the editor does", () => {
    expect(rateCardError({ ...card, label: "  " })).toBe("Service name is required");
  });

  it("rejects prices that can't be charged (0.001 used to slip through)", () => {
    expect(rateCardError({ ...card, pricePerUnit: 0.001 })).toMatch(/2 decimal places/);
    expect(rateCardError({ ...card, pricePerUnit: 99.99 })).toBe(null);
    expect(rateCardError({ ...card, pricePerUnit: 0 })).toMatch(/greater than 0/);
  });

  it("checks the extra guest price only when guests are on", () => {
    expect(rateCardError({ ...card, multiplayerEnabled: true, extraPlayerPrice: 0 })).toMatch(
      /Extra guest price/,
    );
    expect(rateCardError({ ...card, multiplayerEnabled: false, extraPlayerPrice: 0 })).toBe(null);
  });

  describe("Happy Hour hours", () => {
    const hh = (start: number | undefined, end: number | undefined) =>
      rateCardError({ ...card, isHappyHour: true, happyHourStart: start, happyHourEnd: end });

    it("rejects the QA case, 20:00 to 99:00", () => {
      expect(hh(20, 99)).toMatch(/end must be a whole hour from 1 to 24/);
    });

    it("rejects out-of-range, fractional and missing hours", () => {
      expect(hh(24, 24)).toMatch(/start must be/);
      expect(hh(-1, 5)).toMatch(/start must be/);
      expect(hh(10.5, 13)).toMatch(/start must be/);
      expect(hh(10, undefined)).toMatch(/end must be/);
    });

    it("needs the end after the start", () => {
      expect(hh(13, 13)).toMatch(/end after it starts/);
      expect(hh(22, 2)).toMatch(/end after it starts/);
    });

    it("allows a window that runs to midnight", () => {
      expect(hh(20, 24)).toBe(null);
      expect(hh(0, 1)).toBe(null);
    });

    it("ignores the hours when Happy Hour is off", () => {
      expect(rateCardError({ ...card, isHappyHour: false, happyHourEnd: 99 })).toBe(null);
    });
  });
});

describe("cardAppliesTo", () => {
  it("treats a card with no types as every type", () => {
    expect(cardAppliesTo({ applicableTo: [] }, { type: "PS5" })).toBe(true);
  });

  it("matches the station's own type name, ignoring case and spaces", () => {
    const pc = { type: "PC", deviceTypeName: "PC" };
    expect(cardAppliesTo({ applicableTo: ["PS5"] }, pc)).toBe(false);
    expect(cardAppliesTo({ applicableTo: [" pc "] }, pc)).toBe(true);
  });

  it("uses the venue's type, not the broad bucket (a Chair is not a PC)", () => {
    const chair = { type: "PC", deviceTypeName: "Chair" };
    expect(cardAppliesTo({ applicableTo: ["Chair"] }, chair)).toBe(true);
    expect(cardAppliesTo({ applicableTo: ["PC"] }, chair)).toBe(false);
  });

  it("falls back to the broad type when the station has no type name", () => {
    expect(cardAppliesTo({ applicableTo: ["PS5"] }, { type: "PS5" })).toBe(true);
  });
});
