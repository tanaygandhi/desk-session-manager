import { describe, expect, it } from "vitest";

import { canAddGuest, guestCapMessage, hydrateGuests, type Player } from "./guests";

const row = (id: string, name: string, phone?: string) => ({
  id,
  player_name: name,
  player_phone: phone ?? null,
});

describe("canAddGuest", () => {
  it("counts the primary customer toward the cap", () => {
    expect(canAddGuest(0, 2)).toBe(true); // primary + 1 = 2 of 2
    expect(canAddGuest(1, 2)).toBe(false); // already 2 of 2
    expect(canAddGuest(2, 4)).toBe(true); // 3 of 4 -> room for one more
    expect(canAddGuest(3, 4)).toBe(false);
  });

  it("a one-person rate never takes a guest, an uncapped rate always does", () => {
    expect(canAddGuest(0, 1)).toBe(false);
    expect(canAddGuest(50, Number.POSITIVE_INFINITY)).toBe(true);
  });
});

describe("guestCapMessage", () => {
  it("explains a one-person rate differently from a multi-player limit", () => {
    expect(guestCapMessage(1).title).toBe("This rate is for one person");
    expect(guestCapMessage(4).title).toBe("Maximum 4 players on this rate");
    expect(guestCapMessage(4).description).toMatch(/max players/i);
  });
});

describe("hydrateGuests", () => {
  it("rebuilds guests from the database rows", () => {
    const out = hydrateGuests(
      [["st1", { player_count: 3, session_players: [row("a", "Ravi", "999"), row("b", "+1")] }]],
      {},
    );
    expect(out.st1).toEqual([
      { id: "a", name: "Ravi", phone: "999", isPrimary: false },
      { id: "b", name: "+1", phone: undefined, isPrimary: false },
    ]);
  });

  it("pads with placeholders when the server count is ahead of the rows", () => {
    const out = hydrateGuests(
      [["st1", { player_count: 4, session_players: [row("a", "Ravi")] }]],
      {},
    );
    expect(out.st1.map((p) => p.name)).toEqual(["Ravi", "Guest 3", "Guest 4"]);
    expect(out.st1.filter((p) => p.id)).toHaveLength(1); // placeholders have no id
  });

  it("treats a session with no guests as an empty list (not missing)", () => {
    expect(hydrateGuests([["st1", { player_count: 1 }]], {}).st1).toEqual([]);
    expect(hydrateGuests([["st1", {}]], {}).st1).toEqual([]);
  });

  it("keeps a longer local list (an add that hasn't round-tripped yet)", () => {
    const local: Player[] = [
      { id: "a", name: "Ravi", isPrimary: false },
      { name: "Just added", isPrimary: false },
    ];
    const out = hydrateGuests([["st1", { player_count: 2, session_players: [row("a", "Ravi")] }]], {
      st1: local,
    });
    expect(out.st1).toBe(local);
  });

  it("prefers the database once it has caught up", () => {
    const local: Player[] = [{ name: "Just added", isPrimary: false }];
    const out = hydrateGuests(
      [["st1", { player_count: 2, session_players: [row("a", "Just added")] }]],
      { st1: local },
    );
    expect(out.st1[0].id).toBe("a");
  });

  it("drops stations that have no active session", () => {
    const out = hydrateGuests([["st1", { player_count: 1 }]], {
      st1: [],
      gone: [{ name: "stale", isPrimary: false }],
    });
    expect(Object.keys(out)).toEqual(["st1"]);
  });
});
