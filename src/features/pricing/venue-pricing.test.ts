import { describe, expect, it } from "vitest";
import {
  happyHourState,
  happyHoursLabel,
  heldStations,
  type VenueHappyHours,
} from "./venue-pricing";
import { WAGMI_CARDS, WAGMI_VR_STATION_ID } from "./wagmi-rate-card";

const wagmi: VenueHappyHours = {
  pricingSystem: "updated",
  enabled: true,
  days: [1, 2, 3, 4, 5],
  start: "10:00:00",
  end: "15:00:00",
  offDate: null,
};

const ist = (s: string) => new Date(`${s}+05:30`);

describe("happyHourState", () => {
  it("on Mon-Fri 10 AM to 3 PM, India time", () => {
    expect(happyHourState(wagmi, ist("2026-12-08T10:00:00"))).toBe("on");
    expect(happyHourState(wagmi, ist("2026-12-08T14:59:00"))).toBe("on");
    expect(happyHourState(wagmi, ist("2026-12-08T15:00:00"))).toBe("later");
    expect(happyHourState(wagmi, ist("2026-12-08T09:59:00"))).toBe("later");
  });

  it("none at weekends", () => {
    expect(happyHourState(wagmi, ist("2026-12-12T11:00:00"))).toBe("none");
  });

  it("off for the day the staff marked a holiday, back the next day", () => {
    const h = { ...wagmi, offDate: "2026-12-08" };
    expect(happyHourState(h, ist("2026-12-08T11:00:00"))).toBe("off-today");
    expect(happyHourState(h, ist("2026-12-09T11:00:00"))).toBe("on");
  });

  it("none for venues still on legacy billing", () => {
    expect(happyHourState({ ...wagmi, pricingSystem: null }, ist("2026-12-08T11:00:00"))).toBe(
      "none",
    );
    expect(happyHourState(null)).toBe("none");
  });

  it("uses India time even near midnight UTC", () => {
    // 2026-12-07 23:30 UTC is Tue 8 Dec 05:00 in India: a happy-hours day, before the window.
    expect(happyHourState(wagmi, new Date("2026-12-07T23:30:00Z"))).toBe("later");
  });
});

describe("happyHoursLabel", () => {
  it("reads like the price board", () => {
    expect(happyHoursLabel(wagmi)).toBe("10 AM–3 PM");
    expect(happyHoursLabel({ ...wagmi, start: "11:30", end: "00:00" })).toBe("11:30 AM–12 AM");
  });
});

describe("heldStations", () => {
  const cards = WAGMI_CARDS.map((c, i) => ({ id: `rc-${i}`, label: c.label, pricing: c.pricing }));
  const simVr = cards.find((c) => c.label === "Sim + VR")!;
  const sim = cards.find((c) => c.label === "Sim racing")!;

  it("Sim + VR on the racing rig holds the VR station", () => {
    const held = heldStations(
      [{ id: "rig", name: "PS5- RACING", startedAt: 1, rateCardId: simVr.id }],
      cards,
    );
    expect(held.get(WAGMI_VR_STATION_ID)).toBe("Sim + VR on PS5- RACING");
  });

  it("plain sim racing holds nothing, and neither does a free station", () => {
    expect(
      heldStations(
        [
          { id: "rig", name: "PS5- RACING", startedAt: 1, rateCardId: sim.id },
          { id: "x", name: "PS5-1", rateCardId: simVr.id },
        ],
        cards,
      ).size,
    ).toBe(0);
  });
});
