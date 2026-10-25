-- Staff time off and venue closed days (2026-10-25). No payroll: who is off
-- when, and the days the venue is shut.
--
-- staff_time_off: a staff member off for a day or a run of days (leave, sick,
--   holiday, other). Owners and managers add and remove it; staff see only
--   their own.
-- staff_pins.week_off_days: fixed days off each week (0 = Sunday ... 6 =
--   Saturday, like JavaScript's getDay and Postgres's dow).
-- venue_closures: days the venue is closed. Online and staff bookings are
--   refused on them (_pb_check_slot returns 'closed'; a trigger on bookings
--   backs every other path).

CREATE TABLE IF NOT EXISTS public.staff_time_off (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  staff_id uuid NOT NULL REFERENCES public.staff_pins(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('leave', 'sick', 'holiday', 'other')),
  from_date date NOT NULL,
  to_date date NOT NULL,
  note text CHECK (note IS NULL OR char_length(note) <= 200),
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT staff_time_off_dates CHECK (to_date >= from_date AND to_date - from_date < 366)
);

CREATE INDEX IF NOT EXISTS staff_time_off_tenant_dates
  ON public.staff_time_off (tenant_id, from_date, to_date);
CREATE INDEX IF NOT EXISTS staff_time_off_staff ON public.staff_time_off (staff_id);

-- The staff member must belong to the same venue as the row.
CREATE OR REPLACE FUNCTION public._staff_in_tenant(p_staff uuid, p_tenant uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (SELECT 1 FROM staff_pins WHERE id = p_staff AND tenant_id = p_tenant);
$$;
REVOKE ALL ON FUNCTION public._staff_in_tenant(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._staff_in_tenant(uuid, uuid) TO authenticated;

ALTER TABLE public.staff_time_off ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_time_off FROM anon;

DROP POLICY IF EXISTS time_off_select ON public.staff_time_off;
CREATE POLICY time_off_select ON public.staff_time_off FOR SELECT TO authenticated
  USING (
    tenant_id = get_my_tenant_id()
    AND (get_my_role() = ANY (ARRAY['owner'::staff_role, 'manager'::staff_role]) OR staff_id = auth.uid())
  );

DROP POLICY IF EXISTS time_off_insert ON public.staff_time_off;
CREATE POLICY time_off_insert ON public.staff_time_off FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id = get_my_tenant_id()
    AND get_my_role() = ANY (ARRAY['owner'::staff_role, 'manager'::staff_role])
    AND _staff_in_tenant(staff_id, tenant_id)
  );

DROP POLICY IF EXISTS time_off_update ON public.staff_time_off;
CREATE POLICY time_off_update ON public.staff_time_off FOR UPDATE TO authenticated
  USING (
    tenant_id = get_my_tenant_id()
    AND get_my_role() = ANY (ARRAY['owner'::staff_role, 'manager'::staff_role])
  )
  WITH CHECK (
    tenant_id = get_my_tenant_id()
    AND get_my_role() = ANY (ARRAY['owner'::staff_role, 'manager'::staff_role])
    AND _staff_in_tenant(staff_id, tenant_id)
  );

DROP POLICY IF EXISTS time_off_delete ON public.staff_time_off;
CREATE POLICY time_off_delete ON public.staff_time_off FOR DELETE TO authenticated
  USING (
    tenant_id = get_my_tenant_id()
    AND get_my_role() = ANY (ARRAY['owner'::staff_role, 'manager'::staff_role])
  );

ALTER TABLE public.staff_pins
  ADD COLUMN IF NOT EXISTS week_off_days smallint[] NOT NULL DEFAULT '{}';
ALTER TABLE public.staff_pins DROP CONSTRAINT IF EXISTS staff_pins_week_off_days;
ALTER TABLE public.staff_pins ADD CONSTRAINT staff_pins_week_off_days
  CHECK (week_off_days <@ ARRAY[0, 1, 2, 3, 4, 5, 6]::smallint[]);

CREATE TABLE IF NOT EXISTS public.venue_closures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  closed_on date NOT NULL,
  reason text CHECK (reason IS NULL OR char_length(reason) <= 80),
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT venue_closures_one_per_day UNIQUE (tenant_id, closed_on)
);

ALTER TABLE public.venue_closures ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.venue_closures FROM anon;

