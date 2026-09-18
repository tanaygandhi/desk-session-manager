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

| | |
|---|---|
| **Date** | 2026-09-17 |
| **Severity** | High — active revenue blocked for a live tenant |
| **Tenant(s) affected** | WAGMI Gaming Lounge |
| **Reported by** | Tenant, via WhatsApp screenshot forwarded by the founder |
| **Status** | Fixed, deployed, and backlog cleared. `stop-session` v10 confirmed live and correct on 2026-09-18. The 4 sessions stuck paused by this bug were never re-billed by staff, so they were closed out via direct admin SQL (same formula `stop-session` uses — bills only up to the moment each was paused, excludes the stuck-paused time) for ₹590 each, ₹2,360 total. See "Backlog cleared" below for details. |

### Symptom

Staff clicked "Generate Bill" on a station and got a generic toast:
*"Could not stop session. Please try again."* — repeatedly, with no way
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
  staff have no way to know *why* it failed.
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

Neither side alone would have caused this: if the button had *warned* about
paused sessions, or if the server had *silently ignored* pause state, the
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
  *math* safety net added in response to this incident (Vitest,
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
  something pasted into a dashboard. This made the bug harder to *find*
  once reported (had to reconstruct the live behavior from scratch) and
  impossible to have caught via any kind of review beforehand.

### Backlog cleared (2026-09-18)

A day after the fix shipped, a routine health check found the 4 sessions from
this incident (`PS5-2`, `PS5-4`, `PS5-6`, `PS5-3`) still sitting `paused` —
staff never came back to re-click "Generate Bill" on them, even though the
fix would have worked. Also found, unrelated to this incident: a 5th session
on a *different* tenant record also named "WAGMI Gaming" (created 2026-08-21,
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
