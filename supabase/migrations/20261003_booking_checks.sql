-- Staff bookings: no double-booking through "Any station", no bookings in the past.
-- QA round 3 (2026-10-03), items 1 and 5.
--
-- create_booking only checked for a clash when a specific station was picked.
-- With a device type and station "Any" it inserted with no check at all, so a
-- venue with one PS5 could take a second PS5 booking for a time that PS5 was
-- already booked. It also accepted any date, e.g. 20 Sep, which went straight
-- to "Past".
--
-- Now:
--   * "Any" with a device type picks the first free station of that type (in
--     board order) and books it, so every new typed booking holds a station
--     and later checks see it. Older "Any" bookings that never got a station
--     still count against the type's capacity.
--   * No free station of that type -> 'No <type> station is free at that time'.
--   * A start more than 15 minutes ago (venue time) -> 'That time has already
--     passed'. The 15 minutes lets staff log a walk-in who just arrived.
--   * Duration must be 15 minutes to 12 hours.
--   * One booking at a time per venue (advisory lock), so two staff can't take
--     the last free station together.
-- The clash message for a picked station is unchanged; the app matches it.

CREATE OR REPLACE FUNCTION public.create_booking(
  p_customer_name text,
  p_booking_date date,
  p_start_time time without time zone,
  p_duration_minutes integer,
  p_device_type text DEFAULT NULL::text,
  p_station_id uuid DEFAULT NULL::uuid,
  p_customer_phone text DEFAULT NULL::text,
  p_customer_id uuid DEFAULT NULL::uuid,
  p_party_size integer DEFAULT 1,
  p_notes text DEFAULT NULL::text,
  p_source text DEFAULT 'walk_in'::text
)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant_id uuid;
  v_tz text;
  v_end_time time;
  v_booking bookings;
  v_station uuid := p_station_id;
  v_type text := nullif(btrim(p_device_type), '');
  v_unassigned int;
  v_free uuid[];
BEGIN
  v_tenant_id := get_my_tenant_id();
  IF v_tenant_id IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;

  IF p_booking_date IS NULL OR p_start_time IS NULL THEN
    RAISE EXCEPTION 'Pick a date and time';
  END IF;
  IF p_duration_minutes IS NULL OR p_duration_minutes < 15 OR p_duration_minutes > 720 THEN
    RAISE EXCEPTION 'Duration must be between 15 minutes and 12 hours';
  END IF;

  SELECT coalesce(timezone, 'Asia/Kolkata') INTO v_tz FROM tenants WHERE id = v_tenant_id;
  IF (p_booking_date + p_start_time) < (now() AT TIME ZONE v_tz) - interval '15 minutes' THEN
    RAISE EXCEPTION 'That time has already passed';
  END IF;

  IF v_station IS NOT NULL AND NOT EXISTS (SELECT 1 FROM stations WHERE id = v_station AND tenant_id = v_tenant_id) THEN
    RAISE EXCEPTION 'Station not found';
  END IF;

  v_end_time := p_start_time + make_interval(mins => p_duration_minutes);

  PERFORM pg_advisory_xact_lock(hashtextextended('create_booking:' || v_tenant_id::text, 0));

  IF v_station IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM bookings
       WHERE station_id = v_station
         AND tenant_id = v_tenant_id
         AND booking_date = p_booking_date
         AND status NOT IN ('cancelled', 'no_show', 'completed')
         AND (start_time, end_time) OVERLAPS (p_start_time, v_end_time)
    ) THEN
      RAISE EXCEPTION 'Station already booked for this time slot';
    END IF;
    IF v_type IS NULL THEN
      SELECT dt.name INTO v_type
        FROM stations s JOIN device_types dt ON dt.id = s.device_type_id
       WHERE s.id = v_station;
    END IF;
  ELSIF v_type IS NOT NULL THEN
    SELECT array_agg(s.id ORDER BY s.sort_order, s.name) INTO v_free
      FROM stations s JOIN device_types dt ON dt.id = s.device_type_id
     WHERE s.tenant_id = v_tenant_id
       AND lower(btrim(dt.name)) = lower(v_type)
       AND NOT EXISTS (
         SELECT 1 FROM bookings b
          WHERE b.station_id = s.id
            AND b.tenant_id = v_tenant_id
            AND b.booking_date = p_booking_date
            AND b.status NOT IN ('cancelled', 'no_show', 'completed')
            AND (b.start_time, b.end_time) OVERLAPS (p_start_time, v_end_time)
       );

    SELECT count(*) INTO v_unassigned
      FROM bookings b
     WHERE b.tenant_id = v_tenant_id
       AND b.station_id IS NULL
       AND lower(btrim(b.device_type_preference)) = lower(v_type)
       AND b.booking_date = p_booking_date
       AND b.status NOT IN ('cancelled', 'no_show', 'completed')
       AND (b.start_time, b.end_time) OVERLAPS (p_start_time, v_end_time);

    IF coalesce(array_length(v_free, 1), 0) <= v_unassigned THEN
      RAISE EXCEPTION 'No % station is free at that time', v_type;
    END IF;
    v_station := v_free[1];
  END IF;

  INSERT INTO bookings (
    tenant_id, station_id, customer_id,
    customer_name, customer_phone, party_size, device_type_preference,
    booking_date, start_time, end_time, duration_minutes,
    status, notes, source
  ) VALUES (
    v_tenant_id, v_station, p_customer_id,
    p_customer_name, p_customer_phone, p_party_size, v_type,
    p_booking_date, p_start_time, v_end_time, p_duration_minutes,
    'confirmed', p_notes, p_source
  ) RETURNING * INTO v_booking;

  RETURN json_build_object(
    'booking_id', v_booking.id,
    'date', v_booking.booking_date,
    'time', v_booking.start_time,
    'duration', v_booking.duration_minutes,
    'status', v_booking.status,
    'station_id', v_booking.station_id
  );
END;
$function$;
