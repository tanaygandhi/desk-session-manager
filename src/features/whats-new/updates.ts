export interface WhatsNewEntry {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  body: string;
}

/**
 * Newest first. Add a new entry here whenever you ship something staff should
 * know about -- the bell in the header picks it up automatically.
 */
export const WHATS_NEW_ENTRIES: WhatsNewEntry[] = [
  {
    id: "2026-09-13-encryption",
    date: "2026-09-13",
    title: "Customer data is now encrypted at rest",
    body: "Names, phone numbers, and emails saved against a customer profile are now stored encrypted in the database.",
  },
  {
    id: "2026-09-13-bugfixes",
    date: "2026-09-13",
    title: "Fixed paused sessions, split payments, and invoice totals",
    body: "Paused sessions no longer disappear on reload, split payments keep the amount you type instead of overwriting it, and invoice totals now always match what you charged at checkout.",
  },
  {
    id: "2026-09-11-checkin",
    date: "2026-09-11",
    title: "Stale tab detection",
    body: "If you leave a BYOB tab open across a deploy, you'll now get a prompt to refresh so you're never billing on an old version of the app.",
  },
];
