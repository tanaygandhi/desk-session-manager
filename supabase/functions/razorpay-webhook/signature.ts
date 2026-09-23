/**
 * Razorpay webhook signature check -- pure Web Crypto, no Deno-specific
 * imports, so the edge function (index.ts) and Vitest/Node can both import
 * it. Keep it that way: I/O belongs in index.ts.
 *
 * Razorpay signs the raw request body with HMAC-SHA256 using the secret set
 * when the webhook was registered, and sends the hex digest in
 * `x-razorpay-signature`.
 */

export async function hmacSha256Hex(body: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, enc.encode(body));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Compares in time that depends only on length, not on where the first mismatch is. */
export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function verifyRazorpaySignature(
  rawBody: string,
  signature: string | null,
  secret: string,
): Promise<boolean> {
  if (!signature || !secret) return false;
  const expected = await hmacSha256Hex(rawBody, secret);
  return timingSafeEqual(signature.toLowerCase(), expected);
}
