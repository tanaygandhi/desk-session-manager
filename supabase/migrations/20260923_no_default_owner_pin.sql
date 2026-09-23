-- Default owner PIN "1234".
--
-- create_tenant_with_owner gave every new venue's owner the staff PIN 1234,
-- and the workspace ID used for PIN login is just the venue name
-- ("bold-base-co-work"). Anyone who knew or guessed a venue's name could sign
-- in as its owner. On 2026-09-23 nine owner PINs were still 1234, including a
-- real venue's (Bold Base Co-Work); none had ever been used to log in.
--
-- 1. New venues: the owner's PIN row gets a random, unusable hash (a uuid
--    string, which no 4-digit PIN can match), so owner PIN login stays off
--    until the owner sets a PIN in Settings -> Staff -> Reset PIN. Owners
--    sign in with email/Google; PINs are for counter staff.
-- 2. Existing venues: the same for every active owner PIN that is still 1234
--    and has never been used to log in (so no one loses access they use).
-- 3. create_tenant_with_owner only works for the caller's own account, and is
--    no longer callable without a login (it was, with any p_user_id).

CREATE OR REPLACE FUNCTION public.create_tenant_with_owner(p_user_id uuid, p_business_name text, p_business_type text, p_city text DEFAULT NULL::text, p_billing_mode billing_mode DEFAULT 'time'::billing_mode)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  _tenant_id uuid;
  _slug text;
  _display_name text;
BEGIN
  IF p_user_id IS NULL OR p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;

  _slug := lower(regexp_replace(p_business_name, '[^a-zA-Z0-9]+', '-', 'g'));
  _slug := regexp_replace(_slug, '^-|-$', '', 'g');

  WHILE EXISTS (SELECT 1 FROM tenants WHERE slug = _slug) LOOP
    _slug := _slug || '-' || floor(random() * 1000)::text;
  END LOOP;

  SELECT COALESCE(
    raw_user_meta_data ->> 'full_name',
    raw_user_meta_data ->> 'name',
    split_part(email, '@', 1)
  ) INTO _display_name
  FROM auth.users WHERE id = p_user_id;

  INSERT INTO tenants (name, slug, business_type, billing_mode, city)
  VALUES (p_business_name, _slug, p_business_type, p_billing_mode, p_city)
  RETURNING id INTO _tenant_id;

  UPDATE profiles
  SET tenant_id = _tenant_id, display_name = _display_name, role = 'owner', terms_accepted_at = now()
  WHERE id = p_user_id AND tenant_id IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found or already onboarded';
  END IF;

  -- No usable PIN until the owner sets one (see header).
  INSERT INTO staff_pins (tenant_id, name, role, pin_hash)
  VALUES (_tenant_id, _display_name || ' (Owner)', 'owner', crypt(gen_random_uuid()::text, gen_salt('bf')));

  RETURN _tenant_id;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.create_tenant_with_owner(uuid, text, text, text, billing_mode) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_tenant_with_owner(uuid, text, text, text, billing_mode) TO authenticated;

UPDATE public.staff_pins
   SET pin_hash = extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')),
       updated_at = now()
 WHERE role = 'owner'
   AND active
   AND last_login_at IS NULL
   AND pin_hash = extensions.crypt('1234', pin_hash);
