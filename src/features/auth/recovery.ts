/**
 * Password-reset ("recovery") sessions.
 *
 * Supabase's reset link signs the user in with a normal, full session before
 * they have chosen a new password. The app used to treat that like any other
 * login: open the site with the link's session and you were simply in, with
 * no new password ever set (reported 2026-09-27).
 *
 * Now the session a reset link created is marked "recovery" until the user
 * sets a new password or signs out. While it is marked, the app shows only
 * the set-new-password screen. The mark lives in localStorage (not
 * sessionStorage) because Supabase persists the session there too: closing
 * the tab and coming back must not turn a half-finished reset into a login.
 * It records that session's id (the `session_id` claim every Supabase access
 * token carries), so a later ordinary login -- a new session -- is never
 * mistaken for a recovery even if the mark was left behind.
 */

const KEY = "byob_password_recovery";

/** True for a URL Supabase redirected to from a reset link (implicit or PKCE flow). */
export function isRecoveryUrl(href: string): boolean {
  try {
    const url = new URL(href);
    const hash = new URLSearchParams(url.hash.replace(/^#/, ""));
    return hash.get("type") === "recovery" || url.searchParams.get("type") === "recovery";
  } catch {
    return false;
  }
}

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function store(): StorageLike | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** A string claim of a Supabase access token (e.g. "session_id", "aal"), or null. */
export function tokenClaim(accessToken: string | null | undefined, name: string): string | null {
  try {
    const part = accessToken?.split(".")[1];
    if (!part) return null;
    const b64 = part
      .replace(/-/g, "+")
      .replace(/_/g, "/")
      .padEnd(Math.ceil(part.length / 4) * 4, "=");
    const value = (JSON.parse(atob(b64)) as Record<string, unknown>)[name];
    return typeof value === "string" ? value : null;
  } catch {
    return null;
  }
}

/** The `session_id` claim of a Supabase access token, or null. */
export function sessionIdOf(accessToken: string | null | undefined): string | null {
  return tokenClaim(accessToken, "session_id");
}

/** The access token in a reset-link redirect URL's hash (implicit flow), if any. */
export function accessTokenInUrl(href: string): string | null {
  try {
    return new URLSearchParams(new URL(href).hash.replace(/^#/, "")).get("access_token");
  } catch {
    return null;
  }
}

/** Marks `sessionId` as a recovery session ("pending" when it isn't known yet). */
export function markRecovery(
  sessionId: string | null,
  storage: StorageLike | null = store(),
): void {
  try {
    storage?.setItem(KEY, sessionId ?? "pending");
  } catch {
    // Blocked storage: the reset page still works; only the guard can't persist.
  }
}

export function clearRecovery(storage: StorageLike | null = store()): void {
  try {
    storage?.removeItem(KEY);
  } catch {
    // ignore
  }
}

/**
 * True when the current session is the one a reset link created. A "pending"
 * mark (set before the session id was known) matches any session until the
 * auth listener pins it to the real id.
 */
export function inRecovery(
  currentSessionId: string | null,
  storage: StorageLike | null = store(),
): boolean {
  if (!currentSessionId) return false;
  try {
    const marked = storage?.getItem(KEY);
    return marked === "pending" || (marked != null && marked === currentSessionId);
  } catch {
    return false;
  }
}
