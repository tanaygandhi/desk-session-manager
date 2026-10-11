-- Ending a shift records the cash counted in the drawer (QA round 3, item 8).
--
-- End shift only took a free-text note, so a shortfall couldn't be tracked.
-- shifts gets cash_counted (what staff counted) and cash_difference (counted
-- minus the cash the shift billed: negative = short, positive = over).
-- Both stay NULL when nobody counts, e.g. ended from an older app version.
--
-- end_shift gains p_cash_counted. Adding a parameter means dropping and
-- recreating the function (CREATE OR REPLACE would add an overload); it has a
-- default, so the live app's two-argument call keeps working. Execute rights
-- are put back exactly as they were: authenticated and service_role only.

ALTER TABLE public.shifts
  ADD COLUMN IF NOT EXISTS cash_counted numeric,
  ADD COLUMN IF NOT EXISTS cash_difference numeric;

ALTER TABLE public.shifts
  ADD CONSTRAINT shifts_cash_counted_check CHECK (cash_counted IS NULL OR cash_counted >= 0) NOT VALID;

DROP FUNCTION IF EXISTS public.end_shift(uuid, text);

CREATE FUNCTION public.end_shift(p_shift_id uuid, p_notes text DEFAULT NULL::text, p_cash_counted numeric DEFAULT NULL::numeric)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_shift shifts;
  s jsonb;
  v_diff numeric;
BEGIN
  SELECT * INTO v_shift FROM shifts WHERE id = p_shift_id AND tenant_id = get_my_tenant_id();
  IF NOT FOUND THEN RAISE EXCEPTION 'Shift not found'; END IF;
  IF v_shift.status != 'active' THEN RAISE EXCEPTION 'Shift is not active'; END IF;
  IF p_cash_counted IS NOT NULL AND p_cash_counted < 0 THEN
    RAISE EXCEPTION 'Counted cash can''t be negative';
  END IF;
  -- Close it first, so the totals cover exactly the shift's window.
  UPDATE shifts SET status = 'ended', ended_at = now(), notes = p_notes, updated_at = now()
   WHERE id = p_shift_id;
  s := public.shift_summary(p_shift_id);
  v_diff := CASE WHEN p_cash_counted IS NULL THEN NULL
                 ELSE round(p_cash_counted - coalesce((s ->> 'cash_collected')::numeric, 0), 2) END;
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
    peak_occupancy = (s ->> 'peak_occupancy')::int,
    cash_counted = p_cash_counted,
    cash_difference = v_diff
  WHERE id = p_shift_id;
  RETURN (s || jsonb_build_object(
    'duration_hours',
    round((extract(epoch FROM ((s ->> 'ended_at')::timestamptz - (s ->> 'started_at')::timestamptz)) / 3600)::numeric, 1),
    'cash_counted', p_cash_counted,
    'cash_difference', v_diff
  ))::json;
END;
$function$;

REVOKE ALL ON FUNCTION public.end_shift(uuid, text, numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.end_shift(uuid, text, numeric) TO authenticated, service_role;
