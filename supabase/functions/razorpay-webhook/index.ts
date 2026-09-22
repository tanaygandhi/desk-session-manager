// Razorpay webhook: the AUTHORITATIVE confirmation that an advance payment
// landed. Never trust the client's checkout success callback alone -- it can
// be closed, spoofed, or lost -- this is what actually marks a booking paid.
// verify_jwt is off because Razorpay can't send our JWT; instead every
// request's raw body must carry a valid HMAC-SHA256 signature (the secret
// chosen when the webhook was registered in the Razorpay dashboard).
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.7";

const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });

async function hmacHex(body: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

serve(async (req) => {
  try {
    if (req.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);

    const secret = Deno.env.get("RAZORPAY_WEBHOOK_SECRET");
    if (!secret) return json({ ok: false, error: "not_configured" });

    const rawBody = await req.text();
    const given = req.headers.get("x-razorpay-signature") ?? "";
    const expected = await hmacHex(rawBody, secret);
    if (given.length !== expected.length || given !== expected)
      return json({ ok: false, error: "bad_signature" }, 401);

    const payload = JSON.parse(rawBody);
    if (payload.event !== "payment.captured") return json({ ok: true, ignored: true });

    const orderId = payload.payload?.payment?.entity?.order_id;
    const paymentId = payload.payload?.payment?.entity?.id;
    if (typeof orderId !== "string" || typeof paymentId !== "string")
      return json({ ok: false, error: "bad_payload" }, 400);

    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    // Idempotent: only the first delivery for this order flips it; Razorpay
    // retries webhooks, so later deliveries just no-op here.
    await db
      .from("bookings")
      .update({ deposit_paid: true, razorpay_payment_id: paymentId, payment_deadline: null })
      .eq("razorpay_order_id", orderId)
      .eq("deposit_paid", false);

    return json({ ok: true });
  } catch {
    return json({ ok: false, error: "internal" });
  }
});
