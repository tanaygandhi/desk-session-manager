import { istDateKey } from "@/lib/time";
import type { SheetConnection } from "./api";

/**
 * What the analytics sheet card shows, and when the monthly prompt is due.
 * Pure, so the rules are tested apart from the screens.
 */

export type SheetState =
  /** Google isn't set up for BYOB yet: only Download CSV works. */
  | "unavailable"
  | "not-connected"
  /** Connected, but the last test failed: show why, offer Test again / Change sheet. */
  | "check-failed"
  /** Connected and tested: the main button is FILL SHEET. */
  | "connected";

export function sheetState(googleReady: boolean, conn: SheetConnection | null): SheetState {
  if (!conn) return googleReady ? "not-connected" : "unavailable";
  if (conn.lastTestOk === false) return "check-failed";
  return "connected";
}

/** "2026-12" for a moment, in India time. */
export function istMonthKey(at: Date): string {
  return istDateKey(at).slice(0, 7);
}

/**
 * The 1st-of-month "connect a new sheet?" prompt: due for an owner or
 * manager, at a venue with a sheet connected, once a new month has started
 * and nobody at the venue has answered it (or connected a sheet) this month.
 */
export function monthlyPromptDue(
  conn: SheetConnection | null,
  role: string | null | undefined,
  at: Date = new Date(),
): boolean {
  if (!conn || (role !== "owner" && role !== "manager")) return false;
  return (conn.promptMonth ?? "") < istMonthKey(at);
}
