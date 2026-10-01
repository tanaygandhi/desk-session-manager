-- Two-factor authentication (authenticator app / TOTP), enforced by the database.
--
-- Supabase Auth issues an "aal2" session only after a TOTP code is verified.
-- Once a user has a verified factor, a password-only (aal1) session must not be
-- able to read or change venue data -- otherwise a stolen password still opens
-- everything through the API, whatever the app's screens do.
--
-- Every tenant-scoped RLS policy (109) and SECURITY DEFINER function (48) goes
-- through get_my_tenant_id(). It now returns NULL -- "no venue" -- for a user
-- who has 2FA set up but whose session hasn't passed it. That fails closed
-- everywhere at once. Users without a verified factor (today: everyone), staff
-- PIN sessions and service-role callers are unaffected.
--
-- Who must set 2FA up (owners) and when is decided in the app
-- (src/features/auth/mfa.ts): forcing enrolment from the database would lock
-- out a venue whose owner hasn't enrolled yet.

CREATE OR REPLACE FUNCTION public.mfa_satisfied()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT coalesce((current_setting('request.jwt.claims', true)::jsonb ->> 'aal') = 'aal2', false)
      OR NOT EXISTS (
        SELECT 1 FROM auth.mfa_factors f
         WHERE f.user_id = auth.uid() AND f.status = 'verified'
      );
$function$;

REVOKE ALL ON FUNCTION public.mfa_satisfied() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mfa_satisfied() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_my_tenant_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN public.mfa_satisfied() THEN COALESCE(
    (current_setting('request.jwt.claims', true)::jsonb ->> 'tenant_id')::uuid,
    (SELECT tenant_id FROM profiles WHERE id = auth.uid())
  ) END;
$function$;
