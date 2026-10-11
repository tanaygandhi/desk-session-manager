import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { signOut } from "@/lib/supabase";
import { useAuth } from "@/features/auth/auth-provider";
import { initPostHog, track, resetAnalytics } from "../lib/posthog";
import {
  OWNER_MFA_REQUIRED_FROM,
  mfaStep,
  readSnooze,
  snooze,
  useMfaState,
} from "@/features/auth/mfa";
import { MfaEnrollScreen, MfaVerifyScreen } from "@/features/auth/mfa-screens";
import { LoginScreen } from "@/features/auth/login-screen";
import { THEME_KEY, readLocal, writeLocal } from "@/lib/local-storage";
import { LazyScreen, ScreenSpinner, lazyScreen } from "@/lib/lazy-screen";
import { validateScreenSearch } from "@/features/dashboard/screen-url";
import { BranchesProvider, useBranches } from "@/features/branches/branches-context";
import { useActiveBranchId } from "@/features/branches/active-branch";

// The sign-in page loads only the sign-in screen; the dashboard and the set-up
// wizard download when they're needed (audit structure #2).
const loadDashboard = () => import("@/features/dashboard/dashboard");
const Dashboard = lazyScreen(loadDashboard, "Dashboard");
const OnboardingWizard = lazyScreen(
  () => import("@/features/onboarding/onboarding-wizard"),
  "OnboardingWizard",
);

initPostHog();

