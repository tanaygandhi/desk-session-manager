# Multi-location (branches) — scope

Status 2026-10-01: **decided as recommended** (D1 branch = venue under an organisation; D3 customers per
branch for now; D5 pill shown to every owner). **Phases 1–3 built** (foundation, switcher, Add branch with
"duplicate your setup"); see CHANGELOG. Next: phase 4 (All-branches analytics). Admin accounts (D4) and
shared customers (D3 v2) later. D6 (link WAGMI's older venues?) and D7 (pricing per branch) still open.

## Goal

One business (e.g. WAGMI) runs several branches from one BYOB login:

- each branch bills on its own (stations, sessions, invoices, staff, prices, booking link);
- the owner / admin switches branch from a **neon pill dropdown** in the header that makes the
  current branch impossible to miss;
- analytics per branch, plus an **All branches** view that adds them up and compares them.

## What exists today (checked 2026-10-01)

- One login = one venue. `profiles.tenant_id` is a single venue; `get_my_tenant_id()` returns it
  (or the venue in a PIN-staff token).
- Everything is keyed by `tenant_id`: 40 tables, **109 of 111** row-security policies and **48**
  database functions go through `get_my_tenant_id()`.
- Venue-level settings live on `tenants`: tax / GSTIN, invoice prefix and counter, booking
  slug + code, opening hours, happy hour, loyalty rules, `max_stations`.
- Analytics rollups (`daily_metrics`, `hourly_metrics`, `station_daily_metrics`, …) are per venue.
- Roles: `owner`, `manager`, `staff`. Every account today is an owner; staff sign in with PINs.
  There is no "invite another account" flow.
- Realtime: no tables are in the `supabase_realtime` publication, so nothing depends on it.
- WAGMI has three venues already: "WAGMI GAMING" (live, 15 stations), "WAGMI Gaming" (21 Aug,
  6 stations, 8 sessions) and "WAGMI Repair". Whether the older two are real branches or old
  tries is unknown — see decision D6.

## Recommended model: a branch is a venue; an organisation groups them

```
organisations (new)            org_members (new)
  id, name, owner_user_id        org_id, user_id, role (owner|admin), branch_ids (null = all)
        │
        └── tenants (existing, = branches)  + organisation_id, + colour, + short_name
                └── stations, sessions, invoices, staff_pins, rate_cards, … (unchanged)
```

Why: every table, policy and function already isolates by `tenant_id`. If a branch *is* a
tenant, all of that keeps working untouched — a branch gets its own stations, bills, invoice
series, GSTIN, booking link and PIN staff for free. The new work is only "which branch am I in
right now" and "add branches up".

Rejected alternative — a `location_id` inside one tenant: would touch ~25 tables, most of the
109 policies and 48 functions, and every rollup, on a live database with real bills. Far more
risk for the same result.

### Which branch am I in? (the one real change to the security layer)

`get_my_tenant_id()` changes from "my venue" to "my *active* branch":

1. PIN staff token with a `tenant_id` claim → that branch (unchanged; staff stay in one branch).
2. Else, an `x-byob-branch` request header **if** the user may access that branch
   (`org_members`) → that branch.
3. Else the user's home branch (`profiles.tenant_id`) — exactly today's behaviour.

The header is set on the app's Supabase client when you switch, so each phone / laptop / tab is
in its own branch (an owner checking Branch B on a phone doesn't flip the counter laptop in
Branch A). The header is never trusted on its own — it's checked against `org_members`
every time. The `stop-session` function must pass the header through too.

Considered: putting the branch in the login token via an auth hook (needs dashboard
set-up, a token refresh on every switch); flipping `profiles.tenant_id` (switches every device
at once). The header is simpler and per-device.

### Per branch vs shared

| Thing | v1 | Notes |
| --- | --- | --- |
| Stations, sessions, bills, invoices, shifts | Per branch | Unchanged |
| Invoice prefix + numbering, GSTIN, tax | Per branch | A branch in another state needs its own GSTIN and series |
| Rate cards, device types, services, F&B menu | Per branch, **copied** from an existing branch when created | Edit independently afterwards |
| Booking link (slug + code) | Per branch | One link per branch |
| PIN staff | Per branch | Staff PIN only works at its branch |
| Customers, memberships, loyalty points | Per branch in v1 → **shared** in v2 (D3) | Sharing is the biggest piece of later work |
| Coupons | Per branch | |
| Owner / admin accounts | Whole organisation | New `org_members` |

### Who sees what

| Role | Branches | All branches view | Settings |
| --- | --- | --- | --- |
| Owner | All | Yes | Everything, adds / archives branches |
| Admin (new) | All, or a chosen set | Yes (their set) | Branch settings; not org / billing-plan settings |
| Manager | One | No | That branch |
| Staff (PIN) | One | No | None |

Admin needs a way to invite a second account into the organisation — that flow doesn't exist
today (D4).

## UI

**Branch pill** (left of the header, after the BYOB logo; mock in the 2026-10-01 chat):

- A rounded pill filled with the branch's neon colour and dark text (readable in light and
  dark mode — neon *text* on white fails contrast, so the neon is the fill). In dark mode it
  can glow (soft outer shadow in the same colour).
