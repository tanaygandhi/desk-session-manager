# Super-Admin (Tenant Impersonation) View — Design Draft

**Status: DRAFT — architecture settled, UI/UX pending a screen recording from
Tanay.** Not built yet.

## Purpose

A BYOB-team-only surface to log into any tenant's account, see exactly what
they see, and take real actions on their behalf for support — e.g. WAGMI
calls with an issue, you log in as WAGMI and fix it directly, rather than a
separate meta-dashboard that doesn't match their real UI.

## Why this is an identity-model change, not just a new screen

Every user today belongs to exactly one tenant (`profiles.tenant_id`), and
every RLS policy resolves scope through `get_my_tenant_id()` off that row.
A super-admin is a new class of user who belongs to **no** tenant but can
temporarily assume any tenant's context. That's the real scope of this
feature — the UI is the easy part once the identity/session mechanism exists.

## Mechanism — reuses an existing pattern in this codebase

Staff PIN login already does something structurally identical: the
`auth-pin` Edge Function mints a real Supabase session for a synthetic
shadow account (`staff-<uuid>@internal.byob`), scoped to one tenant, gated
server-side via the service role. Admin impersonation is the same shape:

**New Edge Function, `admin-impersonate-tenant`**:
1. Caller must already hold a real BYOB session.
2. Function checks the caller's `auth.uid()` against `platform_admins`
   (real table membership check — not an email/domain string match at
   request time).
3. If authorized, uses the service role to mint a session scoped to the
   target `tenant_id`, with real read/write privileges as that tenant
   (decision #3 — full action-level access, not read-only).
4. Returned session replaces the admin's own client-side session
   temporarily; the existing tenant-facing dashboard renders exactly as the
   tenant would see it — no separate UI to build or maintain.
5. Session is time-boxed to **30 minutes** (decision #4), then expires and
   the admin is dropped back to their own session automatically.
6. A persistent, unmissable banner — "Viewing as [Tenant Name] · Exit" —
   stays on screen the entire time. Non-negotiable: this is the one thing
   that must never be ambiguous.

## Identity model — who can be a super-admin

- **`platform_admins`** table: `user_id` (references `auth.users`),
  `email`, `added_at`, `added_by`.
- **Domain restriction is enforced at grant time, not at request time.**
  A small guarded RPC (`grant_platform_admin(email)`) checks the email
  against an allowed-domains config (the `@byot` domain, once purchased —
  Tanay to share) before inserting into `platform_admins`. Every actual
  impersonation request checks real table membership, never a live string
  match against the email — matches the two hardcoded-identity bugs
  already fixed this session (`owner@wagmi`, the Google auth bypass) and
  doesn't repeat that pattern here.

## Audit trail — decision #2, the most important constraint

Two distinct logs, both required:

1. **Admin-side global log** — every impersonation session: who, which
   tenant, start/end time, session duration. Extends the existing
   `audit_log` table (already used by `stop-session` for
   `action: "session.bill"`) with `actor_type: "platform_admin"` and a new
   `admin_impersonation_sessions` table to group a session's actions
   together.
2. **Per-tenant change log** — every real *change* a super-admin makes
   while impersonating (not views — decision #5 says login/viewing itself
   needn't be tenant-visible, but edits must be recorded) gets written to
   the same tenant-scoped `audit_log` rows real tenant actions already use,
   just tagged with the admin identity as actor. Framed like a changelog
   entry per tenant, not raw DB rows — readable, per Tanay's "like
   maintaining a changelog or an embedded md file" — so this could
   eventually render as a simple per-tenant timeline, in the admin UI or
   even surfaced to the tenant later if that's ever wanted.

Tenants do not see or get notified when an admin views their account
(decision #5) — but every actual change is logged and attributable.

## Explicitly out of scope for this build

- Tenant-facing visibility into admin activity — not wanted now.
- Managed-service/white-glove tenant setup — a real idea Tanay raised
  alongside this (BYOB team setting tenants up directly), but it's a
  product/business decision, not part of this technical build. Worth its
  own discussion later.

## Still pending

- **UI/UX** — waiting on Tanay's screen recording. The mechanism above
  (real session swap into the existing tenant dashboard + a persistent
  banner) should mean the recording mostly informs the admin *landing*
  surface (tenant list/search, per-tenant summary before impersonating,
  the audit log view) rather than the in-tenant experience, which is
  already just the existing app.
- Bootstrapping the very first `platform_admins` row (chicken-and-egg —
  needs a one-time manual insert before the grant RPC has anyone to use).
