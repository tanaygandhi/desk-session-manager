# Project Earth — Scoping

**Status: PHASE 1 LIVE 2026-10-11 at https://desk-session-manager.vercel.app**
(Vercel Hobby, region `bom1`). Scoped 2026-09-27; proof build and Vercel
config landed 2026-10-01; Vercel project created and deployed 2026-10-11
(see "Phase 1 — live"). Nothing Lovable builds or publishes was changed,
and `vite.config.ts` is untouched. Open item: commits signed with an
unrecognised git email don't auto-deploy (see "Deploys blocked by commit
author").
Follows up on the 2026-08-30 entry in [DECISIONS.md](DECISIONS.md).

Earth is the Vercel-hosted build of BYOB, run as its own track next to
**Venus** (production, `desk-session-manager.lovable.app`). **Mercury**
(staging) is not covered here.

---

## TL;DR

1. **The 2026-08-30 entry got one key fact wrong.** `@lovable.dev/vite-tanstack-config`
   forces the two Lovable build targets (`cloudflare-module`,
   `lovable-fetch-bundle`) **only inside Lovable's own build machine**. It
   decides that by checking for the environment variables `LOVABLE_SANDBOX=1`
   or `DEV_SERVER__PROJECT_PATH`. Anywhere else, including Vercel's build
   machines, it passes the target through untouched. It sets
   `cloudflare-module` only as a _fallback_. Nitro (the tool that packages
   the server part of the app) automatically detects that it is running on
   Vercel, and that detection outranks the fallback. Checked in the compiled
   source of the wrapper (v2.23.1, the version in use, and v2.13.1, the
   version still in the stale `package-lock.json`; both behave the same) and
   of `nitro@3.0.260603-beta`.
