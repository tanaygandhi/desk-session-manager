/**
 * Screens that load on demand (audit structure #2): the sign-in page shouldn't
 * download the dashboard, and the dashboard shouldn't download the charts
 * until someone opens Analytics.
 *
 * A screen's file can fail to load -- no connection, or a new deploy replaced
 * the old files while this tab stayed open. That shows a "Refresh" card for
 * that screen only, never a blank page, and never reloads on its own (a
 * counter may be mid-checkout; see version-check.ts).
 */
import { Component, Suspense, lazy, type ComponentType, type ReactNode } from "react";

/** React.lazy for a named export: `lazyScreen(() => import("./x"), "X")`. */
export function lazyScreen<M, K extends keyof M>(load: () => Promise<M>, name: K): M[K] {
  return lazy(async () => ({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- callers get M[K]'s real props
    default: (await load())[name] as ComponentType<any>,
  })) as unknown as M[K];
}

export function ScreenSpinner({ fullScreen = false }: { fullScreen?: boolean }) {
  return (
    <div
      className={
        fullScreen
          ? "flex min-h-screen items-center justify-center bg-background"
          : "flex min-h-[40vh] items-center justify-center"
      }
    >
      <div
        role="status"
        aria-label="Loading"
        className="h-8 w-8 animate-spin rounded-full border-2 border-muted border-t-foreground"
      />
    </div>
  );
}

class LoadBoundary extends Component<
  { children: ReactNode; fullScreen?: boolean },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error("[lazy-screen] failed to load", error);
    import("@/lib/posthog")
      .then(({ captureError }) => captureError(error, { boundary: "lazy_screen" }))
      .catch(() => {});
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div
        className={
          this.props.fullScreen
            ? "flex min-h-screen items-center justify-center bg-background px-6"
            : "flex min-h-[40vh] items-center justify-center px-6"
        }
      >
        <div role="alert" className="max-w-sm text-center">
          <p className="text-sm font-semibold text-foreground">This screen didn't load</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Check the connection, or BYOB may have just been updated. Refreshing fixes it — running
            sessions keep their time.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 inline-flex min-h-10 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            Refresh
          </button>
        </div>
      </div>
    );
  }
}

/** Loading spinner while the screen's file downloads; "Refresh" card if it can't. */
export function LazyScreen({
  children,
  fullScreen,
}: {
  children: ReactNode;
  fullScreen?: boolean;
}) {
  return (
    <LoadBoundary fullScreen={fullScreen}>
      <Suspense fallback={<ScreenSpinner fullScreen={fullScreen} />}>{children}</Suspense>
    </LoadBoundary>
  );
}
