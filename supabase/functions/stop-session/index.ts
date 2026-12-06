import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.7";
import {
  blockMinutesFor,
  blocksWithGrace,
  istDayOfWeek,
  resolveCardPrice,
  type RateCardRow,
} from "./billing.ts";
import { chargeFor, isUpdatedPricing, type Charge } from "./pricing.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface StopRequest {
  session_id: string;
  payment_method: "cash" | "upi" | "card" | "free" | "other";
  payment_reference?: string;
  discount_amount?: number;
  discount_reason?: string;
  notes?: string;
  /** The branch the caller's tab is in (multi-location); checked by the database. */
  branch_id?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization")!;
    // Must run as the service role, NOT as the caller: sessions_update's WITH
    // CHECK forbids any user-JWT write that sets status = 'completed' (the
    // lock that stops clients forging their own bills). Forwarding the
    // caller's Authorization header here would make PostgREST evaluate every
    // write as that user, so the completing update is rejected by RLS. The
    // caller is still authenticated and tenant-scoped via userClient below.
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const body: StopRequest = await req.json();

    // Looks the session up as the caller, in the branch their tab is in. The
    // database only honours x-byob-branch for members of that branch's
    // business; anyone else stays in their own venue.
    const userHeaders: Record<string, string> = { Authorization: authHeader };
    if (body.branch_id && UUID.test(body.branch_id)) userHeaders["x-byob-branch"] = body.branch_id;
    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: userHeaders } },
    );

    const {
      session_id,
      payment_method,
      payment_reference,
      discount_amount,
      discount_reason,
      notes,
    } = body;

    if (!session_id || !payment_method) {
      return new Response(JSON.stringify({ error: "session_id and payment_method are required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: session, error: fetchErr } = await userClient
      .from("sessions")
      .select("*, station:stations(*, device_type:device_types(name))")
      .eq("id", session_id)
      .in("status", ["active", "paused"])
      .single();

    if (fetchErr || !session) {
      return new Response(JSON.stringify({ error: "Session not found or not active" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: tenant } = await supabase
      .from("tenants")
      .select("tax_rate, tax_enabled, currency, grace_period_minutes")
      .eq("id", session.tenant_id)
      .single();

    let rateCard: RateCardRow | null = null;
    if (session.rate_card_id) {
      const { data: cardRow } = await supabase
        .from("rate_cards")
        .select(
          "price_per_unit, multiplayer_enabled, max_players, extra_player_price, day_player_pricing, grace_period_minutes, unit, pricing",
        )
        .eq("id", session.rate_card_id)
        .single();
      rateCard = cardRow ?? null;
    }
    const playerCount = Math.max(1, session.player_count ?? 1);
    // Day-of-week is locked to when the session actually started, not "now"
    // -- a session that runs past midnight bills at the day it began.
    const day = istDayOfWeek(session.started_at);

    const now = new Date();
    const startedAt = new Date(session.started_at);
    const durationMs = now.getTime() - startedAt.getTime();

    // Paused time never counts as billable time. total_paused_seconds only
    // covers pause intervals that have already been closed by resume_session
    // -- if this session is *currently* paused (billed directly instead of
    // being resumed first, which the UI allows), there's an open interval
    // in session_pauses that hasn't been folded in yet. Find and close it.
    let pausedSeconds = Math.max(0, session.total_paused_seconds ?? 0);
    let openPauseId: string | null = null;
    let openPauseSeconds = 0;
    if (session.status === "paused") {
      const { data: openPause } = await supabase
        .from("session_pauses")
        .select("id, paused_at")
        .eq("session_id", session_id)
        .is("resumed_at", null)
        .order("paused_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (openPause) {
        openPauseId = openPause.id;
        openPauseSeconds = Math.max(
          0,
          (now.getTime() - new Date(openPause.paused_at).getTime()) / 1000,
        );
        pausedSeconds += openPauseSeconds;
      }
    }

    const billableMs = Math.max(0, durationMs - pausedSeconds * 1000);
    const durationMinutes = billableMs / 60000;
    // A per-card override wins over the tenant-wide default.
    const graceMinutes = Math.max(
      0,
      rateCard?.grace_period_minutes ?? tenant?.grace_period_minutes ?? 3,
    );

    let subtotal = 0;
    // Updated Pricing System (2026-12-06): block tables per player count, with
    // happy hours decided when the session started (sessions.happy_hour, set by
    // the database). Same engine as the screen: src/features/pricing/engine.ts.
    let updatedCharge: Charge | null = null;

    if (session.billing_mode === "time" && rateCard && isUpdatedPricing(rateCard.pricing)) {
      updatedCharge = chargeFor({
        pricing: rateCard.pricing,
        minutes: durationMinutes,
        players: playerCount,
        happyHour: session.happy_hour === true,
        graceMinutes,
      });
      subtotal = updatedCharge.amount;
    } else if (session.billing_mode === "time") {
      // The rate card's own live price wins (day/player-aware); a deleted
      // card falls back to the session's snapshotted rate_price, same as
      // before this change.
      const unitPrice = rateCard
        ? resolveCardPrice(rateCard, day, playerCount)
        : (session.rate_price ?? 0);
      // The card's unit decides the block (Incident #8), exactly like the screen.
      const block = blockMinutesFor(session.rate_label ?? "", rateCard?.unit);
      subtotal =
        block == null
          ? unitPrice // flat/fixed/slot price: duration-independent, no grace
          : blocksWithGrace(durationMinutes, block, graceMinutes) * unitPrice;
    }

    // Services count in every mode (2026-10-11): a service station's session
    // can run on a rate card and still add services. Read from
    // session_services (migration 012), skipping removed lines (removed_at).
    const { data: lineItems } = await supabase
      .from("session_services")
      .select("line_total")
      .eq("session_id", session_id)
      .is("removed_at", null);
    const servicesTotal = (lineItems ?? []).reduce((sum, li) => sum + (li.line_total ?? 0), 0);
    subtotal += servicesTotal;

    // Also add F&B orders to the subtotal for all billing modes
    const { data: fnbOrders } = await supabase
      .from("session_orders")
      .select("line_total")
      .eq("session_id", session_id);

    const fnbTotal = (fnbOrders ?? []).reduce((sum, o) => sum + (o.line_total ?? 0), 0);
    subtotal = subtotal + fnbTotal;

    const discountAmt = Math.max(0, Math.min(discount_amount ?? 0, subtotal));
    const taxableAmount = subtotal - discountAmt;
    const taxRate = tenant?.tax_enabled === false ? 0 : (tenant?.tax_rate ?? 0);
    const taxAmount = Math.round(taxableAmount * (taxRate / 100) * 100) / 100;
    const totalCharged = taxableAmount + taxAmount;

    const { data: updated, error: updateErr } = await supabase
      .from("sessions")
      .update({
        status: "completed",
        ended_at: now.toISOString(),
        duration_minutes: Math.round(durationMinutes * 100) / 100,
        total_paused_seconds: Math.round(pausedSeconds),
        subtotal,
        discount_amount: discountAmt,
        discount_reason: discount_reason ?? null,
        tax_rate: taxRate,
        tax_amount: taxAmount,
        total_charged: totalCharged,
        payment_method,
        payment_reference: payment_reference ?? null,
        notes: notes ?? null,
      })
      .eq("id", session_id)
      .select()
      .single();

    if (updateErr) {
      return new Response(
        JSON.stringify({ error: "Failed to update session: " + updateErr.message }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Close the still-open pause interval now that the session is done --
    // otherwise it's left dangling forever on a session that can never be
    // resumed again.
    if (openPauseId) {
      await supabase
        .from("session_pauses")
        .update({ resumed_at: now.toISOString(), duration_seconds: Math.round(openPauseSeconds) })
        .eq("id", openPauseId);
    }

    await supabase.from("audit_log").insert({
      tenant_id: session.tenant_id,
      actor_type: "user",
      action: "session.bill",
      resource_type: "session",
      resource_id: session_id,
      metadata: {
        station: session.station?.name,
        duration_minutes: Math.round(durationMinutes),
        paused_seconds: Math.round(pausedSeconds),
        billed_while_paused: session.status === "paused",
        player_count: playerCount,
        day_of_week: day,
        subtotal,
        services_total: servicesTotal,
        fnb_total: fnbTotal,
        discount: discountAmt,
        tax: taxAmount,
        total: totalCharged,
        payment_method,
        ...(updatedCharge
          ? {
              pricing_system: "updated",
              happy_hour: updatedCharge.happyHour,
              blocks: updatedCharge.blocks,
              time_charge: updatedCharge.amount,
            }
          : {}),
      },
    });

    return new Response(JSON.stringify({ session: updated }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
