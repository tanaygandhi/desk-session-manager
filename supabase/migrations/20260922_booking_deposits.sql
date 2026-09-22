-- Online booking advance payments (Razorpay).
--
-- Additive and OPT-IN: a station only asks for an advance once someone sets
-- stations.advance_amount on it. Every existing station has it NULL, so this
-- migration changes nothing about how any live venue's booking flow behaves
-- today -- including WAGMI. `deposit_amount` / `deposit_paid` already existed
-- on bookings, unused by any client code; this is what they were for.

ALTER TABLE public.stations
  ADD COLUMN IF NOT EXISTS advance_amount numeric CHECK (advance_amount IS NULL OR advance_amount > 0);

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS razorpay_order_id   text,
  ADD COLUMN IF NOT EXISTS razorpay_payment_id text,
  ADD COLUMN IF NOT EXISTS payment_deadline    timestamptz,
  ADD COLUMN IF NOT EXISTS tnc_accepted_at     timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS bookings_razorpay_order_id_idx
  ON public.bookings (razorpay_order_id) WHERE razorpay_order_id IS NOT NULL;

-- Let a pending, unpaid, deposit-required booking hold its slot only until its
-- deadline. Past that it's cancelled, same as any other cancellation, so
-- _pb_station_free (which already excludes 'cancelled') frees the slot with
-- no change to that function. Runs every 2 minutes.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'expire-unpaid-deposit-bookings') THEN
    PERFORM cron.schedule(
      'expire-unpaid-deposit-bookings',
      '*/2 * * * *',
      $cron$
        UPDATE public.bookings
           SET status = 'cancelled', cancel_reason = 'payment_expired'
         WHERE status = 'pending'
           AND deposit_amount > 0
           AND deposit_paid = false
           AND payment_deadline IS NOT NULL
           AND payment_deadline < now();
      $cron$
    );
  END IF;
END $$;

-- Surface each station's advance amount so the client can show it before the
-- visitor picks that station.
CREATE OR REPLACE FUNCTION public.public_booking_availability(p_slug text, p_code text, p_date date, p_start time without time zone, p_duration integer)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_id uuid := _pb_tenant_id(p_slug, p_code); v_t tenants; v_err text;
BEGIN
  IF v_id IS NULL THEN RETURN json_build_object('ok', false, 'error', 'not_found'); END IF;
  SELECT * INTO v_t FROM tenants WHERE id = v_id;
  v_err := _pb_check_slot(v_t, p_date, p_start, p_duration);
  IF v_err IS NOT NULL THEN RETURN json_build_object('ok', false, 'error', v_err); END IF;
  RETURN json_build_object('ok', true, 'stations', coalesce((
    SELECT json_agg(json_build_object(
             'id', s.id, 'name', s.name, 'type', d.name,
             'available', _pb_station_free(v_id, s.id, p_date, p_start, p_duration),
             'advance_amount', s.advance_amount)
           ORDER BY d.sort_order, s.sort_order, s.name)
      FROM stations s JOIN device_types d ON d.id = s.device_type_id
     WHERE s.tenant_id = v_id), '[]'::json));
END;
$function$;

-- Same atomic, race-safe insert as before (advisory lock, slot re-check,
-- name/phone sanitisation, rate limits, audit log) -- now also stamps a
-- deposit onto the booking when the station requires one, and requires the
-- visitor to have accepted non-refundable terms before that deposit is set.
CREATE OR REPLACE FUNCTION public.public_create_booking(p_slug text, p_code text, p_station_id uuid, p_date date, p_start time without time zone, p_duration integer, p_name text, p_phone text, p_party_size integer DEFAULT 1, p_notes text DEFAULT NULL::text, p_hp text DEFAULT NULL::text, p_tnc_accepted boolean DEFAULT false)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_id uuid := _pb_tenant_id(p_slug, p_code);
  v_t tenants; v_err text; v_ip text := _pb_ip();
  v_name text; v_phone text; v_notes text; v_station stations; v_type text; v_b bookings; v_end time;
  v_deposit numeric; v_deadline timestamptz; v_tnc timestamptz;
