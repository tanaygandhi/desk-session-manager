/**
 * Client half of the booking form's proof-of-work challenge (see
 * supabase/migrations/20260921_booking_captcha.sql). The server gives
 * {salt, challenge, signature, maxnumber}; we find the number n with
 * sha256(salt + n) == challenge. It runs in the background while the visitor
 * fills the form, and yields to the browser regularly so the page never stalls.
 */
export interface Challenge {
  salt: string;
  challenge: string;
  signature: string;
  maxnumber: number;
}
export interface CaptchaPayload {
  salt: string;
  challenge: string;
  signature: string;
  number: number;
}

const hexToBytes = (hex: string): Uint8Array =>
  Uint8Array.from(hex.match(/.{2}/g) ?? [], (h) => parseInt(h, 16));

const YIELD_EVERY = 1500;

export async function solveChallenge(
  c: Challenge,
  opts: { signal?: AbortSignal } = {},
): Promise<CaptchaPayload | null> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return null;
  const target = hexToBytes(c.challenge);
  const enc = new TextEncoder();
  for (let n = 0; n <= c.maxnumber; n++) {
    if (opts.signal?.aborted) return null;
    const digest = new Uint8Array(await subtle.digest("SHA-256", enc.encode(c.salt + n)));
    let same = digest.length === target.length;
    for (let i = 0; same && i < digest.length; i++) if (digest[i] !== target[i]) same = false;
    if (same) return { salt: c.salt, challenge: c.challenge, signature: c.signature, number: n };
    if (n % YIELD_EVERY === 0) await new Promise((r) => setTimeout(r, 0));
  }
  return null;
}
