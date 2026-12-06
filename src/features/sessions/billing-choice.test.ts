import { describe, expect, it } from "vitest";

import { type RateCard } from "@/features/settings/settings-tabs";

import {
  SERVICES_CHOICE,
  isPerSession,
  priceSuffix,
  sessionBillingMode,
  unitLabel,
} from "./billing-choice";

const card = (label: string, unit: string): RateCard =>
  ({ id: label, label, unit, pricePerUnit: 100 }) as RateCard;

describe("sessionBillingMode", () => {
  it("keeps a time station on time, whatever card is picked", () => {
    expect(sessionBillingMode("time", "Regular 60")).toBe("time");
    expect(sessionBillingMode("time", "ps5 night")).toBe("time");
  });
  it("runs a service station on services by default", () => {
    expect(sessionBillingMode("service", SERVICES_CHOICE)).toBe("service");
  });
  it("runs a service station on its rate card when one is picked", () => {
    expect(sessionBillingMode("service", "Chair hire")).toBe("time");
  });
});

describe("isPerSession", () => {
  const cards = [
    card("ps5 night", "fixed"),
    card("Regular 60", "per hour"),
    card("Sim", "per 30 min"),
  ];
  it("is true for a fixed card", () => {
    expect(isPerSession("ps5 night", cards)).toBe(true);
  });
  it("is false for timed cards, services and no card", () => {
    expect(isPerSession("Regular 60", cards)).toBe(false);
    expect(isPerSession("Sim", cards)).toBe(false);
    expect(isPerSession(SERVICES_CHOICE, cards)).toBe(false);
    expect(isPerSession(undefined, cards)).toBe(false);
  });
  it("treats legacy rig slots as per session", () => {
    expect(isPerSession("Rig 1 hr", [])).toBe(true);
  });
});

describe("labels", () => {
  it("names the fixed unit for staff", () => {
    expect(unitLabel("fixed")).toBe("per session (no timer)");
    expect(unitLabel("per hour")).toBe("per hour");
    expect(unitLabel("odd")).toBe("odd");
  });
  it("prices by block or per session", () => {
    expect(priceSuffix(60)).toBe("/hr");
    expect(priceSuffix(30)).toBe("/30 min");
    expect(priceSuffix(null)).toBe(" / session");
  });
});
