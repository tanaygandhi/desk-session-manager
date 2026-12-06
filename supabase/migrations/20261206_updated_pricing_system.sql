-- Updated Pricing System (2026-12-06), for any venue; WAGMI is the first.
--
-- A rate card with a `pricing` object bills from block-price tables per
-- player count, with a happy-hours table (src/features/pricing/engine.ts,
-- copied to supabase/functions/stop-session/pricing.ts). Cards without one
-- keep billing the classic way, so nothing changes for other venues.
--
-- A venue that switches gets tenants.pricing_system = 'updated'; everything
-- before the switch is marked 'legacy'. Legacy invoices keep their stored
-- number and show it as INV-L-0001 (display_number); new ones continue the
-- same series under the venue's new prefix.

-- 1. Columns -----------------------------------------------------------------

ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS pricing_system text
    CHECK (pricing_system IN ('legacy', 'updated')),
  -- "Holiday today": no happy hours on this date (staff switch it on the board).
  ADD COLUMN IF NOT EXISTS happy_hour_off_date date;

ALTER TABLE public.rate_cards
  ADD COLUMN IF NOT EXISTS pricing jsonb,
  ADD COLUMN IF NOT EXISTS pricing_system text
    CHECK (pricing_system IN ('legacy', 'updated'));

ALTER TABLE public.sessions
  -- Decided once, when the session starts (by the trigger below, never the client).
  ADD COLUMN IF NOT EXISTS happy_hour boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS pricing_system text
    CHECK (pricing_system IN ('legacy', 'updated'));

ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS pricing_system text
    CHECK (pricing_system IN ('legacy', 'updated'));

-- INV-0001 shows as INV-L-0001 once it is marked legacy; the stored number
-- never changes, so old receipts and searches by it still match.
ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS display_number text GENERATED ALWAYS AS (
    CASE
      WHEN pricing_system = 'legacy' AND invoice_number ~ '^[A-Za-z]+-[0-9]+$'
        THEN regexp_replace(invoice_number, '^([A-Za-z]+)-', '\1-L-')
      ELSE invoice_number
    END
  ) STORED;

CREATE INDEX IF NOT EXISTS invoices_tenant_pricing_idx
  ON public.invoices (tenant_id, pricing_system, issued_at DESC);

-- 2. Happy hours right now, for a venue ------------------------------------

CREATE OR REPLACE FUNCTION public.venue_happy_hour_now(p_tenant_id uuid, p_at timestamptz DEFAULT now())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT coalesce(
    t.happy_hour_enabled
    AND t.happy_hour_start IS NOT NULL
    AND t.happy_hour_end IS NOT NULL
    AND extract(dow FROM p_at AT TIME ZONE coalesce(t.timezone, 'Asia/Kolkata'))::int
        = ANY (coalesce(t.happy_hour_days, ARRAY[]::int[]))
    AND (p_at AT TIME ZONE coalesce(t.timezone, 'Asia/Kolkata'))::time >= t.happy_hour_start
    AND (p_at AT TIME ZONE coalesce(t.timezone, 'Asia/Kolkata'))::time < t.happy_hour_end
    AND t.happy_hour_off_date IS DISTINCT FROM
        (p_at AT TIME ZONE coalesce(t.timezone, 'Asia/Kolkata'))::date,
    false)
  FROM tenants t
  WHERE t.id = p_tenant_id;
$$;

