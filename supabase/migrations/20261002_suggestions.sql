-- Suggestions box (2026-10-02).
--
-- Anyone signed in (owners, and staff on a PIN) can send the BYOB team an
-- idea / problem / praise from the app. Stored here (the record), also sent to
-- PostHog as `suggestion_submitted` for easy reading.
--
-- Users only ever INSERT through submit_suggestion() (validated, 10 per hour
-- per login, venue / author / role filled in by the database) and can read
-- back only their own. The BYOB team reads the whole table (Supabase table
-- editor / SQL) -- venues can't see each other's, or their staff's.

CREATE TABLE public.suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  author_name text,
  author_role text,
  category text NOT NULL CHECK (category IN ('idea', 'problem', 'praise', 'other')),
  message text NOT NULL CHECK (char_length(btrim(message)) BETWEEN 3 AND 2000),
  screen text CHECK (screen IS NULL OR char_length(screen) <= 60),
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'read', 'planned', 'done', 'wont_do')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX suggestions_created_at_idx ON public.suggestions (created_at DESC);
CREATE INDEX suggestions_user_recent_idx ON public.suggestions (user_id, created_at DESC);

ALTER TABLE public.suggestions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.suggestions FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.suggestions FROM authenticated;

CREATE POLICY suggestions_select_own ON public.suggestions
  FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.submit_suggestion(p_category text, p_message text,
  p_screen text DEFAULT NULL)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _tenant uuid := public.get_my_tenant_id();
  _message text := btrim(coalesce(p_message, ''));
  _claims jsonb := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb);
  _name text;
  _id uuid;
BEGIN
  IF _uid IS NULL OR _tenant IS NULL THEN
    RAISE EXCEPTION 'Sign in to send a suggestion';
  END IF;
  IF p_category IS NULL OR p_category NOT IN ('idea', 'problem', 'praise', 'other') THEN
    RAISE EXCEPTION 'Pick what kind of suggestion this is';
  END IF;
  IF char_length(_message) < 3 THEN
    RAISE EXCEPTION 'Write a few words first';
  END IF;
  IF char_length(_message) > 2000 THEN
    RAISE EXCEPTION 'Keep it under 2,000 characters';
  END IF;
  IF (SELECT count(*) FROM suggestions
       WHERE user_id = _uid AND created_at > now() - interval '1 hour') >= 10 THEN
    RAISE EXCEPTION 'You''ve sent a lot of suggestions in the last hour. Try again a bit later.';
  END IF;

  SELECT coalesce(
           nullif(btrim(p.display_name), ''),
           nullif(btrim(_claims -> 'user_metadata' ->> 'staff_name'), ''),
           _claims ->> 'email')
    INTO _name
    FROM (SELECT 1) one
    LEFT JOIN profiles p ON p.id = _uid;

  INSERT INTO suggestions (tenant_id, user_id, author_name, author_role, category, message, screen)
  VALUES (_tenant, _uid, left(_name, 120), public.get_my_role()::text, p_category, _message,
          nullif(left(btrim(coalesce(p_screen, '')), 60), ''))
  RETURNING id INTO _id;
  RETURN _id;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.submit_suggestion(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_suggestion(text, text, text) TO authenticated;
