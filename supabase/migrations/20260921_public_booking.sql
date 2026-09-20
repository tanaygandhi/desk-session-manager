-- Public (no-login) online booking. Additive only.
--
-- Threat model: the anon key is public, so everything callable by `anon` is
-- callable by the whole internet. Therefore:
--   * anon can execute ONLY the three public_* functions; no table access
--     (RLS on, no anon policies) and no other function.
--   * a tenant is addressed by BOTH a slug and a 4-char code (a capability);
--     any miss returns the same generic "not_found", and misses are rate-limited
--     per IP so the code space cannot be scanned.
--   * public functions return only station names/types and free/busy -- never
--     customer names, sessions, prices or ids of anything but stations.
--   * every input is length/format-validated server-side (the page is UX only).
--   * booking is serialised per station (advisory lock) so two people cannot
--     take the same slot; a honeypot, per-IP, per-phone and per-tenant caps
--     limit spam/slot-hoarding.
--   * online bookings are created 'pending' (they DO block the slot); staff
--     confirm or decline them from the bell in the header.

-- ---------------------------------------------------------------- columns
ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS booking_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS booking_slug text,
  ADD COLUMN IF NOT EXISTS booking_code text;

ALTER TABLE public.tenants DROP CONSTRAINT IF EXISTS tenants_booking_slug_fmt;
ALTER TABLE public.tenants ADD CONSTRAINT tenants_booking_slug_fmt
  CHECK (booking_slug IS NULL OR booking_slug ~ '^[a-z0-9]{3,40}$');
ALTER TABLE public.tenants DROP CONSTRAINT IF EXISTS tenants_booking_code_fmt;
ALTER TABLE public.tenants ADD CONSTRAINT tenants_booking_code_fmt
  CHECK (booking_code IS NULL OR booking_code ~ '^[0-9A-Z]{4}$');
CREATE UNIQUE INDEX IF NOT EXISTS tenants_booking_slug_uq ON public.tenants (booking_slug) WHERE booking_slug IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS tenants_booking_code_uq ON public.tenants (booking_code) WHERE booking_code IS NOT NULL;

ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS seen_at timestamptz;

