/**
 * The "Players" buttons on the start-session form (1P, 2P, 3P ...). Pure rules,
 * no React: the form shows the buttons, the dashboard adds the extra people
 * through add_session_player once the session exists (the server bills by
 * sessions.player_count, which that RPC raises).
 */

/** No more buttons than this, however high a card's max players is. */
export const MAX_PLAYER_BUTTONS = 8;

/**
 * The buttons to show: 1..the highest max players among this station's
 * cards, or none when every card is single-player (nothing to choose).
 * `caps` are per-card limits (maxPlayersForCard); Infinity (no card) is ignored.
 */
export function playerButtons(caps: readonly number[]): number[] {
  const finite = caps.filter((c) => Number.isFinite(c) && c >= 1).map((c) => Math.floor(c));
  const top = Math.min(MAX_PLAYER_BUTTONS, finite.length ? Math.max(...finite) : 1);
  if (top <= 1) return [];
  return Array.from({ length: top }, (_, i) => i + 1);
}

/** The chosen count, kept within the selected card's limit (at least 1). */
export function clampPlayers(players: number, cap: number): number {
  const n = Math.max(1, Math.floor(players) || 1);
  return Number.isFinite(cap) ? Math.min(n, Math.max(1, Math.floor(cap))) : n;
}

/** Names for the people after the customer: "Player 2", "Player 3" ... */
export function extraPlayerNames(players: number): string[] {
  const n = Math.max(1, Math.floor(players) || 1);
  return Array.from({ length: n - 1 }, (_, i) => `Player ${i + 2}`);
}