- A 4px strip in the same colour across the very top of the app, so staff see which branch
  they're billing in even when the pill is off-screen.
- Click → dropdown: "All branches" (multi-colour), each branch with colour swatch, station
  count and live sessions, a check on the current one, then "Add branch".
- Neon set, auto-assigned in order, changeable per branch: cyan `#22E5FF`, magenta `#FF4FD8`,
  lime `#B6FF3B`, amber `#FFC53D`, violet `#B794FF`, coral `#FF6B6B`.
- Phone: the pill shows the short name (e.g. "Koramangala"); the list opens as a bottom sheet.
- Only one branch: the pill still shows (venue name, menu has "Add branch") — D5.

**Switching** re-mounts the dashboard for the new branch (no stale data from the old one can
leak onto screen), keeps you on the same screen, and puts the branch in the address
(`/?branch=koramangala&view=analytics`), so a bookmark or refresh keeps both. The last branch
is remembered per device.

**All branches mode** is read-only and only for screens that make sense combined:
Analytics (v1) and Invoices (v1.5, with a Branch column). Stations, billing, F&B, bookings and
settings ask you to pick a branch.

## Analytics

Per branch: today's Analytics, unchanged.

All branches (new `get_org_analytics(from, to)`, owner / admin only, reads the existing
per-branch rollups — no new rollups):

- Same KPI tiles, summed (utilisation = total occupied ÷ total available minutes, not an
  average of percentages).
- **Branch comparison table**: revenue, sessions, utilisation, average bill, change vs previous
  period; click a row to jump into that branch.
- Revenue trend with **one line per branch in its neon colour**, plus total.
- Heatmap and peak hours combined across branches.
- Top customers: per-branch until customers are shared (the same person at two branches
  appears twice) — fixed by D3.

## Adding a branch

Owner → pill → "Add branch": name, short name, city / address, GSTIN (optional), invoice
prefix (suggested from the short name, e.g. `KOR-`), "copy prices, menu, services and
settings from …". Creates the venue in the organisation, copies settings, creates
stations fresh (or copies the station list), gives it the next neon colour and its own
booking link. One database function, tested with rolled-back dry runs like the other
migrations.

## Existing venues

Every existing venue gets an organisation of its own (1:1), its owner as org owner. For a
single-branch venue nothing changes except the pill. WAGMI's live venue is not modified beyond
getting `organisation_id`, a colour and a short name.

## Phases

| Phase | Contents | Size |
| --- | --- | --- |
| 1. Foundation | `organisations`, `org_members`, branch columns; `get_my_tenant_id()` header logic; back-fill orgs; tests that every policy still isolates venues | M |
| 2. Switcher | Neon pill + strip, dropdown, switching + URL, re-mount, phone sheet | S–M |
| 3. Add branch | Create-and-copy flow | M |
| 4. All-branches analytics | `get_org_analytics`, comparison table, per-branch trend lines | M |
| 5. Admin accounts | Invite flow, admin role, branch scoping | M |
| 6. Shared customers (v2) | Org-level customer directory, memberships and points usable at any branch | L |
| 7. All-branches invoices | Combined list with Branch column, export | S |

1–4 make a usable multi-branch product for an owner. 5 and 6 can follow.

## Risks

- **Wrong-branch billing** by staff → the pill + strip; PIN staff are locked to one branch;
  owners switching is the only path.
- **Security regression** in `get_my_tenant_id()` — every policy depends on it. Mitigation: a
  test matrix (owner in A reading B with / without access, forged header, PIN staff with a
  header, anon) run against a dry run before apply, and the smoke test extended.
- Per-row cost of the extra membership check in policies — keep it in one STABLE function and
  measure on WAGMI-sized data.

## Decisions needed

- **D1** Model: branch = venue under an organisation (recommended) vs location inside a venue.
- **D2** All-branches in v1: Analytics only (recommended), or Analytics + Invoices.
- **D3** Customers / memberships / points: per branch for now and shared in v2 (recommended), or
  shared from day one (adds ~phase 6 to v1).
- **D4** Admin role in v1, or owner-only first.
- **D5** Show the pill to single-branch venues (recommended: yes, it advertises "Add branch").
- **D6** WAGMI: are "WAGMI Gaming" (21 Aug) and "WAGMI Repair" real branches to be linked, or
  old tries to leave alone?
- **D7** BYOB's own pricing per branch (plan / `max_stations` per branch or per organisation).
