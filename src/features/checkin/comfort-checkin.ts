export type ComfortLevel = "beginner" | "comfortable" | "proficient";

const REPROMPT_AFTER_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
const MIN_ACCOUNT_AGE_MS = 3 * 24 * 60 * 60 * 1000; // 3 days — skip brand-new users, the onboarding wizard already covers them

export function shouldShowComfortCheckIn(opts: {
  userId: string | null;
  profileCreatedAt?: string | null;
}): boolean {
  if (typeof window === "undefined") return false;
  const { userId, profileCreatedAt } = opts;
  if (!userId) return false;
  try {
    const answeredKey = `byob_comfort_checkin_answered_${userId}`;
    if (localStorage.getItem(answeredKey)) return false;

    const created = profileCreatedAt ? Date.parse(profileCreatedAt) : NaN;
    if (!Number.isFinite(created) || Date.now() - created < MIN_ACCOUNT_AGE_MS) return false;

    const skippedKey = `byob_comfort_checkin_skipped_at_${userId}`;
    const skippedAt = Number(localStorage.getItem(skippedKey) ?? 0);
    if (skippedAt && Date.now() - skippedAt < REPROMPT_AFTER_MS) return false;

    return true;
  } catch {
    return false;
  }
}

export function recordComfortCheckInAnswered(userId: string) {
  try {
    localStorage.setItem(`byob_comfort_checkin_answered_${userId}`, String(Date.now()));
  } catch {
    // localStorage unavailable — worst case we re-prompt next session, non-critical
  }
}

export function recordComfortCheckInSkipped(userId: string) {
  try {
    localStorage.setItem(`byob_comfort_checkin_skipped_at_${userId}`, String(Date.now()));
  } catch {
    // same as above
  }
}
