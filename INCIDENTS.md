# Production incidents

A record of things that broke for a real tenant in production, with root
cause analysis, kept separate from `CHANGELOG.md` (which is user-facing) and
`DECISIONS.md` (which is architectural). The point of this file is to make
patterns visible across incidents instead of each one living only in chat
history — if the same root cause shows up twice, that should be obvious
from a scan of this file, not something we have to remember.

**Numbering starts at #1 on 2026-09-17.** Several other bugs were found and
fixed earlier in that day's session (stuck paused sessions from an earlier
stop-session bug, a client-forgeable billing path, day-of-week pricing not
reaching the server before a manual deploy) — those predate this log and
aren't retroactively numbered, but they're the reason this file exists: four
incidents in one day in the same subsystem is what prompted it.

**Every entry gets a severity, a timeline, a root cause, a fix, and a
"why didn't this get caught earlier" — that last one is the actual point.**
A root cause that stops at "the code had a bug" isn't done; it needs to say
why nothing upstream of the bug (a test, a type, a guard, a review step)
caught it first, or the next entry looks the same as this one.

---

## Incident #1 — Paused sessions could not be billed (WAGMI)

|                        |                                                                                                                                                                                                                                                                                                                                                                                                               |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Date**               | 2026-09-17                                                                                                                                                                                                                                                                                                                                                                                                    |
| **Severity**           | High — active revenue blocked for a live tenant                                                                                                                                                                                                                                                                                                                                                               |
| **Tenant(s) affected** | WAGMI Gaming Lounge                                                                                                                                                                                                                                                                                                                                                                                           |
| **Reported by**        | Tenant, via WhatsApp screenshot forwarded by the founder                                                                                                                                                                                                                                                                                                                                                      |
| **Status**             | Fixed, deployed, and backlog cleared. `stop-session` v10 confirmed live and correct on 2026-09-18. The 4 sessions stuck paused by this bug were never re-billed by staff, so they were closed out via direct admin SQL (same formula `stop-session` uses — bills only up to the moment each was paused, excludes the stuck-paused time) for ₹590 each, ₹2,360 total. See "Backlog cleared" below for details. |

### Symptom

Staff clicked "Generate Bill" on a station and got a generic toast:
_"Could not stop session. Please try again."_ — repeatedly, with no way
to proceed. By the time this was investigated, all three of WAGMI's open
sessions (Mohd Saad ×2, abdulla) were stuck in this state.

### Timeline

- Staff pause a session at some point (break, customer stepped out — pausing
  itself is normal, routine behavior).
- Staff later try to bill the session directly from the paused state,
  without resuming first.
- `stop-session` (the edge function that computes and charges the actual
  bill) rejects the request outright — it has only ever accepted sessions
  with `status = 'active'`.
- The client shows the same generic error for every failure reason, so
  staff have no way to know _why_ it failed.
- Staff, reasonably, try pausing again as a "stop the clock while I sort
  this out" reaction — which doesn't help, since the session was already
  paused, and just adds to the confusion.
- Founder is notified via WhatsApp, forwards the screenshot.

### Root cause

Two things compounded:

1. **`stop-session` never supported billing a paused session.** Its very
   first query filtered `.eq("status", "active")` — a paused session simply
   doesn't match, so the function returns 404 before doing anything else.
   This is not something introduced by that day's other changes (day-of-week
   pricing, etc.) — the exact same filter existed in the version of this
   function from before any of that day's work started. It's a gap that
   existed since the function was first written.
2. **The "Generate Bill" button never checked pause state.** It's rendered
   and clickable identically whether a session is active or paused, with no
   guard, no different label, no warning. Nothing in the UI told staff that
   pausing before billing was mandatory — because it never was supposed to
   be a rule in the first place; the server just silently required it.

Neither side alone would have caused this: if the button had _warned_ about
paused sessions, or if the server had _silently ignored_ pause state, the
gap between the two wouldn't have surfaced as a hard failure. It took both
being wrong in the same direction — client permits an action the server
categorically rejects — for it to become a stuck session with no recovery
path.

### Fix

`stop-session` now accepts `status IN ('active', 'paused')`. When billing a
paused session, it looks up the still-open `session_pauses` interval and
folds the time since it was paused into the same "paused time doesn't count
as billable" calculation the client's live total already uses — so billing
a paused session doesn't accidentally charge for the paused time. It then
closes that pause interval and writes the finalized `total_paused_seconds`
onto the completed session, instead of leaving a pause record open forever
on a session that's already closed out.

No client-side change was needed — the existing "Generate Bill" button now
just works from a paused state instead of needing a guard added to block it.

Source: `supabase/functions/stop-session/index.ts` (now tracked in git —
see "why didn't this get caught earlier" below).

### Why didn't this get caught earlier

- **No tests existed for the session status state machine.** The billing
  _math_ safety net added in response to this incident (Vitest,
  `src/lib/billing.ts` / `supabase/functions/stop-session/billing.ts`, the
  client/server cross-check suite) would **not** have caught this specific
  bug — those tests verify dollar amounts are computed correctly, not which
  session statuses are allowed to transition to `completed`. That's a real
  gap in the safety net as it stands today, not just this incident: there's
  still no test asserting "a paused session can be billed" or "a completed
  session cannot be billed again." Worth a follow-up.
- **No staging environment.** This shipped straight to WAGMI, a real
  tenant, with no intermediate environment to exercise the pause-then-bill
  path against before real customers hit it.
- **The edge function's source didn't live in git** until the safety-net
  work that followed this incident. There was no diff to review, no
  history to grep, nothing to point a test at — it only existed as
  something pasted into a dashboard. This made the bug harder to _find_
  once reported (had to reconstruct the live behavior from scratch) and
  impossible to have caught via any kind of review beforehand.

### Backlog cleared (2026-09-18)

A day after the fix shipped, a routine health check found the 4 sessions from
this incident (`PS5-2`, `PS5-4`, `PS5-6`, `PS5-3`) still sitting `paused` —
staff never came back to re-click "Generate Bill" on them, even though the
fix would have worked. Also found, unrelated to this incident: a 5th session
on a _different_ tenant record also named "WAGMI Gaming" (created 2026-08-21,
8 lifetime sessions, last activity 2026-08-31) still marked `active` after 18
days — an orphaned session on what looks like an abandoned earlier signup,
not the tenant WAGMI has actually been using (that one has 54 sessions, most
recent 2026-09-17).

