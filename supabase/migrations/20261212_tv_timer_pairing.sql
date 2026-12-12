-- TV timer pairing (2026-12-12, owner-approved): the TV shows a code and an
-- owner/manager types it into BYOB (Stations -> Add a TV), like pairing a
-- streaming app. Replaces the station-side code from 20261212_tv_timer.sql,
-- which no TV ever used (station_tvs was empty when this ran).
--
-- 1. Each TV makes a random 64-hex-character token once and keeps it.
--    BYOB stores only its SHA-256 (station_tvs.device_token_hash).
-- 2. tv_pair_begin(token): anon. While the TV isn't linked, returns a
--    6-character code valid for 10 minutes (tv_pairings); once linked,
--    returns paired = true.
-- 3. tv_pair_claim(code, station): owner/manager links the TV showing that
--    code to one of their stations (replacing any TV already there).
-- 4. station_tv_remove(station): owner/manager unlinks a station's TV.
-- 5. tv_station_state(token): the TV's 5-second call, as before, plus the
--    venue name for the TV's banners. Unknown token -> 'not_paired'.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.station_tvs) THEN
    RAISE EXCEPTION 'station_tvs has rows: pair those TVs again by hand before running this';
  END IF;
END $$;

DROP FUNCTION public.tv_station_state(text);
DROP FUNCTION public.station_tv_code(uuid, boolean);

ALTER TABLE public.station_tvs DROP COLUMN tv_code;
ALTER TABLE public.station_tvs ADD COLUMN device_token_hash bytea NOT NULL UNIQUE;

-- Staff see whether a station's TV is online, never its token hash.
REVOKE SELECT ON public.station_tvs FROM authenticated;
GRANT SELECT (station_id, tenant_id, countdown_seconds, last_seen_at, created_at)
  ON public.station_tvs TO authenticated;

CREATE TABLE public.tv_pairings (
  pair_code text PRIMARY KEY CHECK (pair_code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  token_hash bytea NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL
);

-- Only the functions below touch it.
ALTER TABLE public.tv_pairings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tv_pairings FROM anon, authenticated;

-- Same alphabet as before (no I, O, 0, 1); unique among live pairing codes.
CREATE OR REPLACE FUNCTION public.new_tv_code()
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea;
  v_code text;
BEGIN
  LOOP
    v_bytes := extensions.gen_random_bytes(6);
    v_code := '';
    FOR i IN 0..5 LOOP
      v_code := v_code || substr(v_alphabet, get_byte(v_bytes, i) % 32 + 1, 1);
    END LOOP;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM tv_pairings WHERE pair_code = v_code);
  END LOOP;
  RETURN v_code;
END;
$function$;

REVOKE ALL ON FUNCTION public.new_tv_code() FROM PUBLIC, anon, authenticated;

-- NULL unless the token has the TV app's shape.
CREATE OR REPLACE FUNCTION public.tv_token_hash(p_token text)
 RETURNS bytea
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN p_token ~ '^[0-9a-f]{64}$'
              THEN extensions.digest(p_token, 'sha256') END;
$function$;