-- ------------------------------------------------------------ rate-limit log
CREATE TABLE IF NOT EXISTS public.public_booking_log (
  id         bigserial PRIMARY KEY,
  ip         text NOT NULL,
  kind       text NOT NULL,            -- 'miss' | 'booking'
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS public_booking_log_idx ON public.public_booking_log (ip, kind, created_at DESC);
ALTER TABLE public.public_booking_log ENABLE ROW LEVEL SECURITY;  -- no policies: nobody but the definer functions

-- ---------------------------------------------------------------- helpers
-- Caller IP. cf-connecting-ip is set by the edge and cannot be spoofed by the
-- client; X-Forwarded-For can be prefixed by the client, so use its LAST hop.
CREATE OR REPLACE FUNCTION public._pb_ip() RETURNS text
 LANGUAGE plpgsql STABLE SET search_path TO 'public'
AS $function$
DECLARE h json; v text;
BEGIN
  BEGIN h := current_setting('request.headers', true)::json; EXCEPTION WHEN OTHERS THEN h := NULL; END;
  v := nullif(btrim(h ->> 'cf-connecting-ip'), '');
  IF v IS NULL THEN
    v := nullif(btrim((regexp_split_to_array(coalesce(h ->> 'x-forwarded-for', ''), '\s*,\s*'))[
           array_length(regexp_split_to_array(coalesce(h ->> 'x-forwarded-for', ''), '\s*,\s*'), 1)]), '');
  END IF;
  RETURN left(coalesce(v, 'unknown'), 64);
END;
$function$;

-- slug+code -> tenant id, or NULL. Misses are logged (they commit because the
-- callers return normally) and an IP with too many misses is refused.
CREATE OR REPLACE FUNCTION public._pb_tenant_id(p_slug text, p_code text) RETURNS uuid
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_ip text := _pb_ip(); v_id uuid; v_slug text := lower(btrim(coalesce(p_slug, ''))); v_code text := upper(btrim(coalesce(p_code, '')));
BEGIN
  IF (SELECT count(*) FROM public_booking_log WHERE ip = v_ip AND kind = 'miss' AND created_at > now() - interval '10 minutes') >= 30 THEN
    RAISE EXCEPTION 'rate_limited';
  END IF;
  IF v_slug ~ '^[a-z0-9]{3,40}$' AND v_code ~ '^[0-9A-Z]{4}$' THEN
    SELECT id INTO v_id FROM tenants WHERE booking_enabled AND booking_slug = v_slug AND booking_code = v_code;
  END IF;
  IF v_id IS NULL THEN
    INSERT INTO public_booking_log (ip, kind) VALUES (v_ip, 'miss');
    DELETE FROM public_booking_log WHERE created_at < now() - interval '2 days';
  END IF;
  RETURN v_id;
END;
$function$;

-- NULL when the slot is acceptable, otherwise an error code.
CREATE OR REPLACE FUNCTION public._pb_check_slot(p_t tenants, p_date date, p_start time, p_duration int) RETURNS text
 LANGUAGE plpgsql STABLE SET search_path TO 'public'
AS $function$
DECLARE
  v_now timestamp := now() AT TIME ZONE coalesce(p_t.timezone, 'Asia/Kolkata');
  v_open int := coalesce((extract(hour FROM p_t.open_time) * 60 + extract(minute FROM p_t.open_time))::int, 0);
  v_close int := coalesce((extract(hour FROM p_t.close_time) * 60 + extract(minute FROM p_t.close_time))::int, 1439);
  v_start int;
BEGIN
  IF p_date IS NULL OR p_start IS NULL OR p_duration IS NULL THEN RETURN 'bad_request'; END IF;
  IF p_duration < 30 OR p_duration > 240 OR p_duration % 15 <> 0 THEN RETURN 'bad_duration'; END IF;
  v_start := (extract(hour FROM p_start) * 60 + extract(minute FROM p_start))::int;
  IF v_start % 15 <> 0 OR extract(second FROM p_start) <> 0 THEN RETURN 'bad_time'; END IF;
  IF (p_date + p_start) < v_now + interval '15 minutes' THEN RETURN 'too_soon'; END IF;
  IF p_date > v_now::date + 14 THEN RETURN 'too_far'; END IF;
  IF v_close <= v_open THEN v_close := 1439; END IF;       -- overnight close: cap at end of day
  IF v_start < v_open OR v_start + p_duration > v_close OR v_start + p_duration > 1439 THEN RETURN 'outside_hours'; END IF;
  RETURN NULL;
END;
$function$;

-- Slot is blocked by another booking (10-minute turnaround buffer each side).
-- Live/ongoing sessions are deliberately ignored: they can be extended or
-- finish early, so they are neither shown nor relied on.
CREATE OR REPLACE FUNCTION public._pb_station_free(p_tenant uuid, p_station uuid, p_date date, p_start time, p_duration int) RETURNS boolean
 LANGUAGE sql STABLE SET search_path TO 'public'
AS $function$
  SELECT NOT EXISTS (
    SELECT 1 FROM bookings b
     WHERE b.tenant_id = p_tenant AND b.station_id = p_station AND b.booking_date = p_date
       AND b.status NOT IN ('cancelled', 'no_show')
       AND extract(epoch FROM b.start_time) / 60 < (extract(hour FROM p_start) * 60 + extract(minute FROM p_start)) + p_duration + 10
       AND extract(epoch FROM b.end_time)   / 60 > (extract(hour FROM p_start) * 60 + extract(minute FROM p_start)) - 10
  );
$function$;

-- ----------------------------------------------------------- public API
CREATE OR REPLACE FUNCTION public.public_booking_info(p_slug text, p_code text) RETURNS json
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_id uuid := _pb_tenant_id(p_slug, p_code); v_t tenants;
BEGIN
  IF v_id IS NULL THEN RETURN json_build_object('ok', false, 'error', 'not_found'); END IF;
  SELECT * INTO v_t FROM tenants WHERE id = v_id;
  RETURN json_build_object(
    'ok', true,
    'name', v_t.name,
    'city', v_t.city,
    'open_time', to_char(coalesce(v_t.open_time, '00:00'), 'HH24:MI'),
    'close_time', to_char(coalesce(v_t.close_time, '23:59'), 'HH24:MI'),
    'timezone', coalesce(v_t.timezone, 'Asia/Kolkata'),
    'now_local', to_char(now() AT TIME ZONE coalesce(v_t.timezone, 'Asia/Kolkata'), 'YYYY-MM-DD"T"HH24:MI'),
    'min_lead_minutes', 15,
    'max_days_ahead', 14
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.public_booking_availability(p_slug text, p_code text, p_date date, p_start time, p_duration int) RETURNS json
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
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
             'available', _pb_station_free(v_id, s.id, p_date, p_start, p_duration))
           ORDER BY d.sort_order, s.sort_order, s.name)
      FROM stations s JOIN device_types d ON d.id = s.device_type_id
     WHERE s.tenant_id = v_id), '[]'::json));
END;
$function$;

CREATE OR REPLACE FUNCTION public.public_create_booking(
  p_slug text, p_code text, p_station_id uuid, p_date date, p_start time, p_duration int,
  p_name text, p_phone text, p_party_size int DEFAULT 1, p_notes text DEFAULT NULL, p_hp text DEFAULT NULL
) RETURNS json
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_id uuid := _pb_tenant_id(p_slug, p_code);
  v_t tenants; v_err text; v_ip text := _pb_ip();
  v_name text; v_phone text; v_notes text; v_station stations; v_type text; v_b bookings; v_end time;