export const Route = createFileRoute("/")({
  // Which dashboard screen is open (?view=analytics); see screen-url.ts.
  validateSearch: validateScreenSearch,
  head: () => ({
    meta: [
      { title: "BYOB — Build Your Own Billing" },
      {
        name: "description",
        content:
          "BYOB — Build Your Own Billing. Live billing for gaming lounges, salons and co-working spaces: stations, sessions, bookings and invoices in one place.",
      },
      { property: "og:title", content: "BYOB — Build Your Own Billing" },
      {
        property: "og:description",
        content:
          "BYOB — Build Your Own Billing. Live billing for gaming lounges, salons and co-working spaces: stations, sessions, bookings and invoices in one place.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: RouteRoot,
});

function RouteRoot() {
  const {
    user,
    session,
    profile,
    loading: authLoading,
    signOut: ctxSignOut,
    isNewUser,
    profileLoading,
    recovering,
  } = useAuth();
  // Lives above the login/logout branch (and is read from localStorage, not
  // reset to a default) specifically so a purposely-chosen theme survives a
  // refresh and a log out/in -- it used to live inside Dashboard, which
  // remounts fresh on every login and always started back at light.
  const [dark, setDark] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return window.localStorage.getItem(THEME_KEY) === "dark";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    // Switch with transitions off: every transition-colors element faded on
    // its own clock, so text sat dark-on-dark for a moment (design step 5).
    const root = document.documentElement;
    root.classList.add("theme-switching");
    root.classList.toggle("dark", dark);
    void root.offsetHeight;
    const frame = requestAnimationFrame(() => root.classList.remove("theme-switching"));
    return () => {
      cancelAnimationFrame(frame);
      root.classList.remove("theme-switching");
    };
  }, [dark]);

  const toggleDark = () => {
    setDark((d) => {
      const next = !d;
      try {
        window.localStorage.setItem(THEME_KEY, next ? "dark" : "light");
      } catch {
        // localStorage unavailable -- toggle still works, just won't persist
      }
      track("theme_toggled", { theme: next ? "dark" : "light" });
      return next;
    });
  };

  const userId = user?.id;

  // Two-factor state for this session (reloaded whenever the session token changes).
  const mfa = useMfaState(user ? (session?.access_token ?? null) : null);
  const [snoozeTick, setSnoozeTick] = useState(0);
  const step =
    userId && mfa.state
      ? mfaStep({
          state: mfa.state,
          role: profile?.role,
          now: new Date(),
          snoozedUntil: snoozeTick >= 0 ? readSnooze(userId) : null,
        })
      : "ok";
  // With 2FA on but not yet passed, the database hides the venue -- including
  // the user's own profile -- so "no profile" must not read as "new user".
  const mfaPending = step === "verify" || (Boolean(userId) && !mfa.state && !mfa.error);

  // Onboarding is needed when:
  // 1. User is authenticated (has a user object)
  // 2. Profile check is complete (profileLoading = false)
  // 3. No profile exists (isNewUser = true)
  // 4. User hasn't completed onboarding in this browser session (per-user key)
  const onboardingKey = userId ? `byob_onboarding_complete_${userId}` : null;
  const onboardingDoneInBrowser = onboardingKey ? readLocal(onboardingKey) === "true" : false;

  // The real signal: authenticated but no profile row, and hasn't completed onboarding locally
  const needsOnboarding =
    Boolean(userId) && !profileLoading && !mfaPending && isNewUser && !onboardingDoneInBrowser;

  const authed = Boolean(user);

  // Once onboarding starts, keep the wizard up until it says it's done. Creating
  // the business refreshes the profile (isNewUser -> false) *before* steps 4-5,
  // which used to swap straight to the dashboard and skip them.
  const [wizardOpen, setWizardOpen] = useState(false);
  useEffect(() => {
    if (needsOnboarding) setWizardOpen(true);
  }, [needsOnboarding]);

  // One-time cleanup of the stale global onboarding key from before this fix.
  useEffect(() => {
    writeLocal("byob_onboarding_complete", null);
  }, []);

  // Signed out: fetch the dashboard in the background once the sign-in page is
  // up, so signing in doesn't wait for it.
  useEffect(() => {
    if (authLoading || user) return;
    const id = window.setTimeout(() => void loadDashboard().catch(() => {}), 3000);
    return () => window.clearTimeout(id);
  }, [authLoading, user]);

  // Show loading spinner while auth or profile is resolving.
  // Keep loading while profileLoading is true (even if user exists) to prevent
  // the dashboard from flashing before we know if onboarding is needed.
  if (authLoading || (Boolean(user) && profileLoading && !wizardOpen))
    return <ScreenSpinner fullScreen />;

  // Signed in by a password-reset link: only the set-new-password screen, never
  // the dashboard, until a new password is saved or the user signs out.
  if (user && recovering) return <Navigate to="/reset-password" replace />;

  if (!authed)
    return (
      <LoginScreen
        onAuthed={() => {
          // Nothing to do: the auth listener's new session re-renders this route.
        }}
      />
    );

  const signOutEverywhere = () => {
    void ctxSignOut();
    signOut().catch(() => {});
    resetAnalytics();
  };

  // 2FA comes before anything that needs the venue (onboarding, dashboard).
  if (!wizardOpen && !mfa.state && !mfa.error) return <ScreenSpinner fullScreen />;
  if (step === "verify" && mfa.state?.factorId)
    return (
      <MfaVerifyScreen
        factorId={mfa.state.factorId}
        email={user?.email}
        onVerified={() => mfa.refresh()}
        onSignOut={signOutEverywhere}
      />
    );

  if (needsOnboarding || wizardOpen)
    return (
      <LazyScreen fullScreen>
        <OnboardingWizard
          onDone={() => {
            if (onboardingKey) writeLocal(onboardingKey, "true");
            setWizardOpen(false);
          }}
        />
      </LazyScreen>
    );

  // Owners: set up 2FA (suggested until OWNER_MFA_REQUIRED_FROM, then required).
  if ((step === "enroll-required" || step === "enroll-suggested") && userId)
    return (
      <MfaEnrollScreen
        required={step === "enroll-required"}
        requiredFrom={OWNER_MFA_REQUIRED_FROM}
        onDone={() => mfa.refresh()}
        onSkip={() => {
          snooze(userId);
          setSnoozeTick((t) => t + 1);
        }}
        onSignOut={signOutEverywhere}
      />
    );

  return (
    <BranchesProvider>
      <SignedInApp
        dark={dark}
        onToggleDark={toggleDark}
        onLogout={() => {
          signOutEverywhere();
          track("user_logged_out");
        }}
      />
    </BranchesProvider>
  );
}

/**
 * The dashboard for this tab's branch. Switching branch re-mounts it (key), so
 * nothing from the previous branch can stay on screen; "Add branch" runs the
 * onboarding wizard in branch mode in its place.
 */
function SignedInApp(props: { dark: boolean; onToggleDark: () => void; onLogout: () => void }) {
  const branchId = useActiveBranchId();
  const { branches, addingBranch, closeAddBranch } = useBranches();

  // A remembered branch is checked against the list before anything loads.
  if (branchId && branches === null) return <ScreenSpinner fullScreen />;

  if (addingBranch)
    return (
      <LazyScreen fullScreen>
        <OnboardingWizard mode="branch" onDone={closeAddBranch} onCancel={closeAddBranch} />
      </LazyScreen>
    );

  return (
    <LazyScreen fullScreen>
      <Dashboard key={branchId ?? "home"} {...props} />
    </LazyScreen>
  );
}
