/**
 * The booking form as a one-question-at-a-time flow (Typeform style). Pure
 * step logic, no React: which question comes next, whether the current answer
 * is good enough to move on, and which later answers a change invalidates.
 */
import { isValidName, isValidPhone } from "./slots";

export const STEPS = [
  "day",
  "duration",
  "time",
  "station",
  "name",
  "phone",
  "party",
  "notes",
  "review",
] as const;
export type StepId = (typeof STEPS)[number];

export interface Answers {
  date: string | null;
  duration: number | null;
  start: string | null;
  stationId: string | null;
  name: string;
  phone: string;
  party: number;
  notes: string;
}

export const emptyAnswers = (): Answers => ({
  date: null,
  duration: null,
  start: null,
  stationId: null,
  name: "",
  phone: "",
  party: 1,
  notes: "",
});

export const stepIndex = (s: StepId): number => STEPS.indexOf(s);
export const nextStep = (s: StepId): StepId => STEPS[Math.min(STEPS.length - 1, stepIndex(s) + 1)];
export const prevStep = (s: StepId): StepId => STEPS[Math.max(0, stepIndex(s) - 1)];
/** 0..1 for the progress bar (the review step is 100%). */
export const progress = (s: StepId): number => stepIndex(s) / (STEPS.length - 1);

/** Whether the answer for `s` is good enough to continue. Optional steps are always complete. */
export function isComplete(s: StepId, a: Answers): boolean {
  switch (s) {
    case "day":
      return !!a.date;
    case "duration":
      return !!a.duration;
    case "time":
      return !!a.start;
    case "station":
      return !!a.stationId;
    case "name":
      return isValidName(a.name);
    case "phone":
      return isValidPhone(a.phone);
    case "party":
      return a.party >= 1 && a.party <= 10;
    case "notes":
    case "review":
      return true;
  }
}

/** First step whose answer is missing or invalid (or null when everything is fine). */
export function firstIncomplete(a: Answers): StepId | null {
  return STEPS.find((s) => s !== "review" && !isComplete(s, a)) ?? null;
}

/**
 * Changing an earlier answer makes later dependent answers stale: a different
 * day or length changes which start times exist, and a different start time
 * changes which stations are free.
 */
export function withChange(a: Answers, patch: Partial<Answers>): Answers {
  const next = { ...a, ...patch };
  if (patch.date !== undefined && patch.date !== a.date)
    return { ...next, start: null, stationId: null };
  if (patch.duration !== undefined && patch.duration !== a.duration)
    return { ...next, start: null, stationId: null };
  if (patch.start !== undefined && patch.start !== a.start) return { ...next, stationId: null };
  return next;
}
