# Edge functions

This is the tracked source of truth for the app's Supabase Edge Functions.
It did not exist until 2026-09-17 -- before that, edge function changes only
ever lived as scratch `.md` files in the repo root, hand-pasted into the
Supabase dashboard and then discarded. That made them undiffable and
untestable, which is exactly the gap that let `stop-session` sit two
versions behind what these files describe.

**Deploying:** the Supabase MCP `deploy_edge_function` tool works (fixed by
2026-09-22). Deploy the files exactly as they are here, and after deploying
compare `get_edge_function` output with the repo -- "deployed" is only true
once the live source matches. Functions that import across folders (e.g.
`smoke-test` uses `src/features/public-booking/challenge.ts`) are deployed with
repo-relative file names and entrypoint `supabase/functions/<name>/index.ts`.

## Deployment status (as of 2026-12-06)

| Function                 | Live | verify_jwt | Notes                                                                                                                              |
| ------------------------ | ---- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `stop-session`           | v17  | on         | matches repo                                                                                                                       |
| `analytics-sheet`        | v1   | on         | matches repo; reports `configured:false` until the four `GOOGLE_*` secrets are set (see below)                                     |
| `create-payment-order`   | v2   | off        | CORS fixed 2026-09-23                                                                                                              |
| `razorpay-webhook`       | v2   | off        | signature in `signature.ts`; booking update via `_pb_confirm_deposit`                                                              |
| `smoke-test`             | v3   | off        | matches repo; hourly via pg_cron `smoke-test-hourly`; needs `x-smoke-token`; steps schema, zero-checkouts, customer-stats, booking |
| `notify-booking`         | v4   | off        | matches repo; `ONESIGNAL_REST_API_KEY` set 2026-10-03; reports `no_subscribers` when no device matched                             |
| `auth-pin`               | v5   | on         | not re-checked against repo on 2026-09-23                                                                                          |
| `posthog-sync`           | v3   | on         | **not in this repo** -- nothing in the app calls it                                                                                |
| `admin-create-test-user` | v3   | on         | decommissioned stub (returns 410)                                                                                                  |

Keep this table honest whenever a function changes -- it's the one place
that says what's actually running in production versus what's in git.

## `smoke-test`

Runs the booking path for real on Test Cafe (anon key, public REST, captcha
solved with the same `challenge.ts` the booking page uses), checks the schema
for the traps behind Incident #5, the ₹0-checkout pattern behind
Incident #2 and customer totals drifting from billed sessions (Incident #15), stores each run in `smoke_runs`, and emails on failure/recovery
(every 12h while still failing).

- Run it after every migration or publish: `SELECT public.run_smoke_test();`
  then `SELECT * FROM smoke_runs ORDER BY id DESC LIMIT 1;`
- Email needs Supabase secrets `RESEND_API_KEY` and `ALERT_EMAIL` (optional
  `ALERT_FROM`); until they're set, failures are only recorded in `smoke_runs`.
- Not covered yet: checkout. It needs a real staff login on Test Cafe (see
  the 2026-09-23 CHANGELOG entry).

## `analytics-sheet`

Connects a venue's Google Sheet (the monthly "December Sales" format) and
fills its day tabs from BYOB bills. Actions: `config`, `exchange`, `token`,
`select`, `test`, `fill`, `disconnect`; owners and managers only.

- `sheet-format.ts` is a byte-for-byte copy of
  `src/features/sheet-export/sheet-format.ts`; `sheet-format.copy.test.ts`
  fails if they drift. Edit the app copy, then copy it over.
- The Google refresh token lives in `analytics_sheet_tokens`, which the app
  can't read (RLS on, no policies, no grants). Only this function uses it.
- Writes use `valueInputOption: RAW` (bill text is never run as a formula)
  and touch only columns C-F and H-J; the sheet's formula columns are left
  alone. Rows staff typed by hand are kept.
- Secrets (set in Supabase by the owner, never pasted in chat):
  `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`,
  `GOOGLE_PICKER_API_KEY`, `GOOGLE_CLOUD_PROJECT_NUMBER`. Setup steps:
  `src/features/sheet-export/README.md`.

## `stop-session/billing.ts`

The pure pricing/duration math (grace period blocks, day-of-week × player
count price resolution) is factored out into `billing.ts`, which has no
Deno-specific imports on purpose -- it's tested directly by Vitest
(`billing.test.ts`) using the same test runner as the client's mirror of
this logic in `src/lib/billing.ts`. If you change the pricing math here,
change it there too (or better: make them agree, and let
`src/lib/billing.cross-check.test.ts` tell you if they don't).
