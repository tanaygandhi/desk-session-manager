import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type { Session, User } from "@supabase/supabase-js";

import { supabase } from "@/lib/supabase";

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
  profile: AuthProfile | null;
  /** Authenticated but no profile row yet — needs onboarding. */
  isNewUser: boolean;
  profileLoading: boolean;
  refreshProfile: () => Promise<AuthProfile | null>;
  signOut: () => Promise<void>;
}

const AuthCtx = createContext<AuthContextValue>({
  user: null,
  session: null,
  loading: true,
  profile: null,
  isNewUser: false,
  profileLoading: false,
  refreshProfile: async () => null,
  signOut: async () => {},
});


export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<AuthProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileChecked, setProfileChecked] = useState(false);

  const userId = session?.user?.id ?? null;

  const loadProfile = useCallback(async (uid: string | null): Promise<AuthProfile | null> => {
    if (!uid) {
      setProfile(null);
      setProfileChecked(false);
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
      setProfileChecked(true);
      return profile;
    } catch (err) {
      console.warn("[Auth] Profile lookup failed:", (err as Error)?.message);
      setProfile(null);
      // Unreachable backend must not force onboarding — leave detection unresolved.
      setProfileChecked(false);
      return null;
    } finally {
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    // Listener first so we never miss an event during the initial getSession().
    let unsubscribe = () => {};
    try {
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((_event, next) => {
        if (!active) return;
        setSession(next);
        setLoading(false);
      });
      unsubscribe = () => subscription.unsubscribe();
    } catch (err) {
      console.warn("[Auth] Listener setup failed:", (err as Error)?.message);
    }

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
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

  useEffect(() => {
    void loadProfile(userId);
  }, [userId, loadProfile]);

  const value: AuthContextValue = {
    user: session?.user ?? null,
    session,
    loading,
    profile,
    profileLoading,
    isNewUser: Boolean(userId) && profileChecked && !profile,
    refreshProfile: async () => {
      return loadProfile(userId);
    },
    signOut: async () => {
      try {
        await supabase.auth.signOut();
      } catch (err) {
        console.warn("[Auth] Sign out failed:", (err as Error)?.message);
      }
      setSession(null);
      setProfile(null);
      setProfileChecked(false);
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
  return meta['full_name'] || meta['name'] || user?.email || "";
}

export function avatarUrlOf(user: User | null) {
  const meta = (user?.user_metadata ?? {}) as Record<string, string | undefined>;
  return meta['avatar_url'] || meta['picture'] || "";
}

export function initialsOf(user: User | null) {
  const label = displayNameOf(user);
  if (!label) return "WG";
  const parts = label.replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean);
  const letters = parts.slice(0, 2).map((p) => p[0] ?? "").join("");
  return (letters || label.slice(0, 2)).toUpperCase();
}
