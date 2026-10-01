/**
 * Two-factor screens: the code prompt after sign-in, the set-up flow (QR code
 * -> first code), and the Settings card. Logic lives in ./mfa.ts.
 */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Loader2, Receipt, ShieldCheck, Smartphone } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import {
  finishEnrollment,
  mfaErrorMessage,
  normalizeCode,
  removeFactor,
  startEnrollment,
  verifyCode,
  type Enrollment,
} from "./mfa";

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-background px-6 py-10 text-foreground">
      <div className="w-full max-w-sm animate-fade-in">
        <div className="mb-8 flex items-center gap-2">
          <div className="grid h-9 w-9 place-items-center rounded-lg bg-foreground text-background">
            <Receipt className="h-4 w-4" />
          </div>
          <div className="text-lg font-bold tracking-tight">BYOB</div>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Six-digit code field + submit, shared by verify and set-up. */
function CodeForm({
  submitLabel,
  onSubmit,
  autoFocus = true,
}: {
  submitLabel: string;
  onSubmit: (code: string) => Promise<void>;
  autoFocus?: boolean;
}) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const clean = normalizeCode(code);
    if (!clean) {
      setError("Enter the 6-digit code from your authenticator app");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit(clean);
    } catch (err) {
      setError(mfaErrorMessage(err));
      setCode("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor="mfa-code">6-digit code</Label>
        <Input
          id="mfa-code"
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
            if (error) setError(null);
          }}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={7}
          placeholder="123 456"
          autoFocus={autoFocus}
          aria-invalid={!!error}
          aria-describedby={error ? "mfa-code-error" : undefined}
          className="h-12 text-center font-mono text-xl tracking-[0.3em]"
        />
        {error && (
          <p id="mfa-code-error" role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
      </div>
      <Button type="submit" className="w-full min-h-12 text-base" disabled={busy}>
        {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        {busy ? "Checking…" : submitLabel}
      </Button>
    </form>
  );
}

/** After password / Google sign-in, for an account with 2FA on. */
export function MfaVerifyScreen({
  factorId,
  email,
  onVerified,
  onSignOut,
}: {
  factorId: string;
  email?: string | null;
  onVerified: () => void | Promise<void>;
  onSignOut: () => void;
}) {
  return (
    <Shell>
      <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-primary/10">
        <ShieldCheck className="h-6 w-6 text-primary" />
      </div>
      <h1 className="text-2xl font-semibold tracking-tight">Enter your code</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Open your authenticator app and enter the code for BYOB
        {email ? (
          <>
            {" "}
            (<span className="font-medium text-foreground">{email}</span>)
          </>
        ) : null}
        .
      </p>
      <div className="mt-6">
        <CodeForm
          submitLabel="Verify"
          onSubmit={async (code) => {
            await verifyCode(factorId, code);
            await onVerified();
          }}
        />
      </div>
      <p className="mt-6 text-xs leading-relaxed text-muted-foreground">
        Lost your phone? Sign in on a device where you added a second authenticator, or contact BYOB
        support to reset 2FA.
      </p>
      <button
        type="button"
        onClick={onSignOut}
        className="mt-4 text-xs font-medium text-muted-foreground hover:text-foreground"
      >
        Sign out
      </button>
    </Shell>
  );
}

/** QR code -> first code. Used at sign-in (owners) and from Settings. */
function EnrollFlow({
  onDone,
  onCancel,
  cancelLabel,
}: {
  onDone: () => void | Promise<void>;
  onCancel?: () => void;
  cancelLabel?: string;
}) {
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  const begin = async () => {
    setError(null);
    try {
      setEnrollment(await startEnrollment());
    } catch (err) {
      setError(mfaErrorMessage(err));
    }
  };

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void begin();
  }, []);

  return (
    <div className="space-y-5">
      <ol className="space-y-1 text-sm text-muted-foreground">
        <li>
          1. Install an authenticator app (Google Authenticator, Microsoft Authenticator, Authy).
        </li>
        <li>2. Scan this QR code with it.</li>
        <li>3. Enter the 6-digit code it shows.</li>
      </ol>

      {error ? (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
          <Button variant="outline" size="sm" onClick={() => void begin()}>
            Try again
          </Button>
        </div>
      ) : !enrollment ? (
        <div className="flex h-48 items-center justify-center rounded-xl border border-dashed">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <>
          <div className="flex justify-center rounded-xl border border-border bg-white p-4">
            <img
              src={enrollment.qrCode}
              alt="QR code to add BYOB to your authenticator app"
              className="h-44 w-44"
            />
          </div>
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer">Can't scan? Enter this key instead</summary>
            <code className="mt-2 block break-all rounded-md bg-muted px-2 py-1.5 font-mono text-foreground">
              {enrollment.secret}
            </code>
          </details>
          <CodeForm
            submitLabel="Turn on 2FA"
            autoFocus={false}
            onSubmit={async (code) => {
              await finishEnrollment(enrollment.factorId, code);
              toast.success("Two-factor authentication is on");
              await onDone();
            }}
          />
        </>
      )}

      {onCancel && (
        <button
          type="button"
          onClick={onCancel}
          className="text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          {cancelLabel ?? "Cancel"}
        </button>
      )}
    </div>
  );
}

