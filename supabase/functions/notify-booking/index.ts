// Sends a OneSignal push to a venue's devices when an online booking arrives.
// Called by the bookings INSERT trigger (see 20260922_booking_push.sql).
// verify_jwt is off because the DB trigger has no user JWT; instead the caller
// must present the shared x-notify-token (app_secrets.notify_token, readable
// only by service role / the trigger). It also sends at most once per booking
// (push_sent_at claim) and only ever notifies that booking's venue.
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.7";

const APP_ID = "e94073d0-1841-42d3-972a-a06791f1a8d9";
// Page the push opens. Venus unless the PUBLIC_APP_URL function secret names another host (EARTH.md).
const APP_URL = Deno.env.get("PUBLIC_APP_URL") || "https://desk-session-manager.lovable.app";
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });

serve(async (req) => {
  try {
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: tok } = await db.from("app_secrets").select("value").eq("name", "notify_token").maybeSingle();
    const given = req.headers.get("x-notify-token") ?? "";
    if (!tok?.value || given.length !== tok.value.length || given !== tok.value)
      return json({ ok: false, error: "unauthorized" }, 401);

    const key = Deno.env.get("ONESIGNAL_REST_API_KEY");
    if (!key) return json({ ok: false, error: "not_configured" });

    const { booking_id } = await req.json().catch(() => ({}));
    if (typeof booking_id !== "string" || !/^[0-9a-f-]{36}$/i.test(booking_id))
      return json({ ok: false, error: "bad_request" }, 400);

    // Claim: only the caller that flips push_sent_at from null may send.
    const { data: claimed } = await db
      .from("bookings")
      .update({ push_sent_at: new Date().toISOString() })
      .eq("id", booking_id)
      .eq("source", "online")
      .is("push_sent_at", null)
      .select("tenant_id, customer_name, booking_date, start_time, duration_minutes, station_id")
      .maybeSingle();
    if (!claimed) return json({ ok: true, skipped: true });

    let station = "any station";
    if (claimed.station_id) {
      const { data: s } = await db.from("stations").select("name").eq("id", claimed.station_id).maybeSingle();
      if (s?.name) station = s.name;
    }
    const day = new Date(`${claimed.booking_date}T00:00:00Z`).toLocaleDateString("en-IN", {
      weekday: "short", day: "numeric", month: "short", timeZone: "UTC",
    });
    const [h, m] = String(claimed.start_time).split(":").map(Number);
    const time = `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;

    const res = await fetch("https://api.onesignal.com/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Key ${key}` },
      body: JSON.stringify({
        app_id: APP_ID,
        target_channel: "push",
        filters: [{ field: "tag", key: "tenant_id", relation: "=", value: claimed.tenant_id }],
        headings: { en: "New booking request" },
        contents: { en: `${String(claimed.customer_name).slice(0, 40)} · ${station} · ${day} ${time}` },
        url: APP_URL,
        collapse_id: `booking-${booking_id}`,
      }),
    });
    if (!res.ok) {
      // Release the claim so a retry is possible; never throw into the caller.
      await db.from("bookings").update({ push_sent_at: null }).eq("id", booking_id);
      return json({ ok: false, error: "onesignal_" + res.status });
    }
    // OneSignal answers 200 with an empty id when no device matched (nobody at
    // the venue has alerts on): say so instead of reporting a send
    // (2026-10-03). The claim stays -- there is no one to retry for.
    const sent = await res.json().catch(() => ({}));
    if (!sent?.id) return json({ ok: false, error: "no_subscribers", detail: sent?.errors ?? null });
    return json({ ok: true, notification_id: sent.id });
  } catch {
    return json({ ok: false, error: "internal" });
  }
});
