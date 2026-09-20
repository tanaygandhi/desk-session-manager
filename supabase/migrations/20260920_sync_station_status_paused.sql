-- A station is occupied while it has an active OR paused session.
-- The previous sync_station_status() only freed a station when the ending
-- session's OLD status was 'active', so any session billed or voided while
-- paused left its station 'occupied' forever (the dashboard then showed a
-- phantom "Occupied" card with an empty Start-session body).
-- Applied directly to byob-prod on 2026-09-20; this file records it.
CREATE OR REPLACE FUNCTION public.sync_station_status()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.status IN ('active', 'paused') THEN
    UPDATE stations SET status = 'occupied' WHERE id = NEW.station_id;
  ELSIF TG_OP = 'UPDATE'
        AND NEW.status IN ('completed', 'cancelled')
        AND OLD.status IN ('active', 'paused') THEN
    UPDATE stations SET status = 'available'
    WHERE id = NEW.station_id
      AND NOT EXISTS (
        SELECT 1 FROM sessions s
        WHERE s.station_id = NEW.station_id
          AND s.id <> NEW.id
          AND s.status IN ('active', 'paused')
      );
  END IF;
  RETURN NEW;
END;
$function$;
