-- Self-hosted proof-of-work challenge (Altcha-style) for the public booking form.
-- Additive: new tables/functions only. The existing public_create_booking is
-- left working so the already-published page keeps booking until the new page
-- is published; it is then revoked from anon (see the bottom of this file).
--
-- How it works: the server hands out {salt, challenge, signature}. The browser
-- must find the number n (0..maxnumber) with sha256(salt || n) = challenge -- a
-- second or two of CPU that a real visitor never notices (it runs while they
-- fill the form) but that makes mass automated bookings costly. The signature is
-- an HMAC over the challenge with a server-only key, so it cannot be forged;
-- the salt carries an expiry; and each challenge is accepted once (replay-proof).

CREATE TABLE IF NOT EXISTS public.app_secrets (name text PRIMARY KEY, value text NOT NULL);
ALTER TABLE public.app_secrets ENABLE ROW LEVEL SECURITY;   -- no policies: definer functions only
INSERT INTO public.app_secrets (name, value)
VALUES ('booking_challenge_key', encode(extensions.gen_random_bytes(32), 'hex'))
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.booking_challenges_used (
  challenge text PRIMARY KEY,
  used_at   timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.booking_challenges_used ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.public_booking_challenge() RETURNS json
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_key text; v_max int := 60000; v_ip text := _pb_ip();
  v_salt text; v_n int; v_challenge text;
BEGIN
  IF (SELECT count(*) FROM public_booking_log WHERE ip = v_ip AND kind = 'challenge' AND created_at > now() - interval '10 minutes') >= 40 THEN
    RAISE EXCEPTION 'rate_limited';
  END IF;
  INSERT INTO public_booking_log (ip, kind) VALUES (v_ip, 'challenge');
  SELECT value INTO v_key FROM app_secrets WHERE name = 'booking_challenge_key';
  v_salt := encode(gen_random_bytes(12), 'hex') || '.' || (extract(epoch FROM now())::bigint + 900)::text;
  v_n := floor(random() * (v_max + 1))::int;
  v_challenge := encode(digest(v_salt || v_n::text, 'sha256'), 'hex');
  RETURN json_build_object(
    'salt', v_salt,
    'challenge', v_challenge,
    'signature', encode(hmac(v_challenge, v_key, 'sha256'), 'hex'),
    'maxnumber', v_max);
END;
$function$;

-- true when the payload is a genuine, unexpired, unused, correctly solved challenge.
CREATE OR REPLACE FUNCTION public._pb_check_challenge(p jsonb) RETURNS boolean
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_key text; v_salt text; v_challenge text; v_sig text; v_num int; v_expires bigint; v_rows int;
BEGIN
  IF p IS NULL OR jsonb_typeof(p) <> 'object' THEN RETURN false; END IF;
  v_salt := p ->> 'salt'; v_challenge := p ->> 'challenge'; v_sig := p ->> 'signature';
  IF v_salt IS NULL OR v_challenge IS NULL OR v_sig IS NULL OR (p ->> 'number') IS NULL THEN RETURN false; END IF;
  IF length(v_salt) > 80 OR length(v_challenge) <> 64 OR length(v_sig) <> 64 THEN RETURN false; END IF;
  IF (p ->> 'number') !~ '^[0-9]{1,6}$' THEN RETURN false; END IF;
  v_num := (p ->> 'number')::int;
  IF v_num > 60000 THEN RETURN false; END IF;
  IF v_salt !~ '^[0-9a-f]{24}\.[0-9]{1,12}$' THEN RETURN false; END IF;
  v_expires := split_part(v_salt, '.', 2)::bigint;
  IF v_expires < extract(epoch FROM now())::bigint THEN RETURN false; END IF;
  SELECT value INTO v_key FROM app_secrets WHERE name = 'booking_challenge_key';
  IF encode(hmac(v_challenge, v_key, 'sha256'), 'hex') <> v_sig THEN RETURN false; END IF;
  IF encode(digest(v_salt || v_num::text, 'sha256'), 'hex') <> v_challenge THEN RETURN false; END IF;
  INSERT INTO booking_challenges_used (challenge) VALUES (v_challenge) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows = 0 THEN RETURN false; END IF;                     -- already used
  DELETE FROM booking_challenges_used WHERE used_at < now() - interval '1 hour';
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.public_create_booking_v2(
  p_slug text, p_code text, p_station_id uuid, p_date date, p_start time, p_duration int,
  p_name text, p_phone text, p_party_size int DEFAULT 1, p_notes text DEFAULT NULL, p_hp text DEFAULT NULL,
  p_captcha jsonb DEFAULT NULL
) RETURNS json
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
BEGIN
  IF NOT _pb_check_challenge(p_captcha) THEN
    RETURN json_build_object('ok', false, 'error', 'captcha');   -- returns (not raises) so nothing is rolled back
  END IF;
  RETURN public_create_booking(p_slug, p_code, p_station_id, p_date, p_start, p_duration,
                               p_name, p_phone, p_party_size, p_notes, p_hp);
END;
$function$;

REVOKE ALL ON FUNCTION public.public_booking_challenge() FROM PUBLIC;
REVOKE ALL ON FUNCTION public._pb_check_challenge(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.public_create_booking_v2(text, text, uuid, date, time, int, text, text, int, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_booking_challenge() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.public_create_booking_v2(text, text, uuid, date, time, int, text, text, int, text, text, jsonb) TO anon, authenticated;

-- DONE 2026-09-21 (after the new booking page was published and confirmed live), run once:
--   REVOKE EXECUTE ON FUNCTION public.public_create_booking(text, text, uuid, date, time, int, text, text, int, text, text) FROM anon, authenticated;
-- so the captcha cannot be bypassed by calling the old function directly.
