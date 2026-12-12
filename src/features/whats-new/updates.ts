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
    id: "2026-12-12-tv-timers",
    date: "2026-12-12",
    title: "Show session time on your TVs",
    body: "Put BYOB TV on a station's Android TV or Google TV and it shows the booked time over the game: a start banner, a 5-minute alert, a small countdown at the end, and a lock screen when time is up until staff add time. To install: on the TV, open the Downloader app and type desk-session-manager.lovable.app/tv. Then owners and managers scan the code the TV shows with their phone (or type it in Settings > Stations > TV timers > Add a TV). At Start Session, stations with a TV have Time on the TV (Open by default). On the station card, + Time adds 15 min, 30 min or 1 hr. Billing doesn't change.",
  },
  {
    id: "2026-12-06-one-phone-one-customer",
    date: "2026-12-06",
    title: "One phone number, one customer",
    body: "Starting a session with a phone number BYOB already knows now adds the visit to that customer instead of making a new one, even if the name is typed differently. Owners and managers: Customers shows when a phone number is on more than one customer. Open one, check it's the same person, and press Merge to move the other's visits, bills, bookings and points across.",
  },
  {
    id: "2026-12-06-players-at-start",
    date: "2026-12-06",
    title: "Pick the number of players when you start a session",
    body: "The Start Session form has Players buttons (1P, 2P, 3P ...) under the customer's name. Tap how many are playing and the rates below show the price for that many. The session starts with them already added, so the bill is right from the first minute. Rates for one person grey out the extra buttons. You can still add or remove people from the station card later. Also: PS5 on projector is now charged for at least 1 hour, like GTA Special.",
  },
  {
    id: "2026-12-06-sales-sheet",
    date: "2026-12-06",
    title: "Analytics: fill your monthly sales sheet",
    body: "Owners and managers: Analytics has a Monthly sales sheet card. Connect your Google Sheet once (sign in with Google and pick the sheet), press Test connection, then FILL SHEET to put this month's bills into the day tabs. Rows you typed by hand are kept, and you can fill again any time. No Google? Download CSV gives the same columns. On the 1st of each month BYOB asks whether to connect a new sheet.",
  },
  {
    id: "2026-12-06-updated-pricing",
    date: "2026-12-06",
    title: "New prices, happy hours, and old bills kept as Legacy",
    body: "Venues on the Updated Pricing System bill by player count and time blocks: 1 hr 30 min is charged as 1 hr + 30 min, whichever mix is cheapest. Sessions started in happy hours show a Happy hrs chip and use the happy-hours price; on a holiday, tap the happy-hours pill on Stations to switch them off for the day. Sim + VR keeps the VR station busy too. Invoices has Updated pricing and Legacy billing tabs: older bills keep their totals and show as INV-L-0001 (search the old number too); new bills start at INV-N.",
  },
  {
    id: "2026-11-03-2fa-10-dec",
    date: "2026-11-03",
    title: "Two-factor sign-in: required from 10 December",
    body: "Owners can press \u201cNot now\u201d at sign-in again until 9 December. From 10 December, owner accounts need an authenticator app code to open BYOB. Set it up any time in Settings > Security: scan the QR code with Google Authenticator or Microsoft Authenticator, then type the 6-digit code it shows.",
  },
  {
    id: "2026-10-25-time-off",
    date: "2026-10-25",
    title: "Staff time off and closed days",
    body: "Staff now has a Who's in card: who's in today, the week's roster with hours on shift, and what's coming up. Owners and managers can add time off (leave, sick, holiday), set each person's weekly days off, and mark days the venue is closed. Nobody can book a closed day online or at the counter. Starting a shift for someone marked off asks first.",
  },
  {
    id: "2026-10-25-hour-ending-light",
    date: "2026-10-25",
    title: "A red light when an hour is about to end",
    body: "From the 59th minute of each hour (the 29th on half-hour prices), a red light runs round the session's card until the next hour is charged, and the card counts down the seconds. Check with the customer whether they're carrying on before it charges.",
  },
  {
    id: "2026-10-25-analytics-compare",
    date: "2026-10-25",
    title: "Analytics: pick any dates, and compare two periods",
    body: "Use the calendar button next to the ranges to look at any day, or any run of days. Compare puts two periods side by side, e.g. this month against the same days last month, with the change on every figure. The F&B view now also shows how many sessions bought food or drink, counter sales and sales by category.",
  },
  {
    id: "2026-10-25-analytics-month-fnb",
    date: "2026-10-25",
    title: "Analytics: This Month, and F&B sales",
    body: "Analytics and Staff have a new This Month range: from the 1st to today, compared with the same days last month. In Analytics, switch from Overview to F&B to see food and drink revenue, items sold and your top 5 items.",
  },
  {
    id: "2026-10-11-phones",
    date: "2026-10-11",
    title: "Easier on phones",
    body: "On a phone, the F&B Checkout button now sits above the bottom bar (before, tapping it opened Invoices). The bottom bar and menu button are easier to tap, Settings tabs are one row you can swipe, and the light/dark switch is in the account menu.",
  },
  {
    id: "2026-10-11-per-session-cards",
    date: "2026-10-11",
    title: "Per-session prices, and timers for service venues",
    body: "A rate card can now be priced per session: it charges once, however long the customer stays, and its card on Stations shows \u201cper session\u201d with no Pause button. Pick \u201cper session (no timer)\u201d as the unit in Settings > Rate Cards. Salons and other service venues can now also start a session on a rate card (for example a chair by the hour), and still add services to it. Wording now fits every kind of venue: Search User is now Customers, and \u201cdevice\u201d is now \u201cstation type\u201d. Free stations are now listed one line per type (PS5, PC, ...), so you can find a free one at a glance. Two-factor sign-in for owners is now required from 1 November instead of 16 October.",
  },
  {
    id: "2026-10-05-plans",
    date: "2026-10-05",
    title: "Your plan, at a glance",
    body: "BYOB now has three plans: Free, Delta and Sigma. The badge next to your branch name shows which one this branch is on. Tap it to see what's included, or compare all three in Settings > Plan. Every venue that was already using BYOB is on Sigma, so nothing has changed for you.",
  },
  {
    id: "2026-10-04-booking-alerts",
    date: "2026-10-04",
    title: "Get an alert for every online booking",
    body: "BYOB can alert this device the moment a customer books online, even when BYOB isn't the open tab. Turn it on once on each counter device:\n1. Click the bell at the top. While alerts are off it shows a pulsing red dot.\n2. Tap \u201cTurn on booking alerts\u201d.\n3. Choose Allow when your browser asks.\nBrowser blocked it? Click the icon left of the web address, set Notifications to Allow, then reload.\nOn iPhone or iPad, first add BYOB to your home screen (Share \u2192 Add to Home Screen) and open it from there.",
  },
  {
    id: "2026-10-03-tidier-screens",
    date: "2026-10-03",
    title: "Tidier amounts and screens",
    body: "Every amount is now written the same way, e.g. ₹1,20,000 and ₹389.40 (invoices keep ₹1,416.00). Revenue in Analytics shows a bar per day, and small changes like −0.4% are grey instead of red. Bill buttons are easier to read and tap, the card's + Item button is now + F&B, and the app follows your device's reduce-motion setting.",
  },
  {
    id: "2026-10-03-safer-cancel",
    date: "2026-10-03",
    title: "Cancelling a session now asks first",
    body: "Cancel Session (no charge) now shows what is being written off and asks why before it cancels, and you can Undo it for a few seconds afterwards. Owners can set an amount in Settings > Staff above which a cancel needs an owner or manager PIN. The shift summary lists cancels separately, with their reasons, instead of counting them as sessions.",
  },
  {
    id: "2026-10-03-bookings-addons-shifts",
    date: "2026-10-03",
    title: "Safer bookings, clearer add-ons and shifts",
    body: 'Bookings with "Any station" now take a free station of that type, and are refused when none is free or the time has passed. Checking in a booking opens Start Session for its station with the customer filled in. Add-on sales show the price with tax before you confirm, use each service\'s own tax rate, and end with a receipt. When you end a shift you can enter the cash in the drawer, and the summary shows any shortfall. The shift button warns when a shift has been open over 12 hours.',
  },
  {
    id: "2026-10-03-menu-and-rates",
    date: "2026-10-03",
    title: "Menu items and rate cards, tidied up",
    body: "Menu items with no stock count can now be sold (they used to show Out of stock); leave Stock blank to sell an item without counting it. The stock + and − buttons are bigger and keep up with quick taps. Happy Hour only accepts real hours, a rate card with no station type ticked is offered on every type, and Transfer won't move a session to a station its rate isn't set for. Prices show both decimals, e.g. ₹2.50.",
  },
  {
    id: "2026-10-03-percent-discount",
    date: "2026-10-03",
    title: "% discounts now cover the whole bill",
    body: "A % discount used to come off the session charge only, so 5% off a bill with ₹100 of play and ₹1,380 of food took off just ₹5. It now comes off the whole bill, food and drink included: ₹74 in that example. ₹ discounts work as before.",
  },
  {
    id: "2026-10-03-stations-board",
    date: "2026-10-03",
    title: "A faster Stations screen",
    body: "Each session now shows the amount to collect, with GST included, as its biggest number, plus what the next block will add and when. Sessions left running over 6 hours come first. Bill, Pause and Item are bigger buttons, and free stations sit in one strip with a Start button each. Shift, Add-ons and Transfer are at the top, and today's revenue is still hidden until you tap the eye.",
  },
  {
    id: "2026-10-02-analytics-adds-up",
    date: "2026-10-02",
    title: "Analytics now counts every sale",
    body: "Revenue now includes food and drink sold at the counter without a session, and anything billed outside a session. The F&B Revenue tile shows food and drink (it was showing something else), New Customers counts the customers you added, and the Today chart counts each bill once instead of once for every hour it ran. Numbers refresh every 5 minutes. Past days have been recalculated.",
  },
  {
    id: "2026-10-02-shift-totals",
    date: "2026-10-02",
    title: "Shift totals that match your cash drawer",
    body: "The shift panel now shows revenue, sessions, cash, UPI and card as you go, refreshing every 20 seconds, and the end-of-shift summary shows the same numbers. Everything billed while the shift was open counts, including counter sales and each part of a split bill. Food and drink also stays on a station's running total after a transfer or a refresh.",
  },
  {
    id: "2026-10-02-long-sessions",
    date: "2026-10-02",
    title: "Warning for sessions left running",
    body: "A session running over 6 hours turns its card rose with a striped top edge (red after 12 hours), and a banner at the top of Stations lists them. Open one to end or bill it, or tap Still playing to hide it from the banner for 2 hours. Paused time doesn't count.",
  },
  {
    id: "2026-10-02-suggestions",
    date: "2026-10-02",
    title: "Suggestions box",
    body: "Have an idea, a problem or something you like? Tap the lightbulb in the sidebar, or Send a suggestion in your account menu. It goes straight to the BYOB team.",
  },
  {
    id: "2026-10-01-branches",
    date: "2026-10-01",
    title: "Run more than one branch",
    body: "The coloured pill next to BYOB shows which branch you're in; tap it to switch. Add a branch from the pill or Settings > Branches: you can copy your current branch's stations, prices, menu and settings, or start fresh. Each branch has its own staff PINs, bills and invoice numbers. Give each branch a name in Settings > Business Profile.",
  },
  {
    id: "2026-10-01-screens-heatmap",
    date: "2026-10-01",
    title: "Refresh keeps your place",
    body: "Each screen now has its own web address, so refreshing the page keeps you where you were and the browser's Back button goes to the previous screen. The heatmap and peak hours now show late nights after 11 PM too.",
  },
  {
    id: "2026-09-29-india-time",
    date: "2026-09-29",
    title: "Analytics on India time, clearer bills and errors",
    body: "Analytics days and busy hours now follow India time. On the bill, the split payment shows what's still to collect, discount boxes explain when an amount is capped, and a zero bill asks before closing. Error messages are now plain English, and long business names no longer push the receipt off the screen.",
  },
  {
    id: "2026-09-27-two-factor",
    date: "2026-09-27",
    title: "Two-factor sign-in for owners",
    body: "Owners can protect their account with an authenticator app code (Settings > Security). It becomes required from 16 October. Password-reset links now always ask for a new password before opening BYOB.",
  },
  {
    id: "2026-09-23-safety",
    date: "2026-09-23",
    title: "Safer PINs and transfers",
    body: "The default owner PIN 1234 has been removed, so set your own PIN in Settings > Staff. Transferring a session between stations now saves reliably, and Cancel (no charge) closes a session at zero.",
  },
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
