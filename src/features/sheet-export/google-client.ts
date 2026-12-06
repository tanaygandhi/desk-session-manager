/**
 * Google in the browser: the sign-in popup (Google Identity Services, code
 * flow) and Google's file picker. Both scripts load on demand, only on the
 * screens that connect a sheet.
 *
 * The sign-in popup must open straight from a click (browsers block popups
 * opened later), so call preloadGoogle() first and signInWithGoogle() inside
 * the click handler.
 */

/** Only files the venue picks; nothing else in their Drive. Plus their email, to show who's signed in. */
export const GOOGLE_SCOPES = "openid email https://www.googleapis.com/auth/drive.file";

interface CodeResponse {
  code?: string;
  error?: string;
}

interface GoogleGlobal {
  accounts: {
    oauth2: {
      initCodeClient(cfg: {
        client_id: string;
        scope: string;
        ux_mode: "popup";
        callback: (r: CodeResponse) => void;
        error_callback?: (e: { type?: string }) => void;
      }): { requestCode(): void };
    };
  };
  picker: {
    PickerBuilder: new () => PickerBuilder;
    DocsView: new (viewId: string) => {
      setMode(m: string): unknown;
      setIncludeFolders(b: boolean): unknown;
    };
    ViewId: { SPREADSHEETS: string };
    DocsViewMode: { LIST: string };
    Action: { PICKED: string; CANCEL: string };
  };
}

interface PickerBuilder {
  addView(v: unknown): PickerBuilder;
  setOAuthToken(t: string): PickerBuilder;
  setDeveloperKey(k: string): PickerBuilder;
  setAppId(id: string): PickerBuilder;
  setTitle(t: string): PickerBuilder;
  setCallback(cb: (d: PickerResult) => void): PickerBuilder;
  build(): { setVisible(v: boolean): void };
}

interface PickerResult {
  action: string;
  docs?: { id: string; name: string }[];
}

declare global {
  interface Window {
    google?: GoogleGlobal;
    gapi?: { load(name: string, cb: () => void): void };
  }
}

const scripts = new Map<string, Promise<void>>();

function loadScript(src: string): Promise<void> {
  const existing = scripts.get(src);
  if (existing) return existing;
  const p = new Promise<void>((resolve, reject) => {
    const el = document.createElement("script");
    el.src = src;
    el.async = true;
    el.onload = () => resolve();
    el.onerror = () => {
      scripts.delete(src);
      reject(new Error("Couldn't reach Google. Check the internet connection and try again."));
    };
    document.head.appendChild(el);
  });
  scripts.set(src, p);
  return p;
}

let pickerReady: Promise<void> | null = null;

/** Loads the sign-in and picker scripts, so a click can open them at once. */
export function preloadGoogle(): Promise<void> {
  pickerReady ??= loadScript("https://apis.google.com/js/api.js").then(
    () =>
      new Promise<void>((resolve) => {
        window.gapi!.load("picker", () => resolve());
      }),
  );
  return Promise.all([loadScript("https://accounts.google.com/gsi/client"), pickerReady]).then(
    () => undefined,
  );
}

export class GoogleCancelled extends Error {
  constructor() {
    super("Google sign-in was closed.");
  }
}

/** Opens Google's sign-in popup; resolves with the one-time code. Call from a click. */
export function signInWithGoogle(clientId: string): Promise<string> {
  const google = window.google;
  if (!google?.accounts?.oauth2) {
    return Promise.reject(new Error("Google is still loading. Try again in a moment."));
  }
  return new Promise((resolve, reject) => {
    google.accounts.oauth2
      .initCodeClient({
        client_id: clientId,
        scope: GOOGLE_SCOPES,
        ux_mode: "popup",
        callback: (r) =>
          r.code ? resolve(r.code) : reject(new Error(r.error ?? "Sign-in failed.")),
        error_callback: () => reject(new GoogleCancelled()),
      })
      .requestCode();
  });
}

/** Google's file picker, spreadsheets only. Resolves with the pick, or null if closed. */
export function pickSpreadsheet(opts: {
  accessToken: string;
  apiKey: string;
  appId: string;
}): Promise<{ id: string; name: string } | null> {
  const g = window.google?.picker;
  if (!g) return Promise.reject(new Error("Google is still loading. Try again in a moment."));
  return new Promise((resolve) => {
    const view = new g.DocsView(g.ViewId.SPREADSHEETS);
    view.setMode(g.DocsViewMode.LIST);
    new g.PickerBuilder()
      .addView(view)
      .setOAuthToken(opts.accessToken)
      .setDeveloperKey(opts.apiKey)
      .setAppId(opts.appId)
      .setTitle("Pick this month's sales sheet")
      .setCallback((d) => {
        if (d.action === g.Action.PICKED && d.docs?.[0]) resolve(d.docs[0]);
        else if (d.action === g.Action.CANCEL) resolve(null);
      })
      .build()
      .setVisible(true);
  });
}
