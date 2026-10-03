/** Thin, failure-proof wrapper around the OneSignal web SDK that __root.tsx
 *  already loads. Every call is queued on OneSignalDeferred and swallowed on
 *  error: push is a nice-to-have and must never break the app. */
type OS = {
  login: (id: string) => Promise<void>;
  logout: () => Promise<void>;
  User: {
    addTags: (t: Record<string, string>) => void;
    PushSubscription: { optedIn?: boolean; optIn: () => Promise<void> };
  };
  Notifications: {
    permission: boolean;
    requestPermission: () => Promise<void>;
    isPushSupported: () => boolean;
  };
};

function withOneSignal(fn: (os: OS) => Promise<void> | void) {
  if (typeof window === "undefined") return;
  const w = window as unknown as { OneSignalDeferred?: Array<(os: OS) => unknown> };
  (w.OneSignalDeferred = w.OneSignalDeferred || []).push(async (os) => {
    try {
      await fn(os);
    } catch {
      /* never break the app over push */
    }
  });
}

/** Ties this device to the signed-in user and tenant so the server can target
 *  "all devices of tenant X". Safe to call repeatedly. */
export function identifyPushUser(userId: string, tenantId: string | null, role: string | null) {
  withOneSignal(async (os) => {
    await os.login(userId);
    const tags: Record<string, string> = {};
    if (tenantId) tags.tenant_id = tenantId;
    if (role) tags.role = role;
    os.User.addTags(tags);
    // Chrome may already allow notifications for the site (granted earlier,
    // or on another login) while OneSignal never subscribed this device: no
    // push token, so booking alerts reached nobody (2026-10-03). With
    // permission already given, optIn() subscribes without any prompt.
    if (pushPermissionGranted() && !os.User.PushSubscription.optedIn) {
      await os.User.PushSubscription.optIn();
    }
  });
}

export function forgetPushUser() {
  withOneSignal((os) => os.logout());
}

/**
 * Must be called from a click (browsers require a user gesture). Subscribes
 * this device with OneSignal -- asking the browser first if needed -- and
 * resolves true only once OneSignal has it. Browser permission alone isn't
 * enough: requestPermission() did nothing when permission was already given,
 * so the device stayed unsubscribed while the button said alerts were on.
 */
export function askForPushPermission(): Promise<boolean> {
  return new Promise((resolve) => {
    // The SDK may be blocked (ad blockers) and never run the queue.
    const giveUp = setTimeout(() => resolve(false), 15_000);
    withOneSignal(async (os) => {
      try {
        if (!os.Notifications.isPushSupported()) return resolve(false);
        await os.User.PushSubscription.optIn();
        resolve(!!os.User.PushSubscription.optedIn);
      } finally {
        clearTimeout(giveUp);
        resolve(false);
      }
    });
  });
}

/** Whether OneSignal has this device subscribed (false until the SDK answers). */
export function pushSubscribed(): Promise<boolean> {
  return new Promise((resolve) => {
    const giveUp = setTimeout(() => resolve(false), 10_000);
    withOneSignal((os) => {
      clearTimeout(giveUp);
      resolve(!!os.User.PushSubscription.optedIn);
    });
  });
}

export function pushPermissionGranted(): boolean {
  return typeof Notification !== "undefined" && Notification.permission === "granted";
}
