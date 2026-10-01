/** Venus, the production app. Used whenever a build doesn't name its own public address. */
export const VENUS_ORIGIN = "https://desk-session-manager.lovable.app";

/**
 * The address customers are sent to (booking links). A host other than Venus
 * (e.g. Project Earth on Vercel, see EARTH.md) sets VITE_PUBLIC_APP_ORIGIN at
 * build time; anything that isn't a plain http(s) origin falls back to Venus
 * rather than handing customers a broken link.
 */
export function resolvePublicOrigin(configured: string | undefined): string {
  const value = configured?.trim();
  if (!value) return VENUS_ORIGIN;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return VENUS_ORIGIN;
    return url.origin;
  } catch {
    return VENUS_ORIGIN;
  }
}
