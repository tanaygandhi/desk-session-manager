import { describe, expect, it } from "vitest";
import {
  blocksForPlayers,
  chargeFor,
  cheapestCover,
  isUpdatedPricing,
  nextIncrease,
  priceSummary,
  type CardPricing,
} from "./engine";
import { WAGMI_CARDS } from "./wagmi-rate-card";

const card = (label: string): CardPricing => {
  const c = WAGMI_CARDS.find((x) => x.label === label);
  if (!c) throw new Error(`no card ${label}`);
  return c.pricing;
};

/** Bill for `minutes` played on a WAGMI card, with WAGMI's 5-minute grace. */
const bill = (label: string, minutes: number, players = 1, happyHour = false) =>
  chargeFor({ pricing: card(label), minutes, players, happyHour, graceMinutes: 5 }).amount;

describe("WAGMI regular prices (approved 2026-12-06)", () => {
  it("PC: ₹50 for 30 min, ₹80 for an hour", () => {
    expect(bill("PC", 25)).toBe(50);
    expect(bill("PC", 60)).toBe(80);
  });

  it("PS5 by player count, 30 min and 1 hr", () => {
    expect([1, 2, 3, 4].map((p) => bill("PS5", 30, p))).toEqual([80, 150, 200, 220]);
    expect([1, 2, 3, 4].map((p) => bill("PS5", 60, p))).toEqual([150, 250, 300, 350]);
  });

  it("longer sessions add the blocks: 1½ hr of 1-player PS5 = ₹150 + ₹80", () => {
    expect(bill("PS5", 90)).toBe(230);
    expect(bill("PS5", 120)).toBe(300);
    expect(bill("PS5", 150, 2)).toBe(250 + 250 + 150);
  });

  it("40 minutes is one hour, not two half hours (₹150 < ₹160)", () => {
    expect(bill("PS5", 40)).toBe(150);
  });

  it("VR 15 / 30 / 45 min, and 60 min = 45 + 15", () => {
    expect(bill("VR", 15)).toBe(150);
    expect(bill("VR", 30)).toBe(250);
    expect(bill("VR", 45)).toBe(350);
    expect(bill("VR", 60)).toBe(500);
  });

  it("Sim racing 15 / 30 / 45 min; 60 min is the cheaper 30 + 30", () => {
    expect([15, 30, 45].map((m) => bill("Sim racing", m))).toEqual([100, 150, 250]);
    expect(bill("Sim racing", 60)).toBe(300);
  });

  it("Sim + VR 15 / 30 min", () => {
    expect(bill("Sim + VR", 15)).toBe(200);
    expect(bill("Sim + VR", 30)).toBe(350);
  });

  it("projector: ₹300/hr for up to 2 players, +₹100 per extra player", () => {
    expect(bill("PS5 on projector", 60, 1)).toBe(300);
    expect(bill("PS5 on projector", 60, 2)).toBe(300);
    expect(bill("PS5 on projector", 60, 3)).toBe(400);
    expect(bill("PS5 on projector", 60, 5)).toBe(600);
    // At least an hour, then 30-min extensions.
    expect(bill("PS5 on projector", 20, 2)).toBe(300);
    expect(bill("PS5 on projector", 30, 2)).toBe(300);
    expect(bill("PS5 on projector", 90, 2)).toBe(450);
    expect(bill("PS5 on projector", 20, 4, true)).toBe(300);
  });

  it("GTA Special: at least an hour, then 30-min extensions at ₹150", () => {
    expect(bill("GTA Special", 20)).toBe(250);
    expect(bill("GTA Special", 60)).toBe(250);
    expect(bill("GTA Special", 90)).toBe(400);
    expect(bill("GTA Special", 120)).toBe(500);
  });

  it("PS5 Night is ₹1000 flat, whatever the time or players", () => {
    expect(bill("PS5 Night (12-6 AM)", 10)).toBe(1000);
    expect(bill("PS5 Night (12-6 AM)", 360, 4)).toBe(1000);
  });
});

