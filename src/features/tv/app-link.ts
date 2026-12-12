/**
 * The BYOB TV app (Android TV). Every main build of the byob-tv repo is
 * published here by its GitHub workflow. /tv on BYOB forwards to it, so a
 * venue types a short address in the TV's Downloader app.
 */
// ?download makes Storage send it as a named attachment (Content-Disposition),
// so browsers save BYOB-TV.apk instead of stalling on a raw APK response.
export const TV_APP_URL =
  "https://kjiyjftxchvzjqcvyefz.supabase.co/storage/v1/object/public/byob-tv/BYOB-TV.apk?download=BYOB-TV.apk";

/** What venues type on the TV (this BYOB's own address + /tv). */
export function tvAppShortLink(origin: string): string {
  return `${origin.replace(/^https?:\/\//, "")}/tv`;
}