2. **So this repo builds on Vercel with no code or build-config change.**
   Confirmed by a proof build on 2026-10-01 (see "Phase 1 — what was
   built"). The one thing it needed was an install step that doesn't depend
   on Lovable's private package mirror.
3. **Moving off Lovable's tooling ("ejecting") is therefore optional, not
   required to get onto Vercel.** It becomes a later phase, needed only if
   BYOB wants to stop depending on Lovable's package altogether.
4. **Pause the Next.js rewrite in `tanaygandhi/byob-earth`.** That repo
   (commit `579a058`, 2026-09-05) was started on the belief that Vercel
   needed a fresh codebase. It currently proves only that Vercel can talk to
   Supabase: one page reading a `health_check` table, on a separate, empty
   Supabase project. Porting ~25.6k lines of app code (as of 2026-10-01)
   from TanStack Router to Next.js, and
   then keeping two codebases in step while Venus ships fixes almost every
   day, would cost weeks and buy nothing that option A below doesn't.

---

## What the Lovable wrapper actually does

Source: `node_modules/@lovable.dev/vite-tanstack-config/dist/index.js`,
`hmr-gate.js`, `dev-server-bridge.js`, `runtime/fetch-entry.mjs` (`index.cjs`
has the same logic). "Sandbox" means Lovable's own machines (the editor
preview and Lovable's publish build), detected by the two environment
variables above.

| What it does                                                                                                                                                                                        | When                                                                       | Matters for Earth?                                                                                                              |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Adds the TanStack Start, React, Tailwind v4 and tsconfig-paths plugins                                                                                                                              | always                                                                     | Needed. The replacement config (below) adds them directly                                                                       |
| TanStack Start "import protection": code under `**/server/**` or importing `server-only` can't be bundled into the browser code                                                                     | always                                                                     | Keep it. Nothing in `src/` uses it today, but it's a safety net                                                                 |
| Nitro server build, with fallback target `cloudflare-module`                                                                                                                                        | build only                                                                 | **Only forced inside the sandbox.** Elsewhere, `nitro: { preset }`, the `NITRO_PRESET` env var, or auto-detection (Vercel) wins |
| Ignores `NITRO_PRESET`/`SERVER_PRESET` and forces `cloudflare-module` or `lovable-fetch-bundle` into `dist/`                                                                                        | build, sandbox only                                                        | Not on Vercel                                                                                                                   |
| Writes `dist/.lovable/routes.json` and `output.json` for Lovable's hosting layer                                                                                                                    | build, sandbox only                                                        | Not needed. On Vercel, unknown paths reach the app and show the existing 404 page                                               |
| Build diagnostics, prerender reporting, build-exit watchdog, trimming Cloudflare flags                                                                                                              | build, sandbox only                                                        | Not needed                                                                                                                      |
| `import.meta.env.VITE_*` injection                                                                                                                                                                  | always                                                                     | Vite does this by itself anyway                                                                                                 |
| `@` alias to `src/`, de-duplicating React/TanStack Query, pre-bundling React                                                                                                                        | always                                                                     | Kept in the replacement config                                                                                                  |
| `css.transformer: "lightningcss"`                                                                                                                                                                   | always                                                                     | Kept (Vite 8 already ships lightningcss)                                                                                        |
| Dev server on port 8080, host `::`                                                                                                                                                                  | dev                                                                        | Local only. `.claude/launch.json` says port 5173, which is stale                                                                |
| Dev server: strict port, overlay off, extra file watching, `fs.allow`                                                                                                                               | dev, sandbox only                                                          | Not needed                                                                                                                      |
| TanStack devtools plugin                                                                                                                                                                            | dev (`mode === "development"`)                                             | Optional. Dropped in the replacement config                                                                                     |
| Dev-only error loggers that send SSR and server-function errors to the editor                                                                                                                       | dev                                                                        | Editor convenience only                                                                                                         |
| **`hmr-gate`**: holds file-change reloads until the editor calls `POST /__hmr_flush`, so a multi-file AI edit lands in one go; also reports `/__hmr_gate` status and boot progress to `lovable.dev` | dev, **on by default in the sandbox, off locally** unless `hmrGate` is set | Editor only. Local `npm run dev` never runs it                                                                                  |
| **`dev-server-bridge`**: collects browser runtime errors into `/tmp/runtime-errors.log` for Lovable's agent (`/__lovable/error-collector`, `/__lovable/restart-announce`)                           | dev, **sandbox only**                                                      | Editor only                                                                                                                     |
| Asset proxy for `/__l5e/assets-v1/*`                                                                                                                                                                | dev, only when `LOVABLE_PREVIEW_HOST` is set                               | Editor only                                                                                                                     |

**Is sandbox detection load-bearing at runtime?** No. Every sandbox-only
branch runs either in the dev server or in a build step. None of it ends up
in the code that runs in production. Dropping `hmr-gate` and
`dev-server-bridge` breaks only the Lovable editor's live preview; local
`npm run dev` doesn't use either one today.

---

## Inventory

### A. Could block a Vercel build

No code-level blockers were found. The only blocker was installing
packages (**solved**, see "Phase 1 — what was built"):

- **`bun.lock`**: all 521 package download URLs point at Lovable's private
  mirror (`europe-west{1,4}-npm.pkg.dev/lovable-core-prod/sandbox-npm-cache`).
  Whether outsiders can read it is still unknown (the scoping session's
  network blocked it), so Earth doesn't depend on it.
  `scripts/earth-install.sh` rewrites those URLs to `registry.npmjs.org`
  on the build machine only, then installs with `--frozen-lockfile`. Same
  versions, same sha512 checks.
- **`package-lock.json` is stale**: it resolves
  `@lovable.dev/vite-tanstack-config` 2.13.1, while `package.json` pins
  2.23.1. `npm ci` refuses to install when the two disagree, and a plain
  `npm install` would quietly resolve different versions from what Venus
  runs.
- Fix: set Vercel's install command explicitly (see "Deploy pipeline"). Do
  not rely on Vercel guessing, because the repo carries two lockfiles.

### B. Works, but loses a nice-to-have

- **Lovable editor on Earth.** Doesn't apply under option A: it's the same
  repo, and Venus keeps its editor. Under a later eject, only the Earth
  branch loses it.
- **Error forwarding to the Lovable editor**: `src/lib/lovable-error-reporting.ts`,
  called from `src/routes/__root.tsx`. Every call uses `?.`, so it does
  nothing when Lovable's `window.__lovable*` globals are missing. Those
  globals exist only inside the editor preview, so this is already a no-op
  on Venus production too, not just on Earth. PostHog replaces it: it has
  captured exceptions since 2026-09-07 (see CHANGELOG). **Gap on both
  instances:** errors caught by the error boundary never reach PostHog,
  because production React doesn't rethrow them to `window.onerror`. Adding
  `posthog.captureException(error)` in the root `ErrorComponent` would fix
  it for Venus and Earth alike. That's a separate small fix, not Earth work.
- **Web push (OneSignal)**: `src/routes/__root.tsx` initialises app
  `e94073d0-…`. OneSignal web push only works on the site address registered
  in the OneSignal dashboard, so push won't work on Earth's domain unless
  it's added there. Non-blocking.
- **The "Edit with Lovable" badge** (DECISIONS 2026-09-04) is added by
  Lovable's hosting, so Earth never has it. That's a gain.

### C. Needs updating, not blocking

| Where                                                   | What                                                                                                       | Plan                                                                                                                                                                                                                           |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/features/booking-notifications/api.ts:5`           | `PUBLIC_BOOKING_ORIGIN = "https://desk-session-manager.lovable.app"`, used to build customer booking links | Read `import.meta.env.VITE_PUBLIC_APP_ORIGIN`, falling back to today's value so Venus is unchanged. Only needed once Earth's links should point at Earth. While both hosts share one database, pointing at Venus is correct    |
| `supabase/functions/notify-booking/index.ts:11`         | `APP_URL` is the page a push notification opens                                                            | Read a `PUBLIC_APP_URL` function secret, falling back to today's value. Tied to the OneSignal point above                                                                                                                      |
| `src/features/auth/recovery.test.ts:34,39`              | Test fixture URLs                                                                                          | Leave as is (test data, host-independent)                                                                                                                                                                                      |
| Supabase Auth → URL Configuration (dashboard, not code) | Redirect URLs allow-list                                                                                   | **Must** add Earth's domain, plus a wildcard for preview URLs. Otherwise Google login, signup confirmation and password reset silently land on the Site URL (Venus). That's the same failure as the 2026-09-04 CHANGELOG entry |
| PostHog                                                 | Same project key on both hosts                                                                             | Already separable by the automatic `$host` property. No code needed                                                                                                                                                            |
| `README.md`                                             | Lovable-only instructions                                                                                  | Add an Earth line once it exists                                                                                                                                                                                               |
| `.gitignore`                                            | Doesn't ignore `.vercel/`                                                                                  | Add it in the first Earth PR                                                                                                                                                                                                   |

### D. Portable as-is (checked, not assumed)

- **`src/server.ts`** (SSR error wrapper). Its `fetch(request, env, ctx)`
  signature looks Cloudflare-shaped, but Nitro calls the app with only the
  request on every host, Cloudflare included (`nitro/runtime/vite.mjs`:
  `viteEnv.fetch(toRequest(input, init))`), so `env`/`ctx` are always
  undefined today. The h3 error-body check matches the Nitro/h3 versions on
  every target. `src/lib/error-capture.ts`, `src/lib/error-page.ts` and
  `src/start.ts` (error and CSRF middleware) have no host assumptions.
- **No server functions or API routes.** Nothing in `src/` calls
  `createServerFn` or defines server handlers. The server only renders
  pages; all data goes from the browser straight to Supabase. That's why
  the move is cheap.
- **`src/lib/supabase.ts`**: URL and anon key are hard-coded constants, so
  they work on any host and Earth needs **no** environment variables. It
  also means Earth, including preview builds, uses **Venus's production
  database**. Local `npm run dev` already does the same today; see Risks.
- **Supabase Edge Functions** (`supabase/functions/*`). They run on Supabase
  whatever hosts the frontend. Every secret comes from `Deno.env.get`. CORS
  is `*` on `auth-pin`, `stop-session` and `create-payment-order`. The only
  hard-coded Lovable URL is `notify-booking`'s `APP_URL` (above).
- **`__BUILD_ID__` / stale-tab prompt** (`src/features/version-check/`).
  `vite.config.ts` sets `BUILD_ID = String(Date.now())` when the build runs,
  and Vercel runs that same `vite build`. The meta tag is rendered on the
  server and `fetch("/", { cache: "no-store" })` fetches fresh HTML, so it
  works unchanged. Optional: `VERCEL_GIT_COMMIT_SHA` is a steadier ID.
- **Package versions.** `nitro 3.0.260603-beta` is **not** a Lovable quirk:
  Nitro v3 is published only as dated betas (npm `latest` today is
  `3.0.260903-beta`), and TanStack Start needs v3. Vite `^8.0.16` (bun.lock:
  8.3.0) and `@tanstack/react-start` `^1.168.26` (bun.lock: 1.168.52) are
  normal stable releases. A hand-written config needs no new packages: every
  plugin is already a direct dependency.

---

## Where Earth lives: options

|                                  | A. Same repo, Vercel builds `main` unchanged      | B. Long-lived `earth` branch with a hand-written config                                               | C. `byob-earth` Next.js rewrite             |
| -------------------------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Code changes                     | None to build config                              | New `vite.config.ts` and `package.json` on the branch only                                            | Rewrite the app                             |
| Venus's Lovable editor           | Untouched                                         | Untouched (Lovable only syncs `main`)                                                                 | Untouched                                   |
| Earth editable in Lovable        | Yes (same code)                                   | No                                                                                                    | No                                          |
| Depends on Lovable's npm package | Yes (MIT-licensed, public on npm, version pinned) | No                                                                                                    | No                                          |
| Keeping in sync with Venus       | Automatic                                         | `git merge main` into `earth`; conflicts only when Lovable touches `vite.config.ts` or `package.json` | Every fix ported by hand                    |
| Effort                           | ~1–1.5 days                                       | +~1.5–2 days on top of A                                                                              | 3–6 weeks, plus double maintenance for good |

**Recommendation: A now, B only if and when BYOB decides to leave Lovable
for good.** C should stop. `byob-earth` can stay as a proof of
Vercel + Supabase, but don't build features on it.

**Venus's Lovable editing is untouched under A and B.** A changes nothing
Lovable reads. B lives on a branch Lovable doesn't sync. **Rule for B:**
`earth` must never be merged into `main`. A hand-written config on `main`
would take the Lovable wrapper away from Lovable's own build (breaking the
editor preview) and make publishes target Vercel instead of Lovable's
hosting.

### Hand-written config (option B sketch, not applied)

```ts
// vite.config.ts on the `earth` branch only — never on main.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import tsConfigPaths from "vite-tsconfig-paths";
import { nitro } from "nitro/vite";

// Same role as today's Date.now(); a commit SHA is stable across rebuilds of one commit.
const BUILD_ID = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) ?? String(Date.now());

export default defineConfig(({ command }) => ({
  // Same order the wrapper uses: tanstackStart before viteReact.
  plugins: [
    tailwindcss(),
    tsConfigPaths({ projects: ["./tsconfig.json"] }),
    tanstackStart({
      server: { entry: "server" }, // src/server.ts, the SSR error wrapper
      importProtection: {
        behavior: "error",
        client: { files: ["**/server/**"], specifiers: ["server-only"] },
      },
    }),
    // Wrapper only adds nitro for builds; dev uses Vite's own SSR dev server.
    ...(command === "build" ? [nitro({ preset: "vercel" })] : []),
    viteReact(),
  ],
  define: { __BUILD_ID__: JSON.stringify(BUILD_ID) },
  css: { transformer: "lightningcss" },
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
    dedupe: [
      "react",
      "react-dom",
      "react/jsx-runtime",
      "react/jsx-dev-runtime",
      "@tanstack/react-query",
      "@tanstack/query-core",
    ],
  },
  optimizeDeps: {
    include: [
      "react",
      "react-dom",
      "react-dom/client",
      "react/jsx-runtime",
      "react/jsx-dev-runtime",
    ],
  },
  server: { host: "::", port: 8080 },
}));
```

Other changes on the branch: remove `@lovable.dev/vite-tanstack-config`
from `package.json`, drop the Lovable entries from `bunfig.toml`'s
`minimumReleaseAgeExcludes`, and regenerate one lockfile against the public
npm registry. Nothing needs adding.

---

## Deploy pipeline (option A)

- **Vercel project** linked to `tanaygandhi/desk-session-manager`, production
  branch `main`.
  - All three settings live in `vercel.json` (framework **Other**, install
    `bash scripts/earth-install.sh`, build `bun run build`). Nitro writes
    `.vercel/output`, which Vercel picks up directly.
- **Plan: Hobby (free), decided 2026-10-01.** Vercel's terms limit Hobby to
  non-commercial use and BYOB bills real cafes, so Vercel could pause the
  project. Accepted while Earth has no customers; revisit before sending
  real traffic to it.
- **Region**: SSR runs on Vercel Functions in a single region. Lovable's
  Cloudflare target runs close to each visitor. Pick the region nearest the
  customers and the Supabase project (for example `bom1` Mumbai). Check that
  the project-level region setting applies to Nitro's generated function.
- **Environment variables**: none needed for phase 1. `VITE_PUBLIC_APP_ORIGIN`
  arrives with the domain PR.
- **Preview deploys**: every branch and PR gets a URL. Protect them with
  Vercel Deployment Protection, because they use the production database.
  Add a wildcard for them to Supabase's Redirect URLs, or login breaks on
  previews.
- **Domain**: a custom domain later; the `*.vercel.app` address is fine for
  phase 1. Add every domain to Supabase Redirect URLs **before** testing
  login.
- **Rollback**: Vercel's "Instant Rollback" to any earlier deployment. No
  credit gating.
- **Deploy timing differs from Venus.** Venus goes live only on an explicit
  `deploy_project` (see CHANGELOG). Earth goes live on every push to `main`.
  So Earth runs ahead of Venus. That's fine while Earth has no users. If
  real users come to Earth, switch Vercel to manual promotion so both hosts
  release deliberately.
- **Stale-tab prompt**: works unchanged (see D).

---

## Effort

| Step                                                                                                                                                                                                 | Estimate                                                |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Local proof: `VERCEL=1 bun run build` produces `.vercel/output` with a function and static files                                                                                                     | 1–2 h                                                   |
| Vercel project, install command, first deploy                                                                                                                                                        | 2–4 h (+2–4 h if the lockfile or mirror needs fixing)   |
| Supabase Redirect URLs, Deployment Protection, region                                                                                                                                                | ~1 h                                                    |
| Smoke test on Earth: email, Google and PIN login, password reset, start/pause/stop session, checkout amount and invoice, public booking with captcha and Razorpay **test** payment, stale-tab prompt | 2–3 h                                                   |
| **Phase 1 total (A)**                                                                                                                                                                                | **~1–1.5 days**                                         |
| Option B on top: branch, config, dev/build/preview parity checks, lockfile                                                                                                                           | ~1.5–2 days, plus merging `main` into `earth` regularly |
| Option C (for comparison)                                                                                                                                                                            | 3–6 weeks, plus permanent double maintenance            |

## Risks

1. **Not yet built on Vercel itself.** The proof build ran with `VERCEL=1`
   on a Linux machine with Node 22 and Bun 1.3.11. Vercel's build machine
   could still differ (Bun or Node version). The first real deploy settles
   that.
2. **Package install** depends on Lovable's mirror keeping the same URL
   layout. If Lovable changes the mirror hostname, the rewrite in
   `scripts/earth-install.sh` stops matching and the frozen install fails
   loudly; it can't install the wrong versions. `package-lock.json` is
   stale and must not be used for Earth.
3. **Shared production database.** Every Earth deploy, previews included,
   reads and writes Venus's live data. Row-level security (Supabase's
   per-user access rules) still applies, the same as for any browser, and
   local dev already does this. But a buggy preview branch can now write
   real rows from a public URL. Mitigations: Deployment Protection now; a
   separate database is Mercury's job. A separate database for Earth is not
   quick either: `supabase/migrations/` only starts at 2026-09-20, and the
   core tables (tenants, stations, sessions, invoices, rate cards) were
   created outside git. A schema dump from production would be needed first.
4. **Login redirects**: missing Supabase Redirect URLs silently send people
   to Venus. This has happened before (2026-09-04).
5. **Lovable changes its package.** Option A depends on
   `@lovable.dev/vite-tanstack-config` keeping its sandbox-only preset lock.
   It's pinned to an exact version (2.23.1; npm `latest` is 2.25.1), and
   Lovable's own bumps land on `main`, so every bump needs a check of
   Earth's build. Option B is the way out if that becomes a burden.
6. **Region latency** for SSR on Vercel compared with Cloudflare's edge
   network. It only affects the first HTML response, since data goes
   directly to Supabase.
7. **OneSignal push** and anything else registered to one domain
   (check Razorpay's allowed website settings before taking live payments
   on Earth).
8. **Plan**: Earth runs on Vercel Hobby, which Vercel's terms reserve for
   non-commercial use (see "Deploy pipeline"). A paused project would take
   Earth down; Venus is unaffected either way.

---

## Go / no-go

**GO, re-scoped: Earth phase 1 is option A.** A second, Vercel-hosted
deploy of the same code gives BYOB what the 2026-08-30 entry wanted from
Vercel: no credit gating, real rollback and real preview deploys. It costs
about a day, and Venus and its Lovable editor are untouched. Keep option B
as a small, documented step for later. Stop option C.

**First PR of the Earth track:** done; see "Phase 1 — what was built".

**Second PR:** open as #2 (`claude/earth-public-origin`). `PUBLIC_BOOKING_ORIGIN`
reads `VITE_PUBLIC_APP_ORIGIN` and `notify-booking`'s `APP_URL` reads a
`PUBLIC_APP_URL` function secret, both falling back to Venus. Only needed
once Earth should hand out its own links.

---

## Phase 1 — what was built (2026-10-01)

### In the repo

- `vercel.json`: framework **Other**, install `bash scripts/earth-install.sh`,
  build `bun run build`. Vercel reads this file; Lovable ignores it.
- `scripts/earth-install.sh`: points `bun.lock`'s download URLs at the
  public npm registry (on the build machine only), then
  `bun install --frozen-lockfile`.
- `.gitignore`: `.vercel`.
- `scripts/earth-smoke.mjs`: the smoke test for step 5 below. No new
  dependencies; it uses Playwright only if it is already installed.
- `vite.config.ts`, `package.json` and `bun.lock` are **unchanged**, so
  Venus builds and publishes exactly as before.

### Proof build (on `main` at `8d08d08`, Node 22.22, Bun 1.3.11)

- Install: 444 packages, frozen lockfile, all checksums matched.
- `VERCEL=1 bun run build`: Nitro logged `[nitro:vercel] Using nodejs22.x runtime`
  and wrote `.vercel/output` (a 5 MB `__server.func` plus 2.3 MB of
  static files). No `cloudflare-module` and no Lovable warnings.
- Server function called directly: `/`, `/terms`, `/reset-password` and
  `/wagmigaminglounge/book233A` return 200 with the `byob-build-id` meta
  tag. `/does-not-exist` returns the app's 404 page. Every `/assets/*` file
  the HTML references exists in the output.
- Headless Chromium against the output, served the way Vercel routes it
  (static files first, then the function): the sign-in page renders and
  hydrates, and no page throws a JavaScript error. Supabase, PostHog and
  OneSignal were unreachable from that sandbox, so login and data were
  **not** tested; the booking page correctly showed "Booking unavailable"
  instead of crashing.

### Phase 1 — live (2026-10-11)

- **Vercel project** `desk-session-manager` (`prj_6TtKpqA55SKrfrTR3Do7pbto3w6H`)
  on the Hobby account (workspace slug `suprfluid`), linked to
  `tanaygandhi/desk-session-manager`, production branch `main`. Node 22
  (matches the proof builds), functions in `bom1` (Mumbai), Vercel
  Authentication on preview deployments only, so production is public. No
  environment variables. The older `byob-earth` project (the paused Next.js
  experiment) is a separate project and was left alone.
- **Address**: https://desk-session-manager.vercel.app. Previews:
  `desk-session-manager-<hash>-suprfluid.vercel.app` (login required).
- **First production deploy**: `main@0f5ee45`, READY. `main@e3648dc` was
  then deployed by hand (see below) after the same local Vercel-mode build
  and `scripts/earth-smoke.mjs` run passed against it.
- **Supabase** (project `kjiyjftxchvzjqcvyefz`) → Auth → Redirect URLs now
  also allow `https://desk-session-manager.vercel.app/**` and
  `https://desk-session-manager-*-suprfluid.vercel.app/**`. Site URL is still
  Venus.
- **Checked on the live URL (2026-10-11, by hand)**: email/password sign-in
  on https://desk-session-manager.vercel.app stays on the vercel.app address
  and opens the dashboard with the test venue's live data. Still to check:
  Google sign-in (the one flow that depends on the redirect URLs above) and
  password reset.

### Live check (2026-10-23)

Done with the Vercel connection (now authorised for the `suprfluid`
workspace) from a sandbox that can't open `*.vercel.app` directly, so pages
were fetched through Vercel's own fetch tool.

- **Serving production**: `dpl_7Jg4UQbz174hfs2fd2krooBQDNDm`, `main@d31ccd9`,
  READY, alias `desk-session-manager.vercel.app`. The first production deploy
  (`dpl_CaPLLX2qEgAxTtpbx6jeymVAju9W`, `main@0f5ee45`) built cleanly in 15 s
  and is still READY, but has since been replaced.
- **Build logs** of the `0f5ee45` deploy: no errors; only the usual Nitro
  "build completed" lines. Logs of later deploys were not read.
- **Runtime errors**: none in the last 7 days (Vercel's error clusters).
  Runtime logs: none in the last 50 minutes. Hobby keeps only 1 hour of
  runtime logs, so older output can't be checked.
- **Page checks** (the HTTP part of `scripts/earth-smoke.mjs`, done by hand
  for the five pages it covers): `/`, `/terms`, `/reset-password` and
  `/earth-smoke-test/bookTEST` return 200, `/earth-smoke-test-missing-page`
  returns the app's 404 page. All five carry the `byob-build-id` tag
  (`1792044137208`, same on every page) and none contains the Lovable badge.
- **Not done**: the script itself was not run, so "every referenced asset
  loads" and the browser checks (hydration without JavaScript errors,
  sign-in form appears) are still unchecked. Run
  `node scripts/earth-smoke.mjs https://desk-session-manager.vercel.app` on
  the Mac.
- **Blocked deploys seen**: three production deploys are BLOCKED by the
  commit-author problem below (`e6e7cdb`, `0665ddd`, `0520152`). The latest
  production deploy, `d31ccd9`, deployed normally and includes their changes.
- **Worth knowing**: the page's social-share image still points to
  Lovable-hosted storage
  (`storage.googleapis.com/gpt-engineer-file-uploads/...`). It works, but
  Earth depends on Lovable's storage for it.

### Deploys blocked by commit author

Vercel Hobby only auto-deploys commits whose author it can match to the
account owner. Commits made on the Mac are signed `TG <mac@TGs-MacBook.local>`,
an address GitHub and Vercel can't link to anyone, so Vercel marks those
deployments **BLOCKED** (first seen on `e3648dc`). Commits merged through
GitHub (signed with the GitHub noreply address) deploy fine.

Fix, once, on the Mac:

```sh
git config --global user.name "Tanay Gandhi"
git config --global user.email "43610594+tanaygandhi@users.noreply.github.com"
```

(Any address verified on the GitHub account also works.) Until then, each
blocked commit can be deployed from the Vercel dashboard (Deployments →
the blocked one → Redeploy) or through the API.

### Original checklist (done except where noted)

1. Vercel → Add New Project → import `tanaygandhi/desk-session-manager`.
   Leave the build settings alone (`vercel.json` sets them), production
   branch `main`, no environment variables.
2. Vercel → Settings → Functions → region nearest the customers and the
   Supabase project (for example `bom1`).
3. Vercel → Settings → Deployment Protection → protect preview deployments.
4. Supabase → Authentication → URL Configuration → Redirect URLs: add the
   Earth production URL (`https://<project>.vercel.app/**`) and a preview
   wildcard (`https://<project>-*-<team>.vercel.app/**`). Leave Site URL
   pointing at Venus.
5. Run `node scripts/earth-smoke.mjs https://<earth-url>`. It checks the
   pages, build id, assets, the absence of Lovable's badge, and (with
   Playwright installed) that pages run without JavaScript errors and the
   sign-in form appears. Set `EARTH_TEST_EMAIL` and `EARTH_TEST_PASSWORD`
   for a **test venue** to include an email login; that login is real and
   is recorded in the test account's login history. For protected previews,
   set `EARTH_BYPASS_SECRET`. Then check by hand what the script can't:
   Google and PIN login, password reset, start/pause/stop a session,
   checkout amount and invoice, public booking with captcha and a Razorpay
   **test** payment, and the "new version" prompt after a redeploy.
6. Update this status line with the Earth URL and the smoke-test result.

---

## Switch-over: Earth replaces Venus (over ~2 months from 2026-10-11)

Decided 2026-10-11 (see [DECISIONS.md](DECISIONS.md)). Until switch-over day
both hosts run `main` against the same database. Anything that can point at
only one host stays on Venus until that day.

**Done now (safe while Venus is primary)**

- [x] Earth's booking links point at Earth: `VITE_PUBLIC_APP_ORIGIN=https://desk-session-manager.vercel.app`
      set on the Vercel project (production and preview), 2026-10-11. Only
      Earth's build reads it; Venus keeps handing out Venus links, and both
      booking pages use the same database.

**On switch-over day**

- [ ] Push: set the `PUBLIC_APP_URL` function secret to Earth's address in
      Supabase, compare the deployed `notify-booking` with the repo, then
      deploy it. Until then a booking push opens Venus for everyone.
- [ ] OneSignal: switch the web-push site address to Earth. Web push works
      on one address only, so this ends push on Venus; staff re-allow
      notifications once on Earth.
- [ ] Supabase → Auth → Site URL → Earth (the fallback for confirmation and
      reset emails). Keep Venus in Redirect URLs until Venus is off.
- [ ] Razorpay: confirm Earth's address is accepted before live deposits run
      there.
- [ ] Tell venues the new address; open counter/kiosk tabs stay on Venus
      until someone changes them.
- [ ] Vercel plan: Earth runs on Hobby, whose terms are non-commercial. Decide
      before paying venues rely on it alone.

**Before switch-over (checks still owed)**

- [ ] Google sign-in and password reset on Earth.
- [ ] A real booking with a Razorpay **test** payment on Earth.
- [ ] `scripts/earth-smoke.mjs` against the live address.
- [ ] If the Lovable editor is still used: its commits are signed by Lovable,
      not the account owner, so Vercel Hobby may block them from deploying
      (see "Deploys blocked by commit author").

**After switch-over**

- [ ] Leave Venus up for old booking links and bookmarks for a while, then
      unpublish it in Lovable and remove its Redirect URL from Supabase.
