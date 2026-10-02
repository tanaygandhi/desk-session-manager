-- Shift totals that actually count (QA 2026-10-02, C2).
--
-- The shift panel showed Revenue 0 / Sessions 0 / Cash 0 all shift, and
-- end_shift would have saved zeros too: it summed sessions WHERE shift_id =
-- the shift, but nothing ever set sessions.shift_id (0 of 177 sessions). The
-- live panel only read the shift row, which is written once, at the end.
-- end_shift also returned different field names from the ones the panel
-- reads (no started_at / ended_at / staff_name / cash_collected ...), so the
-- end-of-shift summary would show blank times and 0 cash.
--
-- Now a shift is "everything billed while it was open": one venue can only
-- have one active shift (start_shift), so windows never overlap and no
-- session needs re-tagging -- existing shifts (WAGMI's, open since 6 Sep)
-- count correctly without touching session rows.
--   * shift_summary(shift): live totals for the panel. Revenue = what was
--     billed (total_charged already includes F&B and tax; the panel used to
--     add F&B on top). Split bills ("Cash ₹20.00 + UPI ₹32.48") count each
--     part under its method. Peak occupancy = most sessions running at once.
--   * end_shift: saves those totals on the shift and returns the same shape.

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
  split AS (
    SELECT b.id FROM billed b WHERE b.pm = 'other' AND coalesce(b.ref, '') LIKE '%+%'
  ),
  money AS (
    -- each part of a split bill under its own method
    SELECT lower(m[1]) AS method, replace(m[2], ',', '')::numeric AS amount
      FROM billed b
      JOIN split sp ON sp.id = b.id,
           regexp_matches(b.ref, '(cash|upi|card)[^0-9]*([0-9][0-9,]*(?:\.[0-9]+)?)', 'gi') AS m
    UNION ALL
    SELECT b.pm, b.total_charged FROM billed b WHERE b.id NOT IN (SELECT id FROM split)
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
    'total_revenue', (SELECT coalesce(sum(total_charged), 0) FROM billed),
    'total_fnb_revenue', (SELECT coalesce(sum(o.line_total), 0)
                            FROM session_orders o JOIN billed b ON b.id = o.session_id),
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
REVOKE EXECUTE ON FUNCTION public.shift_summary(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.shift_summary(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.end_shift(p_shift_id uuid, p_notes text DEFAULT NULL::text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_shift shifts;
  s jsonb;
BEGIN
  SELECT * INTO v_shift FROM shifts WHERE id = p_shift_id AND tenant_id = get_my_tenant_id();
  IF NOT FOUND THEN RAISE EXCEPTION 'Shift not found'; END IF;
  IF v_shift.status != 'active' THEN RAISE EXCEPTION 'Shift is not active'; END IF;

  -- Close it first, so the totals cover exactly the shift's window.
  UPDATE shifts SET status = 'ended', ended_at = now(), notes = p_notes, updated_at = now()
   WHERE id = p_shift_id;
  s := public.shift_summary(p_shift_id);

  UPDATE shifts SET
    total_sessions = (s ->> 'total_sessions')::int,
    total_revenue = (s ->> 'total_revenue')::numeric,
    total_fnb_revenue = (s ->> 'total_fnb_revenue')::numeric,
    total_discount = (s ->> 'total_discount')::numeric,
    cash_collected = (s ->> 'cash_collected')::numeric,
    upi_collected = (s ->> 'upi_collected')::numeric,
    card_collected = (s ->> 'card_collected')::numeric,
    free_sessions = (s ->> 'free_sessions')::int,
    avg_session_duration_min = (s ->> 'avg_session_duration_min')::numeric,
    peak_occupancy = (s ->> 'peak_occupancy')::int
  WHERE id = p_shift_id;

  RETURN (s || jsonb_build_object(
    'duration_hours',
    round((extract(epoch FROM ((s ->> 'ended_at')::timestamptz - (s ->> 'started_at')::timestamptz)) / 3600)::numeric, 1)
  ))::json;
END;
$function$;
