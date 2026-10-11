import { useSyncExternalStore } from "react";

/** Whether the suggestions box is open (opened from the sidebar or the account menu). */
let open = false;
const listeners = new Set<() => void>();
const set = (next: boolean) => {
  if (next === open) return;
  open = next;
  listeners.forEach((l) => l());
};

export const openSuggestions = () => set(true);
export const closeSuggestions = () => set(false);

export function useSuggestionsOpen() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => open,
    () => false,
  );
}