REVOKE ALL ON FUNCTION public.venue_happy_hour_now(uuid, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.venue_happy_hour_now(uuid, timestamptz) TO authenticated, service_role;

-- 3. Stamp each new session --------------------------------------------------

CREATE OR REPLACE FUNCTION public.sessions_pricing_stamp()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_pricing jsonb;
  v_venue_system text;
  v_linked uuid;
  v_busy text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    -- Staff can't move a session into (or out of) happy hours afterwards.
    IF current_user = 'authenticated' THEN
      NEW.happy_hour := OLD.happy_hour;
      NEW.pricing_system := OLD.pricing_system;
    END IF;
    RETURN NEW;
  END IF;

  SELECT pricing_system INTO v_venue_system FROM tenants WHERE id = NEW.tenant_id;
  IF NEW.rate_card_id IS NOT NULL THEN
    SELECT pricing INTO v_pricing
      FROM rate_cards WHERE id = NEW.rate_card_id AND tenant_id = NEW.tenant_id;
  END IF;

  IF v_pricing IS NOT NULL AND v_pricing ? 'v' THEN
    NEW.pricing_system := 'updated';
    NEW.happy_hour := jsonb_typeof(v_pricing -> 'happy') = 'object'
      AND public.venue_happy_hour_now(NEW.tenant_id, coalesce(NEW.started_at, now()));

    -- Sim + VR also needs the VR station free.
    v_linked := nullif(v_pricing ->> 'alsoOccupies', '')::uuid;
    IF v_linked IS NOT NULL AND NEW.status IN ('active', 'paused') THEN
      SELECT st.name INTO v_busy
        FROM sessions s JOIN stations st ON st.id = s.station_id
       WHERE s.station_id = v_linked AND s.status IN ('active', 'paused')
       LIMIT 1;
      IF v_busy IS NOT NULL THEN
        RAISE EXCEPTION '% is in use. Free it first, then start this session.', v_busy
          USING ERRCODE = 'P0001';
      END IF;
    END IF;
  ELSE
    NEW.happy_hour := false;
    NEW.pricing_system := CASE WHEN v_venue_system IS NOT NULL THEN 'legacy' END;
  END IF;

  -- This station may be held by another station's Sim + VR.
  IF NEW.status IN ('active', 'paused') THEN
    SELECT st.name INTO v_busy
      FROM sessions s
      JOIN rate_cards rc ON rc.id = s.rate_card_id
      JOIN stations st ON st.id = s.station_id
     WHERE s.tenant_id = NEW.tenant_id
       AND s.status IN ('active', 'paused')
       AND rc.pricing ->> 'alsoOccupies' = NEW.station_id::text
     LIMIT 1;
    IF v_busy IS NOT NULL THEN
      RAISE EXCEPTION 'This station is in use with a session on %.', v_busy
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sessions_pricing_stamp ON public.sessions;
CREATE TRIGGER sessions_pricing_stamp
  BEFORE INSERT OR UPDATE ON public.sessions
  FOR EACH ROW EXECUTE FUNCTION public.sessions_pricing_stamp();

-- 4. Station status follows the linked station too ---------------------------

CREATE OR REPLACE FUNCTION public.sync_station_status()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  v_linked uuid;
BEGIN
  SELECT nullif(rc.pricing ->> 'alsoOccupies', '')::uuid INTO v_linked
    FROM rate_cards rc WHERE rc.id = NEW.rate_card_id;

  -- A station is occupied while it has an active OR paused session.
  IF TG_OP = 'INSERT' AND NEW.status IN ('active', 'paused') THEN
    UPDATE stations SET status = 'occupied' WHERE id = NEW.station_id;
    IF v_linked IS NOT NULL THEN
      UPDATE stations SET status = 'occupied' WHERE id = v_linked;
    END IF;
  ELSIF TG_OP = 'UPDATE'
        AND NEW.status IN ('completed', 'cancelled')
        AND OLD.status IN ('active', 'paused') THEN
    -- Free the station only if no other live session is still on it. (The old
    -- version only fired for OLD.status = 'active', so a session billed or
    -- voided while paused left its station "occupied" forever.)
    UPDATE stations SET status = 'available'
    WHERE id = NEW.station_id
      AND NOT EXISTS (
        SELECT 1 FROM sessions s
        WHERE s.station_id = NEW.station_id
          AND s.id <> NEW.id
          AND s.status IN ('active', 'paused')
      );
    IF v_linked IS NOT NULL THEN
      UPDATE stations SET status = 'available'
      WHERE id = v_linked
        AND NOT EXISTS (
          SELECT 1 FROM sessions s
          WHERE s.station_id = v_linked AND s.status IN ('active', 'paused')
        );
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

-- 5. Invoices carry the pricing system of their session ----------------------

CREATE OR REPLACE FUNCTION public.invoices_pricing_system()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_venue_system text;
BEGIN
  SELECT pricing_system INTO v_venue_system FROM tenants WHERE id = NEW.tenant_id;
  IF v_venue_system IS NOT NULL THEN
    NEW.pricing_system := coalesce(
      (SELECT s.pricing_system FROM sessions s WHERE s.id = NEW.session_id),
      v_venue_system);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS invoices_pricing_system ON public.invoices;
CREATE TRIGGER invoices_pricing_system
  BEFORE INSERT ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.invoices_pricing_system();

-- 6. "Holiday today" switch, for any staff member ----------------------------

CREATE OR REPLACE FUNCTION public.set_happy_hour_off(p_off boolean)
RETURNS date
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_tenant_id uuid := get_my_tenant_id();
  v_date date;
BEGIN
  IF v_tenant_id IS NULL THEN
    RAISE EXCEPTION 'No venue for this sign-in';
  END IF;
  UPDATE tenants
     SET happy_hour_off_date = CASE
           WHEN p_off THEN (now() AT TIME ZONE coalesce(timezone, 'Asia/Kolkata'))::date
         END
   WHERE id = v_tenant_id
  RETURNING happy_hour_off_date INTO v_date;

  INSERT INTO audit_log (tenant_id, actor_type, action, resource_type, resource_id, metadata)
  VALUES (v_tenant_id, 'user', 'happy_hours.' || CASE WHEN p_off THEN 'off_today' ELSE 'on' END,
          'tenant', v_tenant_id, json_build_object('date', v_date, 'by', auth.uid()));
  RETURN v_date;
END;
$$;

REVOKE ALL ON FUNCTION public.set_happy_hour_off(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_happy_hour_off(boolean) TO authenticated;

-- 7. Invoice line says "happy hours" and the player count ---------------------

CREATE OR REPLACE FUNCTION public.generate_invoice_from_session(p_session_id uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_session sessions;
  v_tenant tenants;
  v_inv_num text;
  v_invoice invoices;
  v_time_charge numeric;
  v_fnb_total numeric := 0;
  v_svc_total numeric := 0;
  v_subtotal numeric;
  v_taxable_amount numeric;
  v_tax_amount numeric;
  v_effective_tax_rate numeric;
  v_total numeric;
  v_order record;
  v_svc record;
  v_sort integer := 0;
BEGIN
  SELECT * INTO v_session FROM sessions WHERE id = p_session_id AND tenant_id = get_my_tenant_id();
  IF NOT FOUND THEN RAISE EXCEPTION 'Session not found'; END IF;
  IF v_session.status NOT IN ('completed') THEN RAISE EXCEPTION 'Session must be completed to generate invoice'; END IF;

  IF EXISTS (SELECT 1 FROM invoices WHERE session_id = p_session_id AND status != 'void') THEN
    RAISE EXCEPTION 'Invoice already exists for this session';
  END IF;

  SELECT * INTO v_tenant FROM tenants WHERE id = v_session.tenant_id;
  -- Use the tax rate actually applied at checkout (stored on the session by
  -- stop-session) rather than re-deriving it from tenant.tax_rate as it
  -- stands right now -- these can drift apart between billing and invoice
  -- generation, and was one source of the invoice/session mismatch.
  v_effective_tax_rate := v_session.tax_rate;

  v_inv_num := next_invoice_num(v_session.tenant_id);

  SELECT COALESCE(SUM(line_total), 0) INTO v_fnb_total
  FROM session_orders WHERE session_id = p_session_id;

  SELECT COALESCE(SUM(line_total), 0) INTO v_svc_total
  FROM session_services WHERE session_id = p_session_id AND removed_at IS NULL;

  v_time_charge := GREATEST(0, v_session.subtotal - v_fnb_total - v_svc_total);

  v_subtotal := v_time_charge + v_fnb_total + v_svc_total;
  -- Tax applies to the amount AFTER discount, exactly matching stop-session's
  -- formula (taxableAmount = subtotal - discount; tax = round(taxable*rate/100,2);
  -- total = taxable + tax).
  v_taxable_amount := GREATEST(0, v_subtotal - v_session.discount_amount);
  v_tax_amount := ROUND(v_taxable_amount * v_effective_tax_rate / 100, 2);
  v_total := v_taxable_amount + v_tax_amount;

  INSERT INTO invoices (
    tenant_id, invoice_number, session_id, customer_id,
    customer_name,
    business_name, business_address, business_gstin, business_phone, business_email,
    subtotal, discount_amount, discount_reason,
    tax_label, tax_rate, tax_amount, total,
    payment_method, payment_reference, status, paid_at
  ) VALUES (
    v_session.tenant_id, v_inv_num, p_session_id, v_session.customer_id,
    v_session.customer_name,
    v_tenant.name, v_tenant.address, v_tenant.gstin, v_tenant.contact_phone, v_tenant.contact_email,
    v_subtotal, v_session.discount_amount, v_session.discount_reason,
    v_tenant.tax_label, v_effective_tax_rate, v_tax_amount, v_total,
    v_session.payment_method, v_session.payment_reference,
    CASE WHEN v_session.payment_method IS NOT NULL THEN 'paid'::invoice_status ELSE 'issued'::invoice_status END,
    CASE WHEN v_session.payment_method IS NOT NULL THEN v_session.ended_at ELSE NULL END
  ) RETURNING * INTO v_invoice;

  IF v_time_charge > 0 THEN
    v_sort := v_sort + 1;
    INSERT INTO invoice_line_items (invoice_id, tenant_id, item_type, description, quantity, unit_price, line_total, sort_order)
    VALUES (v_invoice.id, v_session.tenant_id, 'time_charge',
      COALESCE(v_session.rate_label, 'Session')
        || CASE WHEN v_session.pricing_system = 'updated' AND coalesce(v_session.player_count, 1) > 1
                THEN ' · ' || v_session.player_count || ' players' ELSE '' END
        || CASE WHEN v_session.happy_hour THEN ' · happy hours' ELSE '' END
        || ' — ' || COALESCE(v_session.duration_minutes::text, '0') || ' min',
      1, v_time_charge, v_time_charge, v_sort);
  END IF;

  FOR v_svc IN
    SELECT service_name, quantity, unit_price, line_total
    FROM session_services WHERE session_id = p_session_id AND removed_at IS NULL ORDER BY added_at
  LOOP
    v_sort := v_sort + 1;
    INSERT INTO invoice_line_items (invoice_id, tenant_id, item_type, description, quantity, unit_price, line_total, sort_order)
    VALUES (v_invoice.id, v_session.tenant_id, 'service_item', v_svc.service_name, v_svc.quantity, v_svc.unit_price, v_svc.line_total, v_sort);
  END LOOP;

  FOR v_order IN
    SELECT item_name, item_category, quantity, unit_price, line_total
    FROM session_orders WHERE session_id = p_session_id ORDER BY ordered_at
  LOOP
    v_sort := v_sort + 1;
    INSERT INTO invoice_line_items (invoice_id, tenant_id, item_type, description, quantity, unit_price, line_total, sort_order)
    VALUES (v_invoice.id, v_session.tenant_id, 'fnb_item', v_order.item_name, v_order.quantity, v_order.unit_price, v_order.line_total, v_sort);
  END LOOP;

  IF v_session.discount_amount > 0 THEN
    v_sort := v_sort + 1;
    INSERT INTO invoice_line_items (invoice_id, tenant_id, item_type, description, quantity, unit_price, line_total, sort_order)
    VALUES (v_invoice.id, v_session.tenant_id, 'discount',
      'Discount' || COALESCE(' — ' || v_session.discount_reason, ''),
      1, -v_session.discount_amount, -v_session.discount_amount, v_sort);
  END IF;

  IF v_tax_amount > 0 THEN
    v_sort := v_sort + 1;
    INSERT INTO invoice_line_items (invoice_id, tenant_id, item_type, description, quantity, unit_price, line_total, sort_order)
    VALUES (v_invoice.id, v_session.tenant_id, 'tax',
      v_tenant.tax_label || ' (' || v_effective_tax_rate || '%)',
      1, v_tax_amount, v_tax_amount, v_sort);
  END IF;

  RETURN json_build_object(
    'invoice_id', v_invoice.id,
    'invoice_number', v_inv_num,
    'total', v_total,
    'status', v_invoice.status
  );
END;
$function$;
