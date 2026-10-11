-- Analytics that add up (QA 2026-10-02, C1) + refresh every 5 minutes.
--
-- Found while fixing C1 ("Analytics undercounts sales"):
--   * Counter sales were left out of revenue. Food and drink sold without a
--     session (record_standalone_sale: session_orders with no session) and
--     invoices billed outside a session (add-ons, memberships) never reached
--     daily_metrics. WAGMI: Rs 5,920 of counter F&B since 16 Sep.
--   * The "F&B Revenue" tile showed service_revenue (salon/spa sessions), not
--     food and drink. There was no F&B figure at all.
--   * new_customers / returning_customers were never computed (always 0).
--   * Hourly revenue added a session's whole bill to EVERY hour it overlapped,
--     so the "Today (hourly)" chart showed 2-5x the day's takings (WAGMI 2 Oct:
--     Rs 8,120 across the hours vs Rs 2,710 billed).
-- Now:
--   * daily: total_revenue = sessions (by start, as before) + counter F&B +
--     non-session invoices; fnb_revenue = session F&B + counter F&B (pre-tax
--     line totals); counter_revenue = the counter part; new_customers =
--     customers created that day; returning_customers = customers billed that
--     day who were created before it.
--   * hourly: each bill once, in the hour its session started (same rule as the
--     daily total), plus counter sales in the hour they were made. Session
--     counts / occupancy per hour (the heatmap) are unchanged.
--   * shift_summary also counts counter sales (they go in the same cash drawer).
--   * today-metrics-refresh runs every 5 minutes (was 15; a run takes ~0.15 s).
--   * Stale UTC-aligned hourly rows deleted (see below).
--   * All history recomputed; previous numbers kept in backup.*_20261002.

CREATE SCHEMA IF NOT EXISTS backup;
CREATE TABLE IF NOT EXISTS backup.daily_metrics_20261002 AS TABLE public.daily_metrics;
CREATE TABLE IF NOT EXISTS backup.hourly_metrics_20261002 AS TABLE public.hourly_metrics;

