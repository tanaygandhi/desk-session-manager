-- Hourly smoke test of the live system (see supabase/functions/smoke-test).
--
-- Incidents #2 and #5 were both "the deployed system stopped working and
-- nothing noticed": no test ran against the real stack after a change, and
-- nothing alerted. This runs the booking path for real on Test Cafe every
-- hour (and on demand after a deploy: SELECT public.run_smoke_test();),
-- checks the schema for the traps that caused #5, watches for the ₹0-checkout
-- pattern from #2, records every run in smoke_runs, and emails on failure.

CREATE TABLE IF NOT EXISTS public.smoke_runs (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  started_at  timestamptz NOT NULL DEFAULT now(),
  duration_ms integer,
  ok          boolean NOT NULL,
  steps       jsonb NOT NULL,
  alerted_at  timestamptz
);
ALTER TABLE public.smoke_runs ENABLE ROW LEVEL SECURITY;  -- no policies: service role only
CREATE INDEX IF NOT EXISTS smoke_runs_started_idx ON public.smoke_runs (started_at DESC);

-- Shared secret the cron job presents to the edge function (same pattern as notify_token).
INSERT INTO public.app_secrets (name, value)
VALUES ('smoke_token', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
ON CONFLICT (name) DO NOTHING;

-- Schema traps. Every list must be empty.
--  duplicate_functions: a public_*/_pb_* name defined more than once
--    (Incident #5: an overload made PostgREST refuse the booking call).
--  unexpected_anon_functions: a public_*/_pb_* function anon can execute
--    that isn't one of the five the booking page needs (Incident #5: a new
--    captcha-less overload silently picked up the default anon grant).
--  tables_without_rls: any public table with row level security off.
CREATE OR REPLACE FUNCTION public.smoke_schema_checks()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'duplicate_functions', coalesce((
      SELECT jsonb_agg(proname ORDER BY proname) FROM (
        SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public' AND (p.proname LIKE 'public\_%' OR p.proname LIKE '\_pb\_%')
         GROUP BY p.proname HAVING count(*) > 1) d), '[]'::jsonb),
    'unexpected_anon_functions', coalesce((
      SELECT jsonb_agg(p.oid::regprocedure::text ORDER BY p.proname)
        FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public'
         AND (p.proname LIKE 'public\_%' OR p.proname LIKE '\_pb\_%')
         AND has_function_privilege('anon', p.oid, 'EXECUTE')
         AND p.proname NOT IN ('public_booking_info', 'public_booking_availability',
                               'public_booking_challenge', 'public_create_booking_v2',
                               'public_booking_payment_status')), '[]'::jsonb),
    'tables_without_rls', coalesce((
      SELECT jsonb_agg(c.relname ORDER BY c.relname)
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND NOT c.relrowsecurity), '[]'::jsonb)
  );
$function$;

-- Incident #2's signature: checkouts closing at ₹0 / "free". Venues where at
-- least half of the last 24h's completed sessions (min. 3) were free or ₹0.
CREATE OR REPLACE FUNCTION public.smoke_zero_checkouts()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT coalesce(jsonb_agg(jsonb_build_object('tenant', t.name, 'completed', x.n, 'zero_or_free', x.z)
                            ORDER BY t.name), '[]'::jsonb)
    FROM (SELECT tenant_id, count(*) n,
                 count(*) FILTER (WHERE payment_method = 'free' OR coalesce(total_charged, 0) = 0) z
            FROM sessions
           WHERE status = 'completed' AND ended_at > now() - interval '24 hours'
           GROUP BY tenant_id) x
    JOIN tenants t ON t.id = x.tenant_id
   WHERE x.n >= 3 AND x.z * 2 >= x.n;
$function$;

-- Manual trigger (run after every migration / publish) and the cron target.
CREATE OR REPLACE FUNCTION public.run_smoke_test()
 RETURNS bigint
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
  SELECT net.http_post(
    url     := 'https://kjiyjftxchvzjqcvyefz.supabase.co/functions/v1/smoke-test',
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'x-smoke-token', (SELECT value FROM public.app_secrets WHERE name = 'smoke_token')),
    body    := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
$function$;

REVOKE ALL ON FUNCTION public.smoke_schema_checks() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.smoke_zero_checkouts() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.run_smoke_test() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.smoke_schema_checks() TO service_role;
GRANT EXECUTE ON FUNCTION public.smoke_zero_checkouts() TO service_role;
GRANT EXECUTE ON FUNCTION public.run_smoke_test() TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'smoke-test-hourly') THEN
    PERFORM cron.schedule('smoke-test-hourly', '17 * * * *', 'SELECT public.run_smoke_test();');
  END IF;
END $$;
