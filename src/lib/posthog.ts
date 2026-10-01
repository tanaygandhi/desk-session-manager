import posthog from "posthog-js";

const POSTHOG_KEY = "phc_BP8ieBpjzCLfXdrPruH8qKXEmibRnP9rFDybNHTk9sYv";
const POSTHOG_HOST = "https://us.i.posthog.com";

let started = false;

export function initPostHog() {
  // Browser-only: the app is server-rendered, PostHog must never run on the server.
  if (typeof window === "undefined" || started) return;
  started = true;
  try {
    posthog.init(POSTHOG_KEY, {
      api_host: POSTHOG_HOST,
      capture_pageview: false,
      capture_pageleave: true,
      // Default (localStorage+cookie) persistence — memory-only reset distinct_id on
      // every reload, fragmenting one real visitor into dozens of anonymous ids.
      capture_exceptions: {
        capture_unhandled_errors: true,
        capture_unhandled_rejections: true,
        // Left off deliberately: the app already logs plenty of expected, gracefully
        // handled failures via console.warn/console.error (e.g. "saved locally only"
        // when a Supabase write fails offline) — capturing every console.error would
        // bury real, unhandled bugs in noise from conditions we already recovered from.
        capture_console_errors: false,
      },
      loaded: (ph) => {
        if (import.meta.env.DEV) {
          ph.opt_out_capturing();
        }
      },
    });
  } catch {
    // Analytics must never break the app.
  }
}

/** Fire-and-forget wrappers — safe during SSR and if PostHog failed to load. */
export const track = (event: string, props?: Record<string, unknown>) => {
  if (typeof window === "undefined") return;
  try {
    posthog.capture(event, props);
  } catch {
    /* noop */
  }
};

export const identify = (id: string, props?: Record<string, unknown>) => {
  if (typeof window === "undefined") return;
  try {
    posthog.identify(id, props);
  } catch {
    /* noop */
  }
};

/** Tenant-level grouping so events/persons can be filtered or rolled up by business. */
export const group = (groupType: string, groupKey: string, props?: Record<string, unknown>) => {
  if (typeof window === "undefined") return;
  try {
    posthog.group(groupType, groupKey, props);
  } catch {
    /* noop */
  }
};

export const resetAnalytics = () => {
  if (typeof window === "undefined") return;
  try {
    posthog.reset();
  } catch {
    /* noop */
  }
};

/**
 * Errors caught by an error boundary never reach window.onerror in production
 * React, so capture_exceptions above misses them -- report them by hand. Only
 * where analytics was started (the app itself, not the public pages).
 */
export const captureError = (error: unknown, props?: Record<string, unknown>) => {
  if (typeof window === "undefined" || !started) return;
  try {
    posthog.captureException(toError(error), props);
  } catch {
    /* noop */
  }
};

// Loaders commonly throw a raw Response, whose String() is "[object Response]".
function toError(error: unknown): Error {
  if (error instanceof Error) return error;
  if (error instanceof Response) {
    return new Error(`Response ${error.status}${error.url ? ` at ${error.url}` : ""}`);
  }
  return new Error(typeof error === "string" ? error : String(error));
}

export { posthog };
