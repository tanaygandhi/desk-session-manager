// Creates a Razorpay order for a pending online booking's advance payment.
// Public, no login (the booking flow has none) -- but the only thing this can
// do is create a Razorpay order for a booking that already passed captcha,
// rate limits and slot-locking at insert time, and only for the amount that
// booking's station requires. It never touches card details; Razorpay's
// hosted checkout collects those directly.
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.7";

// Called from the booking page (a different origin from supabase.co), so the
// browser sends a CORS preflight first and needs these headers on every reply.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), {
    status: s,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    if (req.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
    const { booking_id, slug, code } = await req.json().catch(() => ({}));
    if (
      typeof booking_id !== "string" ||
      !/^[0-9a-f-]{36}$/i.test(booking_id) ||
      typeof slug !== "string" ||
      typeof code !== "string"
    ) {
      return json({ ok: false, error: "bad_request" }, 400);
    }

    const db = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { data: booking } = await db
      .from("bookings")
      .select("id, tenant_id, deposit_amount, deposit_paid, razorpay_order_id, payment_deadline")
      .eq("id", booking_id)
      .maybeSingle();
    if (!booking) return json({ ok: false, error: "not_found" }, 404);

    // Confirm this booking really belongs to the venue at this slug/code
    // (cheap cross-tenant guard; the booking id itself is an unguessable uuid).
    const { data: tenant } = await db
      .from("tenants")
      .select("id")
      .eq("id", booking.tenant_id)
      .ilike("booking_slug", slug)
      .eq("booking_code", code)
      .eq("booking_enabled", true)
      .maybeSingle();
    if (!tenant) return json({ ok: false, error: "not_found" }, 404);

    if (booking.deposit_paid) return json({ ok: true, already_paid: true });
    if (!booking.deposit_amount || Number(booking.deposit_amount) <= 0)
      return json({ ok: false, error: "no_payment_required" }, 400);
    if (!booking.payment_deadline || new Date(booking.payment_deadline) < new Date())
      return json({ ok: false, error: "expired" }, 400);

    const keyId = Deno.env.get("RAZORPAY_KEY_ID");
    const keySecret = Deno.env.get("RAZORPAY_KEY_SECRET");
    if (!keyId || !keySecret) return json({ ok: false, error: "not_configured" });

    const amountPaise = Math.round(Number(booking.deposit_amount) * 100);

    // Idempotent: a retry (e.g. checkout modal reopened) reuses the same order.
    if (booking.razorpay_order_id) {
      return json({
        ok: true,
        order_id: booking.razorpay_order_id,
        amount: amountPaise,
        currency: "INR",
        key_id: keyId,
      });
    }

    const res = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Basic ${btoa(`${keyId}:${keySecret}`)}`,
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: "INR",
        receipt: booking.id.replace(/-/g, "").slice(0, 8),
        notes: { booking_id: booking.id },
      }),
    });
    if (!res.ok) return json({ ok: false, error: "razorpay_" + res.status });
    const order = await res.json();

    // Claim: only set it if still null, so a race between two calls can't
    // stomp an order id that's already been handed to the browser.
    await db
      .from("bookings")
      .update({ razorpay_order_id: order.id })
      .eq("id", booking.id)
      .is("razorpay_order_id", null);

    return json({
      ok: true,
      order_id: order.id,
      amount: amountPaise,
      currency: "INR",
      key_id: keyId,
    });
  } catch {
    return json({ ok: false, error: "internal" });
  }
});
