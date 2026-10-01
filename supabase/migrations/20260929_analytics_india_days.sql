-- Analytics days and hours in India time (QA 2026-09-29).
--
-- The rollups cut days at UTC midnight (p_date::timestamptz), so a session
-- between 00:00 and 05:30 India time counted towards the previous day. The
-- hourly rollup also stored hour_of_day / day_of_week in UTC, and the
-- Analytics heatmap and peak-hours cards read those directly: every venue's
-- busy hours showed 5.5 h early (a 7 PM session sat at 1 PM), and the 10AM-11PM
-- filter dropped morning sessions. BYOB is India-only for now; the venue's
-- timezone column (all 'Asia/Kolkata') is honoured, defaulting to India.
--
-- Only derived tables change (daily/hourly/station/service metrics). They are
-- backed up first to backup.*_20260929 and then recomputed from sessions.

-- 1. Backups (not exposed through the API: the backup schema isn't served).
CREATE SCHEMA IF NOT EXISTS backup;
REVOKE ALL ON SCHEMA backup FROM PUBLIC, anon, authenticated;
CREATE TABLE IF NOT EXISTS backup.daily_metrics_20260929 AS TABLE public.daily_metrics;
CREATE TABLE IF NOT EXISTS backup.hourly_metrics_20260929 AS TABLE public.hourly_metrics;
CREATE TABLE IF NOT EXISTS backup.station_daily_metrics_20260929 AS TABLE public.station_daily_metrics;
CREATE TABLE IF NOT EXISTS backup.service_daily_metrics_20260929 AS TABLE public.service_daily_metrics;

-- 2. When a venue's calendar day starts.
CREATE OR REPLACE FUNCTION public.venue_day_start(p_tenant_id uuid, p_date date)
 RETURNS timestamptz
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT p_date::timestamp AT TIME ZONE COALESCE(
    (SELECT NULLIF(timezone, '') FROM tenants WHERE id = p_tenant_id), 'Asia/Kolkata');
$function$;
REVOKE ALL ON FUNCTION public.venue_day_start(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.venue_day_start(uuid, date) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.venue_timezone(p_tenant_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE((SELECT NULLIF(timezone, '') FROM tenants WHERE id = p_tenant_id), 'Asia/Kolkata');
$function$;
REVOKE ALL ON FUNCTION public.venue_timezone(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.venue_timezone(uuid) TO authenticated, service_role;

-- 3. Rollups: same as before except the day window (and hourly labels).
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

  INSERT INTO daily_metrics (
    tenant_id, metric_date, total_revenue, total_sessions, paid_sessions, free_sessions,
    avg_session_value, avg_session_duration, time_revenue, service_revenue,
    unique_customers, total_discounts, total_tax,
    total_occupied_minutes, total_available_minutes, avg_occupancy_rate, computed_at
  ) VALUES (
    p_tenant_id, p_date, _stats.total_revenue, _stats.total_sessions, _stats.paid_sessions, _stats.free_sessions,
    _stats.avg_session_value, _stats.avg_session_duration, _stats.time_revenue, _stats.service_revenue,
    _stats.unique_customers, _stats.total_discounts, _stats.total_tax,
    _stats.total_occupied_minutes, _operating_minutes * _station_count,
    CASE WHEN _operating_minutes * _station_count > 0
      THEN _stats.total_occupied_minutes / (_operating_minutes * _station_count) ELSE 0 END,
    now()
  ) ON CONFLICT (tenant_id, metric_date) DO UPDATE SET
    total_revenue = EXCLUDED.total_revenue, total_sessions = EXCLUDED.total_sessions,
    paid_sessions = EXCLUDED.paid_sessions, free_sessions = EXCLUDED.free_sessions,
    avg_session_value = EXCLUDED.avg_session_value, avg_session_duration = EXCLUDED.avg_session_duration,
    time_revenue = EXCLUDED.time_revenue, service_revenue = EXCLUDED.service_revenue,
    unique_customers = EXCLUDED.unique_customers, total_discounts = EXCLUDED.total_discounts,
    total_tax = EXCLUDED.total_tax, total_occupied_minutes = EXCLUDED.total_occupied_minutes,
    total_available_minutes = EXCLUDED.total_available_minutes, avg_occupancy_rate = EXCLUDED.avg_occupancy_rate,
    computed_at = now();
END;
$function$;

CREATE OR REPLACE FUNCTION public.rollup_station_daily(p_tenant_id uuid, p_date date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _operating_minutes numeric;
  _from timestamptz := venue_day_start(p_tenant_id, p_date);
  _to timestamptz := venue_day_start(p_tenant_id, p_date + 1);
BEGIN
  SELECT EXTRACT(EPOCH FROM (COALESCE(close_time, '23:00'::time) - COALESCE(open_time, '10:00'::time))) / 60
  INTO _operating_minutes FROM tenants WHERE id = p_tenant_id;
  _operating_minutes := COALESCE(_operating_minutes, 780);

  INSERT INTO station_daily_metrics (
    tenant_id, station_id, metric_date, station_name, station_type,
    revenue, session_count, occupied_minutes, available_minutes, occupancy_rate
  )
  SELECT p_tenant_id, st.id, p_date, st.name, dt.name,
    COALESCE(SUM(s.total_charged), 0), COUNT(s.id), COALESCE(SUM(s.duration_minutes), 0),
    _operating_minutes,
    CASE WHEN _operating_minutes > 0 THEN LEAST(COALESCE(SUM(s.duration_minutes), 0) / _operating_minutes, 1) ELSE 0 END
  FROM stations st
  JOIN device_types dt ON dt.id = st.device_type_id
  LEFT JOIN sessions s ON s.station_id = st.id AND s.status = 'completed'
    AND s.started_at >= _from AND s.started_at < _to
  WHERE st.tenant_id = p_tenant_id
  GROUP BY st.id, st.name, dt.name
  ON CONFLICT (tenant_id, station_id, metric_date) DO UPDATE SET
    station_name = EXCLUDED.station_name, station_type = EXCLUDED.station_type,
    revenue = EXCLUDED.revenue, session_count = EXCLUDED.session_count,
    occupied_minutes = EXCLUDED.occupied_minutes, available_minutes = EXCLUDED.available_minutes,
    occupancy_rate = EXCLUDED.occupancy_rate, computed_at = now();
END;
$function$;

CREATE OR REPLACE FUNCTION public.rollup_service_daily(p_tenant_id uuid, p_date date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _from timestamptz := venue_day_start(p_tenant_id, p_date);
  _to timestamptz := venue_day_start(p_tenant_id, p_date + 1);
BEGIN
  INSERT INTO service_daily_metrics (
    tenant_id, metric_date, service_name, service_category,
    times_ordered, total_quantity, total_revenue, avg_unit_price
  )
  SELECT p_tenant_id, p_date, sli.service_name, sli.service_category,
    COUNT(DISTINCT sli.session_id), SUM(sli.quantity), SUM(sli.line_total), AVG(sli.unit_price)
  FROM service_line_items sli
  JOIN sessions s ON s.id = sli.session_id
  WHERE sli.tenant_id = p_tenant_id AND s.status = 'completed'
    AND s.started_at >= _from AND s.started_at < _to
  GROUP BY sli.service_name, sli.service_category
  ON CONFLICT (tenant_id, metric_date, service_name) DO UPDATE SET
    service_category = EXCLUDED.service_category, times_ordered = EXCLUDED.times_ordered,
    total_quantity = EXCLUDED.total_quantity, total_revenue = EXCLUDED.total_revenue,
    avg_unit_price = EXCLUDED.avg_unit_price, computed_at = now();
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
    COALESCE(SUM(s.total_charged), 0), COUNT(s.id),
    COALESCE(SUM(
      EXTRACT(EPOCH FROM (LEAST(s.ended_at, h.hour_ts + interval '1 hour') - GREATEST(s.started_at, h.hour_ts))) / 60
    ) FILTER (WHERE s.started_at < h.hour_ts + interval '1 hour' AND s.ended_at > h.hour_ts), 0),
    60.0 * _station_count,
    -- Day and hour on the venue's clock (these were UTC).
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

CREATE OR REPLACE FUNCTION public.get_heatmap(p_tenant_id uuid, p_from date, p_to date)
 RETURNS TABLE(day_of_week smallint, hour_of_day smallint, avg_occupancy numeric, total_sessions bigint, total_revenue numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT h.day_of_week, h.hour_of_day,
    CASE WHEN SUM(h.available_minutes) > 0 THEN SUM(h.occupied_minutes) / SUM(h.available_minutes) ELSE 0 END,
    SUM(h.session_count)::bigint, SUM(h.revenue)
  FROM hourly_metrics h
  WHERE h.tenant_id = get_my_tenant_id()
    AND h.metric_hour >= venue_day_start(get_my_tenant_id(), p_from)
    AND h.metric_hour < venue_day_start(get_my_tenant_id(), p_to + 1)
  GROUP BY h.day_of_week, h.hour_of_day
  ORDER BY h.day_of_week, h.hour_of_day;
$function$;

-- 4. Scheduled refreshes use India's date (CURRENT_DATE is UTC).
SELECT cron.alter_job(jobid, command := 'SELECT public.rollup_all_tenants(((now() AT TIME ZONE ''Asia/Kolkata'')::date - 1));')
  FROM cron.job WHERE jobname = 'nightly-metrics-rollup';
SELECT cron.alter_job(jobid, command := 'SELECT public.rollup_all_tenants((now() AT TIME ZONE ''Asia/Kolkata'')::date);')
  FROM cron.job WHERE jobname = 'today-metrics-refresh';

-- 5. Recompute history on India days, and drop future hour rows labelled on the old UTC clock.
DO $$
DECLARE d date;
BEGIN
  FOR d IN SELECT generate_series(
      LEAST((SELECT min(metric_date) FROM daily_metrics),
            (SELECT min((started_at AT TIME ZONE 'Asia/Kolkata')::date) FROM sessions)),
      (now() AT TIME ZONE 'Asia/Kolkata')::date, interval '1 day')::date
  LOOP
    PERFORM public.rollup_all_tenants(d);
  END LOOP;
  DELETE FROM public.hourly_metrics
   WHERE metric_hour >= (((now() AT TIME ZONE 'Asia/Kolkata')::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata');
END $$;