DROP POLICY IF EXISTS closures_select ON public.venue_closures;
CREATE POLICY closures_select ON public.venue_closures FOR SELECT TO authenticated
  USING (tenant_id = get_my_tenant_id());

DROP POLICY IF EXISTS closures_insert ON public.venue_closures;
CREATE POLICY closures_insert ON public.venue_closures FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id = get_my_tenant_id()
    AND get_my_role() = ANY (ARRAY['owner'::staff_role, 'manager'::staff_role])
  );

DROP POLICY IF EXISTS closures_update ON public.venue_closures;
CREATE POLICY closures_update ON public.venue_closures FOR UPDATE TO authenticated
  USING (
    tenant_id = get_my_tenant_id()
    AND get_my_role() = ANY (ARRAY['owner'::staff_role, 'manager'::staff_role])
  )
  WITH CHECK (tenant_id = get_my_tenant_id());

DROP POLICY IF EXISTS closures_delete ON public.venue_closures;
CREATE POLICY closures_delete ON public.venue_closures FOR DELETE TO authenticated
  USING (
    tenant_id = get_my_tenant_id()
    AND get_my_role() = ANY (ARRAY['owner'::staff_role, 'manager'::staff_role])
  );

-- Every booking path: a new booking, or one moved to another day, can't land
-- on a closed day. Cancelling or checking in an existing one still works.
CREATE OR REPLACE FUNCTION public.trg_booking_not_closed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_reason text;
BEGIN
  IF NEW.status::text IN ('cancelled', 'no_show') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.booking_date IS NOT DISTINCT FROM OLD.booking_date THEN
    RETURN NEW;
  END IF;
  SELECT coalesce(nullif(btrim(reason), ''), 'closed') INTO v_reason
    FROM venue_closures
   WHERE tenant_id = NEW.tenant_id AND closed_on = NEW.booking_date;
  IF FOUND THEN
    RAISE EXCEPTION 'The venue is closed on % (%)', to_char(NEW.booking_date, 'FMDD Mon'), v_reason;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS booking_not_closed ON public.bookings;
CREATE TRIGGER booking_not_closed
  BEFORE INSERT OR UPDATE OF booking_date ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.trg_booking_not_closed();

-- The public booking page: a closed day answers 'closed' (shown as "The venue
-- is closed that day") instead of failing at the trigger.
CREATE OR REPLACE FUNCTION public._pb_check_slot(p_t tenants, p_date date, p_start time without time zone, p_duration integer)
 RETURNS text
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE
  v_now timestamp := now() AT TIME ZONE coalesce(p_t.timezone, 'Asia/Kolkata');
  v_open int := coalesce((extract(hour FROM p_t.open_time) * 60 + extract(minute FROM p_t.open_time))::int, 0);
  v_close int := coalesce((extract(hour FROM p_t.close_time) * 60 + extract(minute FROM p_t.close_time))::int, 1439);
  v_start int;
BEGIN
  IF p_date IS NULL OR p_start IS NULL OR p_duration IS NULL THEN RETURN 'bad_request'; END IF;
  IF p_duration < 30 OR p_duration > 240 OR p_duration % 15 <> 0 THEN RETURN 'bad_duration'; END IF;
  v_start := (extract(hour FROM p_start) * 60 + extract(minute FROM p_start))::int;
  IF v_start % 15 <> 0 OR extract(second FROM p_start) <> 0 THEN RETURN 'bad_time'; END IF;
  IF (p_date + p_start) < v_now + interval '15 minutes' THEN RETURN 'too_soon'; END IF;
  IF p_date > v_now::date + 14 THEN RETURN 'too_far'; END IF;
  IF EXISTS (SELECT 1 FROM venue_closures c WHERE c.tenant_id = p_t.id AND c.closed_on = p_date) THEN
    RETURN 'closed';
  END IF;
  IF v_close <= v_open THEN v_close := 1439; END IF;
  IF v_start < v_open OR v_start + p_duration > v_close OR v_start + p_duration > 1439 THEN RETURN 'outside_hours'; END IF;
  RETURN NULL;
END;
$function$;

-- The closed-day trigger only runs as a trigger; nobody calls it over the API.
REVOKE ALL ON FUNCTION public.trg_booking_not_closed() FROM PUBLIC, anon, authenticated;
