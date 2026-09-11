import { toast } from "sonner";

const CHECK_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes
const META_RE = /<meta\b[^>]*>/gi;
const NAME_RE = /\bname=["']byob-build-id["']/i;
const CONTENT_RE = /\bcontent=["']([^"']+)["']/i;

/**
 * Extracts the byob-build-id meta tag's content, order-independent (attribute
 * order in the fetched HTML isn't guaranteed to match how it was authored).
 */
export function extractBuildId(html: string): string | null {
  const tags = html.match(META_RE);
  if (!tags) return null;
  for (const tag of tags) {
    if (!NAME_RE.test(tag)) continue;
    const contentMatch = tag.match(CONTENT_RE);
    return contentMatch ? contentMatch[1] : null;
  }
  return null;
}

/**
 * A long-lived kiosk/counter tab never re-fetches its own JS bundle after the
 * first load -- a new deploy is invisible to it indefinitely, silently running
 * stale (potentially buggy, already-fixed-elsewhere) code. This polls the
 * live page's build-id meta tag and prompts a refresh when it changes, rather
 * than force-reloading mid-shift (which could interrupt an in-progress
 * checkout).
 */
export function startVersionCheck(): () => void {
  if (typeof window === "undefined") return () => {};

  let notified = false;
  let cancelled = false;

  const check = async () => {
    if (notified || cancelled) return;
    try {
      const res = await fetch("/", { cache: "no-store" });
      if (!res.ok) return;
      const html = await res.text();
      const liveBuildId = extractBuildId(html);
      if (!liveBuildId || liveBuildId === __BUILD_ID__) return;

      notified = true;
      toast("A new version of BYOB is available", {
        description: "Refresh when you get a moment to pick up the latest fixes.",
        duration: Infinity,
        action: {
          label: "Refresh now",
          onClick: () => window.location.reload(),
        },
      });
    } catch {
      // Offline or a transient network blip -- try again on the next tick.
    }
  };

  const interval = setInterval(check, CHECK_INTERVAL_MS);
  const onVisible = () => {
    if (document.visibilityState === "visible") void check();
  };
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("focus", onVisible);

  return () => {
    cancelled = true;
    clearInterval(interval);
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("focus", onVisible);
  };
}
