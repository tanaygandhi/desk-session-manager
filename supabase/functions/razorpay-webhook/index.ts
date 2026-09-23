// Razorpay webhook: the AUTHORITATIVE confirmation that an advance payment
// landed. Never trust the client's checkout success callback alone -- it can
// be closed, spoofed, or lost -- this is what actually marks a booking paid.
// verify_jwt is off because Razorpay can't send our JWT; instead every
// request's raw body must carry a valid HMAC-SHA256 signature (the secret
// chosen when the webhook was registered in the Razorpay dashboard).
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.7";

import { verifyRazorpaySignature } from "./signature.ts";

const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });

serve(async (req) => {
  try {
    if (req.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);

    const secret = Deno.env.get("RAZORPAY_WEBHOOK_SECRET");
    if (!secret) return json({ ok: false, error: "not_configured" });

    const rawBody = await req.text();
    if (!(await verifyRazorpaySignature(rawBody, req.headers.get("x-razorpay-signature"), secret)))
      return json({ ok: false, error: "bad_signature" }, 401);

    const payload = JSON.parse(rawBody);
    if (payload.event !== "payment.captured") return json({ ok: true, ignored: true });

    const orderId = payload.payload?.payment?.entity?.order_id;
    const paymentId = payload.payload?.payment?.entity?.id;
    if (typeof orderId !== "string" || typeof paymentId !== "string")
      return json({ ok: false, error: "bad_payload" }, 400);

    const db = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    // _pb_confirm_deposit decides under a row lock: pending -> paid; paid
    // after the 10-minute expiry -> reinstated if the slot is still free,
    // otherwise flagged for a refund (audit_log booking.deposit_needs_refund).
    // Idempotent, since Razorpay retries deliveries.
    const { data: outcome, error } = await db.rpc("_pb_confirm_deposit", {
      p_order_id: orderId,
      p_payment_id: paymentId,
    });
    if (error) {
      // Non-2xx so Razorpay retries; a captured payment must not be dropped.
      console.error("confirm_deposit failed", orderId, error.message);
      return json({ ok: false, error: "db_error" }, 500);
    }
    if (outcome === "needs_refund" || outcome === "not_found")
      console.warn("payment needs attention", { orderId, paymentId, outcome });

    return json({ ok: true, outcome });
  } catch (e) {
    console.error("razorpay-webhook", e instanceof Error ? e.message : e);
    return json({ ok: false, error: "internal" }, 500);
  }
});
