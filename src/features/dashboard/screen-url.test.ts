import { describe, expect, it } from "vitest";

import { readScreen, sameScreen, screenSearch, validateScreenSearch } from "./screen-url";

describe("readScreen", () => {
  it("opens Stations for a plain address or anything unknown", () => {
    for (const s of [{}, { view: "nope" }, { view: "sessions" }, { view: "" }])
      expect(readScreen(s)).toEqual({
        nav: "stations",
        stationsTab: "live",
        settingsTab: "modules",
      });
  });

  it("opens the named screen", () => {
    expect(readScreen({ view: "analytics" }).nav).toBe("analytics");
    expect(readScreen({ view: "invoices" }).nav).toBe("invoices");
    expect(readScreen({ view: "history" })).toMatchObject({
      nav: "stations",
      stationsTab: "history",
    });
  });

  it("opens a Settings tab, ignoring tabs it doesn't know", () => {
    expect(readScreen({ view: "settings", tab: "rates" })).toMatchObject({
      nav: "settings",
      settingsTab: "rates",
    });
    expect(readScreen({ view: "settings", tab: "bogus" }).settingsTab).toBe("modules");
    expect(readScreen({ view: "analytics", tab: "rates" }).settingsTab).toBe("modules");
  });
});

describe("screenSearch", () => {
  it("leaves the defaults out", () => {
    expect(screenSearch("stations")).toEqual({});
    expect(screenSearch("settings", { settingsTab: "modules" })).toEqual({ view: "settings" });
  });

  it("round-trips every screen", () => {
    const cases = [
      screenSearch("analytics"),
      screenSearch("stations", { stationsTab: "history" }),
      screenSearch("settings", { settingsTab: "security" }),
      screenSearch("rewards"),
    ];
    for (const s of cases)
      expect(sameScreen(screenSearch(readScreen(s).nav, readScreen(s)), s)).toBe(true);
  });
});

describe("validateScreenSearch", () => {
  it("keeps only view and tab strings", () => {
    expect(validateScreenSearch({ view: "staff", tab: 3, code: "abc" })).toEqual({ view: "staff" });
  });

  it("keeps a TV pairing code only when it is code-shaped", () => {
    expect(validateScreenSearch({ view: "settings", tab: "stations", tv: "K7P4QX" })).toEqual({
      view: "settings",
      tab: "stations",
      tv: "K7P4QX",
    });
    expect(validateScreenSearch({ tv: "<script>" })).toEqual({});
    expect(validateScreenSearch({ tv: 123456 })).toEqual({});
  });
});
