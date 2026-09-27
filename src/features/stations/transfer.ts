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
