# Decisions

Architecture and strategic decisions for BYOB — the *why*, not the *what changed*.
For product/code changes, see [CHANGELOG.md](CHANGELOG.md) instead. This file is
for calls that shape direction but don't correspond to a single commit or
migration: which platform to build on, what a codename refers to, tradeoffs
considered and rejected.

Entries are dated and kept even if later reversed — a reversed decision with
its original reasoning intact is more useful than a deleted one.

---

## 2026-09-04 — RESOLVED: "Edit with Lovable" badge exposed the dev project to every visitor

**Finding**: the published production app (`desk-session-manager.lovable.app`)
carries Lovable's default "Edit with Lovable" badge in the bottom-right
corner. Confirmed live by inspecting the DOM directly:

```
id="lovable-badge-cta"
href="https://lovable.dev/projects/lovp_5q7jj93ycd930b5d97tvnkjwg9?utm_source=lovable-badge"
target="_blank"
```

Any real visitor (customer, tester, anyone) can click it and land straight
in the Lovable project editor, where Lovable's own "Request access" flow
lets them ask for collaborator (Editor) access to the actual project — the
codebase, the connected Supabase project, everything. This is exactly what
happened: a tester ("Wagmi Gaming", `wagmigaminglounge@gmail.com`) used the
real published link, clicked the badge, and requested Editor access —
confirmed via a Share-project screenshot the same day. Not a bug in BYOB's
own code and not a Supabase/RLS issue — the badge isn't in this repo at
all (`grep` for it across the codebase returns nothing), it's injected by
Lovable's own hosting layer, the same layer that locks the build to
Lovable-specific presets (see the Lovable-vs-Vercel entry above).

**Why this matters for Alpha**: real cafe/salon owners land on Sept 14.
Every one of them will see this badge and has a one-click path into the
dev project. This is a real exposure surface, not cosmetic — declining an
individual access request is reactive, not a fix.

**Blocked on**: no MCP/API tool available to toggle this — checked the full
Lovable tool surface, nothing controls the published-app badge (only
`set_project_visibility`, which controls *editor* visibility, not this).
Must be turned off directly in the Lovable dashboard (commonly under
Project Settings, often gated to a paid workspace plan — if the toggle
isn't visible, that's likely why).

**Resolved 2026-09-04**: Tanay turned the badge off from the Lovable
dashboard. Confirmed live — `document.getElementById('lovable-badge-cta')`
on production now returns nothing, and a fresh screenshot shows a clean
bottom-right corner. The "Wagmi Gaming" access request in the Share dialog
is a separate, one-off action (decline/approve it directly there) — this
entry only covers the exposure path itself, which is now closed.

## 2026-08-30 — Stay on Lovable hosting; codenamed instances (Mercury/Venus/Earth)

**Decision**: BYOB's current production instance stays on Lovable's hosting
and build tooling. Not moving to Vercel now.

**Why**: Investigated moving deployment to Vercel for more standard git-based
CI/CD (no credit gating, real rollback, real preview deploys). Found that
`vite.config.ts` is wrapped in `@lovable.dev/vite-tanstack-config`, a
proprietary package — checked its compiled source directly. It hard-locks
the Nitro server build to two Lovable-specific presets
(`cloudflare-module`, `lovable-fetch-bundle`), explicitly logging a warning
and ignoring any other requested preset, including `vercel`. It also runs
Lovable's own dev-sandbox detection and HMR bridge, which the Lovable web
editor depends on to function on this project.

So "move to Vercel" would not be additive — it would mean ejecting from
Lovable's build tooling entirely: hand-writing a vanilla TanStack Start +
Nitro config targeting Vercel's preset, and very likely losing the ability
to use Lovable's own editor on this project afterward. That's a full
platform departure, not a hosting swap. Given how much of today's actual
feature work (Staff view, Analytics wiring, Loyalty/Membership CRUD) came
back well-built when Lovable had credits, that cost wasn't worth paying
right now. Chose to stay on Lovable and fund credits properly instead —
see the credits pattern noted in [CHANGELOG.md](CHANGELOG.md) for how often
that's been the actual bottleneck, not code quality.

