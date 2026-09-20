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
    id: "2026-09-21-online-booking",
    date: "2026-09-21",
    title: "Customers can book online",
    body: "Share your booking link and customers can pick a day, time and station themselves, with no login. Stations already booked for that time are greyed out, and bookings need at least 15 minutes' notice. New requests show up under the bell at the top with a pulsing dot. Open it to confirm or decline each one, or to copy your link. In Concurrent logins, tap a row to see what that login did.",
  },
  {
    id: "2026-09-21-concurrent-logins",
    date: "2026-09-21",
    title: "See who is logged in",
    body: "A new Concurrent logins button sits next to the theme switch at the top. It shows how many people are signed in to your business right now, and opens a list with each person's name, role, device, sign-in time and when they were last active, plus everyone who was in over the last 24 hours. Use it to spot a shared PIN or an unexpected device.",
  },
  {
    id: "2026-09-20-guests-fnb-heatmap",
    date: "2026-09-20",
    title: "Guests, F&B and the heatmap",
    body: "You can now remove a guest from a session: open the station and tap the X on their name. Guests are limited to the number of players your rate allows (a rate with multi-player off is for one person). Sold-out F&B items now move to the end of the list, and the utilization heatmap uses clearer colors so busy hours actually stand out.",
  },
  {
    id: "2026-09-20-pricing-print-time",
    date: "2026-09-20",
    title: "Fixed live pricing, GST, receipts and times",
    body: "The running total now follows the number of players, and a station uses the rate meant for its device (for example the PS5 and PC versions of a rate that share a name). Turning off Charge tax on bills now saves the moment you switch it. Receipts print on one page instead of a page followed by blank ones, and times on invoices and receipts, and today's totals, now follow India time whatever the computer's clock says.",
  },
  {
    id: "2026-09-20-search-user-table",
    date: "2026-09-20",
    title: "Search User is now a table",
    body: "Customers are listed in a table you can scan quickly: Name, Phone, Plan, Visits, Spent, Points and Last visit. Click the Name, Visits, Spent or Points heading to sort, and click a row to open the customer just like before.",
  },
  {
    id: "2026-09-16-nav",
    date: "2026-09-16",
    title: "Reorganized the sidebar",
    body: "Stations and Session History are now one tab with a Live/History switch instead of two separate sections. Rewards moved up with the rest of the main menu, and there's a new Search User tool for looking up any customer by name or mobile number, with a full customer export.",
  },
  {
    id: "2026-09-16-shifts",
    date: "2026-09-16",
    title: "Assign a shift to any staff member",
    body: "Owners and managers can now start a shift on behalf of a staff member who hasn't logged in with their own PIN yet, instead of it always defaulting to whoever's signed in.",
  },
  {
    id: "2026-09-16-menu-items",
    date: "2026-09-16",
    title: "Full menu item management for F&B",
    body: "Settings > Menu Items now supports adding, editing, pricing, and stock updates for every item, plus archiving discontinued ones. F&B stays off by default for new tenants until you turn it on.",
  },
  {
    id: "2026-09-16-rate-cards",
    date: "2026-09-16",
    title: "Rate Cards renamed to Set up price",
    body: "Clearer labels throughout, and every editor now warns you before discarding unsaved changes instead of losing them silently.",
  },
  {
    id: "2026-09-16-bugfixes",
    date: "2026-09-16",
    title: "Fixed GST not staying off, and new staff not showing up",
    body: "Disabling GST now actually stays disabled. Staff added from Settings now appear immediately in the Staff tab instead of only after their first PIN login.",
  },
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
