import { describe, expect, it } from "vitest";

import {
  canAddStation,
  isPlanError,
  nextPlan,
  planAllows,
  planFor,
  planFromReply,
  upgradeAdds,
} from "./plans";

const PLANS = [
  {
    code: "free",
    name: "Free",
    rank: 1,
    features: ["stations", "sessions", "pricing", "services"],
    max_stations: 6,
    max_branches: 1,
  },
  {
    code: "delta",
    name: "Delta",
    rank: 2,
    features: ["stations", "sessions", "pricing", "services", "fnb", "shifts", "analytics"],
    max_stations: 10,
    max_branches: 1,
  },
  {
    code: "sigma",
    name: "Sigma",
    rank: 3,
    features: [
      "stations",
      "sessions",
      "pricing",
      "services",
      "fnb",
      "shifts",
      "analytics",
      "online_booking",
      "branches",
    ],
    max_stations: null,
    max_branches: null,
    extra_branch_price: 49,
  },
];

const reply = (code: string, stations = 2) => ({
  ...PLANS.find((p) => p.code === code),
  stations_used: stations,
  branches_used: 1,
  plans: PLANS,
});

describe("planFromReply", () => {
  it("reads my_plan(), plans sorted cheapest first", () => {
    const p = planFromReply(reply("delta"))!;
    expect(p.name).toBe("Delta");
    expect(p.maxStations).toBe(10);
    expect(p.plans.map((x) => x.code)).toEqual(["free", "delta", "sigma"]);
    expect(p.plans[2].extraBranchPrice).toBe(49);
  });

  it("is null without a venue", () => {
    expect(planFromReply(null)).toBeNull();
    expect(planFromReply([])).toBeNull();
  });
});

describe("planAllows", () => {
  it("follows the plan's features", () => {
    const free = planFromReply(reply("free"));
    expect(planAllows(free, "pricing")).toBe(true);
    expect(planAllows(free, "fnb")).toBe(false);
  });

  it("allows everything while the plan is unknown", () => {
    expect(planAllows(null, "online_booking")).toBe(true);
  });
});

describe("upgrades", () => {
  it("names the cheapest plan with a feature, and the next one up", () => {
    const free = planFromReply(reply("free"))!;
    expect(planFor(free, "fnb")?.name).toBe("Delta");
    expect(planFor(free, "online_booking")?.name).toBe("Sigma");
    expect(nextPlan(free)?.name).toBe("Delta");
    expect(nextPlan(planFromReply(reply("sigma"))!)).toBeNull();
  });

  it("lists what moving up adds", () => {
    const p = planFromReply(reply("free"))!;
    expect(upgradeAdds(p, p.plans[1])).toEqual([
      "Up to 10 stations",
      "Food and drink",
      "Shifts with cash count",
      "Analytics",
    ]);
    expect(upgradeAdds(p.plans[1], p.plans[2])[0]).toBe("Unlimited stations");
  });
});

describe("canAddStation", () => {
  it("stops at the plan's limit", () => {
    expect(canAddStation(planFromReply(reply("free", 5)))).toBe(true);
    expect(canAddStation(planFromReply(reply("free", 6)))).toBe(false);
    expect(canAddStation(planFromReply(reply("sigma", 40)))).toBe(true);
    expect(canAddStation(null)).toBe(true);
  });
});

describe("isPlanError", () => {
  it("spots the server's plan refusals", () => {
    expect(isPlanError({ hint: "plan_required:fnb", message: "x" })).toBe(true);
    expect(isPlanError(new Error("Shifts need the Delta plan. This venue is on Free."))).toBe(true);
    expect(isPlanError(new Error("Session not found"))).toBe(false);
  });
});