BEGIN
  IF v_id IS NULL THEN RETURN json_build_object('ok', false, 'error', 'not_found'); END IF;
  SELECT * INTO v_t FROM tenants WHERE id = v_id;

  IF p_hp IS NOT NULL AND btrim(p_hp) <> '' THEN
    RETURN json_build_object('ok', true, 'ref', upper(substr(md5(random()::text), 1, 8)), 'status', 'pending');
  END IF;

  v_name  := btrim(regexp_replace(regexp_replace(coalesce(p_name, ''), '[[:cntrl:]<>]', '', 'g'), '\s+', ' ', 'g'));
  v_phone := regexp_replace(coalesce(p_phone, ''), '[\s\-\(\)\.]', '', 'g');
  v_notes := nullif(btrim(left(regexp_replace(coalesce(p_notes, ''), '[[:cntrl:]<>]', ' ', 'g'), 200)), '');
  IF length(v_name) < 2 OR length(v_name) > 60 OR v_name !~ '[[:alpha:]]' THEN RETURN json_build_object('ok', false, 'error', 'bad_name'); END IF;
  IF v_phone !~ '^\+?[0-9]{10,13}$' THEN RETURN json_build_object('ok', false, 'error', 'bad_phone'); END IF;
  IF p_party_size IS NULL OR p_party_size < 1 OR p_party_size > 10 THEN RETURN json_build_object('ok', false, 'error', 'bad_party'); END IF;

  v_err := _pb_check_slot(v_t, p_date, p_start, p_duration);
  IF v_err IS NOT NULL THEN RETURN json_build_object('ok', false, 'error', v_err); END IF;

  SELECT * INTO v_station FROM stations WHERE id = p_station_id AND tenant_id = v_id;
  IF NOT FOUND THEN RETURN json_build_object('ok', false, 'error', 'bad_station'); END IF;
  SELECT name INTO v_type FROM device_types WHERE id = v_station.device_type_id;

  IF v_station.advance_amount IS NOT NULL AND v_station.advance_amount > 0 THEN
    IF NOT p_tnc_accepted THEN RETURN json_build_object('ok', false, 'error', 'tnc_required'); END IF;
    v_deposit := v_station.advance_amount;
    v_deadline := now() + interval '10 minutes';
    v_tnc := now();
  END IF;

  IF (SELECT count(*) FROM public_booking_log WHERE ip = v_ip AND kind = 'booking' AND created_at > now() - interval '1 hour') >= 5 THEN
    RETURN json_build_object('ok', false, 'error', 'too_many_requests');
  END IF;
  IF (SELECT count(*) FROM bookings WHERE tenant_id = v_id AND source = 'online' AND customer_phone = v_phone
        AND status IN ('pending', 'confirmed') AND booking_date >= (now() AT TIME ZONE coalesce(v_t.timezone, 'Asia/Kolkata'))::date) >= 3 THEN
    RETURN json_build_object('ok', false, 'error', 'too_many_open');
  END IF;
  IF (SELECT count(*) FROM bookings WHERE tenant_id = v_id AND source = 'online' AND status = 'pending') >= 50 THEN
    RETURN json_build_object('ok', false, 'error', 'busy');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_station_id::text, 0));
  IF NOT _pb_station_free(v_id, p_station_id, p_date, p_start, p_duration) THEN
    RETURN json_build_object('ok', false, 'error', 'slot_taken');
  END IF;

  v_end := p_start + make_interval(mins => p_duration);
  INSERT INTO bookings (tenant_id, station_id, customer_name, customer_phone, party_size, device_type_preference,
                        booking_date, start_time, end_time, duration_minutes, status, notes, source,
                        deposit_amount, payment_deadline, tnc_accepted_at)
  VALUES (v_id, p_station_id, v_name, v_phone, p_party_size, v_type,
          p_date, p_start, v_end, p_duration, 'pending', v_notes, 'online',
          coalesce(v_deposit, 0), v_deadline, v_tnc)
  RETURNING * INTO v_b;

  INSERT INTO public_booking_log (ip, kind) VALUES (v_ip, 'booking');
  INSERT INTO audit_log (tenant_id, actor_type, action, resource_type, resource_id, metadata)
  VALUES (v_id, 'public', 'booking.online_created', 'booking', v_b.id, json_build_object('ip', v_ip, 'station', v_station.name)::jsonb);

  RETURN json_build_object(
    'ok', true,
    'ref', upper(left(replace(v_b.id::text, '-', ''), 8)),
    'status', 'pending',
    'business', v_t.name,
    'station', v_station.name,
    'date', p_date,
    'start', to_char(p_start, 'HH24:MI'),
    'duration', p_duration,
    'booking_id', v_b.id,
    'payment_required', v_deposit IS NOT NULL,
    'deposit_amount', coalesce(v_deposit, 0)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.public_create_booking_v2(p_slug text, p_code text, p_station_id uuid, p_date date, p_start time without time zone, p_duration integer, p_name text, p_phone text, p_party_size integer DEFAULT 1, p_notes text DEFAULT NULL::text, p_hp text DEFAULT NULL::text, p_captcha jsonb DEFAULT NULL::jsonb, p_tnc_accepted boolean DEFAULT false)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
BEGIN
  IF NOT _pb_check_challenge(p_captcha) THEN
    RETURN json_build_object('ok', false, 'error', 'captcha');
  END IF;
  RETURN public_create_booking(p_slug, p_code, p_station_id, p_date, p_start, p_duration,
                               p_name, p_phone, p_party_size, p_notes, p_hp, p_tnc_accepted);
END;
$function$;

-- Minimal, PII-free poll target for the client while it waits for the
-- Razorpay webhook to land: does THIS booking id (an unguessable uuid the
-- visitor was just handed) show as paid yet?
CREATE OR REPLACE FUNCTION public.public_booking_payment_status(p_booking_id uuid)
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT json_build_object('ok', true, 'paid', coalesce(deposit_paid, false))
    FROM bookings WHERE id = p_booking_id;
$function$;

REVOKE ALL ON FUNCTION public.public_booking_payment_status(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_booking_payment_status(uuid) TO anon, authenticated;
