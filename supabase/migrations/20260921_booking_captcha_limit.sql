-- Challenge issuing limit: 40 -> 120 per IP per 10 minutes. A real visitor needs
-- one or two; shared networks (a venue's wifi, mobile carrier NAT) and the
-- security test suite need more headroom. Issuing a challenge is cheap; the cost
-- to an attacker is in solving it, not in asking for it.
CREATE OR REPLACE FUNCTION public.public_booking_challenge() RETURNS json
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_key text; v_max int := 60000; v_ip text := _pb_ip();
  v_salt text; v_n int; v_challenge text;
BEGIN
  IF (SELECT count(*) FROM public_booking_log WHERE ip = v_ip AND kind = 'challenge' AND created_at > now() - interval '10 minutes') >= 120 THEN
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
