# Changelog

Running record of substantive changes to BYOB — both code (tracked in git) and
direct Supabase changes (migrations, RLS policies, RPC redefinitions) that
don't show up in `git log` because they were applied straight to the database.

Entries are grouped by date and area. Each entry names the actual files/tables
touched so this doubles as a map back to the change, not just a summary.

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
cleaned up. Restored WAGMI's real settings afterward (loyalty off, min-redeem
100) rather than leaving my test values in place.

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
  The *real* owner's regular email/password login has no `staff_pins` row —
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
  numbers). `shifts` SELECT: any staff can still see the *active* shift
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
  *non-PIN* users too), and the deeper architectural gap where a custom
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