/** Owners at sign-in: required from the deadline, "Not now" before it. */
export function MfaEnrollScreen({
  required,
  requiredFrom,
  onDone,
  onSkip,
  onSignOut,
}: {
  required: boolean;
  requiredFrom: Date;
  onDone: () => void | Promise<void>;
  onSkip: () => void;
  onSignOut: () => void;
}) {
  // Last day "Not now" still works: the day before it becomes required.
  const lastOptionalDay = new Date(requiredFrom.getTime() - 24 * 60 * 60 * 1000);
  const deadline = lastOptionalDay.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
  return (
    <Shell>
      <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-primary/10">
        <Smartphone className="h-6 w-6 text-primary" />
      </div>
      <h1 className="text-2xl font-semibold tracking-tight">Protect your business account</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {required
          ? "Owner accounts need two-factor authentication. It takes a minute and keeps your prices, revenue and customers safe even if your password leaks."
          : `Owner accounts will need two-factor authentication after ${deadline}. Set it up now — it takes a minute.`}
      </p>
      <div className="mt-6">
        <EnrollFlow
          onDone={onDone}
          onCancel={required ? onSignOut : onSkip}
          cancelLabel={required ? "Sign out" : "Not now"}
        />
      </div>
    </Shell>
  );
}

/** Settings → Security. */
export function MfaSettingsCard({
  enabled,
  factorId,
  onChanged,
  canRemove,
}: {
  enabled: boolean;
  factorId: string | null;
  onChanged: () => void | Promise<void>;
  /** Owners past the deadline can't turn it off (they'd be asked to set it up again anyway). */
  canRemove: boolean;
}) {
  const [enrolling, setEnrolling] = useState(false);
  const [removing, setRemoving] = useState(false);

  return (
    <div className="max-w-lg rounded-xl border border-border bg-card p-5">
      <div className="flex items-start gap-3">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold">Two-factor authentication</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {enabled
              ? "On. Signing in asks for a code from your authenticator app."
              : "Off. Add a code from your phone on top of your password or Google sign-in."}
          </p>
        </div>
      </div>

      <div className="mt-4">
        {enrolling ? (
          <EnrollFlow
            onDone={async () => {
              setEnrolling(false);
              await onChanged();
            }}
            onCancel={() => setEnrolling(false)}
          />
        ) : enabled ? (
          canRemove && factorId ? (
            <Button
              variant="outline"
              disabled={removing}
              onClick={async () => {
                if (!window.confirm("Turn off two-factor authentication for your account?")) return;
                setRemoving(true);
                try {
                  await removeFactor(factorId);
                  toast.success("Two-factor authentication is off");
                  await onChanged();
                } catch (err) {
                  toast.error("Couldn't turn it off", { description: mfaErrorMessage(err) });
                } finally {
                  setRemoving(false);
                }
              }}
            >
              {removing ? "Turning off…" : "Turn off"}
            </Button>
          ) : (
            <p className="text-xs text-muted-foreground">Required for owner accounts.</p>
          )
        ) : (
          <Button onClick={() => setEnrolling(true)}>Set up 2FA</Button>
        )}
      </div>
    </div>
  );
}
