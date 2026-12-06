-- Hourly check that customers' visits / spend still match their billed
-- sessions (Incident #15 prevention, 2026-12-06).
--
-- customers.total_sessions / total_spent are summary numbers kept by the
-- session_customer_stats trigger. For 12 weeks nothing compared them with the
-- sessions they summarise, so a trigger that stopped counting paused-billed
-- sessions went unnoticed. The smoke test (hourly) now calls this and fails
-- -- emailing the owner -- when any venue's totals drift.
--
-- Returns one row per venue with drift: how many customers are off and by
-- how much in total. Venue names and numbers only, no customer details (the
-- result goes into smoke_runs and the alert email).

CREATE OR REPLACE FUNCTION public.smoke_customer_stats_drift()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH billed AS (
    SELECT customer_id, count(*) AS visits, coalesce(sum(total_charged), 0) AS spent
      FROM sessions
     WHERE status = 'completed' AND customer_id IS NOT NULL
     GROUP BY customer_id
  ), diff AS (
    SELECT c.tenant_id,
           coalesce(c.total_sessions, 0) - coalesce(b.visits, 0) AS dv,
           coalesce(c.total_spent, 0) - coalesce(b.spent, 0) AS ds
      FROM customers c
      LEFT JOIN billed b ON b.customer_id = c.id
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'tenant', t.name, 'customers', x.n,
           'visits_diff', x.dv, 'spent_diff', round(x.ds, 2)) ORDER BY t.name), '[]'::jsonb)
    FROM (SELECT tenant_id, count(*) n, sum(dv) dv, sum(ds) ds
            FROM diff
           WHERE dv <> 0 OR abs(ds) > 0.005
           GROUP BY tenant_id) x
    JOIN tenants t ON t.id = x.tenant_id;
$function$;

-- Only the smoke test (service role) calls it.
REVOKE ALL ON FUNCTION public.smoke_customer_stats_drift() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.smoke_customer_stats_drift() TO service_role;