Confirmed via `get_edge_function` that live `stop-session` is v10, matching
the tracked fix exactly, before touching anything. Closed all 5 manually via
direct SQL rather than the edge function itself (it needs a staff auth token
this session doesn't have), replicating its exact billing formula:

- The 4 real sessions were billed for time elapsed **up to the moment each
  was paused**, not up to now — the same grace/block math `stop-session`
  already uses naturally excludes the stuck-paused duration, so no "phantom"
  revenue was generated from sitting paused overnight. ₹590 each (2 blocks ×
  ₹250 + 18% tax), ₹2,360 total. `payment_method` was set to `"other"` since
  the actual payment method wasn't known from here — flagged in each
  session's notes for staff to confirm.
- The 18-day orphaned session was closed at ₹0 (`payment_method: "free"`),
  not billed, since 18 days of "active" time is clearly not a real customer
  and computing a real charge for it would have produced a nonsense number.
- Both tenant owners (Tanay, via chat) confirmed the approach before any
  writes happened — billing method for the 4 real sessions, cancel-not-bill
  for the stale one, and that freeing the stations was the only additional
  effect wanted.

**Also found, not yet fixed:** `stop-session`'s own audit-log insert
(`action: "session.bill"`, `actor_type: "user"`) has apparently never
succeeded in production — the only `actor_type` value that has ever actually
landed in `audit_log` is `"staff"`, and `"session.bill"` doesn't appear in
`audit_log` at all despite the function running 50+ times on WAGMI's real
tenant. The insert isn't awaited-and-checked in the function (fire-and-forget
insert), so it's been failing silently. Worth a follow-up: find out why (RLS?
schema mismatch?) and fix it — right now there's no real audit trail for
completed sessions, which undercuts point 1 in "Why didn't this get caught
earlier" above even further than already written.

### Follow-up (not yet done)

- Add a test suite for the session status state machine specifically (which
  statuses can transition to which, e.g. via a small state-transition table)
  — the gap the billing-math tests don't cover.
- Consider whether "Generate Bill" should visually distinguish a paused
  session (e.g. a small "picking up from pause" note) even though it's no
  longer a hard requirement to resume first — purely so staff aren't
  confused about what they're about to charge for.
- Fix the silently-failing `audit_log` insert in `stop-session` (see above)
  — completed sessions currently leave no audit trail at all.
- WAGMI has two tenant records both named "WAGMI Gaming" (`aa2fbdfc…`,
  created 2026-09-06, actively used; `b4c6f06a…`, created 2026-08-21,
  dormant since 2026-08-31). Worth asking the founder whether the older one
  should be deleted/merged, or left alone.

---

## Incident #2 — Every checkout silently failed and voided at ₹0 (all tenants)

|                        |                                                                                                                                                                                                            |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Date**               | 2026-09-19 (found); broken since the v10 deploy on 2026-09-17                                                                                                                                              |
| **Severity**           | Critical — no payment could be collected on any tenant, and the failures were hidden as ₹0 sessions                                                                                                        |
| **Tenant(s) affected** | All. Confirmed on Bold Base Co-Work (reported) and WAGMI GAMING (2 sessions voided on 2026-09-18)                                                                                                          |
| **Reported by**        | Atharva (Bold Base Co-Work owner), via WhatsApp: "when I click collect payment when ending a session it does not let me end it"                                                                            |
| **Status**             | Fixed and verified live. `stop-session` v11 deployed 2026-09-19; Atharva's real UPI checkout completed at ₹118 and wrote its audit row. WAGMI's two voided sessions still need re-billing (see Follow-up). |

### Symptom

Clicking "Confirm Payment" showed "Could not stop session. Please try again."
and the session stayed open. If staff instead used "End", or a retry fell into
the app's fallback, the session closed as `payment_method = free`, ₹0, with
`discount_reason = "Ended without billing"` — no error, no revenue.

### Timeline

- 2026-09-15: last confirmed successful `stop-session` checkout (Bold Base,
  ₹112.10 UPI).
- 2026-09-17: `stop-session` v10 deployed as the Incident #1 fix. From this
  point no real checkout completed through the function. The exact moment
  the failure began is not pinned down (see "Why didn't this get caught").
- 2026-09-18 15:40 and 16:43 UTC: two WAGMI sessions (308 min, 62 min) closed
  as free / "Ended without billing".
- 2026-09-19 11:11 IST: Bold Base's first session closed the same way; the
  owner retried, hit the error toast, and reported it at 11:18.
- 2026-09-19: root cause found, fixed, deployed as v11, verified with a real
  checkout the same day.

### Root cause

`stop-session` built its "service role" client like this:

```ts
createClient(URL, SERVICE_ROLE_KEY, { global: { headers: { Authorization: authHeader } } });
```

Forwarding the caller's `Authorization` header makes PostgREST run every query
as that staff user, not as the service role, so RLS applied to the function's
own writes. The `sessions_update` policy has
`WITH CHECK (... AND status IS DISTINCT FROM 'completed')` — deliberately, so
a client can never mark its own session completed and forge a bill (added
after an earlier client-forgeable-billing incident). The function's final
`UPDATE ... SET status = 'completed'` was therefore rejected by RLS on every
call, returned a 500, and the client threw.

The client then hid it: `remoteStop` catches the failure and calls
`void_session`, which closes the session at ₹0 as `free`. A billing outage
became a stream of plausible-looking free sessions.

Same header also explains a separate long-standing gap: `audit_log` has no
INSERT policy, so the function's `session.bill` audit insert was denied
(silently — the result is never checked) on every call. No billing audit
trail had ever been written.

### Fix

`supabase/functions/stop-session/index.ts`: the write client no longer
forwards the caller's header (service role only). The caller is still
authenticated and tenant-scoped through the separate `userClient`, which does
the session lookup under RLS, so a user can only bill their own tenant's
sessions. Deployed as v11 (commit `06061d7`). Verified: Bold Base session
`64823dea…` completed at ₹118 = ₹100 + ₹18 tax, UPI, with one `session.bill`
audit row.

### Why didn't this get caught earlier

1. **No test touches RLS or the deployed function.** The 59 tests cover
   billing math only. The failure lives in the interaction between the edge
   function's client and a Postgres policy — neither side is in a unit test.
2. **The schema lives outside git.** Policies, RLS and 51 SQL functions were
   changed directly in Supabase with no migrations, so "the `sessions_update`
   policy got stricter" left no diff, no date and no review — which is also
   why the onset can't be pinned to a specific change.
3. **The failure fallback destroys the evidence.** `remoteStop` voids at ₹0
   instead of surfacing the error, so the outage looked like customers being
   comped. Nothing alerted on a jump in `free` sessions.
