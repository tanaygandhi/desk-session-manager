/**
 * Two-factor authentication (authenticator app, TOTP) -- decisions and the
 * Supabase calls behind them.
 *
 * The database enforces it: once a user has a verified factor, a session that
 * hasn't passed a code gets no venue at all (get_my_tenant_id() returns NULL,
 * migration 20260927_mfa_enforcement.sql). This module decides what the app
 * shows, and when owners must set 2FA up.
 */
import { useCallback, useEffect, useState } from "react";

import { supabase } from "@/lib/supabase";

/**
 * Owners can say "Not now" until this date; from then on they must set 2FA up
 * before the dashboard opens. Gives live venues (WAGMI) time to enrol from the
 * owner's phone instead of being locked out at the counter.
 */
// "Not now" works through 9 Dec 2026 (India time); required from 10 Dec
// (moved from 16 Oct on 2026-10-11, then from 1 Nov on 2026-11-03).
export const OWNER_MFA_REQUIRED_FROM = new Date("2026-12-10T00:00:00+05:30");

/** How long "Not now" hides the set-up prompt. */
export const SNOOZE_MS = 24 * 60 * 60 * 1000;

export type MfaStep =
  /** Nothing to do. */
  | "ok"
  /** 2FA is set up but this session hasn't passed it: ask for the code. */
  | "verify"
  /** Owner without 2FA, past the deadline: must set it up. */
  | "enroll-required"
  /** Owner without 2FA, before the deadline: set up, or "Not now". */
  | "enroll-suggested";

export interface MfaState {
  /** Supabase's assurance level for this session ("aal1" / "aal2"). */
  currentLevel: string | null;
  /** "aal2" when the user has a verified factor. */
  nextLevel: string | null;
  hasVerifiedFactor: boolean;
}

export function mfaStep(input: {
  state: MfaState;
  role: string | null | undefined;
  now: Date;
  requiredFrom?: Date;
  snoozedUntil?: number | null;
}): MfaStep {
  const { state, role, now } = input;
  if (state.nextLevel === "aal2" && state.currentLevel !== "aal2") return "verify";
  if (role !== "owner" || state.hasVerifiedFactor) return "ok";
  if (now.getTime() >= (input.requiredFrom ?? OWNER_MFA_REQUIRED_FROM).getTime())
    return "enroll-required";
  if (input.snoozedUntil && now.getTime() < input.snoozedUntil) return "ok";
  return "enroll-suggested";
}

/** A 6-digit code as typed (spaces and dashes dropped), or null if it isn't one. */
export function normalizeCode(raw: string): string | null {
  const digits = raw.replace(/[\s-]/g, "");
  return /^\d{6}$/.test(digits) ? digits : null;
}

/** Staff-facing wording for Supabase MFA errors. */
export function mfaErrorMessage(err: unknown): string {
  const text =
    err && typeof err === "object" && "message" in err
      ? String((err as { message: unknown }).message)
      : String(err ?? "");
  if (/invalid.*(totp|code)|code.*invalid|expired/i.test(text))
    return "That code didn't match. Codes change every 30 seconds — try the current one.";
  if (/too many|rate limit/i.test(text)) return "Too many tries. Wait a minute, then try again.";
  if (/failed to fetch|network/i.test(text))
    return "No connection. Check your internet and try again.";
  return text || "Something went wrong. Please try again.";
}

const snoozeKey = (userId: string) => `byob_mfa_snooze_${userId}`;

export function readSnooze(userId: string): number | null {
  try {
    const v = window.localStorage.getItem(snoozeKey(userId));
    return v ? Number(v) || null : null;
  } catch {
    return null;
  }
}

export function snooze(userId: string, now = Date.now()): void {
  try {
    window.localStorage.setItem(snoozeKey(userId), String(now + SNOOZE_MS));
  } catch {
    // storage blocked: the prompt just comes back next time
  }
}

/* ---------------- Supabase calls ---------------- */

export async function loadMfaState(): Promise<MfaState & { factorId: string | null }> {
  const [{ data: aal, error: aalErr }, { data: factors, error: fErr }] = await Promise.all([
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    supabase.auth.mfa.listFactors(),
  ]);
  if (aalErr) throw aalErr;
  if (fErr) throw fErr;
  const verified = (factors?.totp ?? []).filter((f) => f.status === "verified");
  return {
    currentLevel: aal?.currentLevel ?? null,
    nextLevel: aal?.nextLevel ?? null,
    hasVerifiedFactor: verified.length > 0,
    factorId: verified[0]?.id ?? null,
  };
}

/** Ask for a code on the user's verified factor; upgrades the session to aal2. */
export async function verifyCode(factorId: string, code: string): Promise<void> {
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) throw error;
}

export interface Enrollment {
  factorId: string;
  /** SVG data URI to show as the QR code. */
  qrCode: string;
  /** For typing into the app when scanning isn't possible. */
  secret: string;
}

/**
 * Start setting up an authenticator. An abandoned earlier attempt leaves an
 * unverified factor behind, which blocks a new one -- those are removed first.
 */
export async function startEnrollment(): Promise<Enrollment> {
  const { data: factors } = await supabase.auth.mfa.listFactors();
  for (const f of factors?.all ?? []) {
    if (f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: `BYOB ${new Date().toISOString().slice(0, 10)}`,
  });
  if (error) throw error;
  return { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret };
}

/** Finish setting up: the first code both proves the app works and upgrades to aal2. */
export async function finishEnrollment(factorId: string, code: string): Promise<void> {
  await verifyCode(factorId, code);
}

/** Turn 2FA off (Supabase requires an aal2 session for this). */
export async function removeFactor(factorId: string): Promise<void> {
  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  if (error) throw error;
}

/** The current session's 2FA state, reloaded when the session changes. */
export function useMfaState(sessionKey: string | null) {
  const [state, setState] = useState<(MfaState & { factorId: string | null }) | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setState(await loadMfaState());
    } catch (err) {
      setError(mfaErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!sessionKey) {
      setState(null);
      return;
    }
    void refresh();
  }, [sessionKey, refresh]);

  return { state, loading: loading || (Boolean(sessionKey) && !state && !error), error, refresh };
}
