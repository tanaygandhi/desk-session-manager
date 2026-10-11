import { useEffect, useRef, useState, type KeyboardEvent, type ComponentType } from "react";
import {
  Monitor,
  User as UserIcon,
  LayoutGrid,
  BarChart3,
  Receipt,
  MapPin,
  Eye,
  EyeOff,
  ChevronDown,
  Check,
  AlertCircle,
  Loader2,
  Mail,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  supabase,
  signInWithEmail,
  signInWithGoogle,
  resendSignupConfirmation,
  requestPasswordReset,
} from "@/lib/supabase";
import { loginWithPin, PIN_MAX_ATTEMPTS, PIN_LOCKOUT_SECONDS } from "@/features/auth/pin-login";
import { track } from "@/lib/posthog";
import { GoogleGlyph } from "@/features/auth/google-glyph";
import { SignupForm } from "@/features/auth/signup-form";
import { signInErrorMessage } from "@/features/auth/signup-flow";
import { Dashboard } from "@/features/dashboard/dashboard";
import { type Station } from "@/features/stations/model";

const LOGIN_FEATURES: {
  icon: ComponentType<{ className?: string }>;
  title: string;
  subtitle: string;
}[] = [
  {
    icon: LayoutGrid,
    title: "Real-Time Station Dashboard",
    subtitle:
      "Monitor all your gaming stations at a glance. PS5, PC, Racing Rigs — see who's playing, for how long, and what they owe.",
  },
  {
    icon: Receipt,
    title: "Smart Billing Engine",
    subtitle:
      "Block-based pricing that handles regular sessions, happy hours, and racing rig slots automatically. No manual math.",
  },
  {
    icon: BarChart3,
    title: "Analytics That Drive Decisions",
    subtitle:
      "Revenue trends, peak hour heatmaps, device utilization — know exactly how your cafe performs.",
  },
  {
    icon: MapPin,
    title: "Multi-Location Ready",
    subtitle:
      "One dashboard for all your outlets. Manage staff, rates, and inventory across locations.",
  },
];

