# Edge functions

This is the tracked source of truth for the app's Supabase Edge Functions.
It did not exist until 2026-09-17 -- before that, edge function changes only
ever lived as scratch `.md` files in the repo root, hand-pasted into the
Supabase dashboard and then discarded. That made them undiffable and
untestable, which is exactly the gap that let `stop-session` sit two
versions behind what these files describe.

**`deploy_edge_function` is broken in this Claude Code session** (confirmed
after repeated failed attempts) -- changes here still have to be deployed by
hand: Supabase dashboard → Edge Functions → the function → Edit → replace
the file's contents → Deploy. If that gets fixed later, deploy straight from
here (`supabase functions deploy stop-session`, once the Supabase CLI is
wired up) instead of copy-pasting.

## Deployment status (as of 2026-09-17)

- **`stop-session`**: matches what's live (v10) exactly.
- **`auth-pin`**: does **not** match what's live yet. This tracked version
  adds IP-based rate limiting (`check_pin_rate_limit`/`record_failed_pin`)
  that the database side has supported for a while, but the deployed
  function is still the older version without it. Needs a manual deploy.

Keep this section honest whenever either function changes -- it's the one
place that says what's actually running in production versus what's staged
here waiting to be pasted in.

## `stop-session/billing.ts`

The pure pricing/duration math (grace period blocks, day-of-week × player
count price resolution) is factored out into `billing.ts`, which has no
Deno-specific imports on purpose -- it's tested directly by Vitest
(`billing.test.ts`) using the same test runner as the client's mirror of
this logic in `src/lib/billing.ts`. If you change the pricing math here,
change it there too (or better: make them agree, and let
`src/lib/billing.cross-check.test.ts` tell you if they don't).
