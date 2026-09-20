# Security notes

## Online booking (public, no login) -- self-run vulnerability assessment

**Scope:** `/<slug>/book<CODE>` page and the three anonymous functions behind it
(`public_booking_info`, `public_booking_availability`, `public_create_booking`).
**Method:** black-box, using only the public anon key (what any stranger has),
via `security/booking-pentest.sh`, against a throwaway tenant. **Result on the
final clean run: 65/65 checks passed.** Test data was deleted afterwards.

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
| Data exposure | availability returns only station id/name/type/free-or-booked; the confirmation returns no internal ids (an 8-character reference only) |

### Design decisions that matter
- **Anon can only execute the three `public_*` functions.** No table policies for anon; RLS stays on everywhere.
- **The link is slug + 4-character code** (36^4 ~ 1.7M combinations), each unique per venue. It is a capability, not a password: knowing it lets you *see free/busy and request* a slot, nothing else.
- **Online bookings are created `pending`** and still block the slot. Staff confirm or decline them from the header bell.
- **Ongoing sessions are ignored on purpose** (they can be extended or finish early). Availability is based on bookings, with a 10-minute turnaround buffer either side.
- Client IP comes from `cf-connecting-ip` (set by the edge); `X-Forwarded-For` is only used as a fallback, last hop, because its first hop can be forged.

### Known limitations / recommended follow-ups
1. **No CAPTCHA / bot challenge** (kept out to avoid friction). A distributed attacker could still churn 5-per-IP requests or fill the 50-pending cap. Add Cloudflare Turnstile if abuse appears.
2. **Phone numbers are not verified** (no OTP). Anyone can book with someone else's number; staff should call to confirm.
3. **Customers get no SMS/email** yet; the confirmation is on screen only.
4. **Pre-existing, outside this feature:** 50+ functions in `public` are executable by `anon` (e.g. `get_todays_bookings`, which safely returns `[]` with no tenant). Audit each and revoke where not needed.
5. IPs of online bookings are stored in `audit_log.metadata` (owner/manager-readable) for abuse tracing; disclose in your privacy notice.
6. Bookings/`get_todays_bookings` still use the database's UTC "today"; between midnight and 05:30 IST "today" is off by a day (pre-existing).

### Re-running the test
```
S1=<station id of a throwaway tenant> S2=<another> OTHER_TENANT_STATION=<a station id from a different tenant> \
  security/booking-pentest.sh 1    # then 2, then 3 (clear public_booking_log between runs)
```
Enable the throwaway tenant first (`booking_enabled`, `booking_slug`, `booking_code`), and delete its
test bookings afterwards.
