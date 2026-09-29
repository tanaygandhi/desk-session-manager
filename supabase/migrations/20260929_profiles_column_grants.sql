-- Users can edit only their own name and photo (found 2026-09-29).
--
-- profiles_update let a signed-in user change any column of their own row,
-- including role and tenant_id. Moving to another venue was already blocked
-- (the SELECT policy rejects the new row), but a same-venue role change was
-- not: a future manager/staff *account* could have made itself owner. Today
-- every account is an owner (staff sign in with PINs), so nothing was exposed.
--
-- Profiles are created by handle_new_user and venues/roles by
-- create_tenant_with_owner -- both SECURITY DEFINER, unaffected. The app only
-- writes display_name (onboarding); avatar_url is kept for a future photo edit.

REVOKE INSERT, UPDATE ON public.profiles FROM anon, authenticated;
GRANT UPDATE (display_name, avatar_url) ON public.profiles TO authenticated;
