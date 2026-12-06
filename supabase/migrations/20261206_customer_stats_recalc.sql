-- Recalculate customers' visits and spend from their billed sessions
-- (Incident #15, approved by the owner 2026-12-06 after reviewing the
-- per-customer list).
--
-- total_sessions = billed sessions (status completed; a cancel bills at Rs 0
--                  and counts as a visit, as the trigger always did)
-- total_spent    = sum of those sessions' total_charged
-- first_visit / last_visit only widen (never move later / earlier).
-- Only rows whose numbers differ are touched. Old values are kept in
-- backup.customers_stats_20261206.

CREATE SCHEMA IF NOT EXISTS backup;

CREATE TABLE IF NOT EXISTS backup.customers_stats_20261206 AS
SELECT id, tenant_id, total_sessions, total_spent, first_visit, last_visit, now() AS backed_up_at
FROM public.customers;

-- Hold off the stats trigger for the length of this statement, so a session
-- billed at the same moment is counted once, after the recalculation.
LOCK TABLE public.customers IN SHARE ROW EXCLUSIVE MODE;

WITH billed AS (
  SELECT customer_id,
         count(*)                         AS visits,
         coalesce(sum(total_charged), 0)  AS spent,
         min(started_at)                  AS first_s,
         max(ended_at)                    AS last_e
  FROM public.sessions
  WHERE status = 'completed' AND customer_id IS NOT NULL
  GROUP BY customer_id
)
UPDATE public.customers c
SET total_sessions = coalesce(b.visits, 0),
    total_spent    = coalesce(b.spent, 0),
    first_visit    = least(c.first_visit, b.first_s),
    last_visit     = greatest(c.last_visit, b.last_e)
FROM public.customers c2
LEFT JOIN billed b ON b.customer_id = c2.id
WHERE c.id = c2.id
  AND (c.total_sessions IS DISTINCT FROM coalesce(b.visits, 0)
       OR abs(coalesce(c.total_spent, 0) - coalesce(b.spent, 0)) > 0.005);

-- The backup holds customer ids and totals: not for the app.
REVOKE ALL ON ALL TABLES IN SCHEMA backup FROM anon, authenticated;
