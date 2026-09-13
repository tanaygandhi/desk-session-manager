import { WHATS_NEW_ENTRIES } from "./updates";

const LAST_SEEN_KEY = "byob_whats_new_last_seen_id";

export function getLastSeenId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(LAST_SEEN_KEY);
  } catch {
    return null;
  }
}

export function hasUnseenUpdates(): boolean {
  const latest = WHATS_NEW_ENTRIES[0];
  if (!latest) return false;
  return getLastSeenId() !== latest.id;
}

export function markUpdatesSeen() {
  const latest = WHATS_NEW_ENTRIES[0];
  if (!latest) return;
  try {
    localStorage.setItem(LAST_SEEN_KEY, latest.id);
  } catch {
    // localStorage unavailable -- worst case the dot reappears next session
  }
}