4. **I verified the wrong thing on Incident #1.** After the v10 fix I checked
   that the deployed source matched the tracked source and called it live and
   correct. That proved the source was identical, not that checkout worked.
   Only a real end-to-end payment proves that.
5. **The audit trail that would have shown this was itself broken** (same
   root cause), so there was no `session.bill` history to compare against.

### Follow-up (not yet done)

- **Re-bill WAGMI's two voided sessions** (PS5-3, 308 min on 2026-09-18 16:02
  IST and 62 min from 21:10 IST). Needs the real amount/payment method from
  the tenant; do not guess.
- Remove the silent `void_session` fallback in `remoteStop`; show a real error
  instead. Never auto-close a session at ₹0 on a failure.
- Add a smoke test that runs a real checkout through `stop-session` as a
  non-admin user, so an RLS/function mismatch fails a check instead of
  production. _(2026-09-23: the hourly `smoke-test` covers booking and schema;
  checkout still needs a Test Cafe staff login.)_
- ~~Alert on `free` payment share per tenant per day.~~ **Done 2026-09-23:**
  `smoke_zero_checkouts()` in the hourly smoke test (email once
  `RESEND_API_KEY`/`ALERT_EMAIL` are set).
- Export the full schema, policies and SQL functions into `supabase/migrations`
  so policy changes are versioned and reviewable.
- Lock billing columns on `sessions` (`started_at`, `total_paused_seconds`,
  `rate_card_id`, `rate_price`) against direct client updates, and gate
  free/discount/void behind owner or manager. See the 2026-09-19 audit.
- ~~Default owner PIN `1234` is still active on 10 of 11 tenants.~~ **Fixed
  2026-09-23** (`20260923_no_default_owner_pin.sql`).

---

## Incident #3 — Receipt printed on one page followed by 4-6 blank pages

|                        |                                                                                                           |
| ---------------------- | --------------------------------------------------------------------------------------------------------- |
| **Date**               | 2026-09-20 (reported; an earlier fix, `6d2dd95`, had not fully resolved it)                               |
| **Severity**           | Low-Medium — wasted paper at the counter; receipt itself printed correctly                                |
| **Tenant(s) affected** | Any tenant printing an invoice (reported at WAGMI)                                                        |
| **Status**             | Fixed in `src/styles.css`; verified by printing a reproduction to PDF (4 pages -> 1). Live after publish. |

### Root cause

The `@media print` rules hid the app with `body * { visibility: hidden }` and
made only `.byob-receipt` visible. `visibility: hidden` keeps an element's
layout box, so the whole dashboard (tall, `min-h-screen`) was still laid out —
invisibly — across several sheets, and the receipt was followed by that many
blank pages. The earlier fix only stopped the dialog wrapper from blanking the
_first_ page (fixed + translate); it left the layout footprint in place.
Radix also locks page scroll with `body[data-scroll-locked]`
(`overflow: hidden; position: relative`), which a print layout doesn't want.

### Fix

Everything that isn't the receipt is now `display: none` (the app shell, any
other portal, and the dialog overlay), `html/body` are released from the
scroll lock, and the dialog wrapper and receipt are plain static blocks with
`box-sizing: border-box`. The old `visibility` rules stay as a fallback for
browsers without `:has()`.

### Why didn't this get caught earlier

- **Print output is never exercised by any test or by eye in review** — the
  first fix was verified on-screen, where the dialog looks right.
- **The reproduction needs a print engine.** This one was reproduced and
  checked by rendering a minimal page with the same structure (tall app +
  Radix-style fixed dialog + `body[data-scroll-locked]`) to PDF with headless
  Chrome and counting pages: old CSS = 4, new CSS = 1.

### Follow-up (not yet done)

- Thermal printers (58/80 mm) haven't been tested; add an `@page` size if
  WAGMI prints on a roll.
- Add the headless-Chrome page-count check as a scripted test so the next
  print change is verified automatically.

---

## Incident #4 — Bill showed GST even though GST was switched off (WAGMI)

**Severity:** Medium-high. No wrong money was taken by the server, but the
on-screen bill, the invoice/receipt and the "collected" toast showed a total
with 18% added, while the database recorded the no-GST amount. Customers could
be asked to pay GST the venue had turned off, and receipts disagreed with the
books.

### Timeline

- 2026-09-20: reported that toggling "Charge tax on bills" off did not stop
  GST appearing. A first fix made the switch save immediately (it had only
  saved with the "Save Changes" button). That was a real bug but not this one.
- 2026-09-21: reported again — GST still on every bill, even after hard
  refreshes. The database already had `tax_enabled = false`.

### Root cause

The dashboard keeps its business settings in `cafeProfile`, initialised to a
built-in default with **tax ON at 18%**. It fetched the tenant row on load but
only used it for loyalty settings; the profile was filled from the database
only when someone opened **Settings → Business profile**. Until then (and after
every page load) every bill was computed with the default 18%.

- The server (`stop-session`) reads `tenants.tax_enabled` itself, so what it
  charged and stored was correct (no GST).
- The checkout screen, invoice and toast use the client's figure, so they
  showed GST. The existing mismatch check only logs a console warning.

### Fix

The dashboard now loads the tenant's tax, grace and currency settings into
`cafeProfile` on start (`settingsApi.tenantToProfile`). Regression tests pin
that a database value of `tax_enabled = false` wins over the default of ON.

### Why didn't this get caught earlier

- **It only appears when GST is OFF.** Every tenant with the default (ON) looked
  fine, so it never showed up in ordinary use.
- **Visiting Settings hid it**, which is exactly what an owner does right after
  changing the switch — so testing the toggle itself made it look fixed.
- **The mismatch warning was silent.** Client vs server tax disagreements were
  only logged to the console, never shown to staff.

### Follow-up (not yet done)

- ~~Show the server's charged total instead of the client's, and warn when they
  differ.~~ **Done (2026-09-21):** after checkout the toast, session history and
  shift totals, customer lifetime spend and the fallback invoice all use the
  server's `total_charged` (`settledAmount` in `session-flow.ts`); a visible
  warning toast appears if it differs from what the screen showed.
- The default profile is still "tax ON" until the tenant fetch returns (a
  fraction of a second); a bill opened in that window, or after a failed fetch,
  would use it.

---

## Incident #5 — Every online booking fails at "Confirm" on the published site (all venues, incl. WAGMI)

