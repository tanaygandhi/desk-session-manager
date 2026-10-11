-- Bookings: must end by 23:59, and check-in only around the booked time.
-- QA round 3 (2026-10-03), item 6, plus an audit finding on 20261003_booking_checks.
--
-- 1. create_booking: booking times are clock times on one date, so a booking
--    that ran past midnight (23:30 + 60 min -> end 00:30) made OVERLAPS see a
--    range covering nearly the whole day: it "clashed" with a 10:00 booking on
--    the same station, and an "Any" request for 23:30 could find no station
--    free. Refuse those, like online booking already does (_pb_check_slot).
--    Everything else is unchanged from 20261003_booking_checks.sql.
--
-- 2. checkin_booking: it checked a booking in at any time, e.g. the day
--    before. Now only on the booking's date (venue time), from 30 minutes
--    before the start until its end. It also returns the customer's name and
--    phone so the app can open Start Session for the booked station.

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
  IF extract(epoch FROM p_start_time) / 60 + p_duration_minutes > 1439 THEN
    RAISE EXCEPTION 'A booking must end by 23:59. Book the time after midnight on the next day.';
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

CREATE OR REPLACE FUNCTION public.checkin_booking(p_booking_id uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_booking bookings;
  v_now timestamp;
BEGIN
  SELECT * INTO v_booking FROM bookings WHERE id = p_booking_id AND tenant_id = get_my_tenant_id();
  IF NOT FOUND THEN RAISE EXCEPTION 'Booking not found'; END IF;
  IF v_booking.status NOT IN ('confirmed', 'pending') THEN
    RAISE EXCEPTION 'Booking cannot be checked in (status: %)', v_booking.status;
  END IF;

  SELECT now() AT TIME ZONE coalesce(timezone, 'Asia/Kolkata') INTO v_now
    FROM tenants WHERE id = v_booking.tenant_id;
  IF v_booking.booking_date <> v_now::date THEN
    RAISE EXCEPTION 'Check-in is only on the day of the booking';
  END IF;
  IF v_booking.booking_date + v_booking.start_time - interval '30 minutes' > v_now THEN
    RAISE EXCEPTION 'Check-in opens at %, 30 minutes before the booking',
      to_char(v_booking.start_time - interval '30 minutes', 'HH24:MI');
  END IF;
  IF v_booking.end_time IS NOT NULL AND v_booking.booking_date + v_booking.end_time < v_now THEN
    RAISE EXCEPTION 'This booking has already ended';
  END IF;

  UPDATE bookings
  SET status = 'checked_in', checked_in_at = now(), updated_at = now()
  WHERE id = p_booking_id;

  RETURN json_build_object(
    'booking_id', v_booking.id,
    'checked_in_at', now(),
    'station_id', v_booking.station_id,
    'customer_name', v_booking.customer_name,
    'customer_phone', v_booking.customer_phone
  );
END;
$function$;
