/**
 * Email sign-up as two short steps (Clay-style): "details" asks only for a
 * name and email under the Google button; "password" then asks for a password
 * and the Terms checkbox. Pure rules, no React -- the form lives in
 * signup-form.tsx.
 *
 * Cafe name and phone used to be on this form but were never sent anywhere
 * (onboarding asks for the business name right after sign-up), so they're
 * gone rather than moved.
 */
import { isPasswordStrong } from "@/lib/utils";

export type SignupStep = "details" | "password";

export interface SignupDetails {
  name: string;
  email: string;
}

export type DetailErrors = Partial<Record<keyof SignupDetails, string>>;

// Deliberately loose: one @, something on both sides, a dot in the domain.
// Supabase and the confirmation email are the real check.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const isValidEmail = (email: string): boolean => EMAIL_RE.test(email.trim());

export function normalizeDetails(d: SignupDetails): SignupDetails {
  return { name: d.name.trim().replace(/\s+/g, " "), email: d.email.trim().toLowerCase() };
}

/** Errors for step 1, keyed by field; empty object means "Continue" may proceed. */
export function validateDetails(d: SignupDetails): DetailErrors {
  const { name, email } = normalizeDetails(d);
  const errors: DetailErrors = {};
  if (name.length < 2) errors.name = "Enter your full name";
  else if (name.length > 80) errors.name = "Name is too long";
  if (!email) errors.email = "Enter your email";
  else if (!isValidEmail(email)) errors.email = "Enter a valid email address";
  return errors;
}

export const hasErrors = (e: DetailErrors): boolean => Object.keys(e).length > 0;

/** Step 2: null when the account can be created. */
export function validatePasswordStep(password: string, termsAccepted: boolean): string | null {
  if (!isPasswordStrong(password))
    return "Password must be at least 8 characters, with a letter and a number";
  if (!termsAccepted) return "Please accept the Terms & Conditions to continue";
  return null;
}

/** What to tell the user when Supabase refuses the sign-up. */
export function signupErrorMessage(raw: string): {
  message: string;
  alreadyRegistered: boolean;
} {
  if (/already registered|already exists/i.test(raw))
    return { message: "That email already has an account", alreadyRegistered: true };
  if (/rate limit|too many/i.test(raw))
    return { message: "Too many attempts. Wait a minute and try again", alreadyRegistered: false };
  if (/password/i.test(raw)) return { message: raw, alreadyRegistered: false };
  return { message: raw || "Could not create account", alreadyRegistered: false };
}

/**
 * Sign-in failure, in words that point at the real problem. Every failure used
 * to read "Invalid email or password" -- including an account whose email
 * wasn't confirmed yet, which then looked like a wrong password.
 */
export function signInErrorMessage(raw: string): string {
  if (/email not confirmed/i.test(raw))
    return "Please confirm your email first — use the link we sent you (check spam too).";
  if (/invalid login credentials|invalid.*password/i.test(raw)) return "Invalid email or password";
  if (/too many|rate limit/i.test(raw)) return "Too many attempts. Wait a minute and try again.";
  if (/failed to fetch|network/i.test(raw))
    return "No connection. Check your internet and try again.";
  return "Couldn't sign in. Please try again.";
}
