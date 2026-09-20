/**
 * Pure rules for the guests (extra players) on a running session. No React, no
 * Supabase -- the stateful side lives in use-session-guests.ts. The server
 * bills by sessions.player_count, so these rules exist to keep what the screen
 * shows identical to what will be billed.
 */

export interface Player {
  name: string;
  phone?: string;
  isPrimary: boolean;
  /** DB id from session_players, once the add has round-tripped to Supabase. */
  id?: string;
}

/** The guest-related columns of an active session row. */
export interface DbGuests {
  /** Head count including the primary customer. */
  player_count?: number | null;
  session_players?: { id: string; player_name: string; player_phone?: string | null }[] | null;
}

/** Guests by station id: the station's guests other than the primary customer. */
export type GuestsByStation = Record<string, Player[]>;

/** Room for another person? `cap` counts everyone, primary included. */
export function canAddGuest(currentGuests: number, cap: number): boolean {
  return 1 + currentGuests < cap;
}

/** The toast to show when a guest can't be added. */
export function guestCapMessage(cap: number): { title: string; description: string } {
  return cap <= 1
    ? {
        title: "This rate is for one person",
        description: "Turn on multi-player for this rate card in Settings to add guests.",
      }
    : {
        title: `Maximum ${cap} players on this rate`,
        description: "Raise the card's max players in Settings to add more.",
      };
}

/**
 * Rebuild the guest lists from the database's active sessions.
 *
 * The list used to live only in browser memory, so a reload, republish or
 * second device forgot every guest and priced the session as one player while
 * the server still had them all. Rules:
 *  - rows come from session_players;
 *  - if the server's player_count says there are more people than rows (rows
 *    lag the count), pad with placeholders so the head count still matches;
 *  - keep the local list instead when it's longer -- an optimistic add that
 *    hasn't round-tripped yet must not vanish on a refresh.
 * Stations without an active session get no entry.
 */
export function hydrateGuests(
  active: Iterable<[string, DbGuests]>,
  prev: GuestsByStation,
): GuestsByStation {
  const next: GuestsByStation = {};
  for (const [stationId, session] of active) {
    const fromDb: Player[] = (session.session_players ?? []).map((p) => ({
      id: String(p.id),
      name: p.player_name,
      phone: p.player_phone ?? undefined,
      isPrimary: false,
    }));
    const want = Math.max(0, Number(session.player_count ?? 1) - 1);
    while (fromDb.length < want) {
      fromDb.push({ name: `Guest ${fromDb.length + 2}`, isPrimary: false });
    }
    const local = prev[stationId] ?? [];
    next[stationId] = fromDb.length >= local.length ? fromDb : local;
  }
  return next;
}
