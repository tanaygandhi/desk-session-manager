# Audit: repo structure — 2026-12-06

Asked for with the analytics sheet: _"Make sure our repos are clean and very
very well organised… the efficiency of Singapore. Connected, clean and
sorted."_ This is a read of how the repo is laid out and where it has drifted.
**Nothing below has been changed yet**: section 4 is a plan for approval.

Measured at commit `d9a5110` + the analytics sheet work.

## 1. What already works (keep doing it)

- **One folder per feature** under `src/features/` (29 of them), each with
  `api.ts` for data calls, pure rule files with tests next to them, and the
  screen components. New work follows this (e.g. `pricing/`, `sheet-export/`).
- **Pure logic, tested apart from screens.** 68 test files. Money and
  layout rules (`pricing/engine.ts`, `billing/bill-math.ts`,
  `sheet-export/sheet-format.ts`) have no React, no Supabase.
- **Edge-function copies are checked, not promised.** Where Deno and the app
  need the same code, the file is copied byte-for-byte and a `*.copy.test.ts`
  fails on drift (`pricing/engine.ts`, `sheet-export/sheet-format.ts`).
- **Paper trail.** `CHANGELOG.md` (what changed, incl. database-only changes),
  `DECISIONS.md` (why), `INCIDENTS.md` (what broke and why), `SECURITY.md`,
  `supabase/functions/README.md` (what's actually deployed).
- **Migrations in git** with dated names; dry-run on the sandbox venue first.
- `routes/index.tsx` went from 9,608 lines (audit of 2026-09-27) to 262.

## 2. Findings

Severity: **Medium** = makes changes slower or riskier; **Low** = tidiness.

| #   | Sev    | Finding                                               | Detail                                                                                                                                                                                                                                                                    |
| --- | ------ | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1  | Medium | **Feature code living in `src/components/`.**         | `settings-tabs.tsx` (2,155 lines, the largest file in the app), `shift-sidebar.tsx` (1,274), `transfer-station-modal.tsx`. `src/components/` should hold only shared UI (`ui/`, skeletons).                                                                               |
| S2  | Medium | **Very large screen files.**                          | `dashboard/dashboard.tsx` 1,888 · `sessions/session-details.tsx` 1,126 · `onboarding/onboarding-wizard.tsx` 1,058 · `staff/time-off-section.tsx` 870 · `fnb/fnb-settings-tab.tsx` 720. Each mixes data loading, rules and several sub-screens.                            |
| S3  | Medium | **Billing math in three places with three names.**    | `src/lib/billing.ts` (live-timer math, legacy cards), `src/features/billing/bill-math.ts` (checkout discounts/points/tax), `src/features/pricing/engine.ts` (Updated Pricing). All are correct and tested, but a reader can't tell from the names which one does what.    |
| S4  | Low    | **Formatting drift.**                                 | 13 files aren't Prettier-formatted (377 of 398 lint errors; 351 in `settings-tabs.tsx` alone). It hides real lint findings and makes diffs noisy.                                                                                                                         |
| S5  | Low    | **21 `any` types.**                                   | Mostly in `*/api.ts` row mapping and `dashboard.tsx`. These are the spots a column rename breaks silently.                                                                                                                                                                |
| S6  | Low    | **Two lockfiles.**                                    | `bun.lock` and `package-lock.json` both tracked; they can disagree about versions.                                                                                                                                                                                        |
| S7  | Low    | **Draft designs at the repo root.**                   | `MULTI_HOUR_PRICING.md` (draft of 2026-09-07, overtaken by the Updated Pricing System) and `ADMIN_VIEW.md` (draft, not built) sit next to the living docs. `docs/scopes/` exists for these.                                                                               |
| S8  | Low    | **Edge functions not in the repo or not re-checked.** | `posthog-sync` (live, not in git, nothing calls it); `auth-pin` not compared with the repo since 2026-09-23.                                                                                                                                                              |
| S9  | Low    | **Features with no tests.**                           | `booking-notifications`, `checkin`, `version-check`, `welcome`. Small, but `checkin` touches bookings.                                                                                                                                                                    |
| S10 | Low    | **India-time helpers re-derived.**                    | `src/lib/time.ts` has `istDateKey`, `formatDateTime` etc., yet `staff/time-off.ts`, `pricing/venue-pricing.ts` and `auth/mfa-screens.tsx` compute +5:30 themselves. (The new sheet feature now uses `lib/time`; its `sheet-format.ts` must stay self-contained for Deno.) |

## 3. Rules the repo already follows (written down so they stay true)

1. A feature lives in `src/features/<name>/`. No barrels (`index.ts`); import
   the file you mean.
2. Rules are pure files with tests beside them; screens call them.
3. Code shared with an edge function is copied byte-for-byte and guarded by a
   `*.copy.test.ts`. Edit the app copy, then copy it over.
4. Every database change is a dated migration, dry-run on Test Cafe first,
   then logged in `CHANGELOG.md`.
5. Every production-breaking bug gets an `INCIDENTS.md` entry with a root cause.

## 4. Cleanup plan (for approval)

Ordered so each step is small, safe to ship alone, and changes no behaviour.

| Step | Covers  | Change                                                                                                                                                                                                                  | Risk                        |
| ---- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| 1    | S4      | One commit that only runs Prettier on the 13 files. No other edits in that commit, so review is "formatting only".                                                                                                      | None (whitespace)           |
| 2    | S7, S6  | Move `MULTI_HOUR_PRICING.md` (marked superseded) and `ADMIN_VIEW.md` into `docs/scopes/`. Keep one lockfile (whichever Lovable and Vercel install with; check before removing).                                         | None / Low                  |
| 3    | S1      | Move `settings-tabs.tsx` → `features/settings/`, `shift-sidebar.tsx` → `features/shifts/`, `transfer-station-modal.tsx` → `features/stations/`. Imports only.                                                           | Low                         |
| 4    | S3      | Rename for meaning: `lib/billing.ts` → `features/billing/live-charge.ts`, keep `bill-math.ts`, and add a short `features/billing/README.md` saying which file does what (plus `pricing/engine.ts` for Updated Pricing). | Low                         |
| 5    | S2      | Split `settings-tabs.tsx` into one file per tab (`features/settings/tabs/*`), then `dashboard.tsx` (data hooks out into `use-*.ts`). One file per commit, tests and a click-through on `?demo=1` each time.             | Medium — done one at a time |
| 6    | S5, S10 | Type the `api.ts` row mappers; switch the three +5:30 helpers to `lib/time`.                                                                                                                                            | Low                         |
| 7    | S8, S9  | Pull `posthog-sync` into the repo or delete it; re-check `auth-pin`; add tests for `checkin`.                                                                                                                           | Low                         |

Steps 1–3 are mechanical and could go in one session. Step 5 is the big one
and is best done when nobody is mid-feature in those files.

## 5. Progress

| Step       | Status                                                                                                                                                                                                                                |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 (S4)     | **Done** 2026-12-06 (`3be212f`): 12 files formatted; lint errors 398 → 21 (the 21 are S5's `any`s). `supabase/functions/notify-booking/index.ts` left unformatted so it keeps matching what's deployed; format it on its next deploy. |
| 2 (S6, S7) | **Done** 2026-12-06 (`486ae76`): drafts in `docs/scopes/`, `package-lock.json` removed and gitignored (`bun.lock` is what Lovable and Vercel install from).                                                                           |
| 3 (S1)     | **Done** 2026-12-06: `features/settings/settings-tabs.tsx`, `features/shifts/shift-sidebar.tsx`, `features/stations/transfer-station-modal.tsx`; `src/components/` now holds only shared UI (`ui/`, `settings-skeletons.tsx`).        |
| 4–7        | Not started; each needs its own go-ahead.                                                                                                                                                                                             |
