/**
 * Station transfer: move a running session to another station.
 *
 * Until 2026-09-27 the client called transfer_station with an extra
 * p_from_station_id argument the database function never had, so PostgREST
 * answered 404 and not a single transfer was ever saved -- while the board
 * moved the customer anyway ("using local state"). See INCIDENTS.md #7.
 *
 * Now the board only moves after the server confirms. The server derives the
 * source station from the session itself, refuses a busy destination, and logs
 * the move in station_transfers.
 */

import { type RateCard } from "@/features/settings/settings-tabs";
import { cardAppliesTo } from "@/features/settings/rate-card-rules";
import { rateCardFor } from "@/lib/billing";

/**
 * The exact named arguments of public.transfer_station(p_session_id uuid,
 * p_to_station_id uuid, p_reason text). PostgREST matches functions by these
 * names, so an extra or renamed key is a 404, not a warning.
 */
export function transferRpcArgs(params: {
  sessionId: string;
  toStationId: string;
  reason?: string;
}) {
  return {
    p_session_id: params.sessionId,
    p_to_station_id: params.toStationId,
    p_reason: params.reason?.trim() || null,
  };
}

export type TransferResult = { ok: true } | { ok: false; message: string };

function errorText(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === "object" && "message" in err)
    return String((err as { message: unknown }).message);
  return String(err);
}

/** Staff-facing wording for transfer_station's errors. */
export function transferErrorMessage(err: unknown): string {
  const text = errorText(err);
  const busy = /Target station "(.+)" is occupied/i.exec(text);
  if (busy) return `${busy[1]} already has a session running. Pick another station.`;
  if (/session is not active/i.test(text))
    return "This session has already ended. Refresh to see the latest.";
  if (/same station/i.test(text)) return "Pick a different station to move to.";
  if (/failed to fetch|network/i.test(text)) return "No connection. Nothing was moved; try again.";
  return `Nothing was moved: ${text}`;
}

export async function transferSession(
  params: { sessionId: string; toStationId: string; reason?: string },
  transfer: (params: { sessionId: string; toStationId: string; reason?: string }) => Promise<void>,
): Promise<TransferResult> {
  try {
    await transfer(params);
    return { ok: true };
  } catch (err) {
    return { ok: false, message: transferErrorMessage(err) };
  }
}

interface TransferEnd {
  type: string;
  deviceTypeName?: string;
  /** The running session's rate label (sessions only). */
  billing?: string;
}

/**
 * Why a session can't move to this station, or null when it can (QA H6,
 * 2026-10-03). A session keeps its rate when it moves, so a PS5-only rate
 * used to carry on billing a PC. Moving now has to stay within the station
 * types the rate is set for; sessions with no matching card (services,
 * deleted cards) move freely.
 */
export function transferBlockReason(
  from: TransferEnd,
  to: TransferEnd,
  rateCards: RateCard[],
): string | null {
  const card = rateCardFor(from.billing, rateCards, from.deviceTypeName ?? from.type);
  if (!card || cardAppliesTo(card, to)) return null;
  return `${card.label} isn't set for ${to.deviceTypeName ?? to.type}`;
}
