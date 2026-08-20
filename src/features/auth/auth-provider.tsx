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
}

export interface AuthContextValue {
  user: User | null;
  session: Session | null;
  loading: boolean;
  profile: AuthProfile | null;
  /** Authenticated but no profile row yet — needs onboarding. */
  isNewUser: boolean;
  profileLoading: boolean;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthCtx = createContext<AuthContextValue>({
  user: null,
  session: null,
  loading: true,
  profile: null,
  isNewUser: false,
  profileLoading: false,
  refreshProfile: async () => {},
  signOut: async () => {},
});


export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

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

  const value: AuthContextValue = {
    user: session?.user ?? null,
    session,
    loading,
    signOut: async () => {
      try {
        await supabase.auth.signOut();
      } catch (err) {
        console.warn("[Auth] Sign out failed:", (err as Error)?.message);
      }
      setSession(null);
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