ALTER TABLE public.daily_metrics
  ADD COLUMN IF NOT EXISTS fnb_revenue numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS counter_revenue numeric NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.rollup_daily(p_tenant_id uuid, p_date date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _stats record;
  _operating_minutes numeric;
  _station_count int;
  _from timestamptz := venue_day_start(p_tenant_id, p_date);
  _to timestamptz := venue_day_start(p_tenant_id, p_date + 1);
  _session_fnb numeric;
  _counter_fnb numeric;
  _counter_inv numeric;
  _new int;
  _returning int;
BEGIN
  SELECT count(*) INTO _station_count FROM stations WHERE tenant_id = p_tenant_id;
  SELECT EXTRACT(EPOCH FROM (COALESCE(close_time, '23:00'::time) - COALESCE(open_time, '10:00'::time))) / 60
  INTO _operating_minutes FROM tenants WHERE id = p_tenant_id;
  _operating_minutes := COALESCE(_operating_minutes, 780);

  SELECT
    COALESCE(SUM(total_charged), 0) AS total_revenue,
    COUNT(*) AS total_sessions,
    COUNT(*) FILTER (WHERE payment_method != 'free') AS paid_sessions,
    COUNT(*) FILTER (WHERE payment_method = 'free') AS free_sessions,
    COALESCE(AVG(total_charged) FILTER (WHERE payment_method != 'free'), 0) AS avg_session_value,
    COALESCE(AVG(duration_minutes), 0) AS avg_session_duration,
    COALESCE(SUM(total_charged) FILTER (WHERE billing_mode = 'time'), 0) AS time_revenue,
    COALESCE(SUM(total_charged) FILTER (WHERE billing_mode = 'service'), 0) AS service_revenue,
    COUNT(DISTINCT customer_id) AS unique_customers,
    COALESCE(SUM(discount_amount), 0) AS total_discounts,
    COALESCE(SUM(tax_amount), 0) AS total_tax,
    COALESCE(SUM(duration_minutes), 0) AS total_occupied_minutes
  INTO _stats
  FROM sessions
  WHERE tenant_id = p_tenant_id AND status = 'completed'
    AND started_at >= _from AND started_at < _to;

  -- Food and drink on those sessions' tabs (pre-tax line totals).
  SELECT COALESCE(SUM(o.line_total), 0) INTO _session_fnb
    FROM session_orders o JOIN sessions s ON s.id = o.session_id
   WHERE s.tenant_id = p_tenant_id AND s.status = 'completed'
     AND s.started_at >= _from AND s.started_at < _to;

  -- Counter sales: F&B sold without a session, and invoices billed outside one.
  SELECT COALESCE(SUM(line_total), 0) INTO _counter_fnb
    FROM session_orders
   WHERE tenant_id = p_tenant_id AND session_id IS NULL
     AND COALESCE(ordered_at, created_at) >= _from AND COALESCE(ordered_at, created_at) < _to;
  SELECT COALESCE(SUM(total), 0) INTO _counter_inv
    FROM invoices
   WHERE tenant_id = p_tenant_id AND session_id IS NULL AND status IN ('paid', 'issued')
     AND created_at >= _from AND created_at < _to;

  SELECT count(*) INTO _new FROM customers
   WHERE tenant_id = p_tenant_id AND created_at >= _from AND created_at < _to;
  SELECT count(DISTINCT s.customer_id) INTO _returning
    FROM sessions s JOIN customers c ON c.id = s.customer_id
   WHERE s.tenant_id = p_tenant_id AND s.status = 'completed'
     AND s.started_at >= _from AND s.started_at < _to AND c.created_at < _from;

  INSERT INTO daily_metrics (
    tenant_id, metric_date, total_revenue, total_sessions, paid_sessions, free_sessions,
    avg_session_value, avg_session_duration, time_revenue, service_revenue,
    unique_customers, new_customers, returning_customers, total_discounts, total_tax,
    total_occupied_minutes, total_available_minutes, avg_occupancy_rate,
    fnb_revenue, counter_revenue, computed_at
  ) VALUES (
    p_tenant_id, p_date, _stats.total_revenue + _counter_fnb + _counter_inv, _stats.total_sessions,
    _stats.paid_sessions, _stats.free_sessions,
    _stats.avg_session_value, _stats.avg_session_duration, _stats.time_revenue, _stats.service_revenue,
    _stats.unique_customers, _new, _returning, _stats.total_discounts, _stats.total_tax,
    _stats.total_occupied_minutes, _operating_minutes * _station_count,
    CASE WHEN _operating_minutes * _station_count > 0
      THEN _stats.total_occupied_minutes / (_operating_minutes * _station_count) ELSE 0 END,
    _session_fnb + _counter_fnb, _counter_fnb + _counter_inv, now()
  ) ON CONFLICT (tenant_id, metric_date) DO UPDATE SET
    total_revenue = EXCLUDED.total_revenue, total_sessions = EXCLUDED.total_sessions,
    paid_sessions = EXCLUDED.paid_sessions, free_sessions = EXCLUDED.free_sessions,
    avg_session_value = EXCLUDED.avg_session_value, avg_session_duration = EXCLUDED.avg_session_duration,
    time_revenue = EXCLUDED.time_revenue, service_revenue = EXCLUDED.service_revenue,
    unique_customers = EXCLUDED.unique_customers, new_customers = EXCLUDED.new_customers,
    returning_customers = EXCLUDED.returning_customers, total_discounts = EXCLUDED.total_discounts,
    total_tax = EXCLUDED.total_tax, total_occupied_minutes = EXCLUDED.total_occupied_minutes,
    total_available_minutes = EXCLUDED.total_available_minutes, avg_occupancy_rate = EXCLUDED.avg_occupancy_rate,
    fnb_revenue = EXCLUDED.fnb_revenue, counter_revenue = EXCLUDED.counter_revenue,
    computed_at = now();
END;
$function$;

CREATE OR REPLACE FUNCTION public.rollup_hourly(p_tenant_id uuid, p_date date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _station_count int;
  _tz text := venue_timezone(p_tenant_id);
  _from timestamptz := venue_day_start(p_tenant_id, p_date);
BEGIN
  SELECT count(*) INTO _station_count FROM stations WHERE tenant_id = p_tenant_id;

  INSERT INTO hourly_metrics (
    tenant_id, metric_hour, revenue, session_count,
    occupied_minutes, available_minutes, day_of_week, hour_of_day
  )
  SELECT p_tenant_id, h.hour_ts,
    -- Each bill once: in the hour its session started (as the daily total), plus counter sales.
    COALESCE((SELECT SUM(b.total_charged) FROM sessions b
               WHERE b.tenant_id = p_tenant_id AND b.status = 'completed'
                 AND b.started_at >= h.hour_ts AND b.started_at < h.hour_ts + interval '1 hour'), 0)
    + COALESCE((SELECT SUM(o.line_total) FROM session_orders o
                 WHERE o.tenant_id = p_tenant_id AND o.session_id IS NULL
                   AND COALESCE(o.ordered_at, o.created_at) >= h.hour_ts
                   AND COALESCE(o.ordered_at, o.created_at) < h.hour_ts + interval '1 hour'), 0)
    + COALESCE((SELECT SUM(i.total) FROM invoices i
                 WHERE i.tenant_id = p_tenant_id AND i.session_id IS NULL AND i.status IN ('paid', 'issued')
                   AND i.created_at >= h.hour_ts AND i.created_at < h.hour_ts + interval '1 hour'), 0),
    COUNT(s.id),
    COALESCE(SUM(
      EXTRACT(EPOCH FROM (LEAST(s.ended_at, h.hour_ts + interval '1 hour') - GREATEST(s.started_at, h.hour_ts))) / 60
    ) FILTER (WHERE s.started_at < h.hour_ts + interval '1 hour' AND s.ended_at > h.hour_ts), 0),
    60.0 * _station_count,
    EXTRACT(dow FROM h.hour_ts AT TIME ZONE _tz)::smallint,
    EXTRACT(hour FROM h.hour_ts AT TIME ZONE _tz)::smallint
  FROM generate_series(_from, _from + interval '23 hours', interval '1 hour') AS h(hour_ts)
  LEFT JOIN sessions s ON s.tenant_id = p_tenant_id AND s.status = 'completed'
    AND s.started_at < h.hour_ts + interval '1 hour' AND s.ended_at > h.hour_ts
  GROUP BY h.hour_ts
  ON CONFLICT (tenant_id, metric_hour) DO UPDATE SET
    revenue = EXCLUDED.revenue, session_count = EXCLUDED.session_count,
    occupied_minutes = EXCLUDED.occupied_minutes, available_minutes = EXCLUDED.available_minutes,
    day_of_week = EXCLUDED.day_of_week, hour_of_day = EXCLUDED.hour_of_day, computed_at = now();
END;
$function$;

-- Shift totals include counter sales made during the shift (same cash drawer).
CREATE OR REPLACE FUNCTION public.shift_summary(p_shift_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v shifts;
  _to timestamptz;
  r jsonb;
BEGIN
  SELECT * INTO v FROM shifts WHERE id = p_shift_id AND tenant_id = get_my_tenant_id();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Shift not found';
  END IF;
  _to := coalesce(v.ended_at, now());

  WITH billed AS (
    SELECT s.id, s.total_charged, s.discount_amount, s.payment_method::text AS pm,
           s.payment_reference AS ref, s.duration_minutes
      FROM sessions s
     WHERE s.tenant_id = v.tenant_id
       AND s.status = 'completed'
       AND s.ended_at >= v.started_at
       AND s.ended_at < _to
  ),
  counter AS (
    SELECT coalesce(o.payment_method::text, 'other') AS pm, o.line_total AS amount, true AS fnb
      FROM session_orders o
     WHERE o.tenant_id = v.tenant_id AND o.session_id IS NULL
       AND coalesce(o.ordered_at, o.created_at) >= v.started_at
       AND coalesce(o.ordered_at, o.created_at) < _to
    UNION ALL
    SELECT coalesce(i.payment_method::text, 'other'), i.total, false
      FROM invoices i
     WHERE i.tenant_id = v.tenant_id AND i.session_id IS NULL AND i.status IN ('paid', 'issued')
       AND i.created_at >= v.started_at AND i.created_at < _to
  ),
  split AS (
    SELECT b.id FROM billed b WHERE b.pm = 'other' AND coalesce(b.ref, '') LIKE '%+%'
  ),
  money AS (
    -- each part of a split bill ("Cash ₹20.00 + UPI ₹32.48") under its own method
    SELECT lower(m[1]) AS method, replace(m[2], ',', '')::numeric AS amount
      FROM billed b
      JOIN split sp ON sp.id = b.id,
           regexp_matches(b.ref, '(cash|upi|card)[^0-9]*([0-9][0-9,]*(?:\.[0-9]+)?)', 'gi') AS m
    UNION ALL
    SELECT b.pm, b.total_charged FROM billed b WHERE b.id NOT IN (SELECT id FROM split)
    UNION ALL
    SELECT c.pm, c.amount FROM counter c
  ),
  moments AS (
    SELECT v.started_at AS t
    UNION
    SELECT x.started_at FROM sessions x
     WHERE x.tenant_id = v.tenant_id AND x.started_at >= v.started_at AND x.started_at < _to
  ),
  peak AS (
    SELECT coalesce(max((
      SELECT count(*) FROM sessions y
       WHERE y.tenant_id = v.tenant_id
         AND y.status IN ('active', 'paused', 'completed')
         AND y.started_at <= mo.t
         AND coalesce(y.ended_at, now()) > mo.t
    )), 0) AS n
      FROM moments mo
  )
  SELECT jsonb_build_object(
    'shift_id', v.id,
    'status', v.status,
    'staff_name', v.staff_name,
    'started_at', v.started_at,
    'ended_at', v.ended_at,
    'total_sessions', (SELECT count(*) FROM billed),
    'total_revenue', (SELECT coalesce(sum(total_charged), 0) FROM billed)
                     + (SELECT coalesce(sum(amount), 0) FROM counter),
    'counter_revenue', (SELECT coalesce(sum(amount), 0) FROM counter),
    'total_fnb_revenue', (SELECT coalesce(sum(o.line_total), 0)
                            FROM session_orders o JOIN billed b ON b.id = o.session_id)
                         + (SELECT coalesce(sum(amount), 0) FROM counter WHERE fnb),
    'total_discount', (SELECT coalesce(sum(discount_amount), 0) FROM billed),
    'cash_collected', (SELECT coalesce(sum(amount), 0) FROM money WHERE method = 'cash'),
    'upi_collected', (SELECT coalesce(sum(amount), 0) FROM money WHERE method = 'upi'),
    'card_collected', (SELECT coalesce(sum(amount), 0) FROM money WHERE method = 'card'),
    'other_collected', (SELECT coalesce(sum(amount), 0) FROM money WHERE method = 'other'),
    'free_sessions', (SELECT count(*) FROM billed WHERE pm = 'free'),
    'avg_session_duration_min', (SELECT round(coalesce(avg(duration_minutes), 0)::numeric, 1) FROM billed),
    'peak_occupancy', (SELECT n FROM peak)
  ) INTO r;
  RETURN r;
END;
$function$;

-- Today's numbers every 5 minutes.
SELECT cron.alter_job(
  job_id := (SELECT jobid FROM cron.job WHERE jobname = 'today-metrics-refresh'),
  schedule := '*/5 * * * *'
);

-- 6,871 hourly rows (18 Aug - 29 Sep, every venue) were still on UTC hour
-- boundaries (xx:30 India time) from before 20260929_analytics_india_days: that
-- migration added the India-hour rows but never removed these, so they doubled
-- the hourly revenue and fed UTC hours into the heatmap / peak hours. Kept in
-- backup.hourly_metrics_20261002; every day is recomputed below.
DELETE FROM public.hourly_metrics h
 WHERE extract(minute FROM h.metric_hour AT TIME ZONE public.venue_timezone(h.tenant_id)) <> 0;

-- Recompute every venue's history with the new rules.
DO $$
DECLARE
  t record;
  d date;
  _first date;
  _today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  FOR t IN SELECT id FROM public.tenants LOOP
    SELECT least(
             (SELECT min((started_at AT TIME ZONE 'Asia/Kolkata')::date) FROM public.sessions WHERE tenant_id = t.id),
             (SELECT min((coalesce(ordered_at, created_at) AT TIME ZONE 'Asia/Kolkata')::date)
                FROM public.session_orders WHERE tenant_id = t.id),
             (SELECT min((created_at AT TIME ZONE 'Asia/Kolkata')::date) FROM public.customers WHERE tenant_id = t.id),
             (SELECT min(metric_date) FROM public.daily_metrics WHERE tenant_id = t.id))
      INTO _first;
    IF _first IS NULL THEN CONTINUE; END IF;
    d := _first;
    WHILE d <= _today LOOP
      PERFORM public.rollup_daily(t.id, d);
      PERFORM public.rollup_hourly(t.id, d);
      d := d + 1;
    END LOOP;
  END LOOP;
END $$;
