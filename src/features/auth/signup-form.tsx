/**
 * Sign-up, Clay-style: "Sign up with Google" first, then a two-step email
 * path -- name + email, Continue, then password + Terms, Create account.
 * Step rules live in signup-flow.ts.
 */
import { ArrowLeft, Eye, EyeOff, Loader2 } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { track } from "@/lib/posthog";
import { signUpWithEmail } from "@/lib/supabase";

import { GoogleGlyph } from "./google-glyph";
import {
  hasErrors,
  normalizeDetails,
  signupErrorMessage,
  validateDetails,
  validatePasswordStep,
  type DetailErrors,
  type SignupStep,
} from "./signup-flow";

export function SignupForm({
  onGoogle,
  onNeedsConfirmation,
  onAuthed,
  onSwitchToSignin,
}: {
  onGoogle: () => void;
  /** Supabase sent a confirmation email; no session yet. */
  onNeedsConfirmation: (email: string) => void;
  /** Signed up and signed in straight away (confirmation disabled). */
  onAuthed: () => void;
  onSwitchToSignin: () => void;
}) {
  const [step, setStep] = useState<SignupStep>("details");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [errors, setErrors] = useState<DetailErrors>({});
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [existingAccount, setExistingAccount] = useState(false);
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);

  const handleContinue = (e: FormEvent) => {
    e.preventDefault();
    const found = validateDetails({ name, email });
    setErrors(found);
    if (hasErrors(found)) {
      (found.name ? nameRef : emailRef).current?.focus();
      return;
    }
    const clean = normalizeDetails({ name, email });
    setName(clean.name);
    setEmail(clean.email);
    setExistingAccount(false);
    setPasswordError(null);
    setStep("password");
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const problem = validatePasswordStep(password, termsAccepted);
    setPasswordError(problem);
    if (problem) return;
    setBusy(true);
    try {
      const result = await signUpWithEmail(email, password, name);
      if (!result?.session) {
        track("user_signed_up", { method: "email", confirmation_required: true });
        toast.success("Check your email to confirm your account");
        onNeedsConfirmation(email);
        return;
      }
      toast.success("Account created");
      track("user_logged_in", { method: "email" });
      onAuthed();
    } catch (err) {
      const raw = (err as Error)?.message ?? "";
      console.warn("[Supabase] Email sign-up failed:", raw);
      const { message, alreadyRegistered } = signupErrorMessage(raw);
      setExistingAccount(alreadyRegistered);
      setPasswordError(message);
    } finally {
      setBusy(false);
    }
  };

  // The button that was clicked unmounts with step 2, so put focus somewhere useful.
  const backToDetails = () => {
    setStep("details");
    requestAnimationFrame(() => emailRef.current?.focus());
  };

  if (step === "password") {
    return (
      <div className="animate-fade-in">
        <button
          type="button"
          onClick={backToDetails}
          className="-ml-1 inline-flex items-center gap-1 rounded-md px-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> Back
        </button>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight">Set a password</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Creating an account for <span className="font-medium text-foreground">{email}</span>{" "}
          <button
            type="button"
            onClick={backToDetails}
            className="font-medium text-foreground underline-offset-2 hover:underline"
          >
            Change
          </button>
        </p>

        <form onSubmit={handleCreate} className="mt-6 space-y-3" noValidate>
          {/* Lets password managers save the new password against this email. */}
          <input type="email" name="email" autoComplete="username" value={email} readOnly hidden />
          <div className="space-y-1.5">
            <Label htmlFor="signup-password">Password</Label>
            <div className="relative">
              <Input
                id="signup-password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoFocus
                className="pr-10"
                aria-describedby="signup-password-hint"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:text-foreground"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <p id="signup-password-hint" className="text-xs text-muted-foreground">
              At least 8 characters, with a letter and a number
            </p>
          </div>

          <div className="flex items-start gap-2 pt-1">
            <Checkbox
              id="signup-terms"
              checked={termsAccepted}
              onCheckedChange={(v) => setTermsAccepted(v === true)}
              className="mt-0.5"
            />
            <Label
              htmlFor="signup-terms"
              className="text-xs font-normal leading-relaxed text-muted-foreground"
            >
              I agree to the{" "}
              <a
                href="/terms"
                target="_blank"
                rel="noreferrer"
                className="font-medium text-foreground hover:underline"
              >
                Terms &amp; Conditions
              </a>
            </Label>
          </div>

          {passwordError && (
            <p role="alert" className="text-sm text-destructive">
              {passwordError}
              {existingAccount && (
                <>
                  {" "}
                  <button
                    type="button"
                    onClick={onSwitchToSignin}
                    className="font-medium text-foreground underline-offset-2 hover:underline"
                  >
                    Sign in instead
                  </button>
                </>
              )}
            </p>
          )}

          <Button type="submit" className="w-full min-h-12 text-base" disabled={busy}>
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {busy ? "Creating account…" : "Create account"}
          </Button>
        </form>
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      <h1 className="text-2xl font-semibold tracking-tight">Create your account</h1>
      <p className="mt-1 text-sm text-muted-foreground">Get your venue on BYOB in minutes</p>

      <button
        type="button"
        onClick={onGoogle}
        className="mt-6 flex w-full items-center justify-center gap-3 rounded-lg border border-border bg-white px-4 py-3 text-sm font-medium text-slate-800 shadow-sm transition-colors hover:bg-slate-50"
      >
        <GoogleGlyph />
        <span>Sign up with Google</span>
      </button>
      {/* Google sign-up skips the Terms checkbox below; this is where those users see them. */}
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
        <span className="text-xs uppercase tracking-widest text-muted-foreground">or</span>
        <div className="h-px flex-1 bg-border" />
      </div>

      <form onSubmit={handleContinue} className="space-y-3" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="signup-name">Full name</Label>
          <Input
            id="signup-name"
            ref={nameRef}
            autoComplete="name"
            placeholder="Tanay G."
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (errors.name) setErrors((x) => ({ ...x, name: undefined }));
            }}
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? "signup-name-error" : undefined}
          />
          {errors.name && (
            <p id="signup-name-error" className="text-xs text-destructive">
              {errors.name}
            </p>
          )}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="signup-email">Email</Label>
          <Input
            id="signup-email"
            ref={emailRef}
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="you@business.com"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (errors.email) setErrors((x) => ({ ...x, email: undefined }));
            }}
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? "signup-email-error" : undefined}
          />
          {errors.email && (
            <p id="signup-email-error" className="text-xs text-destructive">
              {errors.email}
            </p>
          )}
        </div>
        <Button type="submit" className="w-full min-h-12 text-base">
          Continue
        </Button>
      </form>

      <p className="mt-4 text-center text-[11px] leading-relaxed text-muted-foreground">
        By signing up, you agree to our{" "}
        <a href="/terms" target="_blank" rel="noreferrer" className="hover:underline">
          Terms
        </a>{" "}
        and Privacy Policy.
      </p>
    </div>
  );
}
