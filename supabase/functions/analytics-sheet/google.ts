/**
 * Google, for the analytics sheet: sign-in (OAuth code -> refresh token),
 * and the few Sheets / Drive calls the fill needs. Plain fetch, no SDK.
 *
 * Access is the narrow "drive.file" scope: BYOB can open only the files the
 * venue picks in Google's file picker, nothing else in their Drive.
 */

export interface GoogleConfig {
  clientId: string;
  clientSecret: string;
  /** Browser key for the file picker (restricted to BYOB's sites in Google Cloud). */
  apiKey: string;
  /** Google Cloud project number: the picker grants the picked file to this app. */
  appId: string;
}

/** The project's Google set-up, or null until all four secrets are set (see README). */
export function googleConfig(): GoogleConfig | null {
  const clientId = Deno.env.get("GOOGLE_OAUTH_CLIENT_ID") ?? "";
  const clientSecret = Deno.env.get("GOOGLE_OAUTH_CLIENT_SECRET") ?? "";
  const apiKey = Deno.env.get("GOOGLE_PICKER_API_KEY") ?? "";
  const appId = Deno.env.get("GOOGLE_CLOUD_PROJECT_NUMBER") ?? "";
  return clientId && clientSecret && apiKey && appId
    ? { clientId, clientSecret, apiKey, appId }
    : null;
}

/** A Google call that failed, with a message a venue owner can act on. */
export class GoogleError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** The sign-in no longer works (revoked or expired): connect again. */
    readonly signInLost = false,
  ) {
    super(message);
  }
}

const TOKEN_URL = "https://oauth2.googleapis.com/token";

async function tokenRequest(params: Record<string, string>) {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const lost = data?.error === "invalid_grant";
    throw new GoogleError(
      lost
        ? "Google sign-in has expired or was removed. Connect the sheet again."
        : `Google sign-in failed (${data?.error ?? res.status}).`,
      lost ? 401 : 502,
      lost,
    );
  }
  return data as {
    access_token: string;
    refresh_token?: string;
    id_token?: string;
  };
}

/** The one-time code from the sign-in popup -> tokens. */
export function exchangeCode(cfg: GoogleConfig, code: string) {
  return tokenRequest({
    code,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    // The popup sign-in (Google Identity Services) always uses this.
    redirect_uri: "postmessage",
    grant_type: "authorization_code",
  });
}

/** A fresh access token (valid ~1 hour) from the stored refresh token. */
export async function accessToken(cfg: GoogleConfig, refreshToken: string): Promise<string> {
  const t = await tokenRequest({
    refresh_token: refreshToken,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    grant_type: "refresh_token",
  });
  return t.access_token;
}

/** Best effort: tell Google BYOB no longer needs access. */
export async function revoke(token: string): Promise<void> {
  await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, {
    method: "POST",
  }).catch(() => undefined);
}

/** The signed-in Google address, from the ID token Google just sent us. */
export function emailFromIdToken(idToken: string | undefined): string | null {
  try {
    const part = idToken?.split(".")[1];
    if (!part) return null;
    const json = atob(part.replace(/-/g, "+").replace(/_/g, "/"));
    return (JSON.parse(json) as { email?: string }).email ?? null;
  } catch {
    return null;
  }
}

async function googleFetch<T>(token: string, url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  if (res.ok) return (await res.json()) as T;
  const detail = await res.json().catch(() => ({}));
  const why = detail?.error?.message ?? res.statusText;
  if (res.status === 404 || res.status === 403) {
    throw new GoogleError(
      "BYOB can't open this sheet. Pick it again with Change sheet, using a Google account that can edit it.",
      res.status,
    );
  }
  throw new GoogleError(`Google Sheets error: ${why}`, 502);
}

const SHEETS = "https://sheets.googleapis.com/v4/spreadsheets";

/** The spreadsheet's title and tab names. */
export async function spreadsheetTabs(
  token: string,
  id: string,
): Promise<{ title: string; tabs: string[] }> {
  const data = await googleFetch<{
    properties?: { title?: string };
    sheets?: { properties?: { title?: string } }[];
  }>(token, `${SHEETS}/${id}?fields=properties.title,sheets.properties.title`);
  return {
    title: data.properties?.title ?? "",
    tabs: (data.sheets ?? []).map((s) => s.properties?.title ?? "").filter(Boolean),
  };
}

/** Whether the signed-in account can edit the file (the fill writes to it). */
export async function canEdit(token: string, id: string): Promise<boolean> {
  const data = await googleFetch<{ capabilities?: { canEdit?: boolean }; trashed?: boolean }>(
    token,
    `https://www.googleapis.com/drive/v3/files/${id}?fields=capabilities/canEdit,trashed`,
  );
  return data.capabilities?.canEdit === true && data.trashed !== true;
}

/** Cell values of several ranges, formulas as written. */
export async function readRanges(
  token: string,
  id: string,
  ranges: string[],
): Promise<unknown[][][]> {
  if (ranges.length === 0) return [];
  const qs = ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join("&");
  const data = await googleFetch<{ valueRanges?: { values?: unknown[][] }[] }>(
    token,
    `${SHEETS}/${id}/values:batchGet?${qs}&valueRenderOption=FORMULA&majorDimension=ROWS`,
  );
  return (data.valueRanges ?? []).map((v) => v.values ?? []);
}

/** Writes values as they are (RAW: text is never run as a formula). */
export async function writeRanges(
  token: string,
  id: string,
  data: { range: string; values: (string | number)[][] }[],
): Promise<void> {
  if (data.length === 0) return;
  await googleFetch(token, `${SHEETS}/${id}/values:batchUpdate`, {
    method: "POST",
    body: JSON.stringify({ valueInputOption: "RAW", data }),
  });
}
