/**
 * The guest list of every running session, plus the actions that change it.
 * Rules live in guests.ts (pure, tested); this hook only holds the state and
 * talks to Supabase.
 *
 * The server bills by sessions.player_count, so it stays the source of truth:
 * a guest is only really added/removed once the RPC succeeds -- removal waits
 * for it; an add is shown optimistically and reconciled by hydrate().
 */
import { useCallback, useState } from "react";
import { toast } from "sonner";

import { supabase } from "@/lib/supabase";

import {
  canAddGuest,
  guestCapMessage,
  hydrateGuests,
  type DbGuests,
  type GuestsByStation,
  type Player,
} from "./guests";

export type RemoveGuestResult =
  /** Gone on the server and on screen. */
  | "removed"
  /** No such guest at that position. */
  | "missing"
  /** Guest has no database row yet (still saving); nothing was changed. */
  | "not-saved"
  /** The server refused; nothing was changed. */
  | "failed";

export function useSessionGuests(opts: {
  /** Live session id for a station. */
  sessionIdFor: (stationId: string) => string;
  /** Most people (primary included) this station's rate allows. */
  capFor: (stationId: string) => number;
}) {
  const [sessionPlayers, setSessionPlayers] = useState<GuestsByStation>({});

  /** Replace guest lists with what the database says (see hydrateGuests). */
  const hydrate = useCallback((active: ReadonlyMap<string, DbGuests>) => {
    setSessionPlayers((prev) => hydrateGuests(active, prev));
  }, []);

  const clearGuests = useCallback((stationId: string) => {
    setSessionPlayers((prev) => ({ ...prev, [stationId]: [] }));
  }, []);

  /** The people added on the start form, already saved on the server (they have ids). */
  const seedGuests = useCallback((stationId: string, guests: Player[]) => {
    setSessionPlayers((prev) => ({ ...prev, [stationId]: guests }));
  }, []);

  /** A transfer: the guests follow the session to the new station. */
  const moveGuests = useCallback((fromId: string, toId: string) => {
    setSessionPlayers((prev) => ({ ...prev, [toId]: prev[fromId] ?? [], [fromId]: [] }));
  }, []);

  /** Returns false (with a toast) when the rate's player cap is reached. */
  const addGuest = (stationId: string, player: Player): boolean => {
    if (!canAddGuest(sessionPlayers[stationId]?.length ?? 0, opts.capFor(stationId))) {
      const m = guestCapMessage(opts.capFor(stationId));
      toast.error(m.title, { description: m.description });
      return false;
    }
    const sessionId = opts.sessionIdFor(stationId);
    setSessionPlayers((prev) => ({ ...prev, [stationId]: [...(prev[stationId] ?? []), player] }));
    try {
      supabase
        .rpc("add_session_player", {
          p_session_id: sessionId,
          p_name: player.name,
          p_phone: player.phone ?? null,
        })
        .then(({ data, error }: { data: { player_id?: string } | null; error: unknown }) => {
          if (error) {
            console.warn("[Supabase] add_session_player failed, using local state:", error);
            return;
          }
          // Billing (extra-player surcharge) reads sessions.player_count server-side, which this
          // RPC increments — the DB id below is only needed so a later remove can undo it there too.
          if (data?.player_id) {
            setSessionPlayers((prev) => ({
              ...prev,
              [stationId]: (prev[stationId] ?? []).map((p) =>
                p === player ? { ...p, id: data.player_id } : p,
              ),
            }));
          }
        });
    } catch (err) {
      console.warn("[Supabase] add_session_player failed, using local state:", err);
    }
    return true;
  };

  /**
   * Server first: the guest leaves the screen only after remove_session_player
   * succeeds, so a failed call can never leave the bill counting someone the
   * screen no longer shows.
   */
  const removeGuest = async (stationId: string, index: number): Promise<RemoveGuestResult> => {
    const player = sessionPlayers[stationId]?.[index];
    if (!player) return "missing";
    if (!player.id) {
      toast.error("Can't remove this guest yet", {
        description: "It's still saving. Try again in a moment.",
      });
      return "not-saved";
    }
    const { error } = await supabase.rpc("remove_session_player", {
      p_session_id: opts.sessionIdFor(stationId),
      p_player_id: player.id,
    });
    if (error) {
      console.warn("[Supabase] remove_session_player failed:", error);
      toast.error("Couldn't remove the guest", { description: "Nothing was changed. Try again." });
      return "failed";
    }
    setSessionPlayers((prev) => ({
      ...prev,
      [stationId]: (prev[stationId] ?? []).filter((p) => p.id !== player.id),
    }));
    toast.success(`${player.name} removed`);
    return "removed";
  };

  return { sessionPlayers, hydrate, clearGuests, seedGuests, moveGuests, addGuest, removeGuest };
}
