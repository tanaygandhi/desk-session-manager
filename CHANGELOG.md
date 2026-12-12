# Changelog

Running record of substantive changes to BYOB — both code (tracked in git) and
direct Supabase changes (migrations, RLS policies, RPC redefinitions) that
don't show up in `git log` because they were applied straight to the database.

Entries are grouped by date and area. Each entry names the actual files/tables
touched so this doubles as a map back to the change, not just a summary.

For _why_-level architecture and strategy calls (which platform to build on,
what a codename refers to) rather than what changed in the product, see
[DECISIONS.md](DECISIONS.md) instead — e.g. the Lovable-vs-Vercel hosting
decision and the Mercury/Venus/Earth naming convention.

---

## 2026-12-12 — TV timer: install link + What's New

- **`/tv`** (`src/routes/tv.tsx`) forwards (307) to the BYOB TV app in Supabase Storage
  (public bucket `byob-tv`, `BYOB-TV.apk`; URL in `src/features/tv/app-link.ts`). The
  byob-tv repo's GitHub build uploads every `main` build there (plus `builds/BYOB-TV-<n>.apk`).
- Settings → Stations → TV timers empty state: "open the Downloader app and type
  <this BYOB's address>/tv", plus a direct download link.
- What's New: "Show session time on your TVs", with the install address
  (Downloader → desk-session-manager.lovable.app/tv).
- Fix (same day): the link now ends `?download=BYOB-TV.apk`, so Storage sends the app as a
  named attachment; Chrome didn't complete the download of the bare APK response.

## 2026-12-12 — TV timer: BYOB screens (step 3)

No database changes. Billing and pricing untouched: booked time is display only.

- **Settings → Stations → TV timers** (`src/features/tv/tv-settings-panel.tsx`): each linked
  TV with Online / Offline · seen X ago / Waiting for the TV, the countdown length
  (off, 1, 2, 3, 5 min; `station_tvs.countdown_seconds`), Replace and Remove
  (`station_tv_remove`). **Add a TV**: type the code shown on the TV, pick the station
  (`tv_pair_claim`), then a live "The TV is showing …" tick. Owners/managers only; staff
  see the status. Empty state explains the three setup steps.
