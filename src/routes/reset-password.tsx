import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { Loader2, Eye, EyeOff, Receipt } from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/features/auth/auth-provider";
import { useMfaState } from "@/features/auth/mfa";
import { MfaVerifyScreen } from "@/features/auth/mfa-screens";
import { updatePassword } from "@/lib/supabase";
import { isPasswordStrong } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/reset-password")({
  component: ResetPasswordPage,
});

/**
 * Landing page for the Supabase password-reset email link. `detectSessionInUrl`
 * (see src/lib/supabase.ts) turns the link's recovery token into a real session
 * during the app's normal session bootstrap, so by the time `loading` clears
 * here, `useAuth()` already reflects whether the link was valid.
 */
function ResetPasswordPage() {
  const { session, loading, endRecovery, signOut } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  // An email reset link must not get round 2FA: with it on, the code comes first.
  const mfa = useMfaState(session?.access_token ?? null);
  const needsCode =
    mfa.state?.nextLevel === "aal2" && mfa.state.currentLevel !== "aal2" && mfa.state.factorId;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!isPasswordStrong(password)) {
      setError("Password must be at least 8 characters, with a letter and a number");
      return;
    }
    if (password !== confirm) {
      setError("Passwords don't match");
      return;
    }
    setSubmitting(true);
    try {
      await updatePassword(password);
      endRecovery();
      setDone(true);
      toast.success("Password updated");
    } catch (err) {
      setError((err as Error)?.message || "Could not update password");
    } finally {
      setSubmitting(false);
    }
  };

  if (session && needsCode && mfa.state?.factorId)
    return (
      <MfaVerifyScreen
        factorId={mfa.state.factorId}
        email={session.user?.email}
        onVerified={() => mfa.refresh()}
        onSignOut={async () => {
          await signOut();
          navigate({ to: "/" });
        }}
      />
    );

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-background px-6 py-10 text-foreground">
      <div className="w-full max-w-sm animate-fade-in">
        <div className="relative mb-8 overflow-hidden rounded-2xl byob-animated-gradient p-5 text-white shadow-lg">
          <div className="pointer-events-none absolute -top-10 -right-10 h-40 w-40 rounded-full bg-blue-500/30 blur-2xl byob-blob-a" />
          <div className="pointer-events-none absolute -bottom-10 -left-10 h-40 w-40 rounded-full bg-indigo-500/30 blur-2xl byob-blob-b" />
          <div className="relative flex items-center gap-3">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/10 ring-1 ring-white/15 backdrop-blur">
              <Receipt className="h-5 w-5" />
            </div>
            <div className="min-w-0 leading-tight">
              <div className="text-xl font-bold tracking-tight">BYOB</div>
              <div className="text-[11px] uppercase tracking-widest text-white/70">
                Build Your Own Billing
              </div>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-10 text-sm text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Checking your link…
          </div>
        ) : !session ? (
          <div className="text-center">
            <h1 className="text-2xl font-semibold tracking-tight">Link expired or invalid</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              This password reset link is no longer valid. Request a new one from the sign-in page.
            </p>
            <Button
              className="mt-6 w-full min-h-12 text-base"
              onClick={() => navigate({ to: "/" })}
            >
              Back to sign in
            </Button>
          </div>
        ) : done ? (
          <div className="text-center">
            <h1 className="text-2xl font-semibold tracking-tight">Password updated</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Your password has been changed. You're signed in — head back to your dashboard.
            </p>
            <Button
              className="mt-6 w-full min-h-12 text-base"
              onClick={() => navigate({ to: "/" })}
            >
              Go to dashboard
            </Button>
          </div>
        ) : (
          <>
            <h1 className="text-2xl font-semibold tracking-tight">Set a new password</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Choose a new password for your BYOB account.
            </p>

            <form onSubmit={handleSubmit} className="mt-6 space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="new-password">New password</Label>
                <div className="relative">
                  <Input
                    id="new-password"
                    type={showPassword ? "text" : "password"}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) setError(null);
                    }}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <p className="text-xs text-muted-foreground">
                  At least 8 characters, with a letter and a number
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="confirm-password">Confirm password</Label>
                <Input
                  id="confirm-password"
                  type={showPassword ? "text" : "password"}
                  placeholder="••••••••"
                  value={confirm}
                  onChange={(e) => {
                    setConfirm(e.target.value);
                    if (error) setError(null);
                  }}
                  required
                />
              </div>

              {error && <p className="text-xs text-destructive">{error}</p>}

              <Button type="submit" className="w-full min-h-12 text-base" disabled={submitting}>
                {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {submitting ? "Updating…" : "Update password"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="w-full"
                disabled={submitting}
                onClick={async () => {
                  await signOut();
                  navigate({ to: "/" });
                }}
              >
                Cancel and sign out
              </Button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