|                        |                                                                                                                                                                                                                                                                                                                               |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Date**               | 2026-09-23 (found during a full health check); broken since 2026-09-22 05:21 UTC                                                                                                                                                                                                                                              |
| **Severity**           | High — the public booking page for the only venue with booking enabled (WAGMI) cannot create a booking. Latent so far: no real visitor has reached Confirm since the break (edge logs), so no booking is known to be lost.                                                                                                    |
| **Tenant(s) affected** | Every venue with booking enabled. Today that is only WAGMI GAMING (`wagmigaminglounge` / `233A`).                                                                                                                                                                                                                             |
| **Reported by**        | Found by Claude during the 2026-09-23 audit, not by a tenant                                                                                                                                                                                                                                                                  |
| **Status**             | **Fixed 2026-09-23** (migration `20260923_fix_booking_overloads`). Verified by a real booking through the unchanged published site on Test Cafe (ref `BC8A0EEB`), and the direct captcha-less call now returns `permission denied` (42501). Publishing current `main` is still recommended so the live client matches the DB. |

### Symptom

A visitor completes every step of `/<slug>/book<CODE>`, taps Confirm, and gets
the generic "something went wrong" error. Nothing is written. Reproduced
without touching any real venue, by calling the RPC with the exact argument
set the published page sends and a non-existent slug:

```
POST /rest/v1/rpc/public_create_booking_v2   (no p_tnc_accepted)
-> HTTP 300  PGRST203 "Could not choose the best candidate function between:
   public_create_booking_v2(... p_captcha jsonb)
   public_create_booking_v2(... p_captcha jsonb, p_tnc_accepted boolean)"
```

The same call with `p_tnc_accepted` added resolves normally (HTTP 200).

### Timeline

- 2026-09-21 11:53 UTC: the build that is still published today goes live
  (`<meta name="byob-build-id" content="1789991615420">`). Its booking page
  calls `public_create_booking_v2` without a `p_tnc_accepted` argument.
- 2026-09-22 05:21 UTC: migration `20260922_booking_deposits` applied to
  byob-prod. It "replaces" `public_create_booking` and `public_create_booking_v2`
  with versions that take one extra argument (`p_tnc_accepted`).
- 2026-09-22 05:27 UTC: the matching client change (commit `0981a93`) is
  pushed. It is synced to Lovable but **not published**, so the live site
  still runs the 2026-09-21 client.
- From 05:21 UTC every Confirm on the live site returns PGRST203.
- 2026-09-23 ~05:00 UTC: found by checking the live bundle against the DB.

### Root cause

`CREATE OR REPLACE FUNCTION` only replaces a function with the **same
argument types**. Adding a parameter (even one with a default) creates a
second function of the same name — an overload — and leaves the old one in
place. After the migration the database has:

- `public_create_booking` ×2 (11 args, captcha-less and revoked; 12 args, new)
- `public_create_booking_v2` ×2 (12 args, old; 13 args, new)

PostgREST picks a function by the named arguments in the request. The old
client's argument set fits both v2 overloads (the new one's extra argument
has a default), so PostgREST refuses to guess and returns HTTP 300.

Second consequence, same root cause (security, not availability): the new
12-arg `public_create_booking` has no captcha check and got Supabase's
default `EXECUTE` grant to `anon`. The 2026-09-21 lockdown in SECURITY.md
revoked only the 11-arg signature, so **the captcha can be bypassed** by
calling `public_create_booking` directly. The other limits (5 bookings per IP
per hour, 3 open per phone, 50 pending per venue, slot locking) still hold.

### Fix

1. **Database — applied 2026-09-23** as `supabase/migrations/20260923_fix_booking_overloads.sql`
   (restores the live site immediately, no publish needed):
   ```sql
   DROP FUNCTION public.public_create_booking_v2(text,text,uuid,date,time,integer,text,text,integer,text,text,jsonb);
   DROP FUNCTION public.public_create_booking(text,text,uuid,date,time,integer,text,text,integer,text,text);
   REVOKE EXECUTE ON FUNCTION public.public_create_booking(text,text,uuid,date,time,integer,text,text,integer,text,text,boolean)
     FROM PUBLIC, anon, authenticated;
   ```
   With the old v2 gone, the published client's call resolves to the 13-arg
   v2 (`p_tnc_accepted` defaults to false; no station has an advance, so that
   is the old behaviour). The REVOKE closes the captcha bypass. Record it as a
   migration file.
