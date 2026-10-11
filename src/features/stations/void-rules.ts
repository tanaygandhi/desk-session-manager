/**
 * "Cancel Session (no charge)" safety (design step 3, 2026-10-03).
 *
 * It used to void a live session in one tap. Now it asks for a reason and
 * shows what is being written off; above the venue's limit it needs an owner
 * or manager PIN (checked on the server, void_session); and an Undo stays on
 * screen for a few seconds (restore_voided_session allows 2 minutes).
 */

/** Seconds the Undo button stays up after a cancel. */
export const UNDO_SECONDS = 10;

export const VOID_REASONS = [
  "Started by mistake",
  "Customer left without playing",
  "On the house",
  "Other",
] as const;

export type VoidReason = (typeof VOID_REASONS)[number];

/** The reason saved with the cancel, or null while it isn't complete. */
export function voidReasonText(choice: VoidReason | null, note: string): string | null {
  if (!choice) return null;
  const n = note.trim().slice(0, 160);
  if (choice === "Other") return n ? n : null;
  return n ? `${choice}: ${n}` : choice;
}

export type VoidOutcome =
  | { kind: "voided"; amount: number | null }
  | { kind: "pin_required"; limit: number | null }
  | { kind: "pin_wrong"; attemptsLeft: number }
  | { kind: "pin_locked" };

/**
 * Reads void_session's reply. A refused PIN is a reply, not an error, so the
 * server can log the attempt. Anything without one of those statuses is a
 * finished cancel: the server raises for every other failure, and before this
 * change it answered { status: "completed" }.
 */
export function voidOutcome(reply: unknown): VoidOutcome {
  const r = (Array.isArray(reply) ? reply[0] : reply) as Record<string, unknown> | null | undefined;
  const status = typeof r?.status === "string" ? r.status : "";
  const num = (v: unknown) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));
  if (status === "pin_required") return { kind: "pin_required", limit: num(r?.limit) };
  if (status === "pin_wrong")
    return { kind: "pin_wrong", attemptsLeft: num(r?.attempts_left) ?? 0 };
  if (status === "pin_locked") return { kind: "pin_locked" };
  return { kind: "voided", amount: num(r?.amount) };
}

/** What the confirm screen says under the PIN box after a refused PIN. */
export function pinMessage(o: VoidOutcome): string | null {
  if (o.kind === "pin_required") return "An owner or manager PIN is needed to cancel this much.";
  if (o.kind === "pin_wrong")
    return o.attemptsLeft > 0
      ? `That PIN isn't an owner or manager PIN. ${o.attemptsLeft} ${o.attemptsLeft === 1 ? "try" : "tries"} left.`
      : "That PIN isn't an owner or manager PIN.";
  if (o.kind === "pin_locked")
    return "Too many wrong PINs. Wait 15 minutes, or ask an owner or manager to cancel it.";
  return null;
}

/** The PIN limit typed in Settings: null = never ask, or an error to show. */
export function voidPinLimitError(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return "Enter an amount of 0 or more, or leave it empty";
  if (n > 10_000_000) return "That's too large";
  return null;
}

export function parseVoidPinLimit(raw: string): number | null {
  const v = raw.trim();
  if (!v || voidPinLimitError(v)) return null;
  return Math.round(Number(v) * 100) / 100;
}