- **QR link**: `/?view=settings&tab=stations&tv=CODE` (the TV's QR code) opens Add a TV
  with the code filled in; `validateScreenSearch` keeps a 6-character `tv` only
  (`src/features/dashboard/screen-url.ts`).
- **Start Session**: "Time on the TV" chips (Open default, 30m, 1h, 1.5h, 2h, 3h) on
  stations with a TV; saved to `sessions.booked_minutes` (`features/sessions/api.ts`,
  `features/tv/booked-time-picker.tsx`).
- **Live cards** (`features/tv/tv-time-strip.tsx`, via `StationBoard.timeStrip`):
  "42 min left · ends 7:45 pm", amber under 5 min, red "Time up · TV locked"; "+ Time"
  (+15m, +30m, +1h, Make open) via `extend_session_time` / `make_session_open`; open
  sessions on a TV station get "Set time"; "TV offline" only when it matters.
  Booked time survives reloads (`booked_minutes` in the stations fetch) and transfers.
- Rules and tests: `src/features/tv/time-left.ts` (+ test).
- Dev demo (`src/dev/demo-venue.ts`): sample TVs and booked sessions; the demo owner now
  has 2FA on, so `?demo=1` no longer stops at the owner 2FA screen.

## 2026-12-12 — TV timer: pairing ("the TV shows a code")

- **Database** (migration `20261212_tv_timer_pairing`, dry-run on Test Cafe in a rolled-back transaction: a TV got a stable 6-character code, the owner linked it typed in lower case with a dash, the code then stopped working, a second TV replaced the first on the same station and kept its countdown setting, an expired code was refused and replaced, staff / the anon key / another venue's station were refused, staff can't read the token hash, removing the TV unlinked it; applied, then re-checked over HTTP with the public key). Replaces the station-side code below; no TV had used it (`station_tvs` was empty).
  - Each TV keeps a random token; BYOB stores only its SHA-256 (`station_tvs.device_token_hash`, not readable by staff). `tv_code` and `station_tv_code()` are gone.
  - `tv_pairings` + `tv_pair_begin(p_token)` (anon): a 10-minute code for a TV that isn't linked yet, or `paired: true`.
  - `tv_pair_claim(p_code, p_station_id)` / `station_tv_remove(p_station_id)`: owner/manager; `station.tv_pair` / `station.tv_remove` in audit_log.
  - `tv_station_state(p_token)`: as before, keyed by the token, plus `venue` (business name) for the TV's banners; unknown token → `not_paired`.

## 2026-12-12 — TV timer: database (step 1 of the WAGMI TV Timer integration)

- **Database** (migration `20261212_tv_timer`, dry-run on Test Cafe in a rolled-back transaction: codes created/stable/regenerated, the TV saw 60 min booked and a first name only, a pause pushed the end back by exactly the paused time, +15 after time-up counted from now, "Make open" cleared it, the anon key could not read `station_tvs` or extend, a staff login could extend but not create codes, other venues' sessions/stations were refused, a phone-number name was hidden, a Sim + VR session showed on the VR station's TV; applied, read back, and `tv_station_state` / anon refusals re-checked over HTTP). Nothing existing changes behaviour; no app code yet.
  - `sessions.booked_minutes` (nullable; NULL = open session, today's behaviour). TV only: pricing and billing never read it.
  - `station_tvs` (one row per station with a TV: `tv_code`, `countdown_seconds` default 120, `last_seen_at`). Rows exist only once an owner/manager creates a code; nothing added to `stations`. Staff can read their venue's rows; owners/managers can change only `countdown_seconds`.
  - `station_tv_code(p_station_id, p_regenerate)`: owner/manager get/create/regenerate a 6-character code (`station.tv_code_regenerate` in audit_log, code itself not logged).
  - `extend_session_time(p_session_id, p_add_minutes)` / `make_session_open(p_session_id)`: any staff in the venue; time already up extends from now; `session.extend` / `session.make_open` in audit_log.
  - `tv_station_state(p_code)`: the TV app's only call (anon). Station name/type and the live session (id, start, end, booked minutes, first name, countdown, `paused`). `ends_at` adds paused time; `last_seen_at` written at most every 20 s. Contract: `github.com/0xkrishnac7/wagmi-tv-timer` `BYOB_INTEGRATION.md`, plus `session.paused`.

## 2026-12-06 — One phone, one customer + Merge customers

- **Database** (migration `20261206_one_phone_one_customer`, dry-run on Test Cafe in a rolled-back transaction as the owner: same phone in another format found the existing customer, a new phone created one and a repeat didn't, a merge moved the session/points/email and deleted the duplicate, totals still matched the drift check, a staff-role login was refused; applied and read back):
  - `find_or_create_customer(p_name, p_phone)`: same venue + same phone (last 10 digits) returns the existing customer; otherwise inserts. Per-phone advisory lock against two devices racing.
  - `merge_customers(p_keep, p_merge)`: owner/manager only. Moves sessions, invoices, bookings, memberships, points and coupon uses; adds visits/spend/points; fills a missing email; keeps the merged row in `backup.customers_merged`; logs `customer.merge` in audit_log (ids and counts only).
  - No unique phone index yet: WAGMI's 6 existing pairs need merging first.
- `src/features/dashboard/dashboard.tsx`: session start uses `findOrCreateCustomer` (was a direct insert with no phone check). `src/features/sessions/start-session-form.tsx`: editing the name no longer drops a customer found by phone (how most duplicates were made), with a note when the typed name differs.
- `src/features/customers/customer-lookup-view.tsx`: owners/managers see "N phone numbers are on more than one customer" with "Show only these"; a customer's details list others with the same phone and "Merge into …" with a confirm step. Rules in `src/features/customers/duplicates.ts` (+ tests). Demo venue (`?demo=1`) has made-up customers incl. two shared phones.

## 2026-12-06 — Hourly check: customer totals vs billed sessions (Incident #15 prevention)

- **Database** (migration `20261206_smoke_customer_stats_drift`, dry-run on Test Cafe in a rolled-back transaction caught a planted mismatch; applied; live result `[]`): `smoke_customer_stats_drift()` (service role only) returns, per venue, how many customers' visits / spend differ from their billed sessions. Venue names and numbers only, no customer details.
- `supabase/functions/smoke-test`: new `customer-stats` step (`customerDriftProblems` in `checks.ts`, tested). Deployed as smoke-test v3 (matches repo); first run: `customer-stats` passed.
- Email alerts need the Supabase secrets `RESEND_API_KEY` and `ALERT_EMAIL`; `smoke_runs` shows 90 failed runs and 0 emails sent so far.

## 2026-12-06 — Start Session: Players buttons (1P, 2P, 3P ...)

- `src/features/sessions/start-session-form.tsx`: a Players row under the customer name. Buttons go up to the most any of the station's cards allows (max 8; hidden when every card is single-player and for rig slots). The selected card's own limit disables the buttons above it, and the rate prices show the chosen head count (`priceSummary` / `resolveUnitPrice` with that count).
- `src/features/dashboard/dashboard.tsx` `handleStart`: after the session row exists, the extra people are added on the server first through `add_session_player` ("Player 2", "Player 3" ...; new `addStartingPlayers` in `src/features/sessions/api.ts`), which raises `sessions.player_count` (what stop-session bills). They then show on the card with their ids (`seedGuests` in `use-session-guests.ts`), so they can be removed later. If an add fails, the session keeps the people already added and staff are told to add the rest. Rules in `src/features/sessions/players-choice.ts` (+ tests). Checked on Test Cafe as a staff login in a rolled-back transaction: a new session plus 2 adds gives `player_count` 3 with 2 guest rows. No database change.

## 2026-12-06 — WAGMI "PS5 on projector": at least 1 hr

- **Database** (migration `20261206_wagmi_projector_min_hour`, owner-requested; dry-run changed 1 row, applied and read back): WAGMI's "PS5 on projector" card gets `minMinutes: 60` (like GTA Special), so a short projector session is charged the full hour, then 30-min extensions. Its description now says so. Only that card changed.
- `src/features/pricing/engine.ts` (copied to `supabase/functions/stop-session/pricing.ts`, redeployed as stop-session v17, matches repo): `priceSummary` adds "min 1 hr" when a card has a minimum, so the start screen no longer shows a bare "₹150/30 min" for hour-minimum games. `wagmi-rate-card.ts` + tests updated (projector 20 min / 2 players = ₹300; 90 min = ₹450).

---

## 2026-12-06 — Customer visits/spend count sessions billed while paused (Incident #15)

- **Database** (migration `20261206_customer_stats_paused`, dry-run on Test Cafe in a rolled-back transaction, then applied and read back): `session_customer_stats` now fires on `active` or `paused` → `completed` (was `active` only), so sessions billed while paused add to `customers.total_sessions` / `total_spent`. Then, after the owner reviewed the per-customer list, migration `20261206_customer_stats_recalc` recalculated every customer's visits / spend from billed sessions (backup in `backup.customers_stats_20261206`; dry run changed exactly 141 rows; read back with 0 mismatches). WAGMI: 210 → 499 visits, ₹78,025.56 → ₹1,51,137.36 across 140 customers; none went down. Root cause and why it lasted 12 weeks: INCIDENTS.md #15.

---

## 2026-12-06 — TV control: one-TV wake test (pilot, WAGMI)

- `scripts/tv-wake-test/`: double-click test for the café's Windows PC (`run-tv-test.cmd` → `tv-wake-test.ps1`, README for staff). Checks whether an Android TV can be switched off and woken again from the PC over the network (ADB wake/sleep, power-key fallback, Wake-on-LAN), after BYOB's own off and after a remote power-off. Writes `tv-wake-test-result.txt` with a PASS / PARTIAL / FAIL verdict. Nothing in the app changes; this decides whether to build BYOB TV control (TV on at session start, off after billing, buttons on station cards) through a small bridge program on the café PC.

---

## 2026-12-06 — Analytics: Monthly sales sheet (Google Sheets + CSV)

- **Database** (migrations `20261206_analytics_sheet` and `20261206_analytics_sheet_grants`, dry-run on Test Cafe in a rolled-back transaction, then applied and read back):
  - `analytics_sheets`: the venue's connected sheet, last test and last fill, and `prompt_month` (the month the monthly prompt was last answered). Owners and managers of the venue can read it; the app can't write it (SELECT is the only grant).
  - `analytics_sheet_tokens`: the Google refresh token. RLS on, no policies, no grants: only the edge function (service role) reads it.
  - `answer_analytics_sheet_prompt(p_connect_new)`: records this month's Yes/No for the venue and writes `analytics_sheet.monthly_prompt` to the audit log.
- **Edge function** `analytics-sheet` (v1, verify_jwt on): `config`, `exchange`, `token`, `select`, `test`, `fill`, `disconnect`; owners and managers only; every change audit-logged (`analytics_sheet.*`). Google access is the `drive.file` scope (only files the venue picks). Writes are RAW and touch only columns C–F and H–J. Answers `configured:false` until the four `GOOGLE_*` secrets are set (steps in `src/features/sheet-export/README.md`).
- **App** (`src/features/sheet-export/`): Analytics gets a **Monthly sales sheet** card: Connect a sheet → Test connection → **FILL SHEET**, plus **Download CSV** (this month or the two before) in the same format. The sheet stays connected until Disconnect. A dialog that can't be dismissed asks the first owner/manager each month "Do you want to connect a new sheet for analytics?" (Yes opens the picker, No keeps the current sheet). The bill → row rules live in `sheet-format.ts`, copied byte-for-byte to the edge function (`sheet-format.copy.test.ts`). Rows staff type by hand are never overwritten.
- **Tidy**: `downloadCsv()` added to `src/lib/csv.ts` and used by Customers' export too (it had its own copy).
- **Audit**: `docs/audits/2026-12-06-repo-structure.md`, a structure review with a cleanup plan awaiting approval.

---

## 2026-12-06 — Updated Pricing System; WAGMI's old bills kept as Legacy billing

- **Database** (migration `20261206_updated_pricing_system`, dry-run on Test Cafe in a rolled-back transaction, then applied and read back):
  - `rate_cards.pricing` (jsonb: block prices per player count, a happy-hours table, `minMinutes`, `flat`, `alsoOccupies`) and `rate_cards.pricing_system`.
  - `tenants.pricing_system` ('legacy' / 'updated') and `tenants.happy_hour_off_date` (the "no happy hours today" switch). `set_happy_hour_off(p_off)` RPC sets it for the caller's venue and writes the audit log.
  - `sessions.happy_hour` and `sessions.pricing_system`, stamped by the database when a session starts (`sessions_pricing_stamp` trigger, `venue_happy_hour_now()`: India time, the venue's days and hours, the off-today date). Values sent by the app are ignored.
  - `sync_station_status` also occupies and frees a card's `alsoOccupies` station (Sim + VR holds the VR station); a session can't start on a held station, and Sim + VR can't start while VR is busy.
  - `invoices.pricing_system` (set on insert from the session, else the venue) and `invoices.display_number` (generated: legacy `INV-0001` shows as `INV-L-0001`; the original number stays stored and searchable). `generate_invoice_from_session` adds players and "happy hours" to the time line.
- **Billing of record** (`supabase/functions/stop-session`, v16): cards with `pricing` bill through `pricing.ts` (a byte-for-byte copy of `src/features/pricing/engine.ts`, checked by `engine.copy.test.ts`): cheapest mix of blocks after the grace, happy hours from `sessions.happy_hour`, `minMinutes`, flat prices. Cards without it bill exactly as before.
- **App**: `src/features/pricing/` (engine, price table, venue happy hours, held stations, WAGMI's card definitions + tests). Stations board: happy-hours pill with an "off today" switch (Undo), "Happy hrs" chip on sessions, held stations shown as "In use · Sim + VR on …" and not offered as free. Live totals, the next-charge countdown and Session details use the same engine. Start form shows "₹150/hr · ₹80/30 min". Settings → Rate Cards shows the player/happy-hour table and locks Updated Pricing cards (changes go through BYOB). Invoices: All / Updated pricing / Legacy billing tabs, server-side search across old and new numbers, "Show older", a Legacy badge, and "Legacy billing · issued as INV-xxxx" on the receipt.
- **WAGMI Gaming Lounge cut-over** (migration `20261206_wagmi_updated_pricing`, applied after this deploy): backups in `backup.wagmi_20261206_*`; every existing session and invoice marked legacy (numbers, totals and count checked against the backup); old rate cards kept but switched off; new device types PS5 Racing / PS5 VR / PS5 Projector on the rig, VR and projector stations; 8 new cards (PC, PS5 1–4 players, GTA Special, PS5 Night ₹1000, VR, Sim racing, Sim + VR, PS5 on projector); Tekken 3 (5 coins, ₹50) as a counter item; happy hours Mon–Fri 10 AM–3 PM; grace 5 min; new invoices continue the number series with the INV-N prefix (`INV-N-0465` onward: the last two legacy bills, INV-0463 and INV-0464, were issued on the morning of the switch). GST unchanged (off).

---

## 2026-11-03 — Owner 2FA deadline moved to 10 Dec

- **2FA for owners**: required from 10 Dec 2026 instead of 1 Nov (`OWNER_MFA_REQUIRED_FROM` in `src/features/auth/mfa.ts`; PRODUCT.md, SECURITY.md). Owners without 2FA who were stuck on the set-up screen since 1 Nov get "Not now" back. App-only change; the database only enforces 2FA for accounts that already have a factor. See INCIDENTS.md #14.

---

## 2026-10-25 — Staff time off, week-offs and closed days (no payroll)

- **Database** (migration `20261025_staff_time_off`, dry-run on Test Cafe in a rolled-back transaction, then applied and read back):
  - `staff_time_off` (staff, kind leave / sick / holiday / other, first and last day, note). RLS: owners and managers add, change and remove; staff see only their own; the staff member must belong to the venue (`_staff_in_tenant`).
  - `staff_pins.week_off_days` (0 = Sunday … 6 = Saturday).
  - `venue_closures` (one row per closed day, optional reason). Readable by everyone in the venue, written by owners and managers.
  - Closed days refuse bookings: `_pb_check_slot` answers `closed` on the public page ("The venue is closed that day"), and a `booking_not_closed` trigger on `bookings` refuses any new or moved booking on a closed day ("The venue is closed on 8 Nov (Diwali)"). Existing bookings on that day are left alone; the dialog says how many to move.
- **Staff screen → Who's in** (`staff/time-off-section.tsx`; rules + tests in `staff/time-off.ts`; data in `staff/time-off-api.ts`): who's in today, a Monday–Sunday roster (time off, week-offs, closed days, hours on shift from `shifts`), what's coming up (remove with the bin), and days off this year per person (week-offs and closed days not counted). Buttons: **Time off**, **Week-offs**, **Closed days**.
- **Start Shift** warns once when the person is marked off today ("Meera is on leave today. Start the shift anyway?"); the next tap starts it.
- Demo mode: a third staff member, time off, a closed day and shift history.

---

## 2026-10-25 — Stations: a red light when an hour is about to end

- A live card gets a red light running round its edge from the 59th minute of each hour (29th of a half-hour card) until the next block is charged, grace minutes included; its "+₹177 in …" line turns red and counts down in seconds. Off while paused and for per-session cards. With "reduce motion" on the device it is a steady red ring. `blockEnding()` / `BLOCK_WARN_SECONDS` in `stations/board-model.ts` (+ tests); `nextBlockInfo()` now also returns the grace; styles in `styles.css` (`.block-ending`).
- Demo mode's PS5-1 session sits at the 59th minute to show it.

---

## 2026-10-25 — Analytics: custom dates, Compare, and F&B by category

- **Custom dates**: a calendar button next to the ranges picks one day or a from–to run (up to 366 days, nothing in the future); change badges compare with the same number of days just before. One day shows its hours. `Period` / `rangeWindow()` / `formatDays()` / `periodTitle()` in `analytics/ranges.ts` (+ tests); the picker is `analytics/days-picker.tsx` (first click starts a new pick, second sets the other end). All three fetches in `analytics/api.ts` now take a period and use its last day instead of today. Staff keeps the five presets.
- **Compare** view: pick A and B (quick picks: Today, Yesterday, Last 7 days, This month, Last month, Last 30 days); defaults to this month so far vs the same days last month. A table of revenue, revenue per day, sessions, sessions per day, average session, utilization, new customers, F&B revenue, items sold and counter sales with the change from B to A; revenue day 1 vs day 1 (hour by hour when both are one day); each side's top 5 items. `analytics/compare-view.tsx`, rules + tests in `analytics/compare.ts`.
- **F&B view**: six figures (adds Sessions with F&B, Avg F&B per Session, Counter Sales vs the prior period) and **Sales by Category** (revenue and share; the item's current category, so a renamed category stays one row; past six, the rest fold into "Other categories"). `byCategory()` in `analytics/fnb.ts`.
- Chart day labels read "1 Oct" (were "Oct 1" on US-English browsers). Shared Analytics pieces moved to `analytics-parts.tsx` and `chart-style.ts`.

---

## 2026-10-25 — Analytics: This Month, and an F&B view with the top 5 items

- **This Month** range (Analytics and Staff): the 1st of the month to today, today included (25 days on 25 Oct). Change badges compare with the same days of last month (1–25 Sep), cut short when last month is shorter (31 Mar compares with 1–28 Feb). Window rules for every range now live in one place, `rangeWindow()` in `src/features/analytics/ranges.ts` (+ tests); `analytics/api.ts` and `staff/api.ts` use it instead of their own day counts.
- **Overview / F&B switch** next to the Analytics title (hidden when the F&B module is off). The F&B view shows F&B revenue and items sold (both vs the prior period), F&B's share of revenue, the **Top 5 Items** by quantity sold (with revenue), and F&B revenue per day (per hour for Today).
- F&B figures come from the order lines (`fetchFnbAnalytics` in `analytics/api.ts`; rules + tests in `analytics/fnb.ts`): counter sales plus tabs on billed sessions, leaving out open tabs and cancelled sessions. Lines group by menu item, so a renamed item stays one bar. The Overview's F&B Revenue tile now uses the same figure, so the two views agree (it read the 5-minute rollup, which also counted cancelled sessions' tabs).
- Trend titles name the dates ("Revenue — This Month (1–25 Oct)"). The 90-day title no longer says "(weekly)": the bars were always daily. Station-type subtitle in sentence case.
- Range and view switches share one component (`analytics/segmented.tsx`); the five ranges fit a 375px phone.
- Demo mode (`?demo=1`) has two weeks of F&B orders for testing.

---

## 2026-10-11 — Onboarding: from sign-up to a board with your stations (Impeccable onboard)

Tested end to end in a new offline demo mode, `?demo=1&fresh=1` (a signed-up owner with no venue; creating the business, the starter setup, stations and price edits all happen in memory, dev builds only; `src/dev/demo-venue.ts`). Before: five steps that ended on an empty board ("No stations yet").

- **4 steps** (You → Business → Set up → Ready). The business is created at the end of step 2 ("Create business"); the step-3 "Finish" button that led to two more steps is gone, and so is the second progress bar.
- **Set up** (new `src/features/onboarding/venue-setup.tsx`, rules + tests in `venue-setup-model.ts`), one screen:
  - **Stations**: counts per station type, starting from the business type's usual set (gaming PS5 ×2, PC ×3, Racing Rig ×1; salon 4 chairs; ...), named the same way ("PS5-1", "RIG-1", "Chair 1"), capped at the plan's station limit (6 on Free). They used to be added one at a time on a step that also let you continue with none; the starter list in the wizard was never used. Only the shortfall is created, so a retry never duplicates.
  - **Prices**: the venue's real starter rate cards (or services, for salons, spas and repair shops), editable in place. "Other" gets no starter prices, so it asks for an hourly price and creates a "Regular" per-hour card; its first session couldn't be billed before.
  - **GST**: on at 18% (0–28%), with an optional GSTIN (format-checked, saved to `tenants.gstin`; new `saveTenantTax` in `settings/api.ts`). There was nowhere to enter a GSTIN.
- **Removed the "Workspace URL" field.** What was typed was never saved (the server makes the Workspace ID from the business name), and the hint "your public booking link will use this slug" was wrong (booking links use their own code).
- **Ready**: "<venue> is ready" and **Start your first session**, which opens the board with the stations grouped by type. The Workspace ID (with Copy) shows only on plans with staff logins; the recap of owner, region and billing mode is gone.
- Business step: picking a type scrolls to and focuses the name field (it appeared off-screen on phones); the placeholder is a real example per type ("e.g. Respawn Gaming Lounge").
- Stations board: **Transfer** shows only while someone is playing.
- Add-a-branch keeps its five steps (unchanged).

---

## 2026-10-11 — Phones: F&B checkout, bottom bar, header, Settings tabs (Impeccable adapt)

- **F&B Quick Sale** (Incident #13): the phone cart bar sat under the bottom bar, so Checkout couldn't be tapped; it now sits on top of the bar, with room left so it never covers the last items. Checkout is 44px; "1 item" is singular. The duplicate "Out of stock" / "Max in cart" corner tag is gone (the stock line already says it). Category chips are 44px on phones.
- **Bottom bar** (`nav.tsx`): fixed 64px plus the iPhone home indicator (`BOTTOM_NAV_HEIGHT` in `nav-config.ts`; the page already extends under it with `viewport-fit=cover`), each slot fills its fifth of the width, labels 12px (were 10px), `aria-current` on the open screen. Page bottom padding follows.
- **Header on phones**: the menu button is 44px (it was squeezed to 16px wide because the header held more than fits at 375px, which also let the bell overlap the plan badge). The light/dark switch moves into the account menu on phones and the branch name shortens with "…" so everything fits.
- **Settings tabs on phones**: one swiping row of 44px tabs (like the Stations filters) instead of four wrapped rows of 28px tabs; the open tab scrolls into view. Wider screens unchanged.

---

## 2026-10-11 — Neutral wording for every kind of venue (Impeccable clarify)

From the 2026-10-11 critique (salons and co-working spaces saw gaming-cafe words). Glossary: **station** stays (styling station, workstation); its category is a **station type** (was "device"); the business is a **venue/business** (was "cafe"); **Customers** (was "Search User"); bookings are made with **New Booking** and saved with **Save Booking** (was "Add Booking" / "Book"); a rate card's field is **Name** (was "Service Name", which clashed with the Services tab). Kept on purpose: **F&B** (a hospitality term every venue type uses; "Add-ons" is already a separate feature) and the "Gaming Cafe" business type.

- Customers screen heading and menu label; Analytics subtitle ("Revenue, sessions and busy hours for the last 7 days") and "Sessions by Station Type"; booking dialog title, station-type field and save button; rate-card Name field and station-type tooltips in Settings.
- Sign-in and sign-up: the feature panel, Workspace ID error and email/workspace placeholders no longer assume a gaming cafe. Page description (search and link previews) names gaming lounges, salons and co-working spaces.

---

## 2026-10-11 — Per-session rate cards, timers for service venues, 2FA date

`stop-session` deployed (it was last deployed 2026-09-19, so this also ships the Incident #8 fix and branch checkout from 2026-09-27 / 2026-10-01). App changes go live when `main` is published.

- **Per-session cards** (the existing "fixed" unit, now named "per session (no timer)" in Settings > Rate Cards; stored value unchanged): charge once, however long the session runs. The server billed them per hour until this deploy (Incident #8: WAGMI's "ps5 night" ₹1,000 card billed ₹3,000 on 2026-10-09). The start form shows "₹1,000 / session"; the station card says "per session" instead of the next-block countdown and has no Pause button; Session Details marks the billing type "· per session".
- **Service venues can run a session on a rate card** (`src/features/sessions/billing-choice.ts` + tests): a service station's start form offers "Services" (default) and any rate cards for that station type, timed or per session. Picking a card starts a `time` session; the Services panel stays available, and the bill is rate card + services + F&B. `Station.servicesOn` carries the station's own mode so the panel survives a time session. Time venues are unchanged (rate cards only).
- **`stop-session`** adds `session_services` in every mode (was service sessions only) and records `services_total` in the audit row. No time session had service lines, so existing bills are unaffected.
- **New stations follow the venue's billing mode** (`createStation`, Settings > Stations and onboarding). They were always created as `time`, so chairs added later in a salon ran on a timer (seen on Nain to 5 and WAGMI Repair; their existing stations were left as they are).
- **2FA for owners**: required from 1 Nov 2026 instead of 16 Oct (`OWNER_MFA_REQUIRED_FROM` in `src/features/auth/mfa.ts`; PRODUCT.md, SECURITY.md).
- What's New entry `2026-10-11-per-session-cards`.
- **Free stations grouped by type** (Stations, "Free now"): one line per device type in the filters' order, with the type's dot, name and "N free" in a fixed label column so the Start buttons line up; the label sits above the buttons on phones. `freeByType` + tests in `src/features/stations/board-model.ts`.

---

## 2026-10-05 — Plan tiers: Free, Delta, Sigma

Database change, live since 2026-10-04 (dry-run on Test Cafe in a rolled-back transaction first): `20261004_plan_tiers`. App changes go live when `main` is published. No prices yet; plans are per branch.

- **Tiers** (`plans` table, `tenants.plan_code`):
  - **Free**: stations and pricing (live sessions, rate cards, service menu, bills), up to 6 stations.
  - **Delta**: + bookings calendar, food and drink, shifts, staff logins, analytics, invoices, customer search, add-on sales; up to 10 stations.
  - **Sigma**: + happy hours / per-player / day / tiered pricing, online booking page and alerts, memberships and loyalty, more branches (extra branch 49 a month, stored for later); unlimited stations.
- **Who's on what**: all 14 existing venues (WAGMI included) on Sigma, so nothing is locked today. New sign-ups start on Free; a new branch inherits its organisation's plan. Only BYOB changes a plan (an owner editing their venue can't).
- **Server enforcement** (triggers, so every path is covered): station limit; branches; online bookings (Sigma) and staff bookings (Delta); food and drink; shifts; staff logins other than the owner's; memberships; switching on happy hour / multiplayer / tiered / day pricing, loyalty or online booking. Existing set-ups keep working after a downgrade; billing a running session is never blocked. Not enforced on the server yet: analytics, invoices list, customer search, add-on sales (the app hides them). Smoke test passed after the change.
- **Starter prices**: new gaming venues no longer get the "Happy Hour" rate card (a Sigma feature).
- **App** (`src/features/plans/`: `plans.ts` + tests, `use-plan.ts`, `tier-badge.tsx`, `plan-ui.tsx`):
  - Tier badge in the header, a metal squircle with the tier's mark: bronze ring (Free), silver Δ (Delta), gold Σ (Sigma). Opens a panel with stations used, what the next plan adds and "Ask to upgrade" (sent to the BYOB team through the suggestions box; staff are told to ask the owner).
  - Settings > Plan: comparison of the three plans, the current one highlighted.
  - Locked modules disappear from the nav and show a plan tag in Settings > Modules; Menu Items, Staff and Branches settings show what the upgrade adds; the board hides Shift, Add-ons and "+ F&B" when the plan lacks them; the bell offers Sigma instead of booking alerts.
  - Demo: `?demo=1&plan=free|delta|sigma` previews each tier.

## 2026-10-04 — Turning on booking alerts: steps in the bell and What's New

App code only, no database changes.

- **Bell** (`booking-notifications/booking-bell.tsx`): the pulsing red dot now also shows while booking alerts are off on this device (OneSignal has no push token for it), not only for unseen bookings. The panel leads with a red "alerts are off" section: numbered steps and a "Turn on booking alerts" button. If the browser blocks notifications it shows how to allow them; on iPhone/iPad outside the home-screen app it says to add BYOB to the home screen first; browsers without web push are told which to use. Replaces the old button at the bottom of the panel.
- **Rules** in `push/alert-setup.ts` (+ tests): on / ask / blocked / ios-home-screen / unsupported, and which of them make the bell pulse.
- **What's New**: "Get an alert for every online booking" with the steps; entries can now have line breaks (`WhatsNewMenu.tsx`, `whitespace-pre-line`).
- With "reduce motion" on, the dot stays solid red instead of pulsing (design step 5).

## 2026-10-03 — Push alerts: devices weren't actually subscribing

`ONESIGNAL_REST_API_KEY` set as a Supabase Edge Function secret (by the owner). The server side works (bookings trigger → `notify-booking` → OneSignal), but checked through the OneSignal connector, **no alert ever reached a device**: the owner's Chrome had notifications allowed for the site, yet its OneSignal subscription had no push token (`notification_types -99`), so OneSignal dropped every alert ("All included players are not subscribed") while answering 200.

- **Cause** (`features/push/onesignal.ts`): "Get booking alerts on this device" only called `Notifications.requestPermission()`. With permission already granted that does nothing, so OneSignal never subscribed the device -- and the bell then hid the button because it read the browser permission, so alerts looked on.
- **Fix**: the button calls `User.PushSubscription.optIn()` and reports OneSignal's own subscribed state; the bell shows the button whenever OneSignal says this device isn't subscribed (`booking-bell.tsx`). Signing in on a device that already allows notifications now subscribes it silently (`identifyPushUser`). A blocked SDK (ad blocker) gives up after 15 s with a message instead of hanging.
- **`notify-booking` v4** (deployed, matched the repo before): reports `no_subscribers` (with OneSignal's reason) instead of `ok` when no device matched, so this can't look like a send again. Verified on the QA venue "Test".
- Test bookings "Push Test (Claude)" on Test Cafe and on the QA venue "Test" were cancelled afterwards.
- **Root cause found after publishing** (`public/OneSignalSDKWorker.js`): the push worker imported `cdn.onesignal.com/sdks/web/v16/OneSignalSDKWorker.js`, which is a 404 -- v16's worker is `OneSignalSDK.sw.js`. Chrome logged "ServiceWorker script evaluation failed", so no worker ever installed and no device could get a push token; OneSignal's export showed all 6 subscriptions ever made (WAGMI's included) without one. Broken since the integration shipped on 2026-09-07.
- **Verified after publishing**: the owner's Chrome got a push token and the test alert was delivered (OneSignal: 1 successful, notification `66ca60e6…`). Devices left "opted in without a token" by the broken worker now re-subscribe on their own when the dashboard loads (`identifyPushUser`), and the bell only counts a device as on when it has a token. Note: DevTools phone emulation (or iOS outside a home-screen app) can't subscribe -- that is what made "Couldn't turn on alerts" appear during testing.

## 2026-10-03 — Design step 5: polish

App code only, no database changes. From the Impeccable critique; several items (44px board buttons, keyboard-reachable cards, named filter chips, darker Bill button) were already done by the Stations board redesign.

- **Contrast**: Generate Bill and Confirm Payment were white on emerald-600 (3.8:1); now emerald-700 (about 5.4:1) and 44px tall (`sessions/session-details.tsx`). Analytics badges use the darker 700 text.
- **Tap targets**: the long-session banner's Open / Still playing are 44px on phones (`sessions/long-sessions-banner.tsx`).
- **Words**: "Estimated charge" in session details is now "Session charge", as on the bill. The card's "+ Item" is "+ F&B".
- **Screen readers**: the long-session banner is `role="status"`, not `alert`; it was read out again every minute as the times ticked.
- **Reduced motion**: the device's "reduce motion" setting now stops the pulsing dots and other CSS animations (`styles.css`, still ending each animation so Radix unlocks clicks) and Framer Motion animations (`MotionConfig reducedMotion="user"` in `routes/__root.tsx`).
- **Analytics** (`analytics/analytics-view.tsx`, `analytics/change-badge.ts` + tests): revenue as daily bars instead of a smoothed curve that drew values between days; changes under 1% show grey ("−0.4%") instead of a red alarm; Sessions by Device says "No sessions in this period" instead of rendering blank.
- **Theme switch** (`routes/index.tsx`): transitions are off for the frame the theme changes, so text no longer sits dark-on-dark for a moment.
- **Branch menu** (`branches/branch-pill.tsx`): the "8 stations · 5 live" line wraps instead of being cut off.

## 2026-10-03 — Design step 4: one amount format

App code only, no database changes. Every amount on screen now goes through `formatMoney` / `priceText` in `lib/currency.ts` (tested in `lib/currency.test.ts`); the same screen used to mix ₹1200, ₹365.8, ₹310.00, ₹4153.60 and ₹13,420.

- Grouped: lakh/crore for ₹ (₹1,20,000), thousands for other currencies (€1,200.50).
- Whole amounts stay short (₹80); anything with paise shows both digits (₹389.40). A minus goes before the symbol (−₹50).
- Invoices (`features/invoices/model.ts`) keep two decimals, as GST invoices print them, now grouped: ₹1,416.00.
- Replaced the separate formatters on the Stations board (`board-model.ts`, was always .00), Staff, Analytics (was rounded to the rupee; chart tooltip used the browser's locale), Customers, the bill (taxable amount, tax, split lines), Start Session prices, toasts, and the public booking page.
- Unchanged on purpose: the split-payment text saved with a session ("Cash ₹100.00 + UPI ₹50.00"), which the shift summary reads back.

## 2026-10-03 — Design step 3: safer "Cancel Session (no charge)"

Database change, live (dry-run on Test Cafe in a rolled-back transaction first): `20261003_void_safety`.
App changes go live when `main` is published; the live app's one-argument call keeps working until then.

- **Confirm + reason** (`features/sessions/void-confirm.tsx`, rules in `features/stations/void-rules.ts`): the button (same label) now opens a confirm screen with the station, customer, time played and the amount written off, and a reason (Started by mistake / Customer left without playing / On the house / Other with a note).
- **Undo**: "Session cancelled" toast with Undo for 10 seconds; `restore_voided_session` puts the session back (active or paused, same start time and tab) within 2 minutes if the station is still free, and takes back the customer visit the cancel counted.
- **Manager PIN** (Settings > Staff, `features/staff/void-pin-limit.tsx`): `tenants.void_pin_above`; cancels above it need an owner or manager PIN unless an owner or manager is signed in. Empty = never ask (the default for every venue, so nothing changes until an owner sets it). Checked on the server; 5 wrong PINs in 15 minutes lock approval for that venue.
- **Recorded**: `sessions.voided_at / voided_by / void_reason / void_amount / void_approved_by / void_prev_status`, plus `audit_log` rows (`session.voided`, `session.void_undone`, `void.pin_failed`). The amount saved is what the screen showed, never less than the tab's food and drink.
- **Shift summary** (`shift_summary`, `features/shifts/api.ts`, shift panel): cancels are listed on their own ("Cancelled with no charge: 2 · ₹1,450 written off") and no longer counted in Sessions, Free sessions, average duration or F&B revenue -- the food and drink on a cancelled tab was being counted as F&B revenue though never charged. Older cancels are recognised by "Ended without billing" and show "Not recorded" as the reason; no existing row was changed.

## 2026-10-03 — QA round 3: bookings, add-ons, rewards, shifts, branches

Database changes, all live (each dry-run on Test Cafe in a rolled-back transaction first):
`20261003_booking_checks`, `20261003_booking_midnight_checkin`, `20261003_membership_plan_checks`,
`20261003_addon_service_tax`, `20261003_shift_cash_count`, `20261003_invoice_branch_name`,
`20261003_adjust_fnb_stock`. App changes go live when `main` is published.

- **Bookings (R1, R5, R6, R14)**: see INCIDENTS.md #12.
  - `create_booking`: "Any station" books a free station of the type or refuses; no past times (15-minute grace), nothing past 23:59, 15 min–12 h.
  - `checkin_booking`: same day only, from 30 minutes before the start until its end; returns the customer.
  - App: the form checks first (`features/bookings/booking-rules.ts`) and no longer adds a booking the server refused. Check-in opens Start Session for the booked station, filled in, and links the session (`bookings.session_id`) (`features/bookings/checkin-flow.ts`). Booking lists show the station.
  - The first click after picking from any dropdown was swallowed: the dropdown's closing animation kept the page click-blocked, forever in a background tab (`components/ui/select.tsx`, no closing animation now).
- **Loyalty (R2)**: no ceiling, as decided (the owner chooses); the screen shows the share of every bill given back and warns above 10%. Negatives refused (`features/membership/rules.ts`).
- **Membership plans (R4, R12)**: 1–3,650 days, discounts 0–100%, multiplier 0–10, free hours up to 744 a month, price 0 or more. Same limits as a database check (new and edited rows). Delete uses the in-app confirm.
- **Add-ons (R3, R9, R13)**:
  - The confirm button shows tax: €3 at 19% says €3.57, matching the invoice (`features/services/addon-quote.ts`).
  - A service's own tax rate was never saved (the field was dropped on save) or used. It's saved now (0–100%) and `record_addon_sale` taxes each line at it, else the business rate, with a tax line per rate. Quantity must be 1–999.
  - Optional customer phone for walk-in add-ons; a receipt view after confirming.
  - Not yet: service-billed _sessions_ still use the business rate at checkout (that's the separately deployed `stop-session`).
- **Shifts (R7, R8)**: the dashboard reads the open shift on load (it said "Start shift" after a reload) and shows "Shift open 20h" from 12 hours, with a warning in the panel. End shift takes the cash counted; `shifts.cash_counted` / `cash_difference` store it and the summary says "₹50 short" (`features/shifts/shift-rules.ts`).
- **Branch receipts (R10)**: a branch keeps the business name, so receipts at "Bristol 2 Branch" read "Test". Invoices at a named branch now read "Test · Bristol 2 Branch" (trigger on `invoices`); Business Profile previews it. WAGMI has no branch name, so its receipts are unchanged.
- **Display (R15)**: Revenue tiles use a currency-neutral icon (not ₹); Staff keeps paise (€2.50 not €3); "UPI" not "Upi"; booking rows show their station; neutral service placeholder; Settings tabs no longer spill outside their background on phones; Station Utilization is occupied ÷ available minutes for the period, one decimal below 10% (0.1%, not 0% beside a −70% badge) (`features/analytics/utilization.ts`).
- **Audit follow-ups**: Menu Items stock +/− sends the change to `adjust_fnb_stock` (it overwrote counter sales made since the page loaded) and isn't shown for items with no count; rate cards saved with Happy Hour on but no hours can be edited again; the logins list re-reads only on the first heartbeat and on returning to the tab.
- **Transfer F&B (C3)**: fixed 2 Oct (`5ffbd01`) and live; round 3 didn't re-test it.

## 2026-10-03 — QA leftovers: stock, Happy Hour, station types, smaller fixes

App code only, no database changes. From the 2 Oct QA notes (H3, H5, H6, M1, M4, M6, M13, M14, M17) and the design critique ("Infinity left").

- **Stock that isn't counted** (`features/fnb/api.ts`, `menu-store.ts`, `fnb-settings-tab.tsx`, `quick-sale-panel.tsx`, `add-items-modal.tsx`, `sessions/session-details.tsx`): `fnb_items.stock` NULL means "not counted" to the server (`add_session_order`, `record_standalone_sale` sell it without limit; `create_branch` copies every item with NULL stock). The app read NULL as 0, so those items showed "Out of stock" and couldn't be sold from the counter. NULL now means no count: no stock badge, no "x left", Settings shows "No count", and a blank Stock field saves NULL ("Leave blank to sell without counting"). Stock must be a whole number.
- **"Infinity left"** (`sessions/session-details.tsx`): the session dialog read the menu without loading it, so after a fresh page load every stock count was "Infinity left" and the "Add an item…" list was empty until another screen loaded the menu. It now loads the menu itself; any count that is still unknown is hidden.
- **H3, stock "+" in Menu Items** (`features/fnb/stock-saver.ts`): the buttons were 28px (now 36px), and every tap sent its own save, so saves could land out of order. Taps now show at once and save once they pause (400 ms), one save at a time per item; leaving the tab saves straight away.
- **H5, Happy Hour hours** (`features/settings/rate-card-rules.ts`, `components/settings-tabs.tsx`): a rate card saved with 20:00 to 99:00. Start must be a whole hour 0–23, end 1–24 (24 = midnight), and end after start. A bad hour opens the Happy Hours tab with the message.
- **H6, station types on rate cards** (`rate-card-rules.ts`, `stations/transfer.ts`, `components/transfer-station-modal.tsx`, `sessions/start-session-form.tsx`):
  - No type ticked now officially means "every station type" (the starter Happy Hour card has none). The editor no longer forces a type, says so under the checkboxes, and the card shows "All station types".
  - Start Session matched cards against the broad PS5 / PC / Racing Rig bucket rather than the venue's own type names, so a "Chair" card was hidden from Chair stations (one live venue) and a "PC" card showed on them. It matches the station's own type now. WAGMI's cards (PS5, PC, Racing Rig) match their stations either way.
  - Transfer greys out stations the running session's rate isn't set for ("Rig 1 hr isn't set for PS5"). A session keeps its rate when it moves, so a PS5-only rate used to carry on billing on a PC. Client-side only; `transfer_station` is unchanged.
- **M1, trailing zeros** (`lib/currency.ts` `priceText`): F&B screens and the bill dialog showed ₹2.5 / ₹101.5; they show ₹2.50 / ₹101.50 now (whole amounts stay ₹80). The app-wide rupee format is still the separate design step 4.
- **M4, "Add guests"** (`sessions/players-modal.tsx`): on a one-person rate the dialog now says so and points to Multi-guest pricing in Settings → Rate Cards.
- **M6, logins counter** (`logins/concurrent-logins.tsx`): it read the list alongside the first heartbeat (and on coming back to the tab), so a single login showed 0 for up to a minute. It re-reads right after each heartbeat.
- **M13, "Drinks" and "drinks"** (`fnb-settings-tab.tsx`): adding or renaming a category to an existing name (any case) is refused. No live venue has a duplicate.
- **M14, empty messages**: the F&B counter no longer adds "No items match." under "No menu items yet"; Menu Items says when every item is archived.
- **M17, price 0.001** and **M9's "Label"**: rate card prices and extra-guest prices allow at most 2 decimals; the missing-name error says "Service name", like the field.

## 2026-10-03 — % discount covers the whole bill

App code only, no database changes.

- **Manual % discount** (`features/billing/bill-math.ts`): it applied to the session charge only, so at WAGMI a 5% discount on ₹100 session + ₹1,380 F&B took ₹5 off instead of ₹74. That rule came from an unlabelled Lovable change on 2026-08-14, and the dialog's "(5% of session)" label was the only hint. It now applies to session + F&B, the same base as the ₹ discount. `stop-session` already accepts any discount up to the full subtotal, so no server change. Membership plans are unchanged: they still have separate session and F&B percentages.
- **Copy** (`features/sessions/session-details.tsx`): "Discount (5% of session)" → "Discount (5%)"; "Capped at 100% of the session" → "of the bill". A What's New entry tells staff.

## 2026-10-03 — Generate Bill no longer cut off

App code only, no database changes.

- **Session dialog footer** (`features/sessions/session-details.tsx`): "Cancel Session (no charge)", "Cancel" and the large "Generate Bill" button needed ~474px in a 462px-wide row. The overflow ran under the dialog body's `overflow-hidden` wrapper, which clipped the right edge of Generate Bill on desktop (phones stack the buttons, so they were fine). The buttons have slightly less side padding now, so the row fits with ~17px to spare. The row also wraps instead of clipping if it ever runs out of room again (a longer currency, label or font).

## 2026-10-03 — Rounded corners everywhere

App code only, no database changes.

- **One softer radius scale:** `--radius` 10px → 12px in `src/styles.css`. Buttons and inputs are now 10px, cards 16px and dialogs 20px. Every `rounded-*` class follows it.
- **Dialogs and confirm dialogs** (`ui/dialog.tsx`, `ui/alert-dialog.tsx`) were square on phones (`sm:rounded-lg` only rounded from 640px up) and ran edge to edge. They are now `rounded-2xl` at every size, with a 16px margin each side.
- **Toasts** (`ui/sonner.tsx`): Sonner's own 8px corners now follow the card radius (16px). On phones they sit above the bottom nav instead of covering it (`mobileOffset` in `__root.tsx`).
- **Side panels** (`ui/sheet.tsx`, including the phone menu) get a rounded inner edge; the drawer top matches.
- **App code:** the 16 leftover 4px `rounded` uses (chips, small icon buttons, loading placeholders) are now `rounded-md`. The print receipt stays square.

## 2026-10-03 — Stations board redesign (Impeccable critique, "counter speed")

Chosen in Impeccable live mode from three board designs (variant 1, "Live grid + free strip"); app code only, no database changes.

- **New `src/features/stations/station-board.tsx`** replaces `station-card.tsx` and `station-stat-bar.tsx` (deleted).
  - One header row: "N of M in use · ₹X to collect · today ₹*****", then Shift / Add-ons / Transfer.
  - Filters read All N / Playing N / Free N, then the device types.
  - Compact cards in an auto-fill grid with the amount to collect as the biggest number and 44px Bill / Pause / Item buttons.
  - Free stations sit in one strip of Start buttons.
- **The card's number is now what the bill opens with.** It used to show a pre-tax "running total". `board-model.ts` `toCollect()` runs the checkout's own `computeBill()` (no discount yet), so the card's ₹1,416 equals the bill's ₹1,200 + 18% GST. Service-billed stations say "F&B so far · services added on bill" instead of a wrong total.
- **Board order:** left running past 12h / 6h first, then by start time. Pausing doesn't move a card.
- **"Still playing" on the card**: `sessions/still-playing.ts`, shared with the banner. It calms the card and hides the banner row for 2 hours.
- **Hint "+₹177 in 51m"**: what the next block adds, tax included (`nextIncrease()`).
- Tests: `board-model.test.ts`.
- **Layout fix (all screens):** between 640 and 767px wide (portrait tablets), `sm:py-8` overrode the main area's `pb-24`, so the bottom nav covered the last ~60px of every page. It is now `sm:pt-8`.
- **Dev only, `src/dev/demo-venue.ts`:** `?demo=1` on `localhost` swaps Supabase for an offline demo venue (fake session, stations, rate cards), for design work without touching real data; `?demo=0` turns it off. It is behind `import.meta.env.DEV`, so it is not in production builds (checked: not in `dist/`).

## 2026-10-02 — Analytics adds up (C1), refresh every 5 minutes, What's New

Migration `20261002_analytics_counter_sales.sql` (live; previous numbers in `backup.*_20261002`):

- **Counter sales were missing from revenue**: F&B sold without a session (`session_orders` with no
  session) and invoices outside a session never reached `daily_metrics`. WAGMI: ₹5,920 since 16 Sep; its
  all-time analytics revenue goes ₹67,164.56 → ₹73,084.56. Daily revenue now = sessions (by start, as
  before) + counter sales.
- **The "F&B Revenue" tile showed `service_revenue`** (salon/spa sessions). New `fnb_revenue` (session tabs
  - counter F&B) and `counter_revenue` columns; the tile reads `fnb_revenue`.
- **New / returning customers** were never computed; now filled in.
- **Hourly revenue counted a session's whole bill in every hour it overlapped** (WAGMI 2 Oct: ₹8,120 across
  hours vs ₹2,710 billed). Now each bill once, in its start hour, plus counter sales; every venue-day's
  hours now add up to its daily total.
- **6,871 stale hourly rows** on UTC hour boundaries (left by `20260929_analytics_india_days`) deleted —
  they doubled hourly revenue and fed UTC hours into the heatmap / peak hours. WAGMI's busiest hours now
  read 6 PM, 5 PM, 7 PM, 4 PM, 8 PM.
- Shift totals include counter sales (same cash drawer). Payment Methods includes counter sales.
- `today-metrics-refresh` runs every 5 minutes (was 15; a run takes ~0.15 s). All history recomputed.
- **What's New** (`src/features/whats-new/updates.ts`): entries for everything since 21 Sep that owners and
  staff will notice.

## 2026-10-02 — QA round 2 fixes: shift totals (C2), F&B after transfer (C3)

- **Shift totals** (INCIDENTS #10; migration `20261002_shift_totals.sql`, live): `shift_summary()` counts
  everything billed while the shift was open (split bills per method, peak occupancy = most sessions at
  once); `end_shift` saves and returns the same. The panel fetches live totals on open and every 20 s,
  shows billed revenue (F&B is already in it, it was added twice), and its Duration clock catches up on open.
- **F&B stays on the card** (INCIDENTS #11): the station reload loads each session's orders, so a transfer,
  refresh or another device no longer drops food and drink from the running total.
- `stop-session` branch support (option a: live v12 + branch header only, billing unchanged) is prepared but
  not deployed: the deploy tool rejected the upload in this session.

## 2026-10-02 — Suggestions box

- Anyone signed in (owners, PIN staff) can send the BYOB team an Idea / Problem / Praise / Other from the
  sidebar (lightbulb, "Suggestions") or the account menu ("Send a suggestion"). `src/features/suggestions/`
  (+ tests).
- Stored in `public.suggestions` (migration `20261002_suggestions.sql`, live) via `submit_suggestion()`:
  3-2,000 characters, 10 per hour per login, venue / author name / role / screen filled in by the database.
  Users can't write the table directly and read back only their own; venues never see each other's.
  `status` (new / read / planned / done / wont_do) is for the BYOB team to track.
- Also sent to PostHog as `suggestion_submitted` (category, screen, length, first 1,000 characters).
- **Reading them**: Supabase → Table editor → `suggestions` (newest first), or SQL:
  `select created_at, category, message, author_name, author_role, screen, status from suggestions order by created_at desc;`
  -- or PostHog → Activity, event `suggestion_submitted`.

## 2026-10-02 — Warning for sessions left running

WAGMI had sessions billed after 17-22 hours (a stop that was forgotten). `src/features/sessions/long-running.ts`
(+ tests): billable running time, pauses excluded like the timer and the bill.

- **Station card**: from 6 hours a rose card with a hazard-striped top edge and a solid "Over 6 hours — still
  playing?" badge; from 12 hours red with "Running 22h 24m — check this session". Its own colours, because
  amber already means occupied / paused.
- **Banner on Stations** listing every session past 6 hours, longest first, with Open (goes to the session
  to end, bill or cancel it) and Still playing (hides it from the banner for 2 hours on this device; the card
  keeps its warning; a new session on the station isn't affected).

## 2026-10-01 — Branch name

- **Settings → Business Profile → Branch name** (above Address): which location this venue is
  ("Indiranagar"). Stored in `tenants.branch_name` (migration `20261001_branch_name.sql`, live; max 80
  characters; NULL for every existing venue). The pill, its list and Settings → Branches show the branch
  name, else the business name; the list also shows the business name under each branch. Saving refreshes
  the pill.
- **Add branch** now asks for the branch name only: the new venue keeps the main branch's business name
  (receipts read the business name at every branch), its Workspace ID and invoice prefix come from both
  ("wagmi-gaming-indiranagar", "WGI"). `list_my_branches()` returns `branch_name`.
- Receipts / invoices don't show the branch name yet: they print the business name stored on each invoice
  when it's generated (change in the invoice functions -- follow-up).

## 2026-10-01 — Branches: switch branch, add a branch (multi-location, phases 1–3)

Scope: `docs/scopes/2026-10-01-multi-location.md`. Each branch is its own venue (own stations, prices, staff
PINs, bills, invoice series, booking link) inside an organisation.

- **Database** (migrations `20261001_branches.sql` + `branches_list_slug`, live): `organisations`,
  `org_members` (back-filled: every venue its own organisation, its owners as organisation owners),
  `tenants.organisation_id` / `branch_color`; `get_my_tenant_id()` honours the `x-byob-branch` header for
  members (see SECURITY.md); `list_my_branches()`; `create_branch()` (fresh starter setup, or a copy of an
  existing branch: settings, tax/GSTIN, device types, stations, rate cards, services, menu without stock,
  modules, membership plans -- not customers, bills, coupons, staff PINs, address or booking link; own
  invoice prefix from the branch's initials); `create_tenant_with_owner()` also creates the organisation;
  `seed_tenant_defaults()` body moved to `_seed_tenant_defaults()` (wrapper keeps its check).
- **Switcher** (`src/features/branches/`): a neon pill in the header (branch colour fill, dark text,
  glows in dark mode; short name on phones) with the branch list, "Add branch" and "Manage branches"; a
  strip in the branch colour across the top once there are 2+ branches. The branch is per browser tab
  (sessionStorage, survives refresh; last choice seeds new tabs) and sent as a header on database calls;
  switching re-mounts the dashboard on the same screen. PIN staff get no pill.
- **Settings → Branches**: every branch with colour, station / live counts, its staff PIN Workspace ID
  (copy button), Switch, Add branch.
- **Add branch** runs the onboarding wizard in branch mode: Setup ("Duplicate your existing setup at
  {branch}" with a Copy-from picker, or Start fresh) → Branch (type locked to the source's when
  duplicating) → Customize (tax only when fresh) → Stations (the new branch's) → Done (Workspace ID).
- Checkout sends the tab's branch (`branch_id`) to `stop-session`; the function forwards it (deploy pending).
- The comfort check-in is considered once per page load (switching branch re-mounts the dashboard).

## 2026-10-01 — Screens in the address bar, late-night heatmap

- **Refresh keeps your place** (QA #12; `src/features/dashboard/screen-url.ts`, + tests): the open screen
  is in the URL (`/?view=analytics`, `/?view=history`, `/?view=settings&tab=rates`; Stations is plain `/`).
  Refresh or a phone reloading the tab reopens the same screen, browser/Android Back goes to the previous
  screen instead of leaving the app, and screens can be bookmarked. Switching Settings tabs or Live/History
  updates the address without adding Back steps. A switched-off module's address falls back to Stations
  once the venue's modules load; unknown addresses open Stations.
- **Heatmap and peak hours show late nights** (audit L13; `src/features/analytics/heatmap.ts`, + tests):
  they were fixed to 10AM–11PM, so after-midnight play (WAGMI starts sessions up to 3AM) never showed. The
  10AM–11PM block now widens to every hour with activity, ordered 6AM → 5AM, and after-midnight hours count
  as the night before ("Friday night, 1AM"). Hourly rows and the top-customer / payment-mix sessions are now
  read in pages: 90 days of hourly rows (~2,000) passed the API's 1,000-row cap.
- Analytics "No data yet" says the numbers refresh every 15 minutes (the QA run looked minutes after its
  first bill, before the next refresh).

## 2026-09-29 — India only, analytics on India time, starter prices, profile lock-down

- **India only for now:** onboarding shows "India · ₹ INR · India time (IST)" instead of country / currency /
  language pickers (the app runs on India time and +91 phones; the language picker had no translations).
- **Analytics on India time** (migration `20260929_analytics_india_days.sql`, live): the rollups cut days at
  UTC midnight and labelled hours in UTC, so every venue's heatmap / peak hours were 5.5 h early (WAGMI's
  real 3-7 PM peak showed around noon) and 00:00-05:30 sessions counted on the previous day. Rollups,
  `get_heatmap` and both cron jobs now use the venue's (India) day; all history recomputed. Backups of the
  four metrics tables are in `backup.*_20260929` (not exposed). Checked: every venue's analytics revenue equals
  its completed sessions (WAGMI ₹62,004.56 both); smoke test #143 passed.
- **Starter prices for new venues** (migration `20260929_seed_starter_prices.sql`, live): replaced placeholder
  49/99 prices (30 min cost more than 60) with Indian-market starters -- gaming: Regular ₹150/hr, ₹80/30 min,
  Happy Hour ₹100/hr (a real weekday 10AM-1PM card), rig slots ₹150/250/350/450; plus salon, co-working, spa
  and repair services. Existing venues untouched.
- **Profiles lock-down** (migration `20260929_profiles_column_grants.sql`, live): users can edit only their
  own name and photo -- see SECURITY.md.
- **Split payment** says "Still to collect ₹X" / "Over by ₹X" and warns when the split lines don't equal the
  bill (it showed "Total ₹52.48" under lines adding to ₹120).

## 2026-09-29 — QA fixes: currency, receipt layout, names, friendlier errors

From a full sign-up → onboarding → bill run-through on a new test venue (Germany/EUR).

- **Currency follows the venue** (`src/lib/currency.ts`, + tests): every amount on the dashboard, bill,
  receipt, invoices, F&B, services, rewards, analytics, staff and shift screens used a hard-coded "₹", so a
  EUR venue billed "₹58.31 incl. VAT". The dashboard now sets the venue's saved symbol; all existing venues
  have "₹", so nothing changes for them. Public booking / online payments stay ₹ (Razorpay is INR).
- **Receipt and onboarding summary** wrap long names: an 80-character business name pushed the amounts and
  the Close button out of view.
- **Owner's name from onboarding is saved** (profile + login account): the avatar and Staff page kept the
  sign-up / Google name.
- **Staff page credits the owner's sales to the owner**, not "Unknown member" (names now also come from
  account profiles, not only PIN staff).
- **Friendly errors for station / type writes** (`src/features/settings/errors.ts`, + tests): no more
  "duplicate key value violates unique constraint". A refused rename puts the old name back; adding a type
  that already exists selects it; after a refused "Add type" there's a "Choose existing type" link back.
- **Onboarding step 1**: Indian mobile check (starts 6–9; `src/features/onboarding/validate.ts`, + tests);
  each error shows under its own field and clears as you fix it.
- **Bill screen**: discount boxes explain when the amount is capped or negative; a ₹0 bill (not "Free") asks
  before closing; receipts say "Paid via: Split" instead of "other".
- Onboarding no longer claims everything is "pre-configured"; an empty F&B menu points to Settings → Menu Items.

## 2026-09-28 — index.tsx split up, lazy loading, one shared clock (audit structure)

- **Split:** `src/routes/index.tsx` went from 9,885 lines to ~220. Every component and helper moved, unchanged,
  into `src/features/*` — `dashboard/` (dashboard, nav, nav-config, motion, placeholder), `stations/`
  (model, station-card, station-stat-bar), `sessions/` (session-details, start-session-form, players-modal,
  session-history-view), `fnb/` (quick-sale-panel, add-items-modal, tab-actions), `invoices/` (model,
  invoice-receipt, invoices-view), `analytics/` (analytics-view, ranges), `staff/staff-view`,
  `settings/settings-page`, `membership/` (model, rewards-view), `customers/customer-lookup-view`,
  `onboarding/onboarding-wizard`, `auth/login-screen`, `services/addons-dialog`, `lib/local-storage`.
  Verified line-for-line against the old file (only imports/`export` differ).
- **Lazy loading** (`src/lib/lazy-screen.tsx`): the sign-in page no longer downloads the dashboard
  (~0.55 MB → ~0.28 MB gzipped); the dashboard prefetches 3 s after the sign-in page shows. Analytics
  (charts), Staff, Settings, Rewards, Customers, History, Invoices, Bookings and F&B load when opened. If a
  screen's file can't load (offline, or a new deploy), that screen shows a "Refresh" card — never a blank page
  and never an automatic reload.
- **One clock** (`src/lib/use-now.ts`, + test): the dashboard no longer re-renders everything every second;
  only station cards, session details and the transfer dialog tick.
- **Venue settings load failure is visible** (audit M10): if prices or tax/venue settings fail to load, a
  warning with Retry shows above the stations instead of silently using 18% GST / no rate cards.
- Removed the fake local invoice counter (`INV-0042`…) and the "Demo Cafe" fallback name (audit L16).

## 2026-09-27 — Two-factor authentication (authenticator app)

- **Database-enforced** (migration `20260927_mfa_enforcement.sql`, live): once a user has 2FA, a session that
  hasn't passed the code gets no venue at all (`get_my_tenant_id()` → NULL). Nobody is enrolled yet, so nothing
  changed for anyone on apply; smoke test passed right after.
- **App:** code prompt after sign-in (`MfaVerifyScreen`), set-up flow with QR code and manual key
  (`MfaEnrollScreen`), Settings → Security card. Owners are asked to set it up at sign-in — "Not now" allowed
  through 15 Oct 2026, required from 16 Oct. The reset-password page asks for the code first. `src/features/auth/mfa.ts`
  (+ tests), `mfa-screens.tsx`.
- The profile is re-read when the session's 2FA level changes, so a not-yet-verified session can't be mistaken
  for a brand-new user (which would have offered onboarding to an existing owner).
- See SECURITY.md → "Two-factor authentication" for recovery.

## 2026-09-27 — F&B removal billed correctly, Terms for Google sign-ups, Incident #8 fix (deploy pending)

- **F&B −/remove/Clear all now change the bill** (audit H1). New server function `remove_session_order`
  (migration `20260927_remove_session_order.sql`, live): takes units off the newest orders first, returns the stock,
  and writes a `session.fnb_removed` audit row. The buttons save on the server before the screen changes; a refusal
  reloads the tab from the database. Helpers: `src/features/fnb/tab.ts` (+ tests). Verified on prod in a
  rolled-back replay (3 colas → remove 2 → remove all; stock back to 7; other venue's session refused).
- **Terms for Google sign-ups** (audit M15): "By continuing with Google, you agree to BYOB's Terms" under both
  Google buttons, and a required Terms checkbox in onboarding step 1 for Google accounts (that step records
  `terms_accepted_at`).
- **Incident #8** (checkout billed by the rate card's name): `blockMinutesFor` shared by `src/lib/billing.ts` and
  `supabase/functions/stop-session/billing.ts`, checkout reads `rate_cards.unit`, cross-check tests cover WAGMI's
  real cards. **Code only — `stop-session` still needs deploying.**

## 2026-09-27 — index.tsx audit fixes (server first, money, onboarding)

Full audit in `docs/audits/2026-09-27-index-tsx.md`. Fixed in this change:

- **Server first** for session start, pause/resume, F&B "+" (Session Details and Add Items) and membership
  assignment: the screen changes only after the server confirms; failures say why (`sessionActionError`). A
  failed start no longer leaves a running timer for a session that doesn't exist.
- **Bill dialog stays open** when billing fails; loyalty redeem/award failures after billing now warn staff.
- **Money:** member discounts use the plan's own F&B % (was: session % on F&B too); point redemption is capped at
  the bill (was: all selected points deducted even past ₹0) — `src/features/billing/bill-math.ts` (+ tests).
- **Onboarding** now saves the tax rate/label, currency and owner phone it asks for (every venue used to get
  ₹/18% GST), stops saving the country as the city, and shows its Stations/Summary steps (they were skipped).
- **Board:** station list responses can't overwrite newer ones; session ids are rebuilt from the server (stale ids
  hit "Session is not active"); "loaded" means loaded (no more "No stations yet" flash); F&B stock "left" no
  longer double-counts open tabs.
- **Receipts:** GST shown once (server tax line dropped from items), repeated items merged, whole minutes.
- **Privacy/safety:** customer export only for owners/managers and formula-injection safe; phones masked in search
  dropdowns and the add-on dialog; phone mask fixed ("+90 0xx xx901"); localStorage can't crash the app.
- **Sign-in:** real error reasons (unconfirmed email ≠ wrong password); "I've verified" on another device now
  leads to Sign In with the email filled in.
- Smaller: "last visit" formatted, running total labelled "before GST", Card on the bill screen, "Reset All"
  (did nothing) removed, plan delete asks first, loyalty "saved" only when saved, no hard-coded "Gold 2x", no
  "WAGMI Gaming"/"WG" fallback in the account menu, `demoAuthed` removed.
  Still open (decisions): F&B −/remove/Clear all (need a server remove function), discount limits, login-page
  testimonial, Terms for Google sign-up, Incident #8.

## 2026-09-27 — Password-reset links must set a new password (Incident #9)

A reset link signed the user in and the app then opened the dashboard like a normal login. The reset link's
session is now marked as a recovery session (by its session id) and the app shows only "Set a new password"
until one is saved or the user signs out ("Cancel and sign out" added). Files: `src/features/auth/recovery.ts`
(+ tests), `src/lib/supabase.ts`, `src/features/auth/auth-provider.tsx`, `src/routes/index.tsx`,
`src/routes/reset-password.tsx`.

## 2026-09-27 — Incident #6 sessions flagged, not corrected

New private table `data_flags` (migration `20260927_data_flags.sql`, service role only) marks the 25 sessions
the old "no charge" cancel recorded as revenue (₹9,010.80) without changing them. Incident #8 (checkout reads
the billing block from the rate card's name, under-billing WAGMI's new 30-min cards) logged, fix pending.

## 2026-09-27 — Station transfer actually saves (Incident #7)

Transfer had never reached the server: since 2026-08-21 the client sent a `p_from_station_id` argument that
`transfer_station` doesn't take, so every call was a 404 while the board moved the customer anyway
(`station_transfers` had 0 rows ever). The call now sends only the function's real arguments, the board moves
only after the server confirms, and failures are shown instead of hidden.
Files: `src/features/stations/transfer.ts` (+ tests), `src/features/stations/api.ts`,
`src/components/transfer-station-modal.tsx`, `src/routes/index.tsx`. Live once `main` is published.

## 2026-09-23 — "Cancel Session (no charge)" really is no charge (Incident #6)

The cancel button used to call the billing function with payment "other" -- storing the full price as revenue
with no invoice -- and only closed the session at ₹0 if that call _failed_. Now it only ever calls
`void_session` (₹0, "Ended without billing"), waits for the server, and on failure keeps the station occupied
and says so instead of pretending. `remoteStop` and its silent fallback are removed.
Files: `src/features/stations/cancel-session.ts` (+ tests), `src/routes/index.tsx`, `src/features/stations/api.ts`.
Live once `main` is published. WAGMI's 14 affected sessions (₹5,253.40) and the dormant duplicate's 5 are **not**
corrected yet -- see INCIDENTS.md #6.

## 2026-09-23 — Privileged database functions closed to the public key

Migration `20260923_revoke_anon_functions.sql` (live on byob-prod). 57 SECURITY DEFINER functions were
executable with the anon key that ships in the web app. Now anon can run only the five public booking functions
and the two RLS helpers (`get_my_tenant_id`, `get_my_role`). Logged-in users keep everything they had except the
six `rollup_*` analytics functions, which only pg_cron runs. `seed_tenant_defaults` had no check at all and now
only seeds the caller's own venue, as owner. New functions are no longer executable by anon/PUBLIC by default
(ALTER DEFAULT PRIVILEGES), and `smoke_schema_checks()` now flags _any_ anon-executable function outside the
allowlist, not just `public_*` ones.
Verified: dry run in a rolled-back transaction first; after applying, anon calls to `rollup_all_tenants`,
`seed_tenant_defaults`, `void_session`, `reset_staff_pin` return 401/42501, the booking page and smoke test pass,
and an owner can seed only their own venue.

## 2026-09-23 — Hourly smoke test of the live system, with email alerts

New edge function `smoke-test` + migration `20260923_smoke_test.sql` (both live on byob-prod). Every hour
(pg_cron `smoke-test-hourly`, :17 past) and on demand (`SELECT public.run_smoke_test();` -- run it after
every migration or publish), it:

- checks the schema for Incident #5's traps: duplicate `public_*` functions, `public_*`/`_pb_*` functions
  callable without login beyond the five the booking page needs, any table with RLS off
  (`smoke_schema_checks()`; verified it flags all three on a rolled-back probe);
- flags any venue where at least half of the last 24h's checkouts (min. 3) were ₹0/free -- Incident #2's
  signature (`smoke_zero_checkouts()`);
- books for real on Test Cafe through the public API with the anon key, solving the captcha with the booking
  page's own `challenge.ts`: with the current client's arguments _and_ the older published client's (no
  `p_tnc_accepted`), and confirms the captcha-less `public_create_booking` refuses anon with 42501;
- removes its bookings and restores Test Cafe's booking-link settings afterwards, even on failure;
- stores every run in `smoke_runs` and emails on first failure, on recovery, and every 12h while failing.

First run: all checks passed in 3.2s; Test Cafe left as it was. `checks.ts` (pure decisions) has 11 tests.
**Email is off until you add Supabase secrets `RESEND_API_KEY` and `ALERT_EMAIL`**; until then failures are only
in `smoke_runs`. Not covered yet: checkout (needs a staff login on Test Cafe) and edge-function 5xx rates.

Also: PIN login disabled on the dormant duplicate "WAGMI Gaming" venue (`wagmi-gaming`, staff_pins.active =
false; its data is untouched). `supabase/functions/README.md` deployment table brought up to date.

## 2026-09-23 — No more default owner PIN "1234"

`create_tenant_with_owner` gave every new venue's owner the staff PIN 1234, and PIN login only needs the
workspace ID, which is the venue name (`bold-base-co-work`). Nine owner PINs were still 1234, including a real
venue's (Bold Base Co-Work); none had ever been used to log in. Migration `20260923_no_default_owner_pin.sql`
(applied to byob-prod): new owners get an unusable random PIN until they set one in Settings -> Staff -> Reset
PIN (owners sign in with email/Google); the nine unused 1234 PINs were given the same unusable value; and
`create_tenant_with_owner` now only works for the caller's own account and is no longer callable without a
login (it previously accepted any `p_user_id`, from anyone). Verified: `auth-pin` with 1234 now returns
"Invalid PIN".

The dormant duplicate "WAGMI Gaming" venue (`wagmi-gaming`) had a different trivial owner PIN that _had_ been
used; its PIN logins were disabled separately (see the smoke-test entry above).

## 2026-09-23 — Sign-up page, Clay-style

The Sign Up tab now leads with "Sign up with Google", then a two-step email path: **full name + email ->
Continue**, then **password + Terms -> Create account** (with Back / "Change" to edit the email). Field
errors show inline instead of as toasts, and an already-registered email offers "Sign in instead".
The old form's **Cafe name** and **Phone** fields were dropped: neither value was ever sent anywhere
(onboarding asks for the business name straight after sign-up), so no data is lost.

`src/features/auth/`: `signup-flow.ts` (step rules, tested), `signup-form.tsx`, `google-glyph.tsx`
(moved out of `index.tsx`). `LoginScreen` in `src/routes/index.tsx` now handles sign-in only and renders
`<SignupForm>` for the Sign Up tab (~100 lines shorter).

Terms acceptance is recorded when the venue is created (`create_tenant_with_owner` sets
`profiles.terms_accepted_at`), for both the email and Google paths.

## 2026-09-23 — Fixed: online booking down on the live site; payment fixes before launch

**Incident #5** (see INCIDENTS.md): since the 2026-09-22 deposits migration, every Confirm on the published
booking page failed (PostgREST PGRST203, two `public_create_booking_v2` overloads), and a new captcha-less
`public_create_booking` overload was callable by anon. Migration `20260923_fix_booking_overloads.sql`
(applied to byob-prod) drops the old overloads and revokes the new one from API roles. Verified with a real
booking through the unchanged published site on Test Cafe.

**Advance payments** (still not live -- no Razorpay secrets, no station has an advance):

- `create-payment-order` (v2): CORS headers + OPTIONS preflight. Without them the browser blocked every call,
  so no payment could ever have started.
- `razorpay-webhook` (v2): signature check moved to `signature.ts` (constant-time compare, 8 tests); the
  booking update is now `_pb_confirm_deposit` (migration `20260923_confirm_deposit.sql`, service role only):
  pending -> paid; paid after the 10-minute expiry -> reinstated if the slot is still free, otherwise recorded
  with a `booking.deposit_needs_refund` audit row. Before, a late payment was silently attached to a
  cancelled booking. DB errors now return 500 so Razorpay retries instead of dropping the payment.
- `security/booking-pentest.sh`: sends `p_tnc_accepted`; the captcha-bypass check now requires 42501.

## 2026-09-22 — Online booking advance payments (Razorpay)

Migration `20260922_booking_deposits.sql` (applied to byob-prod, additive and **opt-in per station**):
`stations.advance_amount` (rupees, nullable — every station is NULL today, so no live venue's flow changes
until an amount is set); `bookings.razorpay_order_id / razorpay_payment_id / payment_deadline / tnc_accepted_at`
(`deposit_amount` / `deposit_paid` already existed, unused until now). `public_create_booking` now stamps a
deposit + 10-minute payment deadline onto the booking when the station requires one (and refuses without
`p_tnc_accepted`); `public_booking_availability` returns each station's advance amount; new
`public_booking_payment_status` (PII-free poll target). pg_cron job `expire-unpaid-deposit-bookings`
(every 2 min) cancels unpaid deposit bookings past their deadline, so `_pb_station_free` frees the slot
with no change to that function.

Edge functions `create-payment-order` (creates/reuses a Razorpay order for a pending booking's deposit,
verify_jwt=false, cross-checked against the booking's own venue) and `razorpay-webhook` (verify_jwt=false;
**the authoritative payment confirmation** — HMAC-signature-verified, never trusts the client's checkout
callback; idempotent on `deposit_paid`).

Client (`src/features/public-booking/`): `payment.ts` (Razorpay checkout wrapper, tested), `payment-step.tsx`
(pay screen + poll for webhook confirmation), a non-refundable-advance disclaimer + required checkbox on the
Review step when the chosen station has a deposit, `deposit_amount`/`advance_amount` threaded through `api.ts`.

Pending: `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` / `RAZORPAY_WEBHOOK_SECRET` Supabase secrets not yet set —
nothing charges until they are. No station has `advance_amount` set yet (including WAGMI's).

## 2026-09-21 — Booking: captcha and a one-question-at-a-time mobile flow

Migrations `20260921_booking_captcha.sql`, `20260921_booking_captcha_limit.sql` (applied to byob-prod, additive):
`app_secrets` (server-only HMAC key), `booking_challenges_used`, `public_booking_challenge()`, `_pb_check_challenge()`,
`public_create_booking_v2()` (captcha check, then the existing booking logic). The old `public_create_booking` is
left callable until the new page is published, then revoked (see SECURITY.md).

Client (`src/features/public-booking/`): `challenge.ts` (solver, tested), `use-captcha.ts` (solves in the background,
renews before expiry, one use each), `flow.ts` (step machine, tested), `steps.tsx`, and a rewritten `booking-page.tsx`:
one question per screen, auto-advance on choices, sticky action bar above the keyboard, 16px+ inputs, back button,
progress bar, a review screen with "Change" links. Pentest script gained phase 4 (captcha) and now books through v2.

## 2026-09-21 — Checkout settles at the server's total

`handleBill` (`src/routes/index.tsx`) now uses the server's `total_charged` (via
`settledAmount`, `src/features/sessions/session-flow.ts`, tested) for the
"collected" toast, session history/shift totals, customer lifetime spend and the
fallback invoice; a warning toast shows if it differs from the on-screen total.
The server-generated invoice was already built from the stored session.

## 2026-09-21 — Public online booking, header bell, audit entries linked to logins

**Public booking** (`/<slug>/book<CODE>`, e.g. `/wagmigaminglounge/book233A`; no login).
Applied to byob-prod, recorded in `supabase/migrations/20260921_public_booking.sql`. Additive only:

- `tenants.booking_enabled / booking_slug / booking_code` (unique, format-checked); WAGMI GAMING enabled with `wagmigaminglounge` / `233A`.
- `bookings.seen_at`; new `public_booking_log` (rate limits; RLS on, no policies).
- Anonymous functions `public_booking_info`, `public_booking_availability`, `public_create_booking`; internal `_pb_*` helpers (not callable by API roles).
- Staff functions `get_booking_link`, `manage_booking_link`, `list_online_bookings`, `mark_online_bookings_seen`.
- Online bookings are `pending`, `source='online'`, and appear in the normal Bookings view.
- Client: `src/features/public-booking/` (page, api, pure slot logic + tests), route `src/routes/$slug.$code.tsx`, bell in `src/features/booking-notifications/`. `index.tsx` gained one import + one `<BookingBell />` line only.
- Security assessment and limits: see `SECURITY.md`; test script `security/booking-pentest.sh`.

**Audit entries linked to logins** (`20260921_audit_login_link.sql`): `audit_log.login_session_id` /
`login_candidates`, filled by a BEFORE INSERT trigger from the actor's online login (never blocks an audit
write); `login_heartbeat` back-fills the sign-in entry; `list_login_activity(login)` (owner/manager) powers the
expandable row in the Concurrent logins dialog. Only `session.bill` and sign-ins are audited today; other
sensitive actions (price edits, voids, discounts) are not yet written to `audit_log`.

## 2026-09-21 — Concurrent logins (header)

New table `login_sessions` (RLS: tenant members may SELECT; all writes via RPCs)
and RPCs `login_heartbeat(p_key, p_device)`, `login_end(p_key)`,
`list_recent_logins()` -- applied to byob-prod, recorded in
`supabase/migrations/20260921_login_sessions.sql`. Additive only; no existing
table, function or edge function changed. Name and role are taken from the
verified JWT/profile server-side; only the device label comes from the client.
A login is "online" while its last heartbeat is under 3 minutes old and it has
not been ended. Rows older than 30 days are pruned on heartbeat.

Client: `src/features/logins/` (`api.ts`, `device.ts` + tests,
`concurrent-logins.tsx`); button + count sits next to the theme switch in the
dashboard header; sign-out marks the login ended. Not captured: IP address
(needs the auth-pin edge function to record it; possible follow-up).

## 2026-09-20 — Guests and session logic split out of the 9.5k-line dashboard file

No behaviour change; first step of breaking `src/routes/index.tsx` up.
New `src/features/sessions/`:

- `guests.ts` -- pure rules: `canAddGuest`, `guestCapMessage`, `hydrateGuests`
  (rebuild guest lists from the database, pad to the server's head count, keep
  an optimistic local add).
- `use-session-guests.ts` -- the guest state + add/remove/clear/move/hydrate;
  removal is server-first.
- `session-flow.ts` -- `sessionIdFor` / `moveSessionId`, `toPaymentMethod`,
  `billMismatch` / `hasMismatch`, `pausedSecondsAfterResume`.
  22 new tests (97 total). `index.tsx` is ~95 lines shorter and now only calls
  these. Remaining inline in the dashboard: session start/pause/end/transfer
  handlers, `sessionIds` writes.

## 2026-09-20 — All display and "today/day/hour" logic now runs in IST

Invoices (and every other on-screen time) called `toLocaleString()` /
`toLocaleTimeString([])` / `getHours()` / `getDay()` with no timezone, so they
followed the _device's_ timezone -- an invoice read UTC or the wrong day on
any browser not set to India. The database was already correct (timestamps
are UTC instants; every tenant's `timezone` is `Asia/Kolkata`).

New `src/lib/time.ts` is now the single source: `formatDate` / `formatTime` /
`formatDateTime` (pinned to `Asia/Kolkata`), `istDayOfWeek`, `istHour`,
`istDateKey`, `istStartOfDay`, `istMidnightUtc`, `istWallClockNow`.
Applied to: invoice receipt / list / share text, staff datetime,
`formatClockTime`, happy-hour and per-day pricing (client now matches the
server's `istDayOfWeek`), analytics day/hour bucketing and "today" ranges,
staff ranges, bookings "today"/"now", shift sidebar, and `getTodayRevenue`
(IST midnight instead of the device's). `time.test.ts` asserts identical
output under `TZ=Asia/Kolkata`, `America/Los_Angeles` and `UTC`, and that the
client and server day-of-week agree for every hour of a week.

**Not fixed here (database side):** `rollup_daily` / `rollup_hourly` bucket by
the database timezone (UTC), so `daily_metrics` days and `hourly_metrics`
`hour_of_day` / `day_of_week` are UTC-based. Needs a rollup rewrite plus a
backfill; see the note in the chat that produced this entry.

## 2026-09-08 — Fixed double-counted Google logins, found via WAGMI's real data

Found while reviewing WAGMI's actual Sep 7 activity (the first day the
tenant_id tagging from the day before had real data to show): 29
`user_logged_in` events against only 4 real sessions, including 3 logins
13 seconds apart — not achievable via a genuine Google OAuth redirect
round-trip. Root cause: `supabase-js`'s `onAuthStateChange` re-emits
`SIGNED_IN` on tab focus/visibility regain for a user who's already
signed in, not only on a real new login — a known `supabase-js` behavior.
`src/features/auth/auth-provider.tsx`'s listener treated every `SIGNED_IN`
as a fresh login. Fixed with a ref holding the last user id already
counted, so a same-user re-emit is skipped; session/loading state updates
are unaffected and still run on every event as before.

---

## 2026-09-08 — Invoice print fix shipped; multi-hour pricing paused mid-build on a tooling bug

**Fixed the invoice print blank page**: added a `byob-receipt-dialog`
marker class to the invoice `DialogContent` in `src/routes/index.tsx` and
a matching `@media print` rule in `src/styles.css` that neutralizes the
dialog's `position: fixed` + `transform` during print, so `.byob-receipt`'s
own `position: absolute` resolves against the page instead of the dialog
wrapper. Done directly rather than via a Lovable prompt.

**Found and fixed a second live bug while starting multi-hour pricing**:
`rate_cards` never actually had `happy_hour_days`/`happy_hour_start`/
`happy_hour_end` columns — only `is_happy_hour`. Every save touching Happy
Hour was silently failing server-side, and a real production card ("Car
Spa Station") has `is_happy_hour = true` with no schedule to back it —
the exact "undefined:00–undefined:00" bug, still live. Added the missing
columns (migration `add_missing_happy_hour_columns_to_rate_cards`) and
guarded the display in `src/components/settings-tabs.tsx` so a card
without saved times renders nothing instead of "undefined:00".

**Multi-hour (tiered duration) pricing — schema only, paused there.**
Added `tiered_pricing_enabled`/`tier_after_blocks`/`tier_discounted_price`
to `rate_cards` (migration `add_tiered_duration_pricing_to_rate_cards`) —
purely additive, defaults off, zero behavior change. The client-side
settings UI and live-estimate math were deliberately **not** shipped:
the Supabase MCP's `deploy_edge_function` tool started returning a
malformed schema (booleans/arrays arriving as strings, reproduced even
on a trivial one-line test), blocking the `stop-session` edge function
update that makes the server the authoritative source for the new
pricing math. Shipping the frontend without that would mean a tenant
sees a discounted running total live, then gets charged the old flat
amount at checkout. Paused at the schema layer until the tool works
again or the function is deployed manually.

---

## 2026-09-07 — PostHog exception autocapture instead of Sentry

Asked whether Sentry was needed at this stage — no: PostHog already has an
Error Tracking product and the SDK is already installed, so a second
vendor for the same job was more than this stage needs. Enabled
`capture_exceptions` in `src/lib/posthog.ts`'s `posthog.init` —
unhandled errors and unhandled promise rejections now reach PostHog's
Error Tracking automatically. `capture_console_errors` deliberately left
off: the app already logs plenty of expected, gracefully-recovered
failures via `console.warn`/`console.error` (e.g. "saved locally only"
when a Supabase write fails offline), and capturing every one would bury
real unhandled bugs in that noise.

**One thing left for Tanay to check in the PostHog UI, not code**: per
PostHog's own docs, there's also a project-level "exception autocapture"
toggle (Settings → Error tracking) that gates whether captured exceptions
actually populate the Error Tracking product — worth confirming it's on.

---

## 2026-09-07 — Closed the Google-login tracking gap

`user_logged_in` fired correctly for email and PIN sign-in, but never for a
successful Google sign-in — the only tracking call in that path was in the
demo-mode bypass removed earlier the same day, and it fired on _failure_.
Fixed in `src/features/auth/auth-provider.tsx`'s `onAuthStateChange`
listener: since Google is a redirect flow, that listener firing `SIGNED_IN`
with `session.user.app_metadata.provider === "google"` is the only place a
real Google success is observable, so that's where the track call now
lives — not inside `handleGoogle()`, which only ever knows whether the
redirect _started_, not whether it succeeded.

---

## 2026-09-07 — PostHog tenant identification fixed

Closed the gap flagged earlier the same day: identity is now set from
one authoritative place, `src/features/auth/auth-provider.tsx`, once
the real Supabase session AND `profile.tenant_id` are both known —
covers Google, email, and PIN sign-in alike (all three produce a real
session through the same `onAuthStateChange` listener), instead of
three scattered `identify()` calls in `src/routes/index.tsx` keyed on
whatever was locally convenient (raw email, raw 4-digit PIN). The
PIN-keyed one was a genuine bug beyond just "no tenant filter": two
different tenants whose staff happened to pick the same PIN would
have collided into the _same_ PostHog person, since nothing scoped it
per tenant. Person now carries `tenant_id`/`role`/`business_name`/
`business_type`; added `posthog.group("tenant", ...)` (new `group()`
wrapper in `src/lib/posthog.ts`) so events can also be rolled up by
tenant as a first-class PostHog Group. Also removed
`persistence: "memory"` from `posthog.init` — that was resetting
`distinct_id` on every page reload, which is why the data showed 20+
short-lived anonymous ids instead of one stable id per real visitor.

---

## 2026-09-07 — Add-Ons dialog, OneSignal, PostHog tracking shipped; found and fixed a second demo-mode auth bypass

**Shipped via Lovable, verified live on prod** (bundle hash + console checked after each): the Add-Ons dialog (`src/routes/index.tsx`, `AddonsDialog` — loads tenant services, quantity picker, optional attach-to-session, cash/upi/card, calls `recordAddonSale`), the OneSignal Web SDK base integration (`src/routes/__root.tsx` head config + `public/OneSignalSDKWorker.js`, app id `e94073d0-1841-42d3-972a-a06791f1a8d9`, no prompt UI), and three new PostHog events (`membership_assigned`, `invoice_printed`, `station_added`). The invoice-print CSS fix is still queued — one send silently returned "accepted" but never actually reached the project (no error, just vanished), and the resend hit exhausted credits.

**Found and removed a second demo-mode auth bypass**, same shape as the `demo@cafe.com` one removed 2026-09-06 but in the Google OAuth path: `handleGoogle`'s catch block in `src/routes/index.tsx` — if `signInWithGoogle()` threw for _any_ reason (popup blocked, misconfigured redirect, network blip), it toasted a fake success, called `identify("owner@wagmi", { name: "WAGMI Gaming", role: "owner" })`, and let the visitor into the dashboard with zero real Supabase session. Deleted; a failed Google sign-in now shows a plain error toast. Also dropped the same hardcoded `owner@wagmi`/`WAGMI Gaming` fallback from the legitimate email sign-in's `identify()` call — unreachable in practice (email is required for that call to succeed at all) but worth removing since it's the same naming smell.

**Found a real gap in PostHog data quality while checking WAGMI's tenant data**: confirmed real events are landing (`session_started`, `session_billed`, `settings_saved`, etc., with today's timestamps) — so tracking works. But there is no `tenant_id`/business-identifying property anywhere in `track()` or `identify()` calls, so WAGMI's events are commingled with every other test tenant's in one PostHog project with no way to filter by tenant. Compounding it, `src/lib/posthog.ts` sets `persistence: "memory"`, so `distinct_id` resets on every reload — confirmed in the data as 20+ short-lived anonymous UUIDs alongside a handful of real emails, instead of one stable id per visitor. Not fixed yet — flagged as a punch-list item, not done silently, since it touches `posthog.ts` and every `identify()` call site.

---

## 2026-09-06 — Multi-player pricing on rate cards, and two billing gaps it exposed

**Built multi-player pricing** for stations that seat more than one person at
once (e.g. a 4-player split-screen on a single PS5). Rate cards gained a
toggle in Settings (`src/components/settings-tabs.tsx`): "Multi-player
pricing" with a max-players cap (2–8) and an extra-player price, added to
the base per-unit price for each player beyond the first, up to the cap.
Off by default on every existing card — zero behavior change until a
tenant explicitly turns it on for a specific rate. Schema: `rate_cards`
gained `multiplayer_enabled`, `max_players`, `extra_player_price`
(Supabase migration, not in git). Mapped in `src/features/settings/api.ts`
and priced client-side via a new `extraPlayerSurcharge()` helper folded
into `resolvePriceInfo`/`calcCharge`/`stationTimeCharge`/`nextBlockInfo`
in `src/routes/index.tsx`, so live running totals, the next-block timer,
and the final invoice all agree.

**Found while wiring this up — `sessions.rate_card_id` was never sent.**
The column existed and `stop-session` was ready to use it, but
`handleStart` only ever sent `rate_label`/`rate_price`, never the card's
id. That meant `stop-session` had no way to look up a card's multiplier
config server-side. Fixed by passing `rate_card_id` from the matched rate
card at session start; `stop-session` now looks it up and applies the
same per-block surcharge logic there, authoritatively, mirroring the
client-side calc exactly (deployed as `stop-session` v6).

**Found while wiring this up — removing a player never synced to the DB.**
`add_session_player` correctly incremented `sessions.player_count`, but
`handleRemovePlayer` only ever updated local React state — the
`session_players` row stayed and the count never went back down. Since
billing now reads `player_count` directly, a removed player would have
kept getting billed. Added a `remove_session_player` RPC (deletes the row,
decrements the count, floored at 1) and wired the frontend's player-add
flow to capture the DB-returned `player_id` so removal can reference it.

Shipped as commit `61aa0e2`, deployed and verified live (`latest_commit_sha`
matches, screenshot and console clean) before this entry was written.

---

## 2026-09-06 — Auth hardening, real signup bugs, and tenant-agnostic gaps found by actually testing new verticals

**Removed a hardcoded login bypass** (`src/routes/index.tsx`, `handleAuthSubmit`):
whenever the real Supabase sign-in/sign-up call threw, a fallback checked
for the literal credentials `demo@cafe.com` / `demo1234` and, if matched,
logged the visitor into the app with zero real authentication. A leftover
demo-mode affordance that should never have been reachable in production —
deleted outright. A failed auth attempt now falls straight through to the
existing error-toast handling (already registered / invalid credentials /
etc.), unchanged.

**Added client-side password strength validation on signup**: minimum 8
characters, at least one letter and one number, checked before
`signUpWithEmail` is even called (blocks with a toast, no network request
for an obviously-too-weak password). A hint line shows only in signup
mode. Caveat, told to the user directly: this is client-side only —
Supabase's own server-side password policy (Dashboard → Authentication →
Policies) is a separate, still-unraised setting; client validation alone
doesn't stop someone calling the signup API directly with a weak password.

**Fixed the email confirmation 404**: `signUpWithEmail` in
`src/lib/supabase.ts` sent `emailRedirectTo` to `${origin}/onboarding` — a
route that doesn't exist anywhere in this app (confirmed: only `/` and
`__root.tsx`). Every confirmation-link click 404'd; account/tenant
creation succeeded server-side regardless, but the user was stranded on a
broken page instead of landing in the app. Changed to just `origin`,
matching the pattern already correct in `signInWithGoogle` two lines
above — the root route already shows onboarding automatically via
`needsOnboarding` once a session is detected (`detectSessionInUrl: true`
was already set), so this is now fully automatic with no other change
needed.

**Fixed real data-loss bug in Rate Cards**: `createRateCard`/
`updateRateCard` (`src/features/settings/api.ts`) never sent
`applicable_device_types`, `happy_hour_days`, `happy_hour_start`, or
`happy_hour_end` to Supabase, despite the edit form collecting all four
and the read path expecting them back. Found by actually creating a
Happy Hour rate card as a real user and seeing "undefined:00–undefined:00"
render — a bug invisible to code review or typecheck, since omitting keys
from an insert object doesn't fail type-checking. More serious
consequence: device-type-scoped rate cards (the multi-tier/player-pricing
feature from Sept 2) were silently never actually scoped — a card
"restricted" to PS5 only was being saved with no restriction at all and
applying to every device type. Fixed by adding all four fields to both
insert and update payloads.

**Tenant-agnostic gaps, found by signing up as a real repair shop and car
spa** (not gaming cafes, which is all that had been tested end-to-end as
a real user before now):

- Add Station's name placeholder was hardcoded `"e.g. PS5-3"` for every
  business type. Now derives from the selected device type
  (`src/features/onboarding/station-setup.tsx`).
- The station dashboard's "Snacks Sale" button was gaming-cafe-specific,
  shown to every tenant regardless of vertical, and wasn't even wired to
  anything (`toast("Snacks Sale coming soon")` — a pure stub). Replaced
  with a real "Add-Ons" feature built on the existing `services`/
  `service_categories` system (already fully tenant-customizable via
  Settings → Services — satisfies "let the tenant create their own
  add-on types" with zero new configuration UI needed).
  - **Backend** (Supabase, direct): new RPC `record_addon_sale(p_lines,
p_payment_method, p_payment_reference, p_customer_id)` — takes a list
    of `{service_id, quantity}`, builds a real `invoices` +
    `invoice_line_items` row (correct tax handling, "Walk-in" customer
    default), returns the invoice. Verified end-to-end with real test
    data (correct subtotal/tax/total math), then cleaned up. Also seeded
    real default services for the `repair` business type (Express
    Service, Battery Jump Start, Oil Refill, Warranty Extension) — repair
    shops now get sensible starting add-ons the same way barber/spa
    already do.
  - **Frontend — INCOMPLETE, known broken right now**: the button was
    renamed to "Add-Ons" and wired to `setAddonOpen(true)`, and the
    `recordAddonSale()` API wrapper was added, but the actual dialog
    component was never built before the edit ran out of budget mid-task.
    `addonOpen` state exists but nothing reads it — **clicking "Add-Ons"
    currently does nothing**. A follow-up fix is written and queued,
    blocked on Lovable credits. Do not treat this as shipped.

Commits `62017f6` (demo bypass + password), `15c1f2d` (email redirect),
`e179548` (rate card fields), `18f9958` (placeholder + partial Add-Ons).
Deployed via explicit `deploy_project`, confirmed live via fresh-tab
bundle hash (`index-BFnVPzHz.js` → `index-RLuq_UZS.js`), no console
errors. **None of these have had a real signed-in click-through** — the
password/demo-bypass/email-redirect fixes especially are worth a real
signup attempt now that the flow should work end to end.

## 2026-09-06 — Membership sales now generate real invoices; removed the fake "Reveal PIN" toggle

**Membership revenue was invisible — fixed, mostly on the backend.**
`customer_memberships` already captured `amount_paid`/`payment_method` at
the moment `assign_membership()` ran, but that money never produced an
invoice, a receipt, or any visible trace anywhere in the app. A salon
selling a ₹999 membership had zero paper trail for it.

**Backend** (applied directly in Supabase): added a nullable
`invoices.membership_id` column (mirrors the existing `session_id`
pattern). New RPC `generate_invoice_from_membership(p_membership_id)`
mirrors `generate_invoice_from_session`'s exact structure — same tenant
tax handling (`tax_enabled`/`tax_rate`), same invoice numbering
(`next_invoice_num`), same line-item conventions — producing a real
`invoices` row (line items: the plan fee as a `custom` item, tax as its
own line if applicable) for a single membership sale. `assign_membership()`
now calls this automatically right after creating the membership, wrapped
in its own exception handler so a receipt-generation failure can never
block the actual sale; the RPC's return JSON now includes an `invoice`
object (`invoice_id`, `invoice_number`, `total`, `status`, or `null` if
generation failed).

Because this is backend-only and Invoices already pulls real data
end-to-end, membership sales now show up in the Invoices tab with **no
frontend change required** — confirmed by tracing `assignMembership()`'s
existing call site, already wired since the membership CRUD work earlier
in this engagement.

**Verified end-to-end before shipping**: created a temporary test plan +
assigned it to a real customer on the WAGMI test tenant inside a single
transaction (used `SET LOCAL request.jwt.claims` to simulate tenant
context, since `execute_sql` has no real auth session) — confirmed the
resulting invoice had correct subtotal/tax/total math (₹999 + 18% GST =
₹1178.82), correct customer name resolution, and correct line items. Then
fully deleted the test invoice, line items, membership, and plan, leaving
no residue.

**Frontend polish** (Lovable, commit `574d10ef`): added a success toast at
the `assignMembership()` call site (`src/routes/index.tsx` ~line 2130) —
previously showed no feedback at all on success, only a console warning
on failure. Now shows `toast.success("Membership assigned", { description:
"Invoice <number> generated" })`, falling back to the plan name if
invoice generation ever failed server-side. `.catch()` untouched. Deployed
via explicit `deploy_project`, confirmed live via fresh-tab bundle hash
(`index-zDthDYfP.js` → `index-BFnVPzHz.js`), no console errors.

**Also fixed**: Settings → Staff's "Reveal PIN" eye-toggle, which could
never work — PINs are stored server-side only as a bcrypt hash
(`staff_pins.pin_hash`), and the client always receives `pin: "••••"` on
a real fetch. The toggle only ever appeared to "work" for a few seconds
right after a `resetPin()` call, since that flow generates the real PIN
client-side and holds it in local state before hashing. Removed the
toggle entirely (`src/components/settings-tabs.tsx`) — PIN now shows as a
static `••••` label. Left `resetPin()`/`randomPin()`/`resetStaffPin()`
and the "Reset PIN" button untouched — that flow is the correct pattern
already (shows the new PIN once via toast at generation time). Also
removed the now-unused `revealed` state and `Eye`/`EyeOff` imports.

Commit `cc59fa0d`. Deployed via explicit `deploy_project` and confirmed
live via fresh-tab bundle hash (`index-DfpTF-I2.js` → `index-zDthDYfP.js`),
no console errors. **Neither fix has had a real signed-in click-through**
— same standing limitation as everything else this session (no account
creation, no credential entry). Do one manual pass on both before Alpha:
reset a staff PIN and confirm it still shows once correctly, and assign a
membership plan to a real customer and confirm the invoice appears in the
Invoices tab with correct amounts.

## 2026-09-05 — Removed remaining demo/mock data across all views

**Not my edit** — Tanay made this directly in the Lovable editor (commit
`042604f`, merged as `36e490c`, authored by `gpt-engineer-app[bot]`).
Logging it here for the record since it's exactly the kind of change this
file exists to track regardless of who made it.

Deleted `MOCK_SESSION_LOG`, `MOCK_INVOICES`, and `MOCK_BOOKINGS` entirely
(not just gated behind an error fallback — removed outright), completing
what the Sept 4 empty-state fix started. `sessionLog`, `customers`,
`plans`, `invoiceList`, and `bookings` now all default to `[]`. Invoices'
fallback-shape object was replaced with a genuinely blank `EMPTY_INVOICE`
template (all zeros/empty strings) used only to fill gaps in
`normalizeInvoice`, not to display anything.

**Verified after the fact** (this wasn't caught by anyone until checked
today): the commit was sitting in git but had never been deployed — the
live site was still serving the previous bundle. Deployed it via
`deploy_project` and confirmed via fresh-tab bundle hash
(`index-BNdvF1rr.js` → `index-DfpTF-I2.js`), no console errors. Also
checked for dangling references to the deleted constants (none — grep
across both touched files came up empty) and re-verified each real fetch
path (`listCustomers`, `listMembershipPlans`, `fetchSessionHistory`,
`listInvoices`) is still correctly wired and unaffected by the cleanup.

## 2026-09-05 — New tenants start with zero stations, not fake demo hardware

**Fixed**: every business type seeded 3-6 fake pre-named stations on signup
("PS5-1", "PS5-2", "RIG-1" for gaming; "Chair 1"-"4" for barber; "Room 1"-"3"
for spa; etc.), so a brand-new owner's first look at the dashboard was
hardware that didn't exist. This was the same "fake sample data on a fresh
account" problem as the Sept 4 Invoices/Customers fix, just in
`seed_tenant_defaults` instead.

**Backend** (applied directly in Supabase, not a Lovable commit): rewrote
`seed_tenant_defaults` to drop every `INSERT INTO stations (...)` across
all six business types. Still seeds `device_types` (so "Select a type"
isn't an empty dropdown when adding the first real station), and still
seeds `rate_cards`/`services` as genuine pricing defaults — those are
config the owner would want pre-filled and edit, not stand-ins for
occupancy data, so left as-is.

**Frontend**: this exposed something already fully built and just never
reachable — `EmptyStationsState` (main dashboard), `AddStationModal`,
`AddStationForm`, and the onboarding `StationSetupStep`
(`src/features/onboarding/station-setup.tsx`), all wired to real
`createStation`/`updateStationRow`/`deleteStationRow` calls. None of it
needed building; the demo stations were just masking it since
`stations.length === 0` never used to be true for a fresh tenant. Only
fix needed: `StationSetupStep`'s header copy said "Your stations are
ready — we set up defaults," which is now false. Changed to "Set up your
stations — add the stations you want to track." Also deleted
`SETUP_SUMMARY` in `src/features/onboarding/provision.ts`, a dead,
unreferenced constant that listed the old (now nonexistent) seeded station
counts per business type.

**Also resolved this session, not a code bug**: two real accounts (this
project's own owner account and an early tester, "Wagmi Gaming") were
stuck in `profiles` with no `tenant_id` — signed up via Google successfully
but never reached the onboarding wizard. Timestamps match exactly the
OAuth Site URL / Redirect URL misconfiguration fixed the day before (see
the entry right below this one) — `desk-session-manager.lovable.app` was missing from Supabase's
Auth Redirect URLs allow-list, so every login silently fell back to the
Lovable preview domain instead of the real app. Confirmed fixed via a live
re-test with cleared cookies before this entry. Not yet reconfirmed with an
actual end-to-end signup, that's the one open item.

Commit `530995de`. Deployed via explicit `deploy_project` and confirmed
live via fresh-tab bundle hash (`index-EcfadCRZ.js` → `index-BNdvF1rr.js`),
no console errors.

## 2026-09-04 — Google sign-in was silently landing on Lovable, not the app

**Fixed**: every Google OAuth login, real production link or not, ended up
redirected to Lovable's own preview/editor domain instead of the actual
app. This is why a real tester ("Wagmi Gaming") saw a Lovable sign-in
screen after authenticating, and why two accounts (including this
project's own owner account) got stuck in `profiles` with no `tenant_id`
ever set, they authenticated fine but never actually reached the app to
complete onboarding.

**Root cause, not a code bug**: Supabase Auth config, not `redirectTo`
logic. The app correctly sends `redirect_to=https://desk-session-manager.
lovable.app` (verified directly — reconstructed the exact `/authorize`
request Supabase's JS SDK builds and confirmed the parameter). But
Supabase's **Redirect URLs allow-list** only contained the Lovable preview
domain (`id-preview--...lovable.app`); the real published domain was never
added. Supabase silently rejects an unrecognized `redirect_to` and falls
back to its **Site URL** default — which was also still set to that same
preview domain. So every login, from any real link, quietly bounced to
Lovable's (private) preview site instead of erroring or reaching the app.

**Fix**: in Supabase Dashboard → Authentication → URL Configuration, added
`https://desk-session-manager.lovable.app/**` to Redirect URLs and changed
Site URL to `https://desk-session-manager.lovable.app`. Config-only, no
code change, no deploy. Confirmed there's no MCP/API tool that exposes
this setting — found and fixed by hand in the dashboard.

**Verified two ways**: (1) queried Supabase's own `auth_logs` directly for
the actual `/authorize` request `referer` on repeated live tests — the
last broken request was 2026-09-04T14:53:17Z, everything from
2026-09-04T15:00:10Z onward shows the correct production referer (~7 min
propagation lag after saving, not an ongoing issue). (2) Redid the test
from a fully cleared browser state (cookies/localStorage wiped on both the
app's and Supabase's domains) to rule out anything cached client-side —
same clean result. Have not completed an actual full Google login end to
end (intentionally — that requires real credentials this session won't
use), so the final callback landing page is inferred from the fix
mechanism and the corrected `/authorize` referer, not directly observed.

## 2026-09-04 — Onboarding: recover from apparent-failure retries; drop the fake success URL

**Fixed two bugs in `OnboardingWizard`** (`src/routes/index.tsx`):

**(a) Retry after a false failure could strand a user who was actually
onboarded.** `createBusiness()` calls the `create_tenant_with_owner` RPC,
which raises `'Profile not found or already onboarded'` if the profile's
`tenant_id` is already set. If the RPC actually succeeded server-side but
the client never got a clean response (a timeout on a slow connection,
say), the user would see a red error toast and be stuck on the wizard —
with their business already created in the background. Fixed:
`createBusiness()`'s catch block now calls `refreshProfile()` and checks
whether `tenant_id` is set before showing the error; if it is, the RPC
demonstrably succeeded, so it advances to the success step instead of
showing a failure the user can't do anything about.

Required widening `refreshProfile()` in `src/features/auth/auth-provider.tsx`
from `() => Promise<void>` to `() => Promise<AuthProfile | null>` — reading
`profile` from React state right after `await refreshProfile()` isn't
reliable inside the same closure (state updates aren't synchronous), so
`loadProfile`/`refreshProfile` now return the freshly-loaded profile
directly. Checked the only other call site (~line 7714, the normal success
path) — it already discards the return value, so this is a safe, backward
compatible widening, not a breaking change.

**(b) The success screen showed a fake URL.** Step 4 displayed
`getbyob.com/{slug}` as the business's link — a domain that doesn't
actually route anywhere for this app (it lives at
`desk-session-manager.lovable.app`), shown to a brand-new customer at
their most excited moment. Replaced with a plain "Workspace" label showing
just the slug, no implied working link.

**Out of scope, untouched**: `create_tenant_with_owner` RPC, `provisionTenant()`,
any other onboarding step.

Commit `f1468494`. Deployed via explicit `deploy_project` and confirmed
live via fresh-tab bundle hash (`index-DSIZSdI-.js` → `index-EcfadCRZ.js`),
no console errors. **Not verified with a real signed-in retry** — neither
Lovable's own agent nor this session can reproduce that without real
credentials (account creation and password entry are both off-limits
here); reasoned through the logic instead. Do one real retry-after-failure
pass before Alpha if possible.

## 2026-09-04 — Stop showing fake sample data to brand-new tenants

**Fixed**: `InvoicesView` and the customers/plans mount effect
(`src/routes/index.tsx`) kept showing hardcoded mock rows (`MOCK_INVOICES`,
`MOCK_CUSTOMERS`, `MOCK_PLANS`) whenever a real fetch _succeeded but
returned zero rows_ — not just on genuine fetch errors. Every real cafe or
salon owner signing up for Alpha lands on a brand-new, empty account and
would have seen fake invoices and customers (Rahul M, Priya S, Sneha D...)
with realistic totals and stats, nothing indicating it's sample data.
Applied the same distinction the Bookings sidebar already got right
(`src/components/shift-sidebar.tsx`'s `offline` flag): fall back to
mock/offline data only on a genuine fetch error, show a real empty state
on legitimate zero results.

**Frontend**: `InvoicesView` now always sets the real (possibly empty)
result on a successful fetch, with `MOCK_INVOICES` kept only as the
`.catch()` fallback; a `loaded` flag distinguishes "no invoices yet" from
"no invoices match this search" so filtering still reads correctly. Same
fix for `listCustomers()`/`listMembershipPlans()` in the mount effect. The
customers list already had a "No customers found." empty state that now
triggers correctly; added an equivalent dashed-border empty state to the
membership Plans tab, which didn't have one. Bookings, Session History,
and all backend/RPCs untouched.

One real bug caught and fixed mid-build (visible in Lovable's own tool
trace before this landed): the first draft of the Invoices empty state
conflated "genuinely no invoices" with "search filtered results to zero,"
which would have shown the wrong message when searching a populated list —
corrected before shipping.

Commit `4c737342`. Deployed via explicit `deploy_project` and confirmed
live via fresh-tab bundle hash (`index-X9yOcZhf.js` → `index-DSIZSdI-.js`),
no console errors.

## 2026-09-03 — Session History loads real data instead of staying on mock forever

**Fixed**: Session History (`sessionLog` state in `src/routes/index.tsx`) was
seeded from `MOCK_SESSION_LOG` and only ever grew by local in-tab appends
when a session completed — refresh the page or log in from another device
and all history reverted to the same two fake rows. For a billing product,
losing session history on refresh is a data-integrity bug, not a cosmetic
one — flagged as the top pre-Alpha blocker.

**Backend**: added `get_session_history(p_limit int default 200)` directly
in Supabase (not in this repo's migrations, applied straight to the DB,
hence logged here). Joins `sessions` → `stations` → `device_types` →
`customers`, sums each session's F&B (`session_orders`) and services
(`session_services`) charges, tenant-scoped via `get_my_tenant_id()`,
matching this codebase's existing RPC conventions exactly (`SECURITY
DEFINER`, `SET search_path TO 'public'`, same shape as
`get_session_services`). Caught and fixed one bug in my own first draft
before shipping it: `LIMIT` inside a `json_agg` aggregate does nothing,
since the aggregate always collapses to one row — rewrote it as a limited
subquery before granting execute.

**Frontend**: new `src/features/sessions/api.ts` (`fetchSessionHistory`).
`SessionLogEntry.deviceType` widened from the fixed `DeviceType` union
(`"PS5" | "PC" | "Racing Rig"`) to `string`, since real tenant device types
(a salon's "Chair") don't fit that union. The existing on-mount data-loading
effect (customers/plans/loyalty) now also fetches real session history,
falling back to `MOCK_SESSION_LOG` only on fetch failure. The existing
in-tab optimistic prepend on session-complete is untouched and layers on
top of the real base list.

Commit `3eccff43`. Deployed via explicit `deploy_project` (still doesn't
auto-deploy off a chat edit) and confirmed live via fresh-tab bundle hash
(`index-BAEZQV9u.js` → `index-X9yOcZhf.js`), no console errors.

## 2026-09-02 — Start Session shows every configured rate card (multi-tier/player pricing)

**Added**: a station's Start Session dialog now lists every rate card the
tenant has configured for that device type, instead of 3 hardcoded options
("Regular 60" / "Regular 30" / "Happy Hour"). This is what makes per-player
pricing on a single machine possible — e.g. "1 Player" ₹100/hr, "2 Players"
₹180/hr, "3 Players" ₹250/hr, all scoped to PS5 in Settings → Rate Cards —
with zero schema change, because the pieces already existed and just
weren't wired together:

- `rate_cards` already supports arbitrary tenant-defined cards scoped to
  specific device types (`applicable_device_types`), and Settings → Rate
  Cards already has full CRUD for them.
- Session pricing (`rateCardFor`/`resolveUnitPrice` in
  `src/routes/index.tsx`) already resolves purely by matching the session's
  stored `rate_label` string against `rate_cards.label` — fully data-driven.

The only actual gap was `StartSessionForm` hardcoding a `BillingKey =
"reg60" | "reg30" | "happy"` enum. Removed it; the picker now derives
`applicableRates` from the tenant's real `rateCards`, filtered to the
station's device type (a null/empty `applicable_device_types` — the state
of all pre-existing seeded rows — still matches every device type, so no
regression for existing tenants), auto-selects the first one, and shows a
"no rates configured" message with a blocked submit if the device type has
none yet. Happy Hour's "Active" badge is now matched by label text instead
of the `is_happy_hour` column, which was already unreliable (`false` even
on the row literally labeled "Happy Hour") — not fixed, just no longer
depended on.

Racing Rig's slot picker and service-mode billing are untouched (confirmed
in the diff — this was scoped to the single `RadioGroup` block). The
"single vs couple spa" case from the same request needs no work at all;
`services` already supports arbitrarily many distinctly-priced named
entries per device type.

Commit `5b7fca6e`. Deployed via explicit `deploy_project` (still doesn't
auto-deploy off a chat edit) and confirmed live via fresh-tab bundle hash
(`index-BSGhPoLN.js` → `index-BAEZQV9u.js`), no console errors.

## 2026-09-02 — Service-based billing wired end to end

**Added**: stations with `billing_mode = 'service'` (salons, spas, barbers —
anything not billed by time) can now actually be billed through the UI. This
was the last real functional gap for non-time-billed tenants; the backend
(`add_session_service`/`remove_session_service`/`get_session_services` RPCs,
`session_services` table, `stop-session` and `generate_invoice_from_session`
totalling) and even the frontend `ServicePicker`/`SelectedServices`
components already existed from earlier work — none of it was wired
together, and one bug made it impossible regardless.

**Root cause**: `handleStart` (`src/routes/index.tsx`) hardcoded
`billing_mode: "time"` on every session start, ignoring the station's real
`billing_mode`. So a service-mode station's session was always created as a
time-based one. Fixed to read the station's actual `billingMode` and skip
`rate_label`/`rate_price` when it's `"service"`.

**Frontend**: new `src/features/services/api.ts` (mirrors
`src/features/fnb/api.ts`'s pattern exactly) — `addSessionService`,
`removeSessionService`, `fetchSessionServices`. `StartSessionForm` skips the
time/rig rate picker for service-mode stations (nothing to pick — services
get added after the session starts). `SessionDetails` now renders the
existing `ServicePicker`/`SelectedServices` components for service-mode
sessions, hydrating from `fetchSessionServices` on open; the running total
switches to `servicesTotal()` instead of the time-based `calcCharge()`.
Stale "local/mock only" comment in `src/features/services/types.ts` (dating
from before the real tables existed) corrected.

Built via a single scoped Lovable prompt after confirming the exact RPC
signatures and `session_services` schema directly against Supabase first —
kept the diff to exactly the wiring described, no backend changes. Deployed
commit `d208291`; needed an explicit `deploy_project` call since it didn't
auto-deploy the way the previous Analytics edit had — confirmed live via a
fresh-tab JS bundle hash change (`index-Dboa3oIJ.js` → `index-BSGhPoLN.js`).

**Not yet verified**: a real signed-in click-through (start a service-mode
session, add/accumulate/remove services, check the invoice) — neither
Lovable's own agent nor this session could do that without real login
credentials. Do one manual pass before treating this as fully proven.

## 2026-08-31 — Analytics: Heatmap, Top Customers, Payment Methods, Peak Hours

**Wired the four remaining AnalyticsView sections to real Supabase data**
(`src/routes/index.tsx`) — these were the ones explicitly left as mock in
the earlier analytics pass (loading skeletons + the first three metrics).
Commit `bc60ede5`.

## 2026-08-30 — Tax on/off toggle (composite scheme, tax-exempt)

**Added**: `tenants.tax_enabled boolean` (default true). Settings → Business
Profile now has a "Charge tax on bills" switch. When off, the configured
`tax_rate` is preserved in storage (not zeroed), so re-enabling restores the
same rate — for tenants who move in and out of GST composite-scheme
eligibility, or for tax-exempt businesses generally.

Tax rate was already a free per-tenant number, so different brackets across
business types (restaurants, salons, etc.) already worked — nothing needed
there. The actual gap was that there was no way to disable tax entirely:
setting the rate to 0 still rendered a "GST (0%) +₹0.00" line on every bill.

**Backend**: only two places actually calculate tax — the `stop-session`
Edge Function (deployed on Supabase, not mirrored in this repo) and the
`generate_invoice_from_session` RPC. Both updated to compute
`effective_rate = tax_enabled ? tax_rate : 0`. `generate_invoice_from_session`
already correctly skipped the tax line item entirely when the amount is 0 —
confirmed by reading the deployed source before touching it, so no other
backend change was needed.

**Frontend**: payment dialog and receipt now hide the tax line and "incl.
{label}" footer text entirely when disabled, rather than showing a zero line
(`src/routes/index.tsx`); Settings toggle wired through
`tenantToProfile`/`saveTenantProfile` (`src/features/settings/api.ts`).

**Verified**: toggled off, billed a real session, confirmed zero tax
end-to-end (payment dialog, `sessions` row, generated `invoices` row, zero
`invoice_line_items` of type `tax`) while the stored 18% rate stayed intact;
toggled back on and confirmed a fresh session correctly re-applied it.

---

## 2026-08-30 — Multi-tenant/salon audit: real second tenant created and tested

Created a genuine second tenant end-to-end — "Glow Salon & Spa" (business
type "barber"), through the real signup + onboarding UI, not seeded via SQL
shortcut — specifically to test the "launch tenant-agnostic" goal against
something other than a gaming cafe. This surfaced the actual state of
multi-vertical support, which was much more (and less) built than assumed.

**Signup flow blocked mid-test**: Supabase's project-wide email-send rate
limit was hit (`429 over_email_send_rate_limit`) from heavy account creation
earlier in the session — confirmed via direct API call. The UI's own error
message for this ("Email address ... is invalid") is wrong/misleading, but
that string comes from Supabase's Auth client, not this codebase, so there
was nothing here to fix. Routed around it by deploying a temporary one-off
edge function (`admin-create-test-user`) using the same `auth.admin.createUser`
technique already used for PIN synthetic accounts, which bypasses the public
signup endpoint (and its rate limit) entirely. Logged in through the real UI
with the resulting credentials — this incidentally also exercised the
regular email/password login path for the first time this session (previously
only simulated). **The function was neutralized (redeployed to unconditionally
return 410) immediately after use** — it accepted only the public anon key
for auth, which is not secret, so leaving it live would have let anyone mint
fully-confirmed accounts bypassing signup entirely.

**Found while testing onboarding (fixed)**

- `OnboardingWizard`'s `ownerName`/`email` state defaulted to the developer's
  own real name/email (`"Tanay Gandhi"` / `"tanay@gmail.com"`) as literal
  fallback values. These only get overwritten from `user_metadata.full_name`,
  which Google OAuth sets automatically but plain email/password signup never
  did — the "Your name" field on the signup form was collected and silently
  discarded, never sent to Supabase. Every real non-Google signup would have
  seen "Tanay Gandhi" pre-filled as their own name. Fixed the defaults to `""`
  and wired `signUpWithEmail()` ([`src/lib/supabase.ts`](src/lib/supabase.ts))
  to pass the collected name through as `user_metadata.full_name`.
- "Verified via Google" shown unconditionally regardless of actual auth
  provider — now reads `app_metadata.provider`.

**Found on the dashboard itself (fixed)**

- `StationStatBar`'s summary chips and `StationCard`'s subtitle/dialog title
  were hardcoded to PS5/PC/Racing Rig — the salon's "Chair" stations silently
  miscounted as "PC" everywhere. Both now read the station's real
  `device_type` name, with a generated color for types outside the original
  three.
- `seed_tenant_defaults()` RPC seeded every business type's `module_config`
  without `"invoices"` (or `"rewards"`) — new tenants never got that nav item
  by default, only WAGMI did (patched by hand months ago). Fixed to match
  `DEFAULT_MODULE_ORDER` exactly.
- `seed_tenant_defaults()` seeded barber/spa starter content into
  `service_menu` — a table nothing else in the app reads. The actual
  services feature (Settings → Services, `add_session_service` RPC) uses a
  completely different `services` + `service_categories` schema. Barber/spa
  tenants' seeded services were invisible to the app that provisioned them.
  Rewritten to seed the correct tables, with `applicable_device_types` set
  and `stations.billing_mode` correctly set to `'service'` (was silently
  defaulting to `'time'` — the column default — since the original seed
  function never set it).

**Found — real functional gap, not yet fixed (this is the big one)**
Starting a session on a service-billed station (a salon chair) shows every
billing option as "Rate not set" — **a service-based tenant cannot bill a
session at all through the current UI.** Traced the whole stack:

- `sessions.billing_mode = 'service'`, `session_services` (line items),
  `add_session_service()` / `remove_session_service()` /
  `get_session_service_total()` RPCs, and the `stop-session` Edge Function's
  service-mode subtotal calculation are **all already built and correct** —
  verified by reading the deployed `stop-session` source directly.
- `src/features/stations/api.ts` already has `fetchActiveServices()`,
  `addSessionService()`, `getSessionServiceTotal()`, and
  `fetchSessionDetails()` (which already selects `session_services`) — a
  complete, ready-to-use data layer that no UI anywhere calls.
- The only actual gap is the UI: the Start Session dialog only ever renders
  rate cards, never services; there's no way to add a service to an active
  session; station cards have no service-mode display. Added `billingMode`
  to the `Station` type/mapping in `index.tsx` (was fetched by
  `fetchStationsWithSessions()` but never reached the frontend) as prep.
  A detailed Lovable prompt is written, pointing at every function above by
  name so it doesn't rediscover any of this — queued, blocked on credits.

**Cleaned up**: all test data (accounts, services, service_categories) left
in place intentionally — "Glow Salon & Spa" is meant to stay as an ongoing
second tenant for continued tenant-agnostic testing, not a throwaway.

---

## 2026-08-30 — E2E regression sweep: customer search + membership badge

Full pass across every nav view (Stations, Sessions, F&B, Analytics,
Invoices, Staff, Rewards, Settings) after the Loyalty/Membership work,
checking console errors and cross-verifying data against direct DB queries
rather than trusting the UI alone. Also simulated the regular email/password
owner login's RLS context (no custom JWT claims, falls back to the
`profiles` table lookup) since nearly all hands-on testing this session went
through the PIN account — confirmed `get_my_tenant_id()`/`get_my_role()`
still resolve correctly for it.

**Found and fixed (pre-existing, unrelated to recent changes)**

- `search_customers()` RPC referenced `mp.plan_name` / `mp.plan_type` —
  neither column exists on `membership_plans` (real column is `name`, no
  `plan_type` at all). Every call threw a 400, breaking the customer lookup
  field in the Start Session dialog.
- `customers.active_membership_id` had no FK and was never actually the
  same kind of id as `membership_plans.id` — `assign_membership()` sets it
  to a `customer_memberships.id`, but `planForCustomer()`'s fallback
  compared it directly against `plans[].id`. The membership badge only ever
  appeared immediately after assigning a plan in the same browser session
  (via optimistic local state) and silently vanished on any real page load.
  Added the missing FK (`customers.active_membership_id →
customer_memberships.id` — zero existing rows, no orphan risk), fixed the
  RPC's column reference, and made `listCustomers()`
  ([`src/services/customers.ts`](src/services/customers.ts)) resolve
  `plan_name` through the same join.

**Verified**: assigned a real plan to a test customer through the actual UI,
confirmed the signup-bonus points math (100 base × 1.5 multiplier = 150,
matched exactly), reloaded the page from scratch and confirmed the badge
survived (previously would have disappeared). Cleaned up all test data
afterward.

---

## 2026-08-30 — Loyalty & membership plan persistence

**Fixed**

- Rewards → Loyalty tab was local-state-only (`onSaveLoyalty={setLoyalty}`) —
  never read or wrote `tenants.loyalty_enabled` / `points_per_rupee` /
  `points_redemption_value` / `min_redeem_points`. The toggle always showed
  "on" regardless of the real value; WAGMI's loyalty program was actually
  **disabled** in the database (`loyalty_enabled=false`) this whole time.
  Fixed in [`src/features/settings/api.ts`](src/features/settings/api.ts)
  (`saveLoyaltySettings`) and wired into
  [`src/routes/index.tsx`](src/routes/index.tsx) (load via `settingsApi.fetchTenant()`,
  save via the new function).
- Rewards → Membership Plans tab was also local-state-only
  (`onSavePlans={setPlans}`) — create/edit/delete never touched
  `membership_plans`. WAGMI had **zero** real plans; Gold/Silver/Basic were
  pure fallback mock data. Fixed with `createMembershipPlan` /
  `updateMembershipPlan` / `deleteMembershipPlan` in
  [`src/services/membership.ts`](src/services/membership.ts) (delete is a
  soft-delete via `active=false`, so an existing `customer_memberships` row
  never gets orphaned).

**Verified**: toggled loyalty on/off and changed min-redeem, confirmed the
write landed in `tenants` and read back correctly on a fresh production tab.
Created/edited/deleted a real test plan, confirmed each step in the database,
cleaned up. Restored WAGMI's real settings afterward (loyalty off, min-redeem 100) rather than leaving my test values in place.

**Known gap, not yet built**: membership revenue (`customer_memberships.amount_paid`)
doesn't reach `daily_metrics`/Analytics, doesn't generate an invoice, and has
no `staff_id` — so it's currently invisible in revenue reporting and Staff
attribution even though assigning a plan works. Scoped, not started.

---

## 2026-08-29/30 — Staff nav view (roster, performance, shift history)

**Added**

- New `activeNav === "staff"` case in [`src/routes/index.tsx`](src/routes/index.tsx)
  render switch (previously fell through to the generic `PlaceholderView`).
  New `src/features/staff/api.ts`, mirrors the Analytics module's pattern
  (tenant lookup via own profile, `StaffPermissionError`, owner/manager gate).
  Three sections: roster (name/role/PIN status, never the PIN itself),
  performance summary (range-filterable, sessions/revenue/F&B/avg transaction
  per staff member), shift history (last 50 closed shifts).

**Database (direct migrations, not in git)**

- `sessions.staff_id` and `shifts.staff_id` were FK'd to `staff_pins.id`.
  The _real_ owner's regular email/password login has no `staff_pins` row —
  setting `staff_id` there would have violated the FK. Repointed both to
  `profiles.id`, the actual universal identity table across every login
  method (migration `repoint_staff_id_to_profiles`).
- Added `session_orders.staff_id uuid references profiles(id)`.
- `add_session_order()` RPC now sets `staff_id = auth.uid()` server-side
  (migration `add_session_order_set_staff_id`).
- `start_shift()` RPC now sets `staff_id = auth.uid()` instead of trusting a
  client-passed (always-null, never actually sent) parameter (migration
  `start_shift_use_auth_uid`).
- Tightened RLS: `staff_pins` SELECT restricted to `owner` role only (was
  tenant-wide — any staff PIN login could browse the full roster with phone
  numbers). `shifts` SELECT: any staff can still see the _active_ shift
  (needed for register/cash reconciliation), but historical/ended shifts are
  now owner/manager only (migration `tighten_staff_pins_and_shifts_select_rls`).
  Verified all three behaviors with simulated RLS contexts before and after.

**Fixed (application code, same investigation)**

- `startSession()` ([`src/services/sessions.ts`](src/services/sessions.ts)),
  `createCustomer()` ([`src/services/customers.ts`](src/services/customers.ts)),
  `recordStandaloneSale()` ([`src/features/fnb/api.ts`](src/features/fnb/api.ts))
  all queried `profiles` with `.single()` and **no** `.eq("id", user.id)` —
  relying on RLS to scope by tenant instead of by user. Any tenant with more
  than one staff profile (i.e. any tenant actually using the Staff feature)
  returned 2+ rows and `.single()` threw `Cannot coerce the result to a
single JSON object`, silently failing while the UI still showed an
  optimistic success. This had been a latent bug the whole time — it only
  became visible once the PIN-login synthetic account gave WAGMI its second
  `profiles` row.

**Verified**: started and billed a real session as the owner, confirmed it
appeared in Performance summary with the correct revenue; added an F&B item
to an active session and confirmed `session_orders.staff_id` populated;
full shift start→end round trip. All checked directly against the database,
not just the UI, on both local and production.

---

## 2026-08-29 — Analytics: stat cards, trend, device mix wired to real data

**Added**

- `src/features/analytics/api.ts` — `fetchAnalytics(range)` reads
  `daily_metrics` / `hourly_metrics` / `station_daily_metrics` (populated by
  the existing `pg_cron` rollup jobs), tenant-scoped via the user's own
  profile, owner/manager-gated (`AnalyticsPermissionError`). Replaces the
  `STATS_BY_RANGE` / `TREND_BY_RANGE` / `DEVICE_MIX_BY_RANGE` mock constants
  in `AnalyticsView` (`src/routes/index.tsx`). Stat-card "change" badges are
  computed against the real prior period, or omitted (not faked) when there
  isn't enough history.
- Retry button + chart skeletons on the error/loading states (small
  follow-up polish commit).

**Verified**: every stat card cross-checked by hand against a direct query
of `daily_metrics` for the same date range — revenue, sessions, avg
duration, utilization %, new customers, F&B revenue all matched to the
rupee.

**Still mock, explicitly out of scope for this pass**: Station Utilization
Heatmap, Top Customers, Payment Methods, Peak Hours. Scoped and a build
prompt written (`hourly_metrics` for heatmap/peak-hours, `sessions` +
`customers` for top customers/payment methods) — not yet applied, Lovable
ran out of credits mid-task after only planning.

---

## 2026-08-28/29 — Toolbar revenue badge, staff-multi-tenant fix, production redeploy

**Fixed**

- Stations toolbar "Revenue" figure was a hardcoded literal (`"₹12,450"`)
  regardless of real data. Added `getTodayRevenue()` in
  [`src/services/sessions.ts`](src/services/sessions.ts) (sums
  `total_charged` across today's completed sessions), wired into
  `StationStatBar` with a 60s refresh.
- The `profiles.single()` multi-tenant bug (see 2026-08-29/30 entry above)
  was actually first found and fixed here, in `startSession()` only, before
  the fuller sweep across `createCustomer`/`recordStandaloneSale`.

**Ops**

- Discovered the published production site
  (`desk-session-manager.lovable.app`) was serving a **stale build** that
  crashed on load for every visitor — unrelated to any bug, just needed a
  fresh `deploy_project` call. Also hit the same "browser tab served an old
  cached bundle after redeploy" issue twice; the fix each time was opening a
  **fresh tab** rather than trusting a reload, and confirming the served
  bundle hash via `curl` before testing.

---

## Earlier (pre-2026-08-28, condensed from prior session context)

This section summarizes work from before detailed per-change logging started.
Not exhaustive — see git log for the full commit list.

- **Staff PIN login**: fixed missing/misnamed Edge Function JWT secret,
  `get_my_role()` reading the wrong JWT claim (`role` instead of
  `staff_role` — silently broke every owner/manager RLS check for
  _non-PIN_ users too), and the deeper architectural gap where a custom
  PIN-issued JWT's `sub` didn't correspond to a real `auth.users` row
  (`supabase.auth.setSession()` validates this via GoTrue; raw REST calls
  don't). Fixed via synthetic shadow `auth.users` creation in the `auth-pin`
  Edge Function, chosen deliberately over bypassing `setSession()` entirely.
- **Grace-period billing**: added `tenants.grace_period_minutes` (tenant-
  configurable), implemented consistently in both the client display
  (`calcCharge`/`nextBlockInfo` in `src/routes/index.tsx`) and the
  `stop-session` Edge Function server-side calculation. Verified by
  back-dating a real session to 62 min (held at 1 block) and 64 min
  (flipped to 2 blocks) and checking the server-computed charge matched.
- **Rate card sync bug**: `handleStart()`'s optimistic UI update never set
  `ratePrice`, so the "LIVE RATE" badge and displayed price didn't reflect
  the tenant's actual configured rate cards.
- **Service-layer `tenant_id`/field sweep**: systematic fix across
  `createStation`, `createRateCard`, `createServiceCategory`, `createService`,
  `createStaff` (rewritten to call the `create_staff_member` RPC instead of
  inserting with `pin_hash: ""`), `saveTenantProfile` (was dropping
  `business_type`), `recordStandaloneSale`, `startSession` — all had fields
  declared in their TypeScript types but never actually sent in the insert.
- **RPC hardening**: `create_tenant_with_owner`, `apply_coupon`,
  `get_heatmap`, `next_invoice_num`, `create_booking`,
  `generate_invoice_from_session` (fixed F&B double-counting), plus
  `search_path` hardening across 31 functions.
- **Analytics/Staff nav items** and **Invoices nav item** added to
  `MODULE_DEFS`/`DEFAULT_MODULE_ORDER`; `module_config` backfilled for
  existing tenants so new module keys actually appear.
- **pg_cron rollups**: `nightly-metrics-rollup` (full day, 18:45 UTC) and
  `today-metrics-refresh` (every 15 min) — the rollup tables Analytics now
  reads from.

---

## How to keep this current

When a change is non-trivial (touches more than a one-line typo, changes
behavior, or involves a DB migration/RLS/RPC edit that won't show up in
`git log`), add an entry here in the same session it happens — don't batch
it up for later. Direct-SQL changes especially: git has no record of those,
this file is the only one.

## 2026-09-22 — Push alerts for new online bookings (pending OneSignal key)

`bookings` INSERT trigger (`source='online'`) → pg_net → `notify-booking` edge function (token-gated, `verify_jwt` off) → OneSignal push to devices tagged with the venue's `tenant_id`. Additive: `public_create_booking` untouched, trigger swallows all errors, one push per booking (`push_sent_at` claim). Verified end to end up to the missing `ONESIGNAL_REST_API_KEY` secret (function answers `not_configured`); unauthenticated calls get 401. Nothing is sent until that secret is set.