BEGIN
  IF v_id IS NULL THEN RETURN json_build_object('ok', false, 'error', 'not_found'); END IF;
  SELECT * INTO v_t FROM tenants WHERE id = v_id;

  -- Honeypot: real people never fill the hidden field. Pretend success, store nothing.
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

  -- Abuse limits.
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

  -- Serialise per station so two people cannot take the same slot.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_station_id::text, 0));
  IF NOT _pb_station_free(v_id, p_station_id, p_date, p_start, p_duration) THEN
    RETURN json_build_object('ok', false, 'error', 'slot_taken');
  END IF;

  v_end := p_start + make_interval(mins => p_duration);
  INSERT INTO bookings (tenant_id, station_id, customer_name, customer_phone, party_size, device_type_preference,
                        booking_date, start_time, end_time, duration_minutes, status, notes, source)
  VALUES (v_id, p_station_id, v_name, v_phone, p_party_size, v_type,
          p_date, p_start, v_end, p_duration, 'pending', v_notes, 'online')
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
    'duration', p_duration
  );
END;
$function$;

-- --------------------------------------------------- staff (authenticated)
CREATE OR REPLACE FUNCTION public.get_booking_link() RETURNS json
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT json_build_object('enabled', booking_enabled, 'slug', booking_slug, 'code', booking_code)
    FROM tenants WHERE id = get_my_tenant_id();
$function$;

-- Owner/manager: turn online booking on (creating slug + code once) or off.
CREATE OR REPLACE FUNCTION public.manage_booking_link(p_enable boolean) RETURNS json
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant uuid := get_my_tenant_id(); v_t tenants; v_base text; v_slug text; v_code text; i int := 0;
BEGIN
  IF get_my_role() NOT IN ('owner', 'manager') THEN RAISE EXCEPTION 'Only an owner or manager can change this'; END IF;
  SELECT * INTO v_t FROM tenants WHERE id = v_tenant FOR UPDATE;
  IF p_enable THEN
    IF v_t.booking_slug IS NULL THEN
      v_base := left(regexp_replace(lower(v_t.name), '[^a-z0-9]', '', 'g'), 30);
      IF length(v_base) < 3 THEN v_base := 'venue'; END IF;
      v_slug := v_base;
      WHILE EXISTS (SELECT 1 FROM tenants WHERE booking_slug = v_slug) LOOP
        i := i + 1; v_slug := v_base || i::text;
      END LOOP;
    ELSE v_slug := v_t.booking_slug; END IF;
    IF v_t.booking_code IS NULL THEN
      LOOP
        SELECT string_agg(substr('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 1 + floor(random() * 36)::int, 1), '')
          INTO v_code FROM generate_series(1, 4);
        EXIT WHEN NOT EXISTS (SELECT 1 FROM tenants WHERE booking_code = v_code);
      END LOOP;
    ELSE v_code := v_t.booking_code; END IF;
    UPDATE tenants SET booking_enabled = true, booking_slug = v_slug, booking_code = v_code WHERE id = v_tenant;
  ELSE
    UPDATE tenants SET booking_enabled = false WHERE id = v_tenant;
  END IF;
  RETURN get_booking_link();
END;
$function$;

CREATE OR REPLACE FUNCTION public.list_online_bookings() RETURNS json
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT coalesce(json_agg(x ORDER BY x.created_at DESC), '[]'::json) FROM (
    SELECT b.id, upper(left(replace(b.id::text, '-', ''), 8)) AS ref, b.customer_name, b.customer_phone, b.party_size,
           s.name AS station_name, b.booking_date, b.start_time, b.duration_minutes, b.status, b.created_at,
           (b.seen_at IS NOT NULL) AS seen
      FROM bookings b LEFT JOIN stations s ON s.id = b.station_id
     WHERE b.tenant_id = get_my_tenant_id() AND b.source = 'online'
       AND b.created_at > now() - interval '30 days'
     ORDER BY b.created_at DESC LIMIT 30
  ) x;
$function$;

CREATE OR REPLACE FUNCTION public.mark_online_bookings_seen() RETURNS void
 LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $function$
  UPDATE bookings SET seen_at = now()
   WHERE tenant_id = get_my_tenant_id() AND source = 'online' AND seen_at IS NULL;
$function$;

-- ---------------------------------------------------------------- grants
REVOKE ALL ON FUNCTION public._pb_ip() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._pb_tenant_id(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._pb_check_slot(tenants, date, time, int) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._pb_station_free(uuid, uuid, date, time, int) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.public_booking_info(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.public_booking_availability(text, text, date, time, int) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.public_create_booking(text, text, uuid, date, time, int, text, text, int, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_booking_info(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.public_booking_availability(text, text, date, time, int) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.public_create_booking(text, text, uuid, date, time, int, text, text, int, text, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.get_booking_link() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.manage_booking_link(boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_online_bookings() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mark_online_bookings_seen() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_booking_link() TO authenticated;
GRANT EXECUTE ON FUNCTION public.manage_booking_link(boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_online_bookings() TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_online_bookings_seen() TO authenticated;
