#!/usr/bin/env node
// Project Earth smoke test (see EARTH.md). Venus/Lovable never runs this.
//
//   node scripts/earth-smoke.mjs https://<earth-url>
//
// 1. HTTP checks (no dependencies): key pages render on the server with the
//    build-id tag, the app's 404 works, every referenced asset loads, and
//    Lovable's "Edit with Lovable" badge is absent.
// 2. Browser checks, when Playwright can be found (`npm i -g playwright`):
//    pages hydrate without JavaScript errors and the sign-in form appears.
// 3. Optional login, only when EARTH_TEST_EMAIL and EARTH_TEST_PASSWORD are
//    set. Use a TEST venue account: logging in is real and is recorded in
//    that account's login history on the production database.
//
// Protected preview deployments: set EARTH_BYPASS_SECRET to the project's
// "Protection Bypass for Automation" secret.
//
// Read-only apart from that optional login. PostHog drops visits from
// automated browsers, so this doesn't add to Venus's analytics.

import { execSync } from "node:child_process";
import { createRequire } from "node:module";

const base = (process.argv[2] ?? "").replace(/\/+$/, "");
if (!/^https?:\/\//.test(base)) {
  console.error("usage: node scripts/earth-smoke.mjs https://<earth-url>");
  process.exit(2);
}
const headers = process.env.EARTH_BYPASS_SECRET
  ? { "x-vercel-protection-bypass": process.env.EARTH_BYPASS_SECRET }
  : {};

const PAGES = [
  { path: "/", status: 200 },
  { path: "/terms", status: 200 },
  { path: "/reset-password", status: 200 },
  // Shape-valid booking code for a venue that needn't exist: the page itself must render.
  { path: "/earth-smoke-test/bookTEST", status: 200 },
  { path: "/earth-smoke-test-missing-page", status: 404 },
];

let failures = 0;
const check = (ok, label, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? `  (${detail})` : ""}`);
  if (!ok) failures++;
};

console.log(`Earth smoke test against ${base}\n\nHTTP`);
const buildIds = new Set();
const assets = new Set();
for (const { path, status } of PAGES) {
  try {
    const res = await fetch(base + path, { headers: { ...headers, accept: "text/html" } });
    const html = await res.text();
    const id = html.match(/name="byob-build-id" content="([^"]+)"/)?.[1];
    if (id) buildIds.add(id);
    for (const m of html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)) assets.add(m[1]);
    check(res.status === status, `${path} returns ${status}`, `got ${res.status}`);
    check(!!id, `${path} has the build-id tag`);
    check(!html.includes("lovable-badge-cta"), `${path} has no Lovable badge`);
  } catch (error) {
    check(false, `${path} reachable`, String(error));
  }
}
check(buildIds.size === 1, "every page reports the same build", [...buildIds].join(", "));
const missing = [];
for (const asset of assets) {
  const res = await fetch(base + asset, { headers }).catch(() => null);
  if (!res?.ok) missing.push(asset);
}
check(
  assets.size > 0 && missing.length === 0,
  `all ${assets.size} referenced assets load`,
  missing.join(", "),
);

async function loadPlaywright() {
  try {
    return await import("playwright");
  } catch {
    try {
      const globalRoot = execSync("npm root -g").toString().trim();
      return createRequire(`${globalRoot}/`)("playwright");
    } catch {
      return null;
    }
  }
}

async function browserChecks(playwright) {
  const browser = await playwright.chromium.launch();
  try {
    const context = await browser.newContext({ extraHTTPHeaders: headers });
    for (const path of ["/", "/terms"]) {
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(base + path, { waitUntil: "load" });
      await page.waitForTimeout(2000);
      check(errors.length === 0, `${path} runs without JavaScript errors`, errors.join(" | "));
      await page.close();
    }
    const page = await context.newPage();
    await page.goto(base + "/", { waitUntil: "load" });
    const email = page.locator('input[type="email"]').first();
    const visible = await email
      .waitFor({ state: "visible", timeout: 15000 })
      .then(() => true)
      .catch(() => false);
    check(visible, "sign-in form appears");

    const user = process.env.EARTH_TEST_EMAIL;
    const pass = process.env.EARTH_TEST_PASSWORD;
    if (!user || !pass) {
      console.log("Login skipped: set EARTH_TEST_EMAIL and EARTH_TEST_PASSWORD (test venue only).");
    } else if (visible) {
      await email.fill(user);
      await page.locator('input[type="password"]').first().fill(pass);
      await page.locator('button[type="submit"]', { hasText: "Sign In" }).click();
      const left = await email
        .waitFor({ state: "detached", timeout: 30000 })
        .then(() => true)
        .catch(() => false);
      const heading = await page
        .locator("h1, h2")
        .first()
        .textContent()
        .catch(() => "");
      check(
        left,
        "email login leaves the sign-in screen",
        `now showing: ${heading?.trim() || "?"}`,
      );
    }
  } finally {
    await browser.close();
  }
}

const playwright = await loadPlaywright();
if (buildIds.size === 0) {
  console.log("\nBrowser checks skipped: no page was reachable.");
} else if (!playwright) {
  console.log("\nBrowser checks skipped: Playwright not found (npm i -g playwright).");
} else {
  console.log("\nBrowser");
  await browserChecks(playwright).catch((error) =>
    check(false, "browser checks ran", String(error)),
  );
}

console.log(`\n${failures === 0 ? "All checks passed." : `${failures} check(s) failed.`}`);
process.exit(failures === 0 ? 0 : 1);
