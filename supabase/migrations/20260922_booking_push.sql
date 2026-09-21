-- Push alert for new online bookings. Additive: one column, one trigger.
-- The trigger fires an async HTTP call (pg_net) to the notify-booking edge
-- function and swallows every error, so a push problem can never block a
-- booking from being saved.
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

-- Shared secret the trigger presents to the edge function.
INSERT INTO public.app_secrets (name, value)
VALUES ('notify_token', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
ON CONFLICT (name) DO NOTHING;

ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS push_sent_at timestamptz;

CREATE OR REPLACE FUNCTION public.trg_booking_push()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
BEGIN
  IF NEW.source = 'online' THEN
    PERFORM net.http_post(
      url     := 'https://kjiyjftxchvzjqcvyefz.supabase.co/functions/v1/notify-booking',
      headers := jsonb_build_object(
                   'Content-Type', 'application/json',
                   'x-notify-token', (SELECT value FROM public.app_secrets WHERE name = 'notify_token')),
      body    := jsonb_build_object('booking_id', NEW.id),
      timeout_milliseconds := 5000
    );
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS booking_push ON public.bookings;
CREATE TRIGGER booking_push AFTER INSERT ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.trg_booking_push();