**Naming convention** (solar-system order = distance from the "creator"/dev):
- **Project Mercury** — future staging instance, closest to the creator. Not started.
- **Project Venus** — the current production instance (`desk-session-manager.lovable.app`), the one this whole engagement has been fixing. This is the default "BYOB" everyone means unless Mercury or Earth is named explicitly.
- **Project Earth** — future parallel Vercel-friendly build, farthest out — the "eject from Lovable" path explored above, done as a separate track rather than migrating Venus. Not started.

Mercury and Earth are both deferred ("in parallel later") — scope each
properly before starting, the same way Staff and the salon
tenant-agnostic audit were each scoped before building.

**Revisit when**: Lovable credit exhaustion becomes a recurring blocker
even when funded properly, or when Project Earth is actually scoped and
someone commits to owning the Nitro/Vercel config rewrite.

**Update 2026-09-27 — Earth scoped, premise corrected**: the preset lock
applies only inside Lovable's own build sandbox, so this repo very likely
builds on Vercel unchanged and no eject is needed. Details, plan and the
go/no-go are in [EARTH.md](EARTH.md).

---

## 2026-10-01 — Multi-location: a branch is a venue inside an organisation

**Decision**: branches of one business are separate venues (`tenants` rows) grouped by a new
`organisations` table, not a `location_id` inside one venue. The owner switches branch per browser tab;
the database resolves the active branch from a request header, checked against organisation membership.

**Why**: every table, 109 of 111 security policies and 48 functions already isolate by venue. A branch
that *is* a venue inherits its own stations, bills, invoice series, GSTIN, booking link and PIN staff
with no rework, on a live database with real bills. A `location_id` would have touched ~25 tables, most
policies and every analytics rollup for the same result.

**Accepted for now**: customers, memberships and loyalty points are per branch (a member of one branch
isn't known at another). Sharing them across an organisation is the planned v2. Owner-only for now; an
"admin" role needs an invite flow that doesn't exist yet. Full scope and open questions:
`docs/scopes/2026-10-01-multi-location.md`.
---

## 2026-10-11 — Earth replaces Venus; Mars and Jupiter are the next major versions

**Decision**: Earth (the Vercel-hosted build at
https://desk-session-manager.vercel.app, live since 2026-10-11) becomes
BYOB's final production instance. Venus (`desk-session-manager.lovable.app`)
is retired over roughly two months, not switched off in one go: both run the
same code from `main` against the same database until the switch-over.

**Why**: Earth needs no Lovable credits to deploy, has real rollback and
preview builds, and turned out not to need an eject at all (see the
2026-08-30 entry's update and [EARTH.md](EARTH.md)). Keeping two hosts
longer than needed doubles what can drift (push, redirect URLs, payment
settings).

**Naming convention, extended** (same solar-system order):

- **Mercury** — staging. Still not started.
- **Venus** — the Lovable-hosted production being retired.
- **Earth** — production from now on; "BYOB" means Earth once Venus is off.
- **Mars**, then **Jupiter** — the next major versions, each scoped
  before it starts.

**While both run**: anything that can only point at one host (OneSignal
web push, the `notify-booking` push link, Supabase's Site URL) stays on
Venus until switch-over day, so Venus users aren't broken mid-transition.
The switch-over checklist is in [EARTH.md](EARTH.md).

---

## 2026-12-06 — Analytics sheet: Sign in with Google, `drive.file` + Google's picker

**Decision**: venues connect their sales sheet by signing in with Google and picking the file in Google's
file picker, with the `drive.file` scope. Not "share the sheet with a BYOB service account", and not the
broader `spreadsheets` scope.

**Why**: the owner chose Sign in with Google. `spreadsheets` (all of a user's sheets) is a sensitive scope
that needs Google's verification and gives BYOB far more than it needs; `drive.file` covers only the file
the venue picks and needs no review. The refresh token is kept server-side so FILL SHEET works on any
device without signing in again.

**Accepted**: one Google sign-in per venue (whoever connected it). If that person loses access to the
file, the test says so and someone connects it again. Hand-typed rows are kept; BYOB's rows carry
`BYOB · <invoice>` in Notes, which is how a refill knows which rows are its own.
