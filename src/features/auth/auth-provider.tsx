import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Session, User } from "@supabase/supabase-js";

import { supabase } from "@/lib/supabase";
import { fetchTenant } from "@/features/settings/api";
import { identify, group, track } from "@/lib/posthog";
import {
  clearRecovery,
  inRecovery,
  markRecovery,
  sessionIdOf,
  tokenClaim,
} from "@/features/auth/recovery";
import { loadActiveBranch, useActiveBranchId } from "@/features/branches/active-branch";

export interface AuthProfile {
  id: string;
  tenant_id: string | null;
  role: string | null;
  display_name: string | null;
  created_at?: string | null;
}

export interface AuthContextValue {
  user: User | null;
  session: Session | null;
  loading: boolean;
  /** tenant_id is the branch this tab is in (see homeTenantId for the account's own venue). */
  profile: AuthProfile | null;
  /** The venue the account was created with (its home branch). */
  homeTenantId: string | null;
  /** Authenticated but no profile row yet — needs onboarding. */
  isNewUser: boolean;
  profileLoading: boolean;
  refreshProfile: () => Promise<AuthProfile | null>;
  signOut: () => Promise<void>;
  /**
   * Signed in by a password-reset link and no new password set yet. The app
   * must show only the set-new-password screen (src/features/auth/recovery.ts).
   */
  recovering: boolean;
  /** Call once the new password is saved. */
  endRecovery: () => void;
}

const AuthCtx = createContext<AuthContextValue>({
  user: null,
  session: null,
  loading: true,
  profile: null,
  homeTenantId: null,
  isNewUser: false,
  profileLoading: false,
  refreshProfile: async () => null,
  signOut: async () => {},
  recovering: false,
  endRecovery: () => {},
});

/**
 * Restores this tab's branch for the signed-in owner before the new session
 * renders. PIN staff (a tenant_id claim in the token) are always in their own
 * branch, so they never get one.
 */