describe("WAGMI happy hours", () => {
  it("PC and PS5 hourly, 30 min at half", () => {
    expect(bill("PC", 60, 1, true)).toBe(50);
    expect(bill("PC", 30, 1, true)).toBe(25);
    expect([1, 2, 3, 4].map((p) => bill("PS5", 60, p, true))).toEqual([100, 150, 200, 250]);
    expect(bill("PS5", 30, 1, true)).toBe(50);
  });

  it("VR ₹100, Sim racing ₹100, Sim + VR ₹150 per 30 min", () => {
    expect(bill("VR", 30, 1, true)).toBe(100);
    expect(bill("Sim racing", 30, 1, true)).toBe(100);
    expect(bill("Sim + VR", 30, 1, true)).toBe(150);
  });

  it("projector ₹200/hr for 2, +₹50 per extra player", () => {
    expect(bill("PS5 on projector", 60, 2, true)).toBe(200);
    expect(bill("PS5 on projector", 60, 4, true)).toBe(300);
  });

  it("cards without a happy-hours price keep their regular price", () => {
    expect(bill("GTA Special", 60, 1, true)).toBe(250);
    expect(bill("PS5 Night (12-6 AM)", 60, 1, true)).toBe(1000);
    const c = chargeFor({
      pricing: card("GTA Special"),
      minutes: 60,
      players: 1,
      happyHour: true,
      graceMinutes: 5,
    });
    expect(c.happyHour).toBe(false);
  });
});

describe("grace", () => {
  it("5 minutes past the hour is free, the 6th charges the next block", () => {
    expect(bill("PS5", 65)).toBe(150);
    expect(bill("PS5", 66)).toBe(230);
  });

  it("the first block is always charged, even for a minute", () => {
    expect(bill("PS5", 1)).toBe(80);
    expect(bill("PS5", 0)).toBe(80);
  });

  it("is capped at 30 minutes (a huge grace can't make 90 min cost one 30-min block)", () => {
    const c = chargeFor({
      pricing: card("PS5"),
      minutes: 90,
      players: 1,
      happyHour: false,
      graceMinutes: 999,
    });
    expect(c.amount).toBe(150);
  });
});

describe("nextIncrease", () => {
  it("1-player PS5 at 20 min (₹80 covers 30): next at 30 + 5 min, +₹70 to the ₹150 hour", () => {
    const n = nextIncrease({
      pricing: card("PS5"),
      minutes: 20,
      players: 1,
      happyHour: false,
      graceMinutes: 5,
    });
    expect(n).toEqual({ atMinutes: 35, amount: 70, graceMinutes: 5 });
  });

  it("at 70 min (₹230, covers 90): next at 95 min, +₹70 to reach ₹300", () => {
    const n = nextIncrease({
      pricing: card("PS5"),
      minutes: 70,
      players: 1,
      happyHour: false,
      graceMinutes: 5,
    });
    expect(n).toEqual({ atMinutes: 95, amount: 70, graceMinutes: 5 });
  });

  it("is null for a flat price", () => {
    expect(
      nextIncrease({
        pricing: card("PS5 Night (12-6 AM)"),
        minutes: 5,
        players: 1,
        happyHour: false,
        graceMinutes: 5,
      }),
    ).toBeNull();
  });
});

describe("tables", () => {
  it("picks the exact player count, else the next one up, else the highest", () => {
    const t = { "2": { "60": 300 }, "4": { "60": 500 } };
    expect(blocksForPlayers(t, 1)).toEqual({ "60": 300 });
    expect(blocksForPlayers(t, 3)).toEqual({ "60": 500 });
    expect(blocksForPlayers(t, 9)).toEqual({ "60": 500 });
  });

  it("cheapestCover lists the blocks charged", () => {
    expect(cheapestCover({ "30": 80, "60": 150 }, 90)).toEqual({
      amount: 230,
      coveredMinutes: 90,
      blocks: [60, 30],
    });
  });

  it("an empty table charges nothing rather than crashing", () => {
    expect(cheapestCover({}, 30)).toEqual({ amount: 0, coveredMinutes: 0, blocks: [] });
  });

  it("recognises Updated Pricing System cards", () => {
    for (const c of WAGMI_CARDS) expect(isUpdatedPricing(c.pricing)).toBe(true);
    expect(isUpdatedPricing(null)).toBe(false);
    expect(isUpdatedPricing({ v: 1 })).toBe(false);
    expect(isUpdatedPricing({ v: 1, regular: { "1": { "60": 0 } } })).toBe(false);
  });

  it("priceSummary reads like the price board", () => {
    expect(priceSummary(card("PS5"), false)).toBe("₹150/hr · ₹80/30 min");
    expect(priceSummary(card("PS5"), true, 2)).toBe("₹150/hr · ₹75/30 min");
    expect(priceSummary(card("PS5 Night (12-6 AM)"), false)).toBe("₹1000 / session");
    expect(priceSummary(card("PS5 on projector"), false, 2)).toBe(
      "₹300/hr · ₹150/30 min · min 1 hr",
    );
    expect(priceSummary(card("GTA Special"), false)).toBe("₹250/hr · ₹150/30 min · min 1 hr");
  });
});