export function LoginScreen({ onAuthed }: { onAuthed: (isNewUser: boolean) => void }) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [showPassword, setShowPassword] = useState(false);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [checkingVerification, setCheckingVerification] = useState(false);
  const [resending, setResending] = useState(false);
  const [resettingPassword, setResettingPassword] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);
  const [slide, setSlide] = useState(0);
  const [digits, setDigits] = useState<string[]>(["", "", "", ""]);
  const inputs = useRef<Array<HTMLInputElement | null>>([]);
  const [pinAttempts, setPinAttempts] = useState(0);
  const [pinSlug, setPinSlug] = useState(() => {
    if (typeof window === "undefined") return "";
    try {
      return localStorage.getItem("byob_tenant_slug") ?? "";
    } catch {
      return "";
    }
  });
  const [lockedUntil, setLockedUntil] = useState(0);
  const [lockRemaining, setLockRemaining] = useState(0);
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  // Email to prefill on Sign In after "I've verified" finds no session in this browser.
  const [prefillEmail, setPrefillEmail] = useState<string | null>(null);

  useEffect(() => {
    if (!lockedUntil) return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((lockedUntil - Date.now()) / 1000));
      setLockRemaining(left);
      if (left === 0) setLockedUntil(0);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [lockedUntil]);

  useEffect(() => {
    const id = setInterval(() => setSlide((s) => (s + 1) % LOGIN_FEATURES.length), 5000);
    return () => clearInterval(id);
  }, []);

  const updatePinSlug = (v: string) => {
    const clean = v.replace(/\s+/g, "").toLowerCase();
    setPinSlug(clean);
    try {
      if (clean) localStorage.setItem("byob_tenant_slug", clean);
      else localStorage.removeItem("byob_tenant_slug");
    } catch {
      /* ignore */
    }
  };

  const setDigit = (i: number, v: string) => {
    const clean = v.replace(/\D/g, "").slice(-1);
    setDigits((prev) => {
      const next = [...prev];
      next[i] = clean;
      return next;
    });
    if (clean && i < 3) inputs.current[i + 1]?.focus();
  };

  const handlePinKey = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !digits[i] && i > 0) {
      inputs.current[i - 1]?.focus();
    }
  };

  const handleGoogle = async () => {
    // No separate Terms checkbox gate here -- Google's own sign-up/consent
    // screen already has the account holder accept Google's terms, and the
    // checkbox below is part of the email/password form beneath this
    // button, not something a Google sign-up flow ever shows.
    try {
      await signInWithGoogle();
      // Redirect flow; auth listener completes sign-in on return.
    } catch (err) {
      console.warn("[Supabase] Google sign-in failed:", (err as Error)?.message);
      toast.error("Could not sign in with Google");
    }
  };

  // Sign-in only; sign-up is SignupForm (src/features/auth/signup-form.tsx).
  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const form = e.currentTarget as HTMLFormElement;
    const email = (form.querySelector("#email") as HTMLInputElement | null)?.value ?? "";
    const password = (form.querySelector("#password") as HTMLInputElement | null)?.value ?? "";
    try {
      await signInWithEmail(email, password);
      toast.success("Welcome back");
      // Identity (tenant_id, business name/type) is set centrally in AuthProvider
      // once the real session + profile resolve — not here, and not keyed on email.
      track("user_logged_in", { method: "email" });
      onAuthed(false);
    } catch (err) {
      console.warn("[Supabase] Email auth failed:", (err as Error)?.message ?? "");
      toast.error(signInErrorMessage((err as Error)?.message ?? ""));
    }
  };

  /** Re-checks the session after the user claims to have clicked the confirmation
   *  link — Supabase persists the session to localStorage once that link's redirect
   *  completes, even if it happened in a different tab, so this tab can pick it up. */
  const handleCheckVerification = async () => {
    setCheckingVerification(true);
    try {
      const { data } = await supabase.auth.getSession();
      if (data.session) {
        toast.success("Email verified");
        track("user_logged_in", { method: "email" });
        onAuthed(true);
      } else {
        // Confirming the email in another browser or on a phone signs in *there*,
        // not here -- so send them to Sign In instead of a dead end (reported
        // 2026-09-27). Not confirmed yet? Sign In will say so.
        setPrefillEmail(pendingEmail);
        setPendingEmail(null);
        setMode("signin");
        toast.info("Confirmed on another device? Sign in here with your password.", {
          duration: 8000,
        });
      }
    } finally {
      setCheckingVerification(false);
    }
  };

  const handleResendConfirmation = async () => {
    if (!pendingEmail) return;
    setResending(true);
    try {
      await resendSignupConfirmation(pendingEmail);
      toast.success("Confirmation email resent");
    } catch (err) {
      toast.error((err as Error)?.message || "Could not resend email");
    } finally {
      setResending(false);
    }
  };

  const handleForgotPassword = async () => {
    const emailInput = document.getElementById("email") as HTMLInputElement | null;
    const email = emailInput?.value.trim() ?? "";
    if (!email) {
      toast.error("Enter your email first");
      emailInput?.focus();
      return;
    }
    setResettingPassword(true);
    try {
      await requestPasswordReset(email);
      toast.success(`Password reset link sent to ${email}`);
    } catch (err) {
      toast.error((err as Error)?.message || "Could not send reset link");
    } finally {
      setResettingPassword(false);
    }
  };

  const handlePin = async () => {
    setPinError(null);
    if (lockedUntil > 0) {
      setPinError(`Too many attempts. Try again in ${lockRemaining}s.`);
      toast.error(`Too many attempts. Try again in ${lockRemaining}s`);
      return;
    }
    const slug = pinSlug.trim().toLowerCase();
    if (!slug) {
      const msg =
        "Workspace ID is required — enter the ID your cafe was created with (e.g. your-cafe).";
      setPinError(msg);
      toast.error("Enter your workspace ID");
      return;
    }
    const pin = digits.join("");
    if (!digits.every((d) => d !== "") || pin.length !== 4) {
      const msg = "A 4-digit PIN is required — enter all four digits your staff was assigned.";
      setPinError(msg);
      toast.error("Enter a 4-digit PIN");
      return;
    }
    setPinBusy(true);
    const result = await loginWithPin(slug, pin);
    setPinBusy(false);
    if (result.ok) {
      setPinError(null);
      try {
        localStorage.setItem("byob_tenant_slug", slug);
      } catch {
        /* ignore */
      }
      setPinAttempts(0);
      toast.success("Logged in");
      // Identity is set centrally in AuthProvider once the real (shadow-account)
      // session + profile resolve — not here. The raw PIN was never a safe identity
      // key: two tenants sharing a PIN would have collided into one PostHog person.
      track("user_logged_in", { method: "pin" });
      onAuthed(false);
      return;
    }

    const attempts = pinAttempts + 1;
    setPinAttempts(attempts);
    setDigits(["", "", "", ""]);
    if (attempts >= PIN_MAX_ATTEMPTS) {
      setLockedUntil(Date.now() + PIN_LOCKOUT_SECONDS * 1000);
      setPinAttempts(0);
      const lockMsg = `Too many failed attempts. Locked for ${PIN_LOCKOUT_SECONDS}s. Wait, then re-enter your Workspace ID and PIN.`;
      setPinError(lockMsg);
      toast.error(`Too many attempts. Locked for ${PIN_LOCKOUT_SECONDS}s`);
    } else {
      const remaining = PIN_MAX_ATTEMPTS - attempts;
      const baseErr = result.error || "Incorrect PIN";
      const hint = /workspace|tenant|slug|not found|invalid|missing/i.test(baseErr)
        ? "Check your Workspace ID and try again."
        : "Re-enter your PIN. If it still fails, confirm your Workspace ID with your manager.";
      setPinError(`${baseErr} ${hint} (${remaining} attempt${remaining === 1 ? "" : "s"} left)`);
      toast.error(baseErr);
    }
  };

  return (
    <div className="flex min-h-screen w-full bg-background text-foreground">
      {/* LEFT — showcase */}
      <div className="relative hidden w-[55%] flex-col overflow-hidden byob-animated-gradient p-10 text-white lg:flex">
        <div className="pointer-events-none absolute -left-24 -top-24 h-96 w-96 rounded-full bg-indigo-500/30 blur-3xl byob-blob-a" />
        <div className="pointer-events-none absolute bottom-0 right-0 h-96 w-96 rounded-full bg-blue-500/30 blur-3xl byob-blob-b" />
        <div
          className="pointer-events-none absolute top-1/3 right-1/4 h-72 w-72 rounded-full bg-violet-500/20 blur-3xl byob-blob-a"
          style={{ animationDelay: "-4s" }}
        />

        <div className="relative flex items-center gap-2">
          <div className="grid h-9 w-9 place-items-center rounded-lg bg-white/10 backdrop-blur">
            <Receipt className="h-5 w-5" />
          </div>
          <div className="leading-tight">
            <div className="text-lg font-bold tracking-tight">BYOB</div>
            <div className="text-[10px] uppercase tracking-widest text-white/60">
              Build Your Own Billing
            </div>
          </div>
        </div>

        <div className="relative flex flex-1 items-center">
          <div className="w-full max-w-lg">
            {LOGIN_FEATURES.map((f, i) => {
              const Icon = f.icon;
              const active = i === slide;
              return (
                <div
                  key={f.title}
                  className={cn(
                    "transition-opacity duration-700 ease-out",
                    active ? "relative opacity-100" : "pointer-events-none absolute opacity-0",
                  )}
                  aria-hidden={!active}
                >
                  <div className="mb-6 grid h-14 w-14 place-items-center rounded-2xl bg-white/10 ring-1 ring-white/15 backdrop-blur">
                    <Icon className="h-7 w-7" />
                  </div>
                  <h2 className="text-3xl font-semibold leading-tight tracking-tight">{f.title}</h2>
                  <p className="mt-4 max-w-md text-base leading-relaxed text-white/70">
                    {f.subtitle}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="relative">
          <div className="mb-8 flex gap-2">
            {LOGIN_FEATURES.map((_, i) => (
              <button
                key={i}
                onClick={() => setSlide(i)}
                aria-label={`Show feature ${i + 1}`}
                className={cn(
                  "h-1.5 rounded-full transition-all",
                  i === slide ? "w-8 bg-white" : "w-4 bg-white/25 hover:bg-white/40",
                )}
              />
            ))}
          </div>
          <blockquote className="max-w-md text-sm text-white/60">
            <p className="italic">
              "BYOB cut our billing errors to zero and saved us 2 hours daily."
            </p>
            <footer className="mt-2 text-xs text-white/50">— Tanay G., Cafe Owner</footer>
          </blockquote>
        </div>
      </div>

      {/* RIGHT — auth */}
      <div className="flex w-full flex-col items-center justify-center overflow-y-auto bg-background px-6 py-10 sm:px-10 lg:w-[45%]">
        <div className="w-full max-w-sm animate-fade-in">
          {/* Mobile brand — mini animated hero */}
          <div className="relative mb-8 overflow-hidden rounded-2xl byob-animated-gradient p-5 text-white shadow-lg lg:hidden">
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

          {mode === "signup" && pendingEmail ? (
            <div className="animate-fade-in py-4 text-center">
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-primary/10">
                <Mail className="h-7 w-7 text-primary" />
              </div>
              <h1 className="mt-5 text-2xl font-semibold tracking-tight">Check your inbox</h1>
              <p className="mx-auto mt-2 max-w-xs text-sm text-muted-foreground">
                Click the link we sent to{" "}
                <span className="font-medium text-foreground">{pendingEmail}</span> to finish
                setting up your account.
              </p>

              <Button
                className="mt-6 w-full min-h-12 text-base"
                onClick={handleCheckVerification}
                disabled={checkingVerification}
              >
                {checkingVerification && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {checkingVerification ? "Checking…" : "I've verified my email"}
              </Button>

              <p className="mt-4 text-xs text-muted-foreground">
                Didn't receive an email?{" "}
                <button
                  type="button"
                  onClick={handleResendConfirmation}
                  disabled={resending}
                  className="font-medium text-foreground hover:underline disabled:opacity-50"
                >
                  {resending ? "Sending…" : "Resend"}
                </button>
              </p>

              <button
                type="button"
                onClick={() => setPendingEmail(null)}
                className="mt-6 text-xs text-muted-foreground hover:text-foreground"
              >
                ← Use a different email
              </button>
            </div>
          ) : (
            <>
              {/* Tabs */}
              <div className="mb-6 inline-flex rounded-lg border border-border bg-muted/40 p-1 text-sm">
                <button
                  onClick={() => setMode("signin")}
                  className={cn(
                    "rounded-md px-4 py-1.5 font-medium transition-colors",
                    mode === "signin"
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  Sign In
                </button>
                <button
                  onClick={() => setMode("signup")}
                  className={cn(
                    "rounded-md px-4 py-1.5 font-medium transition-colors",
                    mode === "signup"
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  Sign Up
                </button>
              </div>

              {mode === "signup" ? (
                <SignupForm
                  onGoogle={handleGoogle}
                  onNeedsConfirmation={setPendingEmail}
                  onAuthed={() => onAuthed(true)}
                  onSwitchToSignin={() => setMode("signin")}
                />
              ) : (
                <>
                  <h1 className="text-2xl font-semibold tracking-tight">Welcome to BYOB</h1>
                  <p className="mt-1 text-sm text-muted-foreground">Sign in to your BYOB account</p>

                  <button
                    onClick={handleGoogle}
                    className="mt-6 flex w-full items-center justify-center gap-3 rounded-lg border border-border bg-white px-4 py-2.5 text-sm font-medium text-slate-800 shadow-sm transition-colors hover:bg-slate-50"
                  >
                    <GoogleGlyph />
                    <span>Sign in with Google</span>
                  </button>
                  {/* A first Google sign-in creates the account, so Terms belong here too. */}
                  <p className="mt-2 text-center text-[11px] leading-relaxed text-muted-foreground">
                    By continuing with Google, you agree to BYOB&apos;s{" "}
                    <a
                      href="/terms"
                      target="_blank"
                      rel="noreferrer"
                      className="underline hover:text-foreground"
                    >
                      Terms &amp; Conditions
                    </a>
                    .
                  </p>

                  <div className="my-5 flex items-center gap-3">
                    <div className="h-px flex-1 bg-border" />
                    <span className="text-xs uppercase tracking-widest text-muted-foreground">
                      or
                    </span>
                    <div className="h-px flex-1 bg-border" />
                  </div>

                  <form onSubmit={handleSignIn} className="space-y-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="email">Email</Label>
                      <Input
                        key={prefillEmail ?? "email"}
                        id="email"
                        type="email"
                        autoComplete="email"
                        placeholder="you@cafe.com"
                        defaultValue={prefillEmail ?? undefined}
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="password">Password</Label>
                        <button
                          type="button"
                          className="text-xs text-muted-foreground hover:text-foreground disabled:opacity-50"
                          disabled={resettingPassword}
                          onClick={(e) => {
                            e.preventDefault();
                            void handleForgotPassword();
                          }}
                        >
                          {resettingPassword ? "Sending…" : "Forgot password?"}
                        </button>
                      </div>
                      <div className="relative">
                        <Input
                          id="password"
                          type={showPassword ? "text" : "password"}
                          autoComplete="current-password"
                          placeholder="••••••••"
                          required
                          className="pr-10"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? "Hide password" : "Show password"}
                          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:text-foreground"
                        >
                          {showPassword ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <Button type="submit" className="w-full min-h-12 text-base">
                      Sign In
                    </Button>
                  </form>
                </>
              )}

              <p className="mt-5 text-center text-sm text-muted-foreground">
                {mode === "signin" ? (
                  <>
                    Don't have an account?{" "}
                    <button
                      onClick={() => setMode("signup")}
                      className="font-medium text-foreground hover:underline"
                    >
                      Sign Up
                    </button>
                  </>
                ) : (
                  <>
                    Already have an account?{" "}
                    <button
                      onClick={() => setMode("signin")}
                      className="font-medium text-foreground hover:underline"
                    >
                      Sign In
                    </button>
                  </>
                )}
              </p>

              {/* Staff PIN collapsible */}
              <div className="mt-6 rounded-lg border border-border bg-muted/20">
                <button
                  onClick={() => setPinOpen((v) => !v)}
                  className="flex w-full items-center justify-between px-4 py-3 text-sm font-medium text-foreground"
                  aria-expanded={pinOpen}
                >
                  <span className="flex items-center gap-2">
                    <UserIcon className="h-4 w-4 text-muted-foreground" />
                    Staff? Use PIN login
                  </span>
                  <ChevronDown
                    className={cn(
                      "h-4 w-4 text-muted-foreground transition-transform",
                      pinOpen && "rotate-180",
                    )}
                  />
                </button>
                {pinOpen && (
                  <div className="border-t border-border p-4">
                    <Label className="text-xs uppercase tracking-widest text-muted-foreground">
                      Workspace ID
                    </Label>
                    <Input
                      value={pinSlug}
                      onChange={(e) => {
                        updatePinSlug(e.target.value);
                        if (pinError) setPinError(null);
                      }}
                      placeholder="your-cafe"
                      autoCapitalize="none"
                      spellCheck={false}
                      disabled={lockedUntil > 0 || pinBusy}
                      aria-invalid={!!pinError}
                      className="mt-2 min-h-12"
                    />
                    <Label className="mt-4 block text-xs uppercase tracking-widest text-muted-foreground">
                      Staff PIN
                    </Label>
                    <div className="mt-2 flex gap-2 sm:gap-3">
                      {digits.map((d, i) => (
                        <input
                          key={i}
                          ref={(el) => {
                            inputs.current[i] = el;
                          }}
                          value={d ? "•" : ""}
                          onChange={(e) => {
                            const raw = e.target.value.replace("•", "");
                            setDigit(i, raw);
                            if (pinError) setPinError(null);
                          }}
                          onKeyDown={(e) => handlePinKey(i, e)}
                          onFocus={(e) => e.target.select()}
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          maxLength={1}
                          disabled={lockedUntil > 0 || pinBusy}
                          aria-label={`PIN digit ${i + 1}`}
                          className="h-16 w-full rounded-xl border border-border bg-background text-center text-2xl font-semibold tabular-nums outline-none transition-colors focus:border-foreground/60 focus:ring-2 focus:ring-foreground/10 disabled:opacity-50 sm:h-14 sm:text-xl"
                        />
                      ))}
                    </div>
                    {pinError && !lockedUntil && (
                      <div
                        role="alert"
                        className="mt-3 flex gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2.5"
                      >
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                        <div className="text-xs leading-relaxed text-destructive">
                          <p className="font-semibold">Login failed</p>
                          <p>{pinError}</p>
                        </div>
                      </div>
                    )}
                    {lockedUntil > 0 && (
                      <p className="mt-3 text-center text-xs font-medium text-destructive">
                        Too many failed attempts — try again in {lockRemaining}s
                      </p>
                    )}
                    <Button
                      className="mt-4 w-full min-h-12 text-base"
                      onClick={handlePin}
                      disabled={lockedUntil > 0 || pinBusy}
                    >
                      {pinBusy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                      {pinBusy ? "Verifying…" : "Login"}
                    </Button>
                  </div>
                )}
              </div>
            </>
          )}

          <p className="mt-6 text-center text-xs text-muted-foreground">
            Learn more at{" "}
            <a
              href="https://getbyob.com"
              className="font-medium text-foreground hover:underline"
              target="_blank"
              rel="noreferrer"
            >
              getbyob.com
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}