function syncBranch(session: Session | null) {
  const pinStaff = Boolean(tokenClaim(session?.access_token, "tenant_id"));
  loadActiveBranch(session && !pinStaff ? session.user.id : null);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<AuthProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  // The user id + 2FA level the profile was last looked up at. With 2FA on, a
  // session that hasn't passed the code can't see its own profile (the
  // database hides the venue), so "no profile" only means "new user" when it
  // was looked up at the session's current level.
  const [profileCheckedKey, setProfileCheckedKey] = useState<string | null>(null);
  // Bumped when the recovery mark changes, so `recovering` is re-read.
  const [, setRecoveryTick] = useState(0);

  const userId = session?.user?.id ?? null;
  const aal = tokenClaim(session?.access_token, "aal") ?? "aal1";
  const profileKey = userId ? `${userId}:${aal}` : null;
  // Tracks the last user id we already fired user_logged_in for, so a
  // tab-focus-triggered SIGNED_IN re-emit for the same already-signed-in user
  // (a known supabase-js behavior — SIGNED_IN isn't reserved for genuine new
  // logins) doesn't get counted as another login.
  const lastTrackedLoginUserId = useRef<string | null>(null);

  const loadProfile = useCallback(
    async (uid: string | null, key: string | null): Promise<AuthProfile | null> => {
      if (!uid) {
        setProfile(null);
        setProfileCheckedKey(null);
        return null;
      }
      setProfileLoading(true);
      try {
        const { data, error } = await supabase
          .from("profiles")
          .select("id, tenant_id, role, display_name, created_at")
          .eq("id", uid)
          .maybeSingle();
        if (error) throw error;
        const profile = (data as AuthProfile | null) ?? null;
        setProfile(profile);
        setProfileCheckedKey(key);
        return profile;
      } catch (err) {
        console.warn("[Auth] Profile lookup failed:", (err as Error)?.message);
        setProfile(null);
        // Unreachable backend must not force onboarding — leave detection unresolved.
        setProfileCheckedKey(null);
        return null;
      } finally {
        setProfileLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    let active = true;

    // Listener first so we never miss an event during the initial getSession().
    let unsubscribe = () => {};
    try {
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((_event, next) => {
        if (!active) return;
        const nextSessionId = sessionIdOf(next?.access_token);
        if (_event === "PASSWORD_RECOVERY") {
          markRecovery(nextSessionId);
        } else if (_event === "SIGNED_OUT") {
          clearRecovery();
        } else if (nextSessionId && inRecovery(nextSessionId)) {
          // Pin a "pending" mark (set from the URL before the session existed)
          // to the reset link's real session id.
          markRecovery(nextSessionId);
        }
        setRecoveryTick((t) => t + 1);
        syncBranch(next);
        setSession(next);
        setLoading(false);
        // Google is a redirect flow — this listener firing SIGNED_IN is the only
        // place a successful Google sign-in is actually observable. But SIGNED_IN
        // also re-fires on tab focus/visibility regain for a user who was already
        // signed in (a known supabase-js behavior, not a new login) — only track
        // when the signed-in user id actually changed from what we last saw.
        // Email/PIN track "user_logged_in" at their own call sites instead, since
        // those succeed synchronously without a redirect round-trip.
        const nextUserId = next?.user?.id ?? null;
        if (
          _event === "SIGNED_IN" &&
          next?.user?.app_metadata?.provider === "google" &&
          nextUserId !== lastTrackedLoginUserId.current
        ) {
          track("user_logged_in", { method: "google" });
        }
        lastTrackedLoginUserId.current = nextUserId;
      });
      unsubscribe = () => subscription.unsubscribe();
    } catch (err) {
      console.warn("[Auth] Listener setup failed:", (err as Error)?.message);
    }

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        syncBranch(data.session ?? null);
        setSession(data.session ?? null);
        setLoading(false);
      })
      .catch((err) => {
        console.warn("[Auth] Session lookup failed:", (err as Error)?.message);
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // Reloaded when the user or the 2FA level changes (passing the code reveals the profile).
  useEffect(() => {
    void loadProfile(userId, profileKey);
  }, [userId, profileKey, loadProfile]);

  // Single, authoritative place PostHog identity is set — covers Google, email, and
  // PIN sign-in alike (all three produce a real Supabase session), keyed on the
  // actual Supabase user id rather than email/PIN so identity is stable across
  // sign-in methods and never collides between tenants that happen to share a PIN.
  useEffect(() => {
    const uid = session?.user?.id;
    const tenantId = profile?.tenant_id;
    if (!uid || !tenantId) return;
    let active = true;
    fetchTenant()
      .then((tenant) => {
        if (!active) return;
        identify(uid, {
          email: session?.user?.email ?? undefined,
          tenant_id: tenantId,
          role: profile?.role ?? undefined,
          business_name: tenant?.name ?? undefined,
          business_type: tenant?.business_type ?? undefined,
        });
        group("tenant", tenantId, {
          name: tenant?.name ?? undefined,
          business_type: tenant?.business_type ?? undefined,
          city: tenant?.city ?? undefined,
          subscription_tier: tenant?.subscription_tier ?? undefined,
        });
      })
      .catch((err) => {
        console.warn("[Auth] PostHog tenant identify failed:", (err as Error)?.message);
      });
    return () => {
      active = false;
    };
  }, [session?.user?.id, session?.user?.email, profile?.tenant_id, profile?.role]);

  const branchId = useActiveBranchId();

  const value: AuthContextValue = {
    user: session?.user ?? null,
    session,
    loading,
    profile: profile && branchId ? { ...profile, tenant_id: branchId } : profile,
    homeTenantId: profile?.tenant_id ?? null,
    profileLoading,
    isNewUser: Boolean(userId) && profileCheckedKey === profileKey && !profile,
    refreshProfile: async () => {
      return loadProfile(userId, profileKey);
    },
    recovering: inRecovery(sessionIdOf(session?.access_token)),
    endRecovery: () => {
      clearRecovery();
      setRecoveryTick((t) => t + 1);
    },
    signOut: async () => {
      clearRecovery();
      try {
        await supabase.auth.signOut();
      } catch (err) {
        console.warn("[Auth] Sign out failed:", (err as Error)?.message);
      }
      syncBranch(null);
      setSession(null);
      setProfile(null);
      setProfileCheckedKey(null);
    },
  };

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth() {
  return useContext(AuthCtx);
}

/** Display helpers for the top nav. */
export function displayNameOf(user: User | null) {
  const meta = (user?.user_metadata ?? {}) as Record<string, string | undefined>;
  return meta["full_name"] || meta["name"] || user?.email || "";
}

export function avatarUrlOf(user: User | null) {
  const meta = (user?.user_metadata ?? {}) as Record<string, string | undefined>;
  return meta["avatar_url"] || meta["picture"] || "";
}

export function initialsOf(user: User | null) {
  const label = displayNameOf(user);
  if (!label) return "?"; // was "WG" (WAGMI Gaming) for every venue
  const parts = label
    .replace(/@.*/, "")
    .split(/[\s._-]+/)
    .filter(Boolean);
  const letters = parts
    .slice(0, 2)
    .map((p) => p[0] ?? "")
    .join("");
  return (letters || label.slice(0, 2)).toUpperCase();
}
