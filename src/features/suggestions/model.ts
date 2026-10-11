/**
 * Suggestions box (2026-10-02): what a user can send the BYOB team. Saved by
 * submit_suggestion() (migration 20261002_suggestions.sql), which checks the
 * same limits; also sent to PostHog as `suggestion_submitted`.
 */
export const SUGGESTION_CATEGORIES = [
  { key: "idea", label: "Idea", hint: "Something BYOB should do" },
  { key: "problem", label: "Problem", hint: "Something that's broken or confusing" },
  { key: "praise", label: "Praise", hint: "Something that works well" },
  { key: "other", label: "Other", hint: "Anything else" },
] as const;

export type SuggestionCategory = (typeof SUGGESTION_CATEGORIES)[number]["key"];

export const SUGGESTION_MIN = 3;
export const SUGGESTION_MAX = 2000;

/** Why the text can't be sent yet, or null when it can. */
export function suggestionError(message: string): string | null {
  const n = message.trim().length;
  if (n < SUGGESTION_MIN) return "Write a few words first";
  if (n > SUGGESTION_MAX)
    return `Keep it under ${SUGGESTION_MAX.toLocaleString("en-IN")} characters`;
  return null;
}
