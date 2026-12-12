-- TV timer: backend for the WAGMI TV Timer app (2026-12-12, owner-approved).
--
-- An Android TV app on each station's TV asks BYOB every 5 seconds what is
-- happening on its station and draws a start banner, a 5-minute alert, a
-- countdown and a "time's up" lock over the PS5 picture.
-- Contract: github.com/0xkrishnac7/wagmi-tv-timer, BYOB_INTEGRATION.md, plus
-- one addition here: session.paused.
--
-- Kept deliberately small and separate from billing:
-- 1. sessions.booked_minutes: the time the customer booked. NULL = open
--    session (today's behaviour). Only the TV uses it; pricing never reads it.
-- 2. station_tvs: one row per station that has a TV (its code, countdown
--    length and when the TV last checked in). Nothing is added to stations,
--    and rows exist only once an owner/manager creates a code.
-- 3. station_tv_code(): owner/manager get, create or regenerate a code.
-- 4. extend_session_time() / make_session_open(): the counter's +15 / +30 /
--    +1 hr / "Make open" buttons, each recorded in audit_log.
-- 5. tv_station_state(): the only call the TV makes (anon key). Returns one
--    station's name and type and its live session: id, times, first name,
--    countdown length, paused. Never phone numbers, prices or other stations.
--
-- Booked time counts played time: paused minutes push the end time back.

ALTER TABLE public.sessions
  ADD COLUMN booked_minutes integer
  CHECK (booked_minutes IS NULL OR booked_minutes BETWEEN 1 AND 1440);

COMMENT ON COLUMN public.sessions.booked_minutes IS
  'Minutes of play booked for the TV timer. NULL = open session. Not used for billing.';

CREATE TABLE public.station_tvs (
  station_id uuid PRIMARY KEY REFERENCES public.stations(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  tv_code text NOT NULL UNIQUE CHECK (tv_code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  countdown_seconds integer NOT NULL DEFAULT 120 CHECK (countdown_seconds BETWEEN 0 AND 600),
  last_seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.station_tvs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.station_tvs FROM anon, authenticated;
GRANT SELECT ON public.station_tvs TO authenticated;
GRANT UPDATE (countdown_seconds) ON public.station_tvs TO authenticated;

CREATE POLICY station_tvs_select ON public.station_tvs
  FOR SELECT TO authenticated
  USING (tenant_id = public.get_my_tenant_id());

CREATE POLICY station_tvs_update ON public.station_tvs
  FOR UPDATE TO authenticated
  USING (tenant_id = public.get_my_tenant_id() AND public.get_my_role() IN ('owner', 'manager'))
  WITH CHECK (tenant_id = public.get_my_tenant_id());

-- 6 characters from 32 (no I, O, 0, 1). 256 is a multiple of 32, so each
-- character is uniform.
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
    EXIT WHEN NOT EXISTS (SELECT 1 FROM station_tvs WHERE tv_code = v_code);
  END LOOP;
  RETURN v_code;
END;
$function$;

REVOKE ALL ON FUNCTION public.new_tv_code() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.station_tv_code(p_station_id uuid, p_regenerate boolean DEFAULT false)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant uuid := get_my_tenant_id();
  v_row station_tvs;
BEGIN
  IF coalesce(get_my_role()::text, '') NOT IN ('owner', 'manager') THEN
    RAISE EXCEPTION 'Only an owner or manager can set up TVs' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM stations WHERE id = p_station_id AND tenant_id = v_tenant) THEN
    RAISE EXCEPTION 'Station not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_row FROM station_tvs WHERE station_id = p_station_id FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO station_tvs (station_id, tenant_id, tv_code)
    VALUES (p_station_id, v_tenant, new_tv_code())
    RETURNING * INTO v_row;
  ELSIF p_regenerate THEN
    UPDATE station_tvs SET tv_code = new_tv_code(), last_seen_at = NULL
     WHERE station_id = p_station_id
    RETURNING * INTO v_row;
    -- Codes stay out of the log: the old one is dead, the new one is live.
    INSERT INTO audit_log (tenant_id, actor_id, actor_type, action, resource_type, resource_id, metadata)
    VALUES (v_tenant, auth.uid(), 'user', 'station.tv_code_regenerate', 'station', p_station_id, '{}'::jsonb);
  END IF;

  RETURN json_build_object(
    'tv_code', v_row.tv_code,
    'countdown_seconds', v_row.countdown_seconds,
    'last_seen_at', v_row.last_seen_at);
END;
$function$;

REVOKE ALL ON FUNCTION public.station_tv_code(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.station_tv_code(uuid, boolean) TO authenticated;

-- Seconds a session has been paused so far, including a pause still running.
CREATE OR REPLACE FUNCTION public.session_paused_seconds(p_session sessions)
 RETURNS integer
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT coalesce(p_session.total_paused_seconds, 0)
       + CASE WHEN p_session.status = 'paused' THEN coalesce((
           SELECT extract(epoch FROM now() - max(p.paused_at))::integer
             FROM session_pauses p
            WHERE p.session_id = p_session.id AND p.resumed_at IS NULL), 0)
         ELSE 0 END;
$function$;

REVOKE ALL ON FUNCTION public.session_paused_seconds(sessions) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.extend_session_time(p_session_id uuid, p_add_minutes integer)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant uuid := get_my_tenant_id();
  v_s sessions;
  v_played_min integer;
  v_new integer;
BEGIN
  IF p_add_minutes IS NULL OR p_add_minutes NOT BETWEEN 1 AND 720 THEN
    RAISE EXCEPTION 'Add between 1 minute and 12 hours' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_s FROM sessions
   WHERE id = p_session_id AND tenant_id = v_tenant AND status IN ('active', 'paused')
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Session not found or already ended' USING ERRCODE = 'P0002';
  END IF;

  v_played_min := ceil(greatest(0,
    extract(epoch FROM now() - v_s.started_at) - session_paused_seconds(v_s)) / 60.0)::integer;

  -- Time already up (or an open session): the extra time starts now.
  v_new := CASE WHEN v_s.booked_minutes IS NULL OR v_s.booked_minutes <= v_played_min
                THEN v_played_min + p_add_minutes
                ELSE v_s.booked_minutes + p_add_minutes END;
  IF v_new > 1440 THEN
    RAISE EXCEPTION 'A session can be booked for at most 24 hours' USING ERRCODE = '22023';
  END IF;

  UPDATE sessions SET booked_minutes = v_new WHERE id = p_session_id;

  INSERT INTO audit_log (tenant_id, actor_id, actor_type, action, resource_type, resource_id, metadata)
  VALUES (v_tenant, auth.uid(), 'user', 'session.extend', 'session', p_session_id,
          jsonb_build_object('from', v_s.booked_minutes, 'to', v_new, 'added', p_add_minutes));

  RETURN json_build_object('booked_minutes', v_new);
END;
$function$;

REVOKE ALL ON FUNCTION public.extend_session_time(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.extend_session_time(uuid, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.make_session_open(p_session_id uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant uuid := get_my_tenant_id();
  v_old integer;
BEGIN
  SELECT booked_minutes INTO v_old FROM sessions
   WHERE id = p_session_id AND tenant_id = v_tenant AND status IN ('active', 'paused')
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Session not found or already ended' USING ERRCODE = 'P0002';
  END IF;

  UPDATE sessions SET booked_minutes = NULL WHERE id = p_session_id;

  INSERT INTO audit_log (tenant_id, actor_id, actor_type, action, resource_type, resource_id, metadata)
  VALUES (v_tenant, auth.uid(), 'user', 'session.make_open', 'session', p_session_id,
          jsonb_build_object('from', v_old));

  RETURN json_build_object('booked_minutes', NULL);
END;
$function$;

REVOKE ALL ON FUNCTION public.make_session_open(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.make_session_open(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.tv_station_state(p_code text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_tv station_tvs;
  v_station text;
  v_type text;
  v_s sessions;
  v_first text;
BEGIN
  IF v_code !~ '^[A-HJ-NP-Z2-9]{6}$' THEN
    RETURN json_build_object('ok', false, 'error', 'invalid_code');
  END IF;

  SELECT t.* INTO v_tv FROM station_tvs t WHERE t.tv_code = v_code;
  IF NOT FOUND THEN
    RETURN json_build_object('ok', false, 'error', 'invalid_code');
  END IF;

  SELECT st.name, dt.name INTO v_station, v_type
    FROM stations st LEFT JOIN device_types dt ON dt.id = st.device_type_id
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
      'station', json_build_object('name', v_station, 'type', v_type),
      'session', NULL);
  END IF;

  -- First name only, and nothing that looks like a phone number.
  v_first := nullif(split_part(btrim(coalesce(v_s.customer_name, '')), ' ', 1), '');
  IF v_first ~ '\d' THEN v_first := NULL; END IF;

  RETURN json_build_object(
    'ok', true,
    'server_now_ms', (extract(epoch FROM now()) * 1000)::bigint,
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