2. **Publish** the current `main` in Lovable so the live client matches the
   database the Sep 22 work was written against. _(Still to do — founder's action.)_
3. `security/booking-pentest.sh` now sends `p_tnc_accepted`, requires the
   captcha-less function to fail with 42501 specifically (both signatures), and
   checks that a call without `p_tnc_accepted` still resolves to one function.

### Why didn't this get caught earlier

1. **The migration was checked against the new client, not the live one.**
   Schema and client changes were shipped as a pair, but only the database
   half went live. Nothing compares "what's published" with "what the DB expects".
2. **`CREATE OR REPLACE` with a changed signature doesn't fail or warn.** It
   silently adds an overload. No check lists duplicate function names in
   `public`.
3. **Default privileges hand every new function to `anon`.** A new
   SECURITY DEFINER function is public unless someone remembers to REVOKE —
   the same trap noted in SECURITY.md follow-up 4.
4. **No smoke test after the migration.** Running `security/booking-pentest.sh`,
   or one real booking on Test Cafe against the published site, after applying
   the migration would have shown the HTTP 300 straight away. This audit found
   it by comparing the live bundle with the DB.
5. **The pentest script would have given a false pass on the bypass.**
   `security/booking-pentest.sh` also omits `p_tnc_accepted`, so its booking
   checks now fail with PGRST203, and its "old public_create_booking is closed
   to anon" check (line 204) passes on _any_ response with a `code` field —
   which PGRST203 has. Even a re-run would have reported the bypass as closed.
   Confirmed live on Test Cafe during the audit: calling the 12-arg
   `public_create_booking` directly with no captcha created booking `F524BC87`.

### Follow-up (not yet done)

- ~~Add a post-migration check for duplicate / anon-callable `public_*`
  functions.~~ **Done 2026-09-23:** `smoke_schema_checks()`, run hourly and on
  demand by the `smoke-test` function (see CHANGELOG).
- When a migration changes an RPC the live client calls, keep the old
  signature working (or DROP and recreate it in the same migration) until the
  new client is published.
- Update SECURITY.md: the "old captcha-less function locked" claim is only
  true for the 11-arg signature right now.

---

## Incident #6 — "Cancel Session (no charge)" recorded the full price as revenue (WAGMI)

|                        |                                                                                                                                                                                                          |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Date**               | 2026-09-23 (found while fixing health-check item 7); present since the first build (2026-08-09)                                                                                                          |
| **Severity**           | Medium — WAGMI's revenue figures are overstated; no customer was charged extra (staff collect money at the counter, and the screen said "no charge").                                                    |
| **Tenant(s) affected** | WAGMI GAMING: 14 sessions, ₹5,253.40, 2026-09-10 → 2026-09-23. The dormant duplicate "WAGMI Gaming": 5 sessions, ₹2,867.40, 2026-08-23. No other venue.                                                  |
| **Reported by**        | Found by Claude, not by a tenant                                                                                                                                                                         |
| **Status**             | **Code fixed 2026-09-23 (in `main`, live once published in Lovable).** The 19 existing rows are **not** corrected yet -- that changes a real venue's books, so it is the founder's call (see Follow-up). |

### Symptom

Staff open a running session and tap **Cancel Session (no charge)**. The
station frees up and the local session log says "Unbilled, ₹0". On the server,
though, the session is stored as `completed`, `payment_method = 'other'`, with
the full computed price in `total_charged` -- so it shows up in daily revenue,
analytics rollups and exports as money taken. It never gets an invoice.

Evidence (read-only, 2026-09-23): every real WAGMI bill in the last 30 days
(65 cash, 3 UPI) has an invoice; all 14 `other` sessions have none and no
payment reference (a split payment is the only other thing stored as
`other`, and it always has both).

### Root cause

`handleEnd` (the cancel button) called `remoteStop(stationId, "other")`, which
called the **billing** edge function `stop-session` with payment "other".
`stop-session` does what it is for: compute the real total and store it. The
"no charge" path only happened in the fallback -- when `stop-session` failed,
`remoteStop` quietly called `void_session` (₹0) instead. So one button had two
different outcomes, picked silently by whether the first request succeeded:
full price on a good connection, ₹0 on a bad one. The screen cleared the
station before either finished, and showed "Session ended" regardless.

That fallback is also why Incident #2 (every checkout voided at ₹0) was
invisible: a failing billing call turned into a successful-looking free close.

### Fix

- `src/features/stations/cancel-session.ts` (+ 5 tests): cancel calls
  `void_session` and nothing else. `void_session` zeroes every financial field
  server-side and marks it "Ended without billing". "Session is not active"
  (already closed on another device) counts as done.
- `src/routes/index.tsx`: `remoteStop` and its fallback are gone. The dialog
  waits for the server. If the cancel fails, the station stays occupied, the
  dialog stays open, and staff see _"Couldn't cancel this session -- the
  session is still running"_. The button shows "Cancelling…" and can't be
  double-tapped.
- `void_session` itself was already safe (server-computed, tenant-scoped); it
  is now callable only by logged-in users (health-check item 8, same day).

### Why didn't this get caught earlier

1. **A fallback that changes the outcome.** "If billing fails, close it for
   free" hid both this bug and Incident #2. A fallback should retry the same
   thing or fail loudly, never do something else that also looks like success.
2. **Optimistic UI on a money path.** The station was cleared and "Session
   ended" shown before the server answered, so staff never saw a failure.
3. **The client and server disagreed and nothing compared them.** The local log
   said ₹0 "Unbilled"; the database said ₹N "other". The bill path already
   compares client and server totals (`billMismatch`); the cancel path didn't.
4. **"other" with no invoice was never flagged.** `smoke_zero_checkouts()`
   looks for too many ₹0 closes (Incident #2), not for charged sessions with no
   invoice.

### Follow-up (not yet done)

- **Flagged, not corrected (founder decision, 2026-09-27).** The books are left as
  they are for now. Each affected session is marked in the private `data_flags`
  table (`incident = 'INC-6'`, service role only, invisible to venues): 25
  sessions, ₹9,010.80 (WAGMI GAMING 20 / ₹6,143.40, including 6 more between
  2026-09-23 and the 2026-09-27 publish; dormant "WAGMI Gaming" 5 / ₹2,867.40).
  The 4 same-instant closes carry a "confirm with the venue" note. Query:
  `SELECT * FROM data_flags WHERE incident = 'INC-6' AND resolved_at IS NULL;`
- **Correct the 19 rows (founder decision) — superseded by the line above; kept for the proposal.** Proposed: set them to what the
  button promised -- `total_charged/subtotal/tax_amount = 0`,
  `payment_method = 'free'`, `discount_reason = 'Ended without billing
(corrected, Incident #6)'` -- write an audit row per session, then re-run the
  rollups for the affected days. Four of WAGMI's 14 closed at the same instant
  (2026-09-18 03:47:29.924666 UTC) and may have been closed by a database-side
  cleanup rather than the button; confirm those with WAGMI before changing them.
- Add a smoke check: completed sessions with `payment_method = 'other'`,
  `total_charged > 0`, no invoice and no `payment_reference`.
- Needs a staff login on Test Cafe to click-test the cancel button end to end
  (not done: no staff credentials for automated tests yet).

---

## Incident #7 — Station transfer never reaches the server (all venues)

|                        |                                                                                                                                                                                                                                                                                                                                                                   |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Date**               | 2026-09-23 (found in the E2E walkthrough on a fresh test venue); broken since 2026-08-21 (commit `34dd564`)                                                                                                                                                                                                                                                       |
| **Severity**           | Medium — no money lost (billing follows the session, not the station), but the station board is wrong after any transfer.                                                                                                                                                                                                                                         |
| **Tenant(s) affected** | Every venue that has used Transfer. `station_transfers` has **0 rows ever**, so no transfer has ever been saved.                                                                                                                                                                                                                                                  |
| **Reported by**        | Found by Claude, not by a tenant                                                                                                                                                                                                                                                                                                                                  |
| **Status**             | **Fixed in code 2026-09-27** (`src/features/stations/transfer.ts`); live once `main` is published. Verified: the new call resolves on prod's API (old shape: PGRST202), and a replayed transfer as a venue owner moved the session, freed/occupied the right stations and wrote a `station_transfers` row. Not yet click-tested in the app (needs a staff login). |

### Symptom

Staff tap Transfer, pick the session and the new station, and the board moves the
customer. On the server nothing changes: the session keeps its old `station_id`, no
`station_transfers` row is written, and on the next refresh (or on any other
device) the customer is back on the old station while the new one shows free.

### Root cause

`transferStationRpc` (`src/features/stations/api.ts`) calls
`transfer_station(p_session_id, p_from_station_id, p_to_station_id, p_reason)`.
The database function (migration `011_transfer_station`, 2026-08-14) is
`transfer_station(p_session_id, p_to_station_id, p_reason)`: it has no
`p_from_station_id` and derives the source from the session. PostgREST finds no
function with that argument set and returns **404 PGRST202**. `handleTransfer`
logs "transfer_station failed, using local state" and moves the customer on
screen anyway.

### Fix

- `transferRpcArgs()` sends exactly `p_session_id`, `p_to_station_id`,
  `p_reason`; a test pins the key set so an extra argument fails CI, not prod.
- `handleTransfer` awaits the server. Only on success does the board move; on
  failure the board stays as it was, the dialog stays open, and staff see why
  ("PC 1 already has a session running", "This session has already ended", "No
  connection. Nothing was moved"). The Transfer button shows "Transferring…"
  and can't be double-tapped.
- The database function was already correct and is unchanged.

### Why didn't this get caught earlier

1. **Optimistic UI with a silent fallback** again ("using local state"), the same
   pattern behind Incidents #2 and #6.
2. **Nothing checks client RPC calls against the database's signatures.** The
   2026-09-23 prod check compared function _names_ the app calls with the DB, not
   their arguments.
3. **No end-to-end walkthrough** of staff flows on a real venue until today.

---

## Incident #8 — Checkout picks the billing block from the rate card's _name_, not its unit (WAGMI)

|                        |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Date**               | 2026-09-27 (found in the code audit)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| **Severity**           | Medium — live under-billing on WAGMI; staff see a "Billed ₹X, but the screen showed ₹Y" warning and the invoice uses the lower, wrong figure.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| **Tenant(s) affected** | WAGMI GAMING (cards added 2026-09-26/27): "sim racing" ₹150, "vr" ₹250, "sim plus vr" ₹350, all _per 30 min_, billed per hour. So far: 2 "sim racing" sessions (152 min) billed ₹450 instead of about ₹900. Also mis-set: "Regular 30" ₹50 marked _per hour_ but billed in 30-min blocks. Latent elsewhere: WAGMI Repair's and Bold Base's _fixed_ cards would be billed per hour.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| **Reported by**        | Found by Claude, not by a tenant                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| **Status**             | **Fixed and deployed 2026-10-11** (`stop-session` v14; it had stayed on v13 from 2026-09-19 for two weeks after the code fix). Damage while undeployed, found in the 2026-10-11 audit: WAGMI's "ps5 night" card (₹1,000 _fixed_, first used 2026-10-08) was billed ₹3,000 cash for a 2h20m session on 2026-10-09, ₹2,000 over what the screen showed -- either the drawer is ₹2,000 short of the books or the customer overpaid; to confirm with WAGMI. Four "sim racing" sessions (2026-09-26 to 10-03) were billed ₹750 under. Lesson: a fix to an edge function isn't done until it's deployed; the audit now compares the deployed version's date with the last commit touching `supabase/functions/`. Original note: fixed in code 2026-09-27 (the Supabase deploy tool was unavailable in that session). `blockMinutesFor` now lives in both billing modules and the checkout reads `rate_cards.unit`; `src/lib/billing.cross-check.test.ts` pins screen and server to the same block for WAGMI's real cards. Until deployed, checkout keeps billing these cards by name. Note: WAGMI's "Regular 30" card is set to _per hour_ at ₹50, so after the deploy it bills hourly (as the screen already shows) — WAGMI may want to change that card's unit. |

### Root cause

`supabase/functions/stop-session/index.ts` decides the block size from the label:
`label.startsWith("Rig ")` → flat, `label.includes("30")` → 30-min blocks, else
60-min. It never reads `rate_cards.unit`. The screen's `blockMinutesFor()`
(`src/routes/index.tsx`) reads the unit first and only falls back to the label, so
the two disagree for any card whose name doesn't match its unit. The client/server
cross-check tests cover price and grace math but not block-size selection.

### Fix (proposed)

Move `blockMinutesFor` into the shared pure billing module, have stop-session
select `unit` and use it, and add block-size cases to
`src/lib/billing.cross-check.test.ts`. Redeploy stop-session; verify with a
rolled-back replay on WAGMI's actual cards.

---

## Incident #9 — A password-reset link logs you straight in, without setting a new password

|                        |                                                                                                                                                                                                           |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Date**               | 2026-09-27 (reported by the founder after testing a reset on the live site)                                                                                                                               |
| **Severity**           | High (security) — anyone who can open the reset email gets a full signed-in session and is never made to change the password; the dashboard opens as if it were a normal login.                           |
| **Tenant(s) affected** | Every email/password account.                                                                                                                                                                             |
| **Reported by**        | Founder                                                                                                                                                                                                   |
| **Status**             | **Fixed in code 2026-09-27**, live once `main` is published. To confirm on the live site: request a reset, open the link, then try to open the home page — it must send you back to "Set a new password". |

### Root cause

Supabase's recovery link signs the user in with a normal session (by design) and
redirects to `/reset-password`, which asks for a new password. Nothing else in the
app knew the session came from a reset: the home route treated it as an ordinary
login, so opening (or going back to) the site showed the dashboard. The redirect
allow-list is fine (verified: `/reset-password` is accepted as a return URL).

### Fix

`src/features/auth/recovery.ts` (+ 9 tests) marks the reset link's session —
by its `session_id` claim — as a recovery session, from the URL at client start
(`src/lib/supabase.ts`) and from the `PASSWORD_RECOVERY` auth event
(`auth-provider.tsx`). While marked, the home route redirects to
`/reset-password`; the mark is cleared only when the new password is saved or the
user signs out (new "Cancel and sign out" button). Tying the mark to the session
id means a later ordinary login is never mistaken for a recovery.

### Why didn't this get caught earlier

1. The reset flow was only tested as "does the link open the reset page", not "can
   the link be used to get in without resetting".
2. No test covered what the app does with a recovery session outside `/reset-password`.

## Incident #10 — Shift panel and end-of-shift summary always show ₹0 (all venues)

|                        |                                                                                                                                                                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Date**               | 2026-10-02 (QA round 2, item C2)                                                                                                                                                                                          |
| **Severity**           | High (money reporting) — the shift panel showed Revenue 0 / Sessions 0 / Cash 0 all shift, and ending a shift would have saved and shown zeros, so a cash-drawer count against it could never match.                      |
| **Tenant(s) affected** | Every venue that uses shifts. WAGMI's shift has been open since 6 Sep with 147 sessions (₹65,344.56) billed in it; it would have ended as ₹0. No ended shift held real totals yet (1 shift ever ended, an 8-second test). |
| **Reported by**        | QA test run (`tanay+2` test venue)                                                                                                                                                                                        |
| **Status**             | **Database fixed and live 2026-10-02** (migration `20261002_shift_totals.sql`); panel fix live once `main` is published.                                                                                                  |

### Root cause

`end_shift` added up sessions `WHERE shift_id = <the shift>`, but nothing ever set
`sessions.shift_id` (0 of 177 sessions). The open-shift panel only read the shift
row, which is written once, at the end. On top of that, `end_shift` returned
different field names from the ones the panel reads, so the end summary would
have shown blank times and ₹0 cash even with correct totals; the panel also added
F&B on top of a revenue that already includes it, and its Duration clock froze
while the panel was closed.

### Fix

A shift is now "everything billed while it was open": `shift_summary(shift)`
counts completed sessions by `ended_at` within the shift's window (one venue can
only have one open shift, so windows never overlap — existing shifts, WAGMI's
included, count correctly with no session rows changed). Split bills are counted
under each method from their "Cash ₹x + UPI ₹y" reference; peak occupancy is the
most sessions running at once. `end_shift` stores those totals and returns the
shape the panel reads. The panel asks for live totals on open and every 20 s
(`src/features/shifts/api.ts` `shiftNumbers`, + tests), shows billed revenue
(F&B already inside it), and its clock catches up on open.

### Why didn't this get caught earlier

1. Shifts were only tested as "start / end without error", never "do the numbers
   match the bills".
2. `shift_id` was a column nothing wrote; nothing checked it was ever non-null.
3. The panel relied on realtime updates of the shift row, but no tables are in the
   realtime publication, so even a correct row would never have refreshed it.

## Incident #11 — Food and drink drop off a station's running total after a reload or transfer

|                        |                                                                                                                                                                                                                                                                                |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Date**               | 2026-10-02 (QA round 2, item C3)                                                                                                                                                                                                                                               |
| **Severity**           | Medium (money display) — the card's running total and tab lost the F&B lines after any station reload (a transfer, a page refresh, another device's change), so staff could quote a customer less than the bill. The bill itself was always right (checkout reads the orders). |
| **Tenant(s) affected** | Every venue selling F&B on sessions.                                                                                                                                                                                                                                           |
| **Reported by**        | QA test run (transfer PS5 → PC: €101.50 → €99)                                                                                                                                                                                                                                 |
| **Status**             | **Fixed in code 2026-10-02**, live once `main` is published.                                                                                                                                                                                                                   |

### Root cause

The station reload (`refetchStations`) rebuilt every card from the database —
customer, timer, rate — but never loaded the session's `session_orders`, so `fnb`
was undefined after it. The add-items flow only kept F&B in on-screen state.

### Fix

The station query also selects each active session's `session_orders`, and the
card's tab is rebuilt from them with the existing `tabFromOrders` helper.

### Why didn't this get caught earlier

F&B was only tested within one screen load; nothing reloaded the board between
adding an item and reading the total.

---

## Incident #12 — "Any station" bookings double-book a station; refused bookings show as saved

|                        |                                                                                                                                                                |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Date**               | 2026-10-03 (QA round 3, items R1, R5, R14)                                                                                                                     |
| **Severity**           | High (bookings) — a venue could promise the same station to two customers at once. No real impact: WAGMI has never made a booking; only test venues had any.   |
| **Tenant(s) affected** | Every venue using staff bookings (online bookings were not affected).                                                                                          |
| **Reported by**        | QA test run: PS5 1 booked 18:00–19:00, then "PS5, Any station" at 18:30 was confirmed with one PS5.                                                            |
| **Status**             | **Fixed on the server 2026-10-03** (migrations `20261003_booking_checks`, `20261003_booking_midnight_checkin`, live); app fixes live once `main` is published. |

### Root cause

1. `create_booking` only checked for a clash when a specific station was picked.
   With a device type and "Any", it inserted with no check at all, and never
   assigned a station, so later checks couldn't see it either.
2. It accepted any date (a 20 Sep booking went straight to Past) and any time
   past midnight. Booking times are clock times on one date, so 23:30 + 60 min
   ended at 00:30 and `OVERLAPS` treated it as covering almost the whole day.
3. The staff form had an "offline fallback": any server refusal other than
   "already booked" still added the booking to the list on that screen, so a
   refused booking looked saved until the next refresh.

### Fix

- "Any" with a type books the first free station of that type (board order) and
  refuses when none is free, counting older unassigned bookings too. One booking
  at a time per venue (advisory lock).
- Refused: starts more than 15 minutes ago (venue time), bookings past 23:59,
  durations outside 15 minutes–12 hours. The form checks the same rules first
  (`features/bookings/booking-rules.ts`).
- The fallback is gone: the form shows the server's reason and adds nothing.
- Check-in only works on the day, from 30 minutes before the start until the
  end, and now opens Start Session for the booked station with the session
  linked to the booking.

### Why didn't this get caught earlier

Bookings were never tested hands-on until round 3, and the fallback hid every
server refusal behind what looked like success.

---

## Incident #13 — F&B Quick Sale can't be checked out on a phone

|                        |                                                                                                                                                                                                                             |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Date**               | 2026-10-11 (found in the Impeccable critique; present since the first version, 2026-08-06)                                                                                                                                  |
| **Severity**           | High for phone users — a standalone food and drink sale could not be finished on a phone: tapping Checkout opened Invoices. Tablets and desktops were unaffected (no bottom bar there, and desktop has its own cart panel). |
| **Tenant(s) affected** | Any venue selling F&B from a phone (screens under 768px).                                                                                                                                                                   |
| **Reported by**        | Found by Claude (critique hit-test), not by a tenant                                                                                                                                                                        |
| **Status**             | **Fixed 2026-10-11**; live once `main` is published.                                                                                                                                                                        |

### Root cause

The phone cart bar (`src/features/fnb/quick-sale-panel.tsx`) was pinned to
`bottom-0` at z-index 30. The phone bottom bar (`src/features/dashboard/nav.tsx`)
is also pinned to `bottom-0`, at z-index 50, and is taller, so it covered the
cart bar completely: the Checkout button was underneath the Analytics / Invoices
slots. Nothing tested the F&B screen at phone width with something in the cart.

### Fix

The bottom bar now has one fixed height that includes the iPhone home indicator
(`BOTTOM_NAV_HEIGHT` in `nav-config.ts`), and the cart bar sits exactly on top
of it on phones (`md:bottom-0` on tablets), with a spacer so it never covers the
last row of items. Verified at 375x812: the element under Checkout's centre is
Checkout itself (`document.elementFromPoint`).

---

## Incident #14 — Owners stuck on the 2FA set-up screen from 1 Nov

|                        |                                                                                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Date**               | 2026-11-01 → 2026-11-03                                                                                                                           |
| **Severity**           | High — owners without 2FA couldn't open the dashboard without setting it up, and clients couldn't work out how. Staff PIN sign-in was unaffected. |
| **Tenant(s) affected** | Every venue whose owner hadn't set up 2FA: all of them, WAGMI included (only one owner account on prod had a verified factor).                    |
| **Reported by**        | The user, on behalf of clients ("clients are not able to figure it out")                                                                          |
| **Status**             | **Fixed 2026-11-03**: the deadline moved to 10 Dec; live once `main` is published (Earth deploys on push).                                        |

### Root cause

`OWNER_MFA_REQUIRED_FROM` (`src/features/auth/mfa.ts`) passed on 1 Nov. From
then the sign-in gate shows `MfaEnrollScreen` with `required`, whose only exits are
"set up an authenticator app" or "Sign out". Owners who had pressed "Not now" for
weeks hit a hard wall with no warning that day, and the set-up asks them to install
and scan with an authenticator app, which most venue owners have never used.

### Fix

Deadline moved to 10 Dec 2026, so "Not now" works again through 9 Dec. App-only:
the database (`20260927_mfa_enforcement.sql`) only restricts sessions of users who
already have a verified factor, so nothing changed there. A What's New entry tells
owners the new date and how to set it up.

### Why didn't this get caught earlier?

The deadline is a constant with no check against who had actually enrolled. Nobody
looked at enrolment before 1 Nov: on the day, 12 of 13 owner accounts had no
factor. The "Not now" prompt also never said how many days were left.

**Before 10 Dec:** check enrolment (owners without a verified factor in
`auth.mfa_factors`) a week ahead, help WAGMI's owner set it up, and consider a
countdown on the prompt plus a short how-to (which app to install, where to scan).

---

## Incident #15 — Customer visits and spend under-counted for 12 weeks (WAGMI)

|                        |                                                                                                                                                                                                                                                                                                                                                          |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Date**               | 2026-09-17 to 2026-12-06 (found 2026-12-06)                                                                                                                                                                                                                                                                                                              |
| **Severity**           | Medium — wrong numbers shown to staff; no bill, payment, invoice or points balance was affected                                                                                                                                                                                                                                                          |
| **Tenant(s) affected** | WAGMI Gaming Lounge (140 of 209 customers); one customer at Bold Base Co-Work                                                                                                                                                                                                                                                                            |
| **Reported by**        | Found while checking a suspected (different) trigger bug                                                                                                                                                                                                                                                                                                 |
| **Status**             | Fixed and repaired. Trigger fixed (`20261206_customer_stats_paused`); every customer recalculated from billed sessions (`20261206_customer_stats_recalc`, owner approved after reviewing the per-customer list; dry run changed exactly the expected 141 rows; read back: 0 mismatches at every venue). Old values in `backup.customers_stats_20261206`. |

### Symptom

Customers → Total visits / Total spent, and "N visits" on the start form, were far too low.
WAGMI stored 210 visits / ₹78,025.56; its billed sessions add up to 499 visits / ₹1,51,137.36.
Many regulars showed 0 visits / ₹0. Biggest: abdulla 20 → 46 visits, hatim ₹2,160 → ₹7,500.

### Timeline

- **Before 2026-09-17:** a paused session couldn't be billed, so staff resumed first; every bill
  went `active → completed` and was counted.
- **2026-09-17 (Incident #1):** `stop-session` learns to bill paused sessions. The stats trigger
  (`session_customer_stats`, `WHEN old.status = 'active' AND new.status = 'completed'`) isn't
  touched.
- **Weeks after:** staff settle into "Pause, then Bill" (stop the clock while the customer pays).
  Share of bills made while paused, by week: 0% → 22% → 13% → 51% → 60% → 62% → 73% → 79% →
  54% → 57% → 78% → **84%**. The more the habit grew, the less got counted.
- **2026-12-06:** found while re-checking the trigger; 278 of 499 billed sessions never counted.

### Root cause

The visit/spend counter was wired to one specific status change (`active → completed`) instead of
to the event it means ("a session was billed"). Incident #1 added a second way to reach
`completed` (`paused → completed`) and nothing re-checked who depended on the old path.

### Why it persisted for 12 weeks (the real point)

1. **The screen hid it.** Right after billing, the Stations screen adds +1 visit and the amount to
   the customer **in the browser** (`dashboard.tsx`, optimistic update), so staff saw the number
   go up every time. The database value (lower) only showed after a reload or on another device,
   long after the bill, so nobody linked the two.
2. **It failed gradually and quietly.** Nothing errored; a partly-counted total looks like a real
   total. It started at a few percent of bills and grew with a staff habit, so there was no
   "it broke today" moment.
3. **No check compares the summary with its source.** `customers.total_*` is a copy of numbers
   derivable from `sessions`, but no test, smoke check or report ever compared them. The smoke test
   covers booking; the 542 unit tests cover TypeScript only; database triggers have no tests.
4. **The Incident #1 fix was reviewed for billing, not for dependents.** Its RCA asked "why
   couldn't paused sessions be billed", not "what else assumes a bill starts from active". No
   step in the process lists triggers/functions keyed on a status before changing that status's
   transitions.
5. **Display-only data gets less scrutiny.** Visits and spend don't drive bills or points
   (loyalty uses its own ledger), so wrong values caused no complaint from customers or staff.

### Fix

- Trigger fires on `active` **or** `paused` → `completed` (dry run: paused→billed counts once,
  editing a billed session doesn't recount, active→billed still counts, cancelled doesn't count).
- All customers recalculated from billed sessions (backup first). A cancel bills at ₹0 and counts
  as a visit, as before.

### Prevention

- **Drift check (built 2026-12-06):** `smoke_customer_stats_drift()` compares every venue's
  customer totals with its billed sessions; the hourly smoke test (v3) fails its `customer-stats`
  step on any mismatch. First live run passed. Emails need `RESEND_API_KEY` / `ALERT_EMAIL` set.
- **Process:** before changing which statuses a session can move between, list every trigger
  `WHEN` clause and function that names those statuses (one SQL query) and check each.
- **Related, found in the same check:** nothing stops a phone number being saved on two customers;
  6 phones at WAGMI are on 2 records each (3 look like typos of one person, 1 test, 2 shared
  phones). A customer created at session start isn't checked against existing phones.
  **Built 2026-12-06:** `find_or_create_customer` (same phone, last 10 digits, links to the
  existing customer; per-phone lock), the start form keeps a phone-matched customer when the name
  is edited, and owners/managers can merge the existing pairs from Customers (`merge_customers`,
  backup in `backup.customers_merged`, `customer.merge` in audit_log).