REVOKE ALL ON FUNCTION public.tv_token_hash(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.tv_pair_begin(p_token text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_hash bytea := tv_token_hash(p_token);
  v_code text;
  v_expires timestamptz;
BEGIN
  IF v_hash IS NULL THEN
    RETURN json_build_object('ok', false, 'error', 'bad_token');
  END IF;

  IF EXISTS (SELECT 1 FROM station_tvs WHERE device_token_hash = v_hash) THEN
    RETURN json_build_object('ok', true, 'paired', true);
  END IF;

  DELETE FROM tv_pairings WHERE expires_at < now();

  SELECT pair_code, expires_at INTO v_code, v_expires FROM tv_pairings WHERE token_hash = v_hash;
  IF NOT FOUND THEN
    INSERT INTO tv_pairings (pair_code, token_hash, expires_at)
    VALUES (new_tv_code(), v_hash, now() + interval '10 minutes')
    ON CONFLICT (token_hash) DO NOTHING;
    SELECT pair_code, expires_at INTO v_code, v_expires FROM tv_pairings WHERE token_hash = v_hash;
  END IF;

  RETURN json_build_object(
    'ok', true,
    'paired', false,
    'pair_code', v_code,
    'expires_at_ms', (extract(epoch FROM v_expires) * 1000)::bigint,
    'server_now_ms', (extract(epoch FROM now()) * 1000)::bigint);
END;
$function$;

REVOKE ALL ON FUNCTION public.tv_pair_begin(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tv_pair_begin(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.tv_pair_claim(p_code text, p_station_id uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant uuid := get_my_tenant_id();
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_hash bytea;
  v_replaced boolean;
BEGIN
  IF coalesce(get_my_role()::text, '') NOT IN ('owner', 'manager') THEN
    RAISE EXCEPTION 'Only an owner or manager can set up TVs' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM stations WHERE id = p_station_id AND tenant_id = v_tenant) THEN
    RAISE EXCEPTION 'Station not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT token_hash INTO v_hash FROM tv_pairings
   WHERE pair_code = v_code AND expires_at > now()
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That code isn''t on any TV right now. Check the code on the TV screen.' USING ERRCODE = 'P0002';
  END IF;

  v_replaced := EXISTS (SELECT 1 FROM station_tvs WHERE station_id = p_station_id);

  INSERT INTO station_tvs (station_id, tenant_id, device_token_hash)
  VALUES (p_station_id, v_tenant, v_hash)
  ON CONFLICT (station_id) DO UPDATE
    SET device_token_hash = EXCLUDED.device_token_hash, last_seen_at = NULL, created_at = now();

  DELETE FROM tv_pairings WHERE pair_code = v_code;

  INSERT INTO audit_log (tenant_id, actor_id, actor_type, action, resource_type, resource_id, metadata)
  VALUES (v_tenant, auth.uid(), 'user', 'station.tv_pair', 'station', p_station_id,
          jsonb_build_object('replaced', v_replaced));

  RETURN json_build_object('station_id', p_station_id, 'replaced', v_replaced);
END;
$function$;

REVOKE ALL ON FUNCTION public.tv_pair_claim(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tv_pair_claim(text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.station_tv_remove(p_station_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant uuid := get_my_tenant_id();
BEGIN
  IF coalesce(get_my_role()::text, '') NOT IN ('owner', 'manager') THEN
    RAISE EXCEPTION 'Only an owner or manager can set up TVs' USING ERRCODE = '42501';
  END IF;

  DELETE FROM station_tvs WHERE station_id = p_station_id AND tenant_id = v_tenant;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This station has no TV' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO audit_log (tenant_id, actor_id, actor_type, action, resource_type, resource_id, metadata)
  VALUES (v_tenant, auth.uid(), 'user', 'station.tv_remove', 'station', p_station_id, '{}'::jsonb);
END;
$function$;

REVOKE ALL ON FUNCTION public.station_tv_remove(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.station_tv_remove(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.tv_station_state(p_token text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_hash bytea := tv_token_hash(p_token);
  v_tv station_tvs;
  v_station text;
  v_type text;
  v_venue text;
  v_s sessions;
  v_first text;
BEGIN
  SELECT t.* INTO v_tv FROM station_tvs t WHERE t.device_token_hash = v_hash;
  IF NOT FOUND THEN
    RETURN json_build_object('ok', false, 'error', 'not_paired');
  END IF;

  SELECT st.name, dt.name, tn.name INTO v_station, v_type, v_venue
    FROM stations st
    JOIN tenants tn ON tn.id = st.tenant_id
    LEFT JOIN device_types dt ON dt.id = st.device_type_id
   WHERE st.id = v_tv.station_id;

  -- "TV online" only needs to be accurate to ~30 s: write at most every 20 s.
  UPDATE station_tvs SET last_seen_at = now()
   WHERE station_id = v_tv.station_id
     AND (last_seen_at IS NULL OR last_seen_at < now() - interval '20 seconds');

  SELECT s.* INTO v_s FROM sessions s
   WHERE s.station_id = v_tv.station_id AND s.status IN ('active', 'paused')
   ORDER BY s.started_at DESC LIMIT 1;

  -- A Sim + VR session on another station also holds this one.
  IF NOT FOUND THEN
    SELECT s.* INTO v_s FROM sessions s JOIN rate_cards rc ON rc.id = s.rate_card_id
     WHERE s.tenant_id = v_tv.tenant_id AND s.status IN ('active', 'paused')
       AND rc.pricing ->> 'alsoOccupies' = v_tv.station_id::text
     ORDER BY s.started_at DESC LIMIT 1;
  END IF;

  IF v_s.id IS NULL THEN
    RETURN json_build_object(
      'ok', true,
      'server_now_ms', (extract(epoch FROM now()) * 1000)::bigint,
      'venue', v_venue,
      'station', json_build_object('name', v_station, 'type', v_type),
      'session', NULL);
  END IF;

  -- First name only, and nothing that looks like a phone number.
  v_first := nullif(split_part(btrim(coalesce(v_s.customer_name, '')), ' ', 1), '');
  IF v_first ~ '\d' THEN v_first := NULL; END IF;

  RETURN json_build_object(
    'ok', true,
    'server_now_ms', (extract(epoch FROM now()) * 1000)::bigint,
    'venue', v_venue,
    'station', json_build_object('name', v_station, 'type', v_type),
    'session', json_build_object(
      'id', v_s.id,
      'started_at_ms', (extract(epoch FROM v_s.started_at) * 1000)::bigint,
      'ends_at_ms', CASE WHEN v_s.booked_minutes IS NULL THEN NULL ELSE
        (extract(epoch FROM v_s.started_at
          + make_interval(mins => v_s.booked_minutes, secs => session_paused_seconds(v_s))) * 1000)::bigint END,
      'booked_minutes', v_s.booked_minutes,
      'customer', v_first,
      'countdown_seconds', v_tv.countdown_seconds,
      'paused', v_s.status = 'paused'));
END;
$function$;

REVOKE ALL ON FUNCTION public.tv_station_state(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tv_station_state(text) TO anon, authenticated;
