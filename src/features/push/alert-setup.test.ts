import { describe, expect, it } from "vitest";

import { alertSetup, alertsNeedAttention } from "./alert-setup";

const base = {
  subscribed: false,
  pushSupported: true,
  permission: "default" as NotificationPermission,
  ios: false,
  standalone: false,
};

describe("alertSetup", () => {
  it("is on once OneSignal has the device", () => {
    expect(alertSetup({ ...base, subscribed: true, permission: "granted" })).toBe("on");
  });

  it("asks when one tap will do, including permission already granted", () => {
    expect(alertSetup(base)).toBe("ask");
    expect(alertSetup({ ...base, permission: "granted" })).toBe("ask");
  });

  it("explains a blocked browser", () => {
    expect(alertSetup({ ...base, permission: "denied" })).toBe("blocked");
  });

  it("sends iPhone tabs to the home screen, but not the home-screen app", () => {
    expect(alertSetup({ ...base, ios: true, pushSupported: false })).toBe("ios-home-screen");
    expect(alertSetup({ ...base, ios: true, standalone: true })).toBe("ask");
  });

  it("says so when the browser can't do push", () => {
    expect(alertSetup({ ...base, pushSupported: false })).toBe("unsupported");
  });
});

describe("alertsNeedAttention", () => {
  it("pulses only when there is something to do", () => {
    expect(alertsNeedAttention("on")).toBe(false);
    expect(alertsNeedAttention("unsupported")).toBe(false);
    expect(alertsNeedAttention("ask")).toBe(true);
    expect(alertsNeedAttention("blocked")).toBe(true);
    expect(alertsNeedAttention("ios-home-screen")).toBe(true);
  });
});
