import { createClient } from "@supabase/supabase-js";

import {
  accessTokenInUrl,
  isRecoveryUrl,
  markRecovery,
  sessionIdOf,
} from "@/features/auth/recovery";
import { branchHeaderFor } from "@/features/branches/active-branch";
import { installDemoVenue } from "@/dev/demo-venue";

export const supabaseUrl = "https://kjiyjftxchvzjqcvyefz.supabase.co";
export const supabaseAnonKey =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtqaXlqZnR4Y2h2empxY3Z5ZWZ6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODUyNDgyNjksImV4cCI6MjEwMDgyNDI2OX0.Aq0UDvdt45RUrWMsd_80wCMYZPYlZKKjyNxil08fXQ0";

// A password-reset link lands here already signed in. Remember that before the
// client below consumes the URL, so the app asks for a new password instead of
// just opening the dashboard (see src/features/auth/recovery.ts).
if (typeof window !== "undefined" && isRecoveryUrl(window.location.href)) {
  markRecovery(sessionIdOf(accessTokenInUrl(window.location.href)));
}

/** Adds this tab's active branch to database calls (see features/branches/active-branch.ts). */
const fetchWithBranch: typeof fetch = (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const extra = branchHeaderFor(url);
  if (Object.keys(extra).length === 0) return fetch(input, init);
  const headers = new Headers(
    init?.headers ?? (input instanceof Request ? input.headers : undefined),
  );
  for (const [k, v] of Object.entries(extra)) headers.set(k, v);
  return fetch(input, { ...init, headers });
};

// Dev only: `?demo=1` swaps the backend for an offline demo venue (design work).
// import.meta.env.DEV is false in production builds, so this is compiled out.
if (import.meta.env.DEV) installDemoVenue(supabaseUrl);

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
  },
  global: { fetch: fetchWithBranch },
});

export async function signInWithGoogle() {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: window.location.origin,
      queryParams: { access_type: "offline", prompt: "consent" },
    },
  });
  if (error) throw error;
  return data;
}

export async function signInWithEmail(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export async function signUpWithEmail(email: string, password: string, fullName?: string) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: window.location.origin,
      data: fullName ? { full_name: fullName } : undefined,
    },
  });
  if (error) throw error;
  // Supabase returns a 200 with no error for a repeat signup on an existing,
  // already-confirmed email -- it does NOT send a confirmation email, and
  // signals this by returning an empty `identities` array. Without this
  // check, the caller can't tell a real new signup apart from a no-op, and
  // shows "check your email" for an email that was never sent.
  if (data.user && data.user.identities && data.user.identities.length === 0) {
    throw new Error("Email already registered");
  }
  return data;
}

export async function signInWithPin(tenantSlug: string, pin: string) {
  const { data, error } = await supabase.functions.invoke("auth-pin", {
    body: { tenant_slug: tenantSlug, pin },
  });
  if (error) throw error;
  if (data.error) throw new Error(data.error);
  const { error: sessionError } = await supabase.auth.setSession({
    access_token: data.access_token,
    refresh_token: data.refresh_token,
  });
  if (sessionError) throw sessionError;
  return data;
}

export async function resendSignupConfirmation(email: string) {
  const { error } = await supabase.auth.resend({
    type: "signup",
    email,
    options: { emailRedirectTo: window.location.origin },
  });
  if (error) throw error;
}

export async function requestPasswordReset(email: string) {
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/reset-password`,
  });
  if (error) throw error;
}

export async function updatePassword(newPassword: string) {
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw error;
}

export async function signOut() {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

export async function getProfile() {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data, error } = await supabase
    .from("profiles")
    .select("*, tenants(*)")
    .eq("id", user.id)
    .maybeSingle();
  if (error) throw error;
  return data;
}
