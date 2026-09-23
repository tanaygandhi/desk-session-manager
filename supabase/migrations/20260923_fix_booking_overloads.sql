-- Incident #5 fix (see INCIDENTS.md).
--
-- 20260922_booking_deposits added a p_tnc_accepted parameter to
-- public_create_booking and public_create_booking_v2 with CREATE OR REPLACE,
-- which creates a second function (an overload) instead of replacing the old
-- one. The published client's call then matched both v2 overloads and
-- PostgREST refused it (HTTP 300, PGRST203), so every online booking failed.
-- The new public_create_booking also picked up the default EXECUTE grant to
-- anon, letting anyone book without solving the captcha.
--
-- After this migration there is exactly one of each, and only the
-- captcha-checking v2 is callable by API roles. A client that omits
-- p_tnc_accepted resolves to the remaining v2 (it defaults to false, which is
-- the old behaviour for any station without an advance_amount).

DROP FUNCTION IF EXISTS public.public_create_booking_v2(text, text, uuid, date, time without time zone, integer, text, text, integer, text, text, jsonb);
DROP FUNCTION IF EXISTS public.public_create_booking(text, text, uuid, date, time without time zone, integer, text, text, integer, text, text);

REVOKE EXECUTE ON FUNCTION public.public_create_booking(text, text, uuid, date, time without time zone, integer, text, text, integer, text, text, boolean)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.public_create_booking_v2(text, text, uuid, date, time without time zone, integer, text, text, integer, text, text, jsonb, boolean)
  TO anon, authenticated;
