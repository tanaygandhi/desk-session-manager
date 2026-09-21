/** Thin, failure-proof wrapper around the OneSignal web SDK that __root.tsx
 *  already loads. Every call is queued on OneSignalDeferred and swallowed on
 *  error: push is a nice-to-have and must never break the app. */
type OS = {
  login: (id: string) => Promise<void>;
  logout: () => Promise<void>;
  User: { addTags: (t: Record<string, string>) => void };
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
  });
}

export function forgetPushUser() {
  withOneSignal((os) => os.logout());
}

/** Must be called from a click (browsers require a user gesture). */
export function askForPushPermission(): Promise<boolean> {
  return new Promise((resolve) => {
    withOneSignal(async (os) => {
      if (!os.Notifications.isPushSupported()) return resolve(false);
      await os.Notifications.requestPermission();
      resolve(os.Notifications.permission);
    });
  });
}

export function pushPermissionGranted(): boolean {
  return typeof Notification !== "undefined" && Notification.permission === "granted";
}
