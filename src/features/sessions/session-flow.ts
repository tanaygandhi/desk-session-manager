/**
 * Pure helpers for the session lifecycle that used to be inlined in the
 * dashboard: which server session a station points at, how a checkout's
 * figures are compared with the server's, and pause accounting. No React, no
 * network -- so each rule can be tested on its own.
 */

/** station id -> id of its live session row. */
export type SessionRegistry = Record<string, string>;

/**
 * The session id a station is on. Falls back to the station id itself when we
 * have no session recorded -- kept deliberately identical to the old inline
 * `ids[stationId] ?? stationId` (the server then just answers "not found").
 */
export function sessionIdFor(registry: SessionRegistry, stationId: string): string {
  return registry[stationId] ?? stationId;
}

/** Point `toId` at the session `fromId` had (a transfer), and forget `fromId`. */
export function moveSessionId(registry: SessionRegistry, fromId: string, toId: string): void {
  registry[toId] = sessionIdFor(registry, fromId);
  delete registry[fromId];
}

export type PaymentMethod = "cash" | "upi" | "card" | "free" | "other";

/**
 * UI payment method -> the DB enum. The enum has no "split", so a split (and
 * anything unknown) is stored as "other"; the payment reference carries the
 * per-method breakdown instead.
 */
export function toPaymentMethod(method: string): PaymentMethod {
  const m = method.toLowerCase();
  return m === "cash" || m === "upi" || m === "card" || m === "free" ? m : "other";
}

export interface ClientBill {
  subtotal?: number;
  discount?: number;
  tax?: number;
  total: number;
}

export interface ServerBill {
  subtotal?: number;
  discount_amount?: number;
  tax_amount?: number;
  total_charged?: number;
}

export interface BillMismatch {
  subtotal: boolean;
  discount: boolean;
  tax: boolean;
  total: boolean;
}

/**
 * Compare what the checkout screen showed with what the server actually
 * charged, component by component, so a divergence points straight at which
 * figure (rate, discount or tax) disagrees.
 *
 * A flag is true only when BOTH sides are known numbers and differ by more
 * than 50 paise -- a missing client value (an older caller, a flat-rate flow
 * that never computed it) is never a "mismatch"; there's nothing to compare.
 *
 * The server clamps a discount to [0, subtotal] before storing it, so the
 * client's discount is clamped the same way before comparing; otherwise a
 * legitimately over-large discount (a big points redemption on a short
 * session, a comped visit) would read as a false mismatch.
 */
export function billMismatch(client: ClientBill, server: ServerBill | null): BillMismatch {
  const diverges = (a: unknown, b: unknown) =>
    typeof a === "number" && typeof b === "number" && Math.abs(a - b) > 0.5;
  const expectedDiscount = Math.max(
    0,
    Math.min(client.discount ?? 0, client.subtotal ?? Number.POSITIVE_INFINITY),
  );
  return {
    subtotal: diverges(client.subtotal, server?.subtotal),
    discount: diverges(expectedDiscount, server?.discount_amount ?? 0),
    tax: diverges(client.tax, server?.tax_amount),
    total: diverges(client.total, server?.total_charged),
  };
}

export const hasMismatch = (m: BillMismatch): boolean =>
  m.subtotal || m.discount || m.tax || m.total;

/**
 * Total paused seconds after a resume: what was already banked plus the pause
 * that is ending now (never negative, even if the clock moved backwards).
 */
export function pausedSecondsAfterResume(
  totalPausedSeconds: number | undefined,
  pausedAt: Date | null | undefined,
  nowMs: number,
): number {
  const pausedFor = pausedAt ? (nowMs - pausedAt.getTime()) / 1000 : 0;
  return (totalPausedSeconds ?? 0) + Math.max(0, pausedFor);
}

/**
 * The amount a checkout really settled at. The server computes and stores the
 * charge (invoice, reports and books all read it), so it wins over the figure the
 * screen showed; the screen's figure is used only if the server gave no usable one.
 */
export function settledAmount(clientAmount: number, serverTotal: unknown): number {
  const n = typeof serverTotal === "string" ? Number(serverTotal) : serverTotal;
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : clientAmount;
}

function errorText(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === "object" && "message" in err)
    return String((err as { message: unknown }).message);
  return String(err ?? "");
}

/**
 * Staff-facing reason a start/pause/resume didn't happen. Those actions used to
 * change the screen and only log a server failure to the console ("using local
 * state"), so the board and the bill drifted apart. Now the screen changes only
 * after the server confirms, and this is what staff see when it doesn't.
 */
export function sessionActionError(err: unknown): string {
  const text = errorText(err);
  if (/session is not active/i.test(text))
    return "This session already ended (maybe on another device). Refreshing the board.";
  if (/already paused/i.test(text)) return "It's already paused.";
  if (/not paused/i.test(text)) return "It isn't paused.";
  if (/failed to fetch|network|timeout/i.test(text))
    return "No connection. Nothing changed — try again.";
  if (/duplicate|already has an active|occupied/i.test(text))
    return "This station already has a session running. Refreshing the board.";
  return text || "Something went wrong. Nothing changed — try again.";
}
