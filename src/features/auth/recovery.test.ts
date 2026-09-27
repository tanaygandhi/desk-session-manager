import { describe, expect, it } from "vitest";

import {
  accessTokenInUrl,
  clearRecovery,
  inRecovery,
  isRecoveryUrl,
  markRecovery,
  sessionIdOf,
} from "./recovery";

/** A token-shaped string whose payload carries `session_id`. */
function token(sessionId: string) {
  const payload = btoa(JSON.stringify({ sub: "u1", session_id: sessionId }))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return `eyJhbGciOiJIUzI1NiJ9.${payload}.sig`;
}

function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

describe("isRecoveryUrl", () => {
  it("recognises Supabase's reset-link redirect (implicit flow, token in the hash)", () => {
    expect(
      isRecoveryUrl(
        "https://desk-session-manager.lovable.app/reset-password#access_token=x&refresh_token=y&type=recovery",
      ),
    ).toBe(true);
    // Landing on the home page instead must be caught too.
    expect(
      isRecoveryUrl("https://desk-session-manager.lovable.app/#access_token=x&type=recovery"),
    ).toBe(true);
  });

  it("recognises the PKCE form (?type=recovery)", () => {
    expect(isRecoveryUrl("https://x.test/reset-password?code=abc&type=recovery")).toBe(true);
  });

  it("ignores ordinary sign-ins and bad input", () => {
    expect(isRecoveryUrl("https://x.test/#access_token=x&type=signup")).toBe(false);
    expect(isRecoveryUrl("https://x.test/")).toBe(false);
    expect(isRecoveryUrl("not a url")).toBe(false);
  });
});

describe("sessionIdOf / accessTokenInUrl", () => {
  it("reads the session id from a Supabase access token", () => {
    expect(sessionIdOf(token("sess-1"))).toBe("sess-1");
    expect(sessionIdOf("garbage")).toBe(null);
    expect(sessionIdOf(undefined)).toBe(null);
  });

  it("reads the access token out of the redirect hash", () => {
    const t = token("sess-9");
    expect(accessTokenInUrl(`https://x.test/reset-password#access_token=${t}&type=recovery`)).toBe(
      t,
    );
    expect(accessTokenInUrl("https://x.test/")).toBe(null);
  });
});

describe("recovery mark", () => {
  it("applies to the reset link's session until cleared", () => {
    const s = memoryStorage();
    expect(inRecovery("sess-1", s)).toBe(false);
    markRecovery("sess-1", s);
    expect(inRecovery("sess-1", s)).toBe(true);
    clearRecovery(s);
    expect(inRecovery("sess-1", s)).toBe(false);
  });

  it("never applies to a later, ordinary login (a different session)", () => {
    const s = memoryStorage();
    markRecovery("sess-1", s); // reset abandoned, mark left behind
    expect(inRecovery("sess-2", s)).toBe(false);
    expect(inRecovery(null, s)).toBe(false);
  });

  it("a pending mark (session id not known yet) applies to the current session", () => {
    const s = memoryStorage();
    markRecovery(null, s);
    expect(inRecovery("anything", s)).toBe(true);
  });

  it("never throws when storage is blocked", () => {
    const blocked = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("SecurityError");
      },
      removeItem: () => {
        throw new Error("SecurityError");
      },
    };
    expect(() => markRecovery("s", blocked)).not.toThrow();
    expect(inRecovery("s", blocked)).toBe(false);
    expect(() => clearRecovery(blocked)).not.toThrow();
    expect(inRecovery("s", null)).toBe(false);
  });
});
