/**
 * "Cancel Session (no charge)".
 *
 * This used to call the stop-session edge function with payment "other",
 * which bills the full computed amount -- so every "no charge" cancel was
 * recorded as revenue with no invoice -- and only fell back to a ₹0 void
 * when that call failed. Two different outcomes behind one button, chosen
 * silently by whether the network hiccuped (see INCIDENTS.md #6).
 *
 * Now it does exactly one thing: void_session, which zeroes every financial
 * field server-side and frees the station. If that fails the caller keeps the
 * station occupied and shows the error; nothing falls back to anything.
 */
import { voidOutcome, type VoidOutcome } from "./void-rules";

export type CancelResult =
  | { ok: true; alreadyClosed: boolean }
  /** The server wants an owner or manager PIN, or refused the one given. */
  | { ok: false; pin: Exclude<VoidOutcome, { kind: "voided" }> }
  | { ok: false; message: string };

/** What the cancel saves: the reason, the amount on screen, and a PIN if asked. */
export type VoidDetails = { reason: string; amount: number; approverPin?: string };

function errorText(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === "object" && "message" in err)
    return String((err as { message: unknown }).message);
  return String(err);
}

/**
 * void_session raises "Session is not active" when the session was already
 * closed (another device billed it, or a double tap). The station is free
 * either way, so that is not a failure -- the caller just refetches.
 */
export function isAlreadyClosed(err: unknown): boolean {
  return /session is not active/i.test(errorText(err));
}

export async function cancelSessionNoCharge(
  sessionId: string,
  stationId: string,
  details: VoidDetails,
  voidSession: (sessionId: string, stationId: string, details: VoidDetails) => Promise<unknown>,
): Promise<CancelResult> {
  try {
    const outcome = voidOutcome(await voidSession(sessionId, stationId, details));
    if (outcome.kind !== "voided") return { ok: false, pin: outcome };
    return { ok: true, alreadyClosed: false };
  } catch (err) {
    if (isAlreadyClosed(err)) return { ok: true, alreadyClosed: true };
    const message = errorText(err);
    return {
      ok: false,
      message: /failed to fetch|network/i.test(message)
        ? "No connection. The session is still running -- try again."
        : `The session is still running: ${message}`,
    };
  }
}
