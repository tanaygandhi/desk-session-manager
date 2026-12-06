import { describe, expect, it } from "vitest";

import {
  MAX_PLAYER_BUTTONS,
  clampPlayers,
  extraPlayerNames,
  playerButtons,
} from "./players-choice";

describe("playerButtons", () => {
  it("shows 1..the highest card limit", () => {
    expect(playerButtons([1, 4, 2])).toEqual([1, 2, 3, 4]);
  });

  it("shows nothing when every card is single-player", () => {
    expect(playerButtons([1, 1])).toEqual([]);
    expect(playerButtons([])).toEqual([]);
  });

  it("ignores 'no cap' (no card) and caps the number of buttons", () => {
    expect(playerButtons([Infinity])).toEqual([]);
    expect(playerButtons([Infinity, 3])).toEqual([1, 2, 3]);
    expect(playerButtons([20])).toHaveLength(MAX_PLAYER_BUTTONS);
  });
});

describe("clampPlayers", () => {
  it("keeps the choice within the selected card's limit", () => {
    expect(clampPlayers(4, 2)).toBe(2);
    expect(clampPlayers(3, 6)).toBe(3);
    expect(clampPlayers(3, 1)).toBe(1);
  });

  it("is at least 1 and leaves an uncapped choice alone", () => {
    expect(clampPlayers(0, 4)).toBe(1);
    expect(clampPlayers(NaN, 4)).toBe(1);
    expect(clampPlayers(5, Infinity)).toBe(5);
  });
});

describe("extraPlayerNames", () => {
  it("names everyone after the customer", () => {
    expect(extraPlayerNames(1)).toEqual([]);
    expect(extraPlayerNames(3)).toEqual(["Player 2", "Player 3"]);
  });
});
