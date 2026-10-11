/**
 * Booking alerts on this device: whether they're on, and if not, what the
 * person at the counter has to do (2026-10-04). The bell keeps a pulsing red
 * dot while alerts are off, and its panel shows these steps.
 */
export type AlertSetup =
  /** OneSignal has a push token for this device. */
  | "on"
  /** One tap on "Turn on booking alerts" is enough. */
  | "ask"
  /** The browser blocks notifications for the site: allow them in its settings first. */
  | "blocked"
  /** iPhone/iPad in a browser tab: web push only works from the home-screen app. */
  | "ios-home-screen"
  /** This browser can't receive web push at all. */
  | "unsupported";

export function alertSetup(d: {
  subscribed: boolean;
  pushSupported: boolean;
  permission: NotificationPermission | null;
  ios: boolean;
  standalone: boolean;
}): AlertSetup {
  if (d.subscribed) return "on";
  if (d.ios && !d.standalone) return "ios-home-screen";
  if (!d.pushSupported) return "unsupported";
  if (d.permission === "denied") return "blocked";
  return "ask";
}

/** Whether the bell should pulse for this state. */
export function alertsNeedAttention(s: AlertSetup): boolean {
  return s === "ask" || s === "blocked" || s === "ios-home-screen";
}

export const ALERT_STEPS: Record<Exclude<AlertSetup, "on">, { title: string; steps: string[] }> = {
  ask: {
    title: "Booking alerts are off on this device",
    steps: [
      "Tap “Turn on booking alerts” below.",
      "Choose Allow when the browser asks.",
      "You'll get an alert here for every new online booking, even when BYOB isn't the open tab.",
    ],
  },
  blocked: {
    title: "This browser is blocking notifications for BYOB",
    steps: [
      "Click the icon to the left of the web address (a padlock or sliders).",
      "Set Notifications to Allow.",
      "Reload this page, open the bell and tap “Turn on booking alerts”.",
    ],
  },
  "ios-home-screen": {
    title: "On iPhone or iPad, alerts need BYOB on your home screen",
    steps: [
      "In Safari, tap Share, then “Add to Home Screen”.",
      "Open BYOB from the new home-screen icon and sign in.",
      "Open the bell and tap “Turn on booking alerts”.",
    ],
  },
  unsupported: {
    title: "This browser can't show booking alerts",
    steps: ["Use Chrome, Edge or Firefox on a laptop, desktop or Android phone."],
  },
};

/** Reads the browser's side of it (safe on the server, where it says unsupported). */
export function browserAlertFacts(): Omit<Parameters<typeof alertSetup>[0], "subscribed"> {
  if (typeof window === "undefined") {
    return { pushSupported: false, permission: null, ios: false, standalone: false };
  }
  const nav = navigator as Navigator & { standalone?: boolean };
  const ios =
    /iPad|iPhone|iPod/.test(nav.userAgent) ||
    (nav.platform === "MacIntel" && nav.maxTouchPoints > 1);
  const standalone =
    nav.standalone === true || window.matchMedia?.("(display-mode: standalone)").matches === true;
  const pushSupported =
    "Notification" in window && "serviceWorker" in nav && "PushManager" in window;
  return {
    pushSupported,
    permission: "Notification" in window ? Notification.permission : null,
    ios,
    standalone,
  };
}
