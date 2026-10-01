import { useSyncExternalStore } from "react";

/**
 * Which branch this browser tab is working in (multi-location, 2026-10-01).
 *
 * The database decides the branch from the `x-byob-branch` header the app's
 * Supabase client adds to every request (see src/lib/supabase.ts), and checks
 * the signed-in user really belongs to that branch's business. `null` = the
 * home branch (no header), which is exactly how BYOB worked before branches.
 *
 * Kept per tab (sessionStorage, survives a refresh) so two tabs can be in two
 * branches; the last choice is also remembered per user (localStorage) for the
 * next new tab. Must not import the Supabase client (it imports this).
 */

export const BRANCH_HEADER = "x-byob-branch";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface State {
  userId: string | null;
  branchId: string | null;
}

let state: State = { userId: null, branchId: null };
const listeners = new Set<() => void>();

const keyFor = (userId: string) => `byob_branch_${userId}`;

function read(storage: () => Storage, key: string): string | null {
  try {
    const v = storage().getItem(key);
    return v && UUID.test(v) ? v : null;
  } catch {
    return null;
  }
}

function write(storage: () => Storage, key: string, value: string | null) {
  try {
    if (value) storage().setItem(key, value);
    else storage().removeItem(key);
  } catch {
    // storage unavailable: the choice just won't survive a refresh
  }
}

function emit(next: State) {
  if (next.userId === state.userId && next.branchId === state.branchId) return;
  state = next;
  listeners.forEach((l) => l());
}

/** The active branch for this tab, or null for the home branch. */
export const activeBranchId = () => state.branchId;

/**
 * Called when the signed-in user is known (or null when signed out): restores
 * this tab's branch, else the user's last branch. Another user's choice on the
 * same device is never used.
 */
export function loadActiveBranch(userId: string | null) {
  if (!userId) return emit({ userId: null, branchId: null });
  if (userId === state.userId) return;
  const key = keyFor(userId);
  const branchId =
    typeof window === "undefined"
      ? null
      : (read(() => window.sessionStorage, key) ?? read(() => window.localStorage, key));
  emit({ userId, branchId });
}

/** Switch this tab to a branch (null = home branch). */
export function setActiveBranch(branchId: string | null) {
  const id = branchId && UUID.test(branchId) ? branchId : null;
  if (state.userId && typeof window !== "undefined") {
    write(() => window.sessionStorage, keyFor(state.userId), id);
    write(() => window.localStorage, keyFor(state.userId), id);
  }
  emit({ ...state, branchId: id });
}

export function subscribeActiveBranch(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useActiveBranchId() {
  return useSyncExternalStore(subscribeActiveBranch, activeBranchId, () => null);
}

/** Headers for a request to `url`: the branch header on database (REST / RPC) calls only. */
export function branchHeaderFor(url: string): Record<string, string> {
  const id = state.branchId;
  return id && url.includes("/rest/v1/") ? { [BRANCH_HEADER]: id } : {};
}
