# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

Responsive web app (TanStack Start on Supabase, hosted on Lovable at desk-session-manager.lovable.app) used on counter laptops, tablets and phones. Not a native app; staying on Lovable hosting is a standing decision (see DECISIONS.md).

## Users

**Primary: counter staff at the desk.** They start, transfer, pause and bill sessions during busy evenings, on a tablet, phone or laptop at the counter, while serving customers and being interrupted. When trade-offs come up, their speed and freedom from mistakes win.

**Secondary: the owner.** Sets prices, stations, staff and modules; checks money, shifts and analytics; manages branches; often from a phone and away from the venue.

Staff sign in with a venue Workspace ID + PIN; owners with email or Google (two-factor required for owners from 16 Oct 2026).

## Product Purpose

BYOB (Build Your Own Billing) runs the floor and the money of venues that bill by time or by service: which station is free, who is playing, what they owe, and what the day, the shift and each branch took. Success is a venue that bills every session correctly, closes each shift with a cash drawer that matches the screen, and never needs a call to set up or change prices.

## Positioning

- **Built for time-billed venues.** Stations, live sessions, timers, pauses, transfers, per-hour / per-30-min / fixed-slot pricing, happy hours and multiplayer rates are the core of the product, not an add-on to a restaurant POS. Gaming cafes first; salon, co-working, spa and repair venues use the same model with service billing.
- **Self-serve in minutes.** Sign up and bill the same day: an onboarding wizard sets up the venue with starter stations and prices, with no sales call or installer.
- **Money you can trust.** Bills are computed on the server, and bills, invoices, shifts and analytics are expected to agree with each other to the rupee.

## Operating Context

- Live venue: WAGMI Gaming Lounge (gaming cafe, India), billing real customers daily, often late into the night.
- Counter workflow: start a session on a station (customer, rate card, players) → timer runs (pause/resume, transfer, add F&B and services) → generate bill (discount, tax, cash / UPI / card / split / free) → receipt and invoice.
- Also: counter food-and-drink sales without a session, online bookings with a public booking link, shifts (start/end with a cash summary), memberships and loyalty points, customer lookup, staff PINs and roles.
- Owners run one or more branches; each branch is a separate venue with its own stations, prices, staff, bills and invoice series, switched from a branch pill in the header.
- Information density is a goal: the reference bar is Petpooja-level density for operators, not a sparse consumer app.
- Prompts and messages the staff see mid-shift (surveys, banners, dialogs) cost them time at the counter.

## Capabilities and Constraints

- **India only for now:** ₹ INR, India time (IST) for every day and hour boundary, +91 mobile numbers, GST as the default tax. Other countries are not supported yet.
- **Billing:** time billing in blocks with grace periods, fixed slots, day-of-week and player-count pricing, happy hours; service billing from a service menu; F&B on the session tab or at the counter; discounts, tax on/off, split payments.
- **Money is stored as numerics in rupees** (moving to paise is an open refactor, not decided).
- **Modules** can be switched on/off per venue (stations, sessions, bookings, F&B, analytics, invoices, staff); Rewards is always on.
- **Roles:** owner, manager, staff. Owner-only today for branches; an admin role and shared customers across branches are planned, not built.
- **Hosting/tooling:** Lovable-built and Lovable-hosted; Supabase (Postgres, row-level security per venue, edge functions, pg_cron). Logic lives in `src/features/*` with tests; prod-breaking bugs are logged in INCIDENTS.md with a root cause.
- **Undecided:** BYOB's own pricing (per branch or per business), timeline for non-India support, admin role, shared customer directory.

## Brand Commitments

- Name: **BYOB** — "Build Your Own Billing". Public domain referenced in the app: getbyob.com.
- Not a "gamer aesthetic" product: it is an operations and billing tool for venue owners and their staff (original brief: a clean SaaS dashboard in the spirit of Linear / Vercel, with light mode default and dark mode).
- Branch identity uses a neon colour per branch (pill + strip) so the branch being billed is never in doubt; this was requested by the founder.
- Copy is plain, short and specific to the venue's situation; no jargon in staff-facing text.

## Evidence on Hand

- Real usage data from WAGMI (sessions, bills, shifts, F&B, analytics) in the production database — usable for realistic examples, not for public claims without permission.
- QA test notes (two rounds, Sep 29 and Oct 2 2026) in the founder's Claude Docs page "BYOB QA Test Notes".
- **No real testimonials yet.** The sign-in page quote attributed to "Tanay G., Cafe Owner" is a placeholder; future work must not present it, or any invented quote, customer count, logo or metric, as real evidence. A real quote (e.g. from WAGMI) is expected later.

## Product Principles

1. **The counter comes first.** Any flow staff use mid-shift must be fast, hard to get wrong, and survivable with interruptions; owner convenience never slows it down.
2. **Every rupee reconciles.** A number shown anywhere (card total, bill, shift, analytics, invoice) must agree with the others; when they can't yet, say so rather than show a wrong number.
3. **The server decides money.** Prices, totals and permissions are enforced in the database and edge functions; the screen only displays them.
4. **Set up yourself, change anything yourself.** Owners can get running and adjust prices, stations, staff and branches without help.
5. **Dense, not cluttered.** Show operators a lot at once, organised so the important state (who is playing, what is owed, which branch) is unmistakable.
