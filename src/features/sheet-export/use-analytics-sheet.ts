import { useCallback, useEffect, useState } from "react";
import { fetchSheetConnection, sheetApi, type GoogleSetup, type SheetConnection } from "./api";
import { GoogleCancelled, pickSpreadsheet, preloadGoogle, signInWithGoogle } from "./google-client";
import { sheetState, type SheetState } from "./sheet-state";

export type SheetBusy = "connecting" | "testing" | "filling" | "disconnecting" | null;

export interface AnalyticsSheet {
  loading: boolean;
  state: SheetState;
  connection: SheetConnection | null;
  busy: SheetBusy;
  /** The last thing that went wrong, in words for the owner. */
  error: string | null;
  /** Sign in (if needed), pick a sheet, connect and test it. Call from a click. */
  connect: () => Promise<boolean>;
  test: () => Promise<void>;
  fill: () => Promise<void>;
  disconnect: () => Promise<void>;
  refresh: () => Promise<void>;
}

const message = (e: unknown) => (e as Error)?.message ?? "Something went wrong.";

/** The venue's analytics sheet: its state and the four things you can do with it. */
export function useAnalyticsSheet(): AnalyticsSheet {
  const [setup, setSetup] = useState<GoogleSetup | null>(null);
  const [connection, setConnection] = useState<SheetConnection | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<SheetBusy>(null);
  const [error, setError] = useState<string | null>(null);
  // After a lost Google sign-in, the next Connect opens the sign-in popup.
  const [needsSignIn, setNeedsSignIn] = useState(false);

  const refresh = useCallback(async () => {
    setConnection(await fetchSheetConnection());
  }, []);

  useEffect(() => {
    let alive = true;
    Promise.all([
      sheetApi.setup().catch((): GoogleSetup => ({ configured: false })),
      fetchSheetConnection().catch(() => null),
    ])
      .then(([s, c]) => {
        if (!alive) return;
        setSetup(s);
        setConnection(c);
        if (s.configured) preloadGoogle().catch(() => undefined);
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  const run = useCallback(
    async (kind: Exclude<SheetBusy, null>, work: () => Promise<unknown>) => {
      setBusy(kind);
      setError(null);
      try {
        await work();
        return true;
      } catch (e) {
        if (!(e instanceof GoogleCancelled)) setError(message(e));
        return false;
      } finally {
        await refresh().catch(() => undefined);
        setBusy(null);
      }
    },
    [refresh],
  );

  const connect = useCallback(() => {
    const { clientId, apiKey, appId } = setup ?? {};
    if (!setup?.configured || !clientId || !apiKey || !appId) {
      setError("Google Sheets isn't set up for BYOB yet. Use Download CSV for now.");
      return Promise.resolve(false);
    }
    // Opened synchronously, inside the click: popups opened later are blocked.
    const signIn =
      connection && !needsSignIn
        ? null
        : signInWithGoogle(clientId).then((code) => sheetApi.exchange(code));
    return run("connecting", async () => {
      let token: string;
      if (signIn) {
        token = (await signIn).accessToken;
        setNeedsSignIn(false);
      } else {
        try {
          token = (await sheetApi.pickerToken()).accessToken;
        } catch (e) {
          setNeedsSignIn(true);
          throw new Error(`${message(e)} Press Change sheet again to sign in with Google.`);
        }
      }
      const pick = await pickSpreadsheet({ accessToken: token, apiKey, appId });
      if (!pick) throw new GoogleCancelled();
      await sheetApi.select(pick.id, pick.name);
    });
  }, [setup, connection, needsSignIn, run]);

  const test = useCallback(async () => {
    await run("testing", () => sheetApi.test());
  }, [run]);

  const fill = useCallback(async () => {
    await run("filling", () => sheetApi.fill());
  }, [run]);

  const disconnect = useCallback(async () => {
    await run("disconnecting", () => sheetApi.disconnect());
  }, [run]);

  return {
    loading,
    state: sheetState(setup?.configured === true, connection),
    connection,
    busy,
    error,
    connect,
    test,
    fill,
    disconnect,
    refresh,
  };
}
