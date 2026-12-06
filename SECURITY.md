# Security notes

## Online booking (public, no login) -- self-run vulnerability assessment

**Scope:** `/<slug>/book<CODE>` page and the three anonymous functions behind it
(`public_booking_info`, `public_booking_availability`, `public_create_booking`).
**Method:** black-box, using only the public anon key (what any stranger has),
via `security/booking-pentest.sh`, against a throwaway tenant. **Result on the
final clean run: 65/65 checks passed, plus 18/18 captcha checks (see below).** Test data was deleted afterwards.

This was run by us, not by an independent firm. It is a strong first pass, not
a substitute for a third-party penetration test before wide public promotion.

### What was tested
| Area | Checks |
| --- | --- |
| Direct data access | anon `SELECT` on tenants, bookings, stations, sessions, customers, profiles, audit_log, login_sessions, rate-limit log returns nothing; staff-only functions (`list_online_bookings`, `manage_booking_link`, `login_heartbeat`, `create_booking`, internal `_pb_*` helpers) are refused |
| Enumeration | wrong code and unknown slug return the identical answer; 30 misses in 10 min locks the IP out (even for the right code) |
| Injection / hostile input | SQL-injection, path traversal, `<script>`, NUL, 5,000-char slugs, malformed dates and uuids all rejected cleanly (no stack traces); `<` `>` and control characters stripped from name/notes |
| Business rules | 15-minute lead, 14-day horizon, opening hours, duration bounds, 15-minute grid, cross-tenant station id refused |
| Double booking | exact / overlapping / inside-buffer requests refused; 10 simultaneous requests for one slot -> exactly 1 winner (per-station advisory lock) |
| Abuse limits | honeypot; max 3 open requests per phone; 5 bookings per IP per hour; 50 pending per venue |
| Data exposure | availability returns only station id/name/type/free-or-booked (plus the station's advance amount since 2026-09-22); the confirmation returns an 8-character reference and, since 2026-09-22, the booking's uuid (needed for the payment step; it only unlocks `public_booking_payment_status`, which returns paid yes/no, and `create-payment-order`, which also requires the venue's slug + code) |

### Captcha (proof-of-work) -- added 2026-09-21
`public_create_booking_v2` requires a challenge from `public_booking_challenge()`: the browser must find `n` with
`sha256(salt + n) = challenge` (0..60,000; solved silently while the visitor answers the form). The challenge is
HMAC-signed with a server-only key (`app_secrets`), expires after 15 minutes, and is accepted **once** (spent even if
the booking is then refused, so one solve cannot probe many slots). Issuing is limited to 120 per IP per 10 minutes.

Tested (`security/booking-pentest.sh 4`): no/empty/wrong-type captcha, wrong number, forged signature, signature swapped
from another challenge, rewritten expiry, out-of-range and SQL-injection numbers, replay of a solved challenge, spent-on-refusal,
challenge-endpoint rate limit -- all refused; a correctly solved challenge books. **Closed 2026-09-21:** once the new page was published and confirmed live, the old
captcha-less `public_create_booking` was locked with
`REVOKE EXECUTE ON FUNCTION public.public_create_booking(text, text, uuid, date, time, int, text, text, int, text, text) FROM PUBLIC, anon, authenticated;`
(anon and authenticated can no longer call it; `public_create_booking_v2` still can and calls it internally).
**Regressed 2026-09-22, closed again 2026-09-23 (Incident #5):** the deposits migration added a 12-argument
`public_create_booking` (with `p_tnc_accepted`) as a new overload, which picked up the default `EXECUTE` grant to
anon, so the captcha could be bypassed again. `20260923_fix_booking_overloads.sql` dropped the old overloads and revoked
the new signature; the pentest check now requires `42501` for both argument sets instead of "any error".

### Design decisions that matter
- **Anon can only execute the five `public_*` booking functions** (plus the two RLS helpers `get_my_tenant_id` / `get_my_role`). No table policies for anon; RLS stays on everywhere.
- **The link is slug + 4-character code** (36^4 ~ 1.7M combinations), each unique per venue. It is a capability, not a password: knowing it lets you *see free/busy and request* a slot, nothing else.
- **Online bookings are created `pending`** and still block the slot. Staff confirm or decline them from the header bell.
- **Ongoing sessions are ignored on purpose** (they can be extended or finish early). Availability is based on bookings, with a 10-minute turnaround buffer either side.
- Client IP comes from `cf-connecting-ip` (set by the edge); `X-Forwarded-For` is only used as a fallback, last hop, because its first hop can be forged.

### Known limitations / recommended follow-ups
1. **The bot challenge is proof-of-work, not a human test.** It makes automated mass booking costly (about a second of CPU per booking) and stops replay, but a determined attacker with compute can still solve it, and it cannot tell a person from a script. If abuse appears, add Cloudflare Turnstile on top (needs a Cloudflare site key + secret; verification would move server-side).
2. **Phone numbers are not verified** (no OTP). Anyone can book with someone else's number; staff should call to confirm.
3. **Customers get no SMS/email** yet; the confirmation is on screen only.
4. ~~**Pre-existing, outside this feature:** 50+ functions in `public` are executable by `anon`.~~ **Done 2026-09-23** (`20260923_revoke_anon_functions.sql`): anon can now execute only the five booking functions plus `get_my_tenant_id` / `get_my_role` (which RLS policies call; they return NULL for anon). Seven of the 57 checked nothing at all: `seed_tenant_defaults` (could write price cards/devices into any venue by id; now owner-of-that-venue only) and six `rollup_*` analytics functions (now cron-only). Functions created from now on are not executable by anon/PUBLIC unless a migration grants it; `smoke_schema_checks()` flags any that are.
5. IPs of online bookings are stored in `audit_log.metadata` (owner/manager-readable) for abuse tracing; disclose in your privacy notice.
6. Bookings/`get_todays_bookings` still use the database's UTC "today"; between midnight and 05:30 IST "today" is off by a day (pre-existing).

### Re-running the test
```
S1=<station id of a throwaway tenant> S2=<another> OTHER_TENANT_STATION=<a station id from a different tenant> \
  security/booking-pentest.sh 1    # then 2, then 3 (clear public_booking_log between runs)
```
Enable the throwaway tenant first (`booking_enabled`, `booking_slug`, `booking_code`), and delete its
test bookings afterwards.

## Two-factor authentication (2026-09-27)

**What:** authenticator-app codes (TOTP, Supabase Auth MFA) for email/Google accounts. Staff PIN logins
(shared counter devices) are not affected.

**Enforced by the database, not the screen.** `get_my_tenant_id()` — used by every tenant RLS policy (109)
and SECURITY DEFINER function (48) — returns NULL for a user who has a verified factor but whose session
hasn't passed a code (`aal1`). No venue means no rows and every tenant RPC refuses. Users without a factor,
PIN sessions and service-role callers are unaffected (`public.mfa_satisfied()`, migration
`20260927_mfa_enforcement.sql`). Verified on prod in a rolled-back replay: enrolled + aal1 → no venue;
aal2 → full access; other users unaffected; no measurable query cost.

**Who must enrol:** owners. Until `OWNER_MFA_REQUIRED_FROM` ("Not now" through 2026-12-09, required from 2026-12-10 -- moved from 2026-10-16, then from 2026-11-01, `src/features/auth/mfa.ts`) they
can press "Not now" (24 h); from then on the dashboard doesn't open until 2FA is set up, and owners can't
turn it off. Managers can opt in (Settings → Security). A password-reset link asks for the code before the
new password can be set.

**Recovery:** Supabase has no backup codes. Owners should add the authenticator on a second device; a lost
device needs a support reset (delete the user's row in `auth.mfa_factors` — only after verifying identity).

## Profiles: users edit only their name and photo (2026-09-29)

`profiles` drives every permission check (`get_my_tenant_id()`, `get_my_role()`), so the columns that grant
access must not be user-editable. Before this, `profiles_update` let a signed-in user change any column of
their own row. Attaching yourself to another venue was already blocked (the SELECT policy rejects the new row,
verified with a rolled-back test), but changing your own `role` within your venue was not. Every account was an
owner at the time (staff sign in with PINs), so nothing was exposed.

Migration `20260929_profiles_column_grants.sql`: `authenticated` may UPDATE only `display_name` and
`avatar_url`; INSERT/UPDATE revoked otherwise (and from `anon`). Profiles are created by `handle_new_user`
and venues/roles set by `create_tenant_with_owner`, both SECURITY DEFINER -- unaffected (sign-up and
onboarding verified with rolled-back tests). Any future "change a staff member's role" feature must be a
SECURITY DEFINER function that checks the caller is the venue's owner.

## Branches: which venue a request acts on (2026-10-01)

Multi-location (`20261001_branches.sql`, scope in `docs/scopes/2026-10-01-multi-location.md`): a branch is a
venue (`tenants` row) in an `organisations` group; `org_members` says who owns which group. All 109
tenant-scoped policies and 48 functions still isolate through `get_my_tenant_id()`, which now resolves, in order:

1. a PIN-staff token's `tenant_id` claim (unchanged -- staff are locked to their branch, any header ignored);
2. the `x-byob-branch` request header, **only if** the caller is a member of that branch's organisation
   (`requested_branch_id()`); anything else -- someone else's venue, a malformed or unknown id -- is ignored;
3. the home venue (`profiles.tenant_id`), exactly as before. With no header nothing changed.

The header is client-controlled, so it is never trusted on its own; membership is checked on every call.
`org_members` and `organisations` are read-only to users (writes only via SECURITY DEFINER functions), and a
trigger stops anyone but those functions changing `tenants.organisation_id` (an owner can edit their venue,
but not move it into another business). `create_branch` checks the caller owns the organisation, and copies
only from a branch of the same organisation. `profiles_select` also allows your own row
(`id = auth.uid()`), so an owner working in another branch can still read their profile.

`stop-session` reads the session as the caller; the app sends its branch as `branch_id` in the body and the
function forwards it as the header, so the same membership check applies.

Verified with a rolled-back dry run against the sandbox venue: header for own branch → that branch only;
header naming WAGMI / garbage / unknown → home venue, nothing of WAGMI visible; another owner with the
header → their own venue; PIN staff with a header → their venue; copying from another business, a blank
name, calling the internal seed function, inserting yourself into `org_members` or moving a venue between
organisations → refused; anonymous → refused; sign-up + onboarding still work. No measurable query slowdown.

## Analytics sheet: Google access (2026-12-06)

The Analytics "Monthly sales sheet" writes a venue's bills into a Google Sheet the venue picks
(`src/features/sheet-export/`, edge function `analytics-sheet`).

- **Narrowest scope.** `drive.file` (+ `openid email`): BYOB can open only files the venue picks in
  Google's picker, nothing else in their Drive. It is a non-sensitive scope (no Google verification).
- **Refresh token stays on the server.** Google's sign-in popup returns a one-time code; the edge function
  exchanges it and stores the refresh token in `analytics_sheet_tokens` (RLS on, no policies, no grants to
  `anon`/`authenticated`). Only the service role reads it. The browser only ever holds short-lived access
  tokens, for the picker. Disconnect revokes the token at Google and deletes both rows.
- **Who.** Every action checks the caller is an owner or manager of the venue (`get_my_tenant_id`,
  `get_my_role`, with the branch header handled as for `stop-session`). `analytics_sheets` is SELECT-only
  from the app; changes go through the function or `answer_analytics_sheet_prompt`, and all are audit-logged.
- **No formula injection.** Values are written with `valueInputOption: RAW`, so a customer named
  `=IMPORTXML(...)` stays text. Only columns C–F and H–J are written; the sheet's formulas are untouched.
- **Secrets** `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_PICKER_API_KEY`,
  `GOOGLE_CLOUD_PROJECT_NUMBER` live only in Supabase. The picker API key is public by design; restrict it
  to the Picker API and BYOB's sites.

Verified with a rolled-back dry run on the sandbox venue: owner reads their row; reading tokens, and
updating the sheet row from the app, are refused; the prompt answer sets the month and writes one audit row.
