-- Multi-location: branches of one business (2026-10-01).
-- Scope: docs/scopes/2026-10-01-multi-location.md.
--
-- A branch IS a venue (tenants row), so every existing table, policy and
-- function keeps isolating by tenant_id unchanged. New:
--   * organisations + org_members group a business's branches; every existing
--     venue gets its own organisation, its owners become organisation owners.
--   * get_my_tenant_id() now means "my ACTIVE branch": a PIN-staff token's
--     tenant_id claim (unchanged) -> the x-byob-branch request header, only if
--     the caller belongs to that branch's organisation -> the home branch
--     (profiles.tenant_id, today's behaviour). The app sends the header per
--     browser tab, so each device / tab can be in a different branch.
--   * profiles_select also lets you read your own profile (it was "rows in my
--     venue", which would hide an owner's own profile while in another branch).
--   * list_my_branches() for the switcher, create_branch() for "Add branch"
--     (fresh starter setup, or a copy of an existing branch's setup).
--   * create_tenant_with_owner() also creates the organisation (new sign-ups).
--   * seed_tenant_defaults() body moved to _seed_tenant_defaults() so
--     create_branch() can seed the new branch; the public wrapper keeps its check.

-- ---------------------------------------------------------------- tables

CREATE TABLE public.organisations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.org_members (
  org_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner', 'admin')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, user_id)
);
CREATE INDEX org_members_user_id_idx ON public.org_members (user_id);

ALTER TABLE public.organisations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_members ENABLE ROW LEVEL SECURITY;
-- Read-only to users; all writes go through the functions below.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.organisations, public.org_members FROM anon, authenticated;
REVOKE ALL ON public.organisations, public.org_members FROM anon;

CREATE POLICY org_members_select ON public.org_members
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY organisations_select ON public.organisations
  FOR SELECT TO authenticated
  USING (id IN (SELECT m.org_id FROM public.org_members m WHERE m.user_id = auth.uid()));

ALTER TABLE public.tenants
  ADD COLUMN organisation_id uuid REFERENCES public.organisations(id),
  ADD COLUMN branch_color text;
CREATE INDEX tenants_organisation_id_idx ON public.tenants (organisation_id);

-- Owners may edit their venue (tenants_update), but never move it to another
-- organisation; only the functions below (running as the table owner) set it.
CREATE OR REPLACE FUNCTION public.tenants_lock_organisation()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.organisation_id IS DISTINCT FROM OLD.organisation_id
     AND current_user IN ('anon', 'authenticated') THEN
    RAISE EXCEPTION 'A branch can''t be moved to another business';
  END IF;
  RETURN NEW;
END;
$function$;
CREATE TRIGGER tenants_lock_organisation BEFORE UPDATE ON public.tenants
  FOR EACH ROW EXECUTE FUNCTION public.tenants_lock_organisation();

-- ---------------------------------------------------------------- back-fill

DO $$
DECLARE
  t record;
  _org uuid;
BEGIN
  FOR t IN SELECT id, name FROM public.tenants WHERE organisation_id IS NULL LOOP
    INSERT INTO public.organisations (name) VALUES (t.name) RETURNING id INTO _org;
    UPDATE public.tenants SET organisation_id = _org, branch_color = '#22E5FF' WHERE id = t.id;
    INSERT INTO public.org_members (org_id, user_id, role)
      SELECT _org, p.id, 'owner' FROM public.profiles p
       WHERE p.tenant_id = t.id AND p.role = 'owner'
      ON CONFLICT DO NOTHING;
  END LOOP;
END $$;

-- ---------------------------------------------------------------- active branch

/** The branch named by the x-byob-branch header, if the caller belongs to its organisation. */
CREATE OR REPLACE FUNCTION public.requested_branch_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH h AS (
    SELECT nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-byob-branch' AS v
  )
  SELECT t.id
    FROM h
    JOIN tenants t
      ON t.id = CASE WHEN h.v ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                     THEN h.v::uuid END
    JOIN org_members m ON m.org_id = t.organisation_id AND m.user_id = auth.uid();
$function$;

CREATE OR REPLACE FUNCTION public.get_my_tenant_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN public.mfa_satisfied() THEN COALESCE(
    (current_setting('request.jwt.claims', true)::jsonb ->> 'tenant_id')::uuid,
    public.requested_branch_id(),
    (SELECT tenant_id FROM profiles WHERE id = auth.uid())
  ) END;
$function$;

-- Your own profile stays readable from any branch.
DROP POLICY profiles_select ON public.profiles;
CREATE POLICY profiles_select ON public.profiles
  FOR SELECT USING (tenant_id = get_my_tenant_id() OR id = auth.uid());

-- ---------------------------------------------------------------- switcher

CREATE OR REPLACE FUNCTION public.list_my_branches()
 RETURNS TABLE (id uuid, name text, slug text, color text, business_type text, stations integer,
                live_sessions integer, is_home boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  -- slug = the branch's Workspace ID, which staff type to sign in with a PIN.
  SELECT t.id, t.name, t.slug, coalesce(t.branch_color, '#22E5FF'), t.business_type,
         (SELECT count(*)::int FROM stations s WHERE s.tenant_id = t.id),
         (SELECT count(*)::int FROM sessions s
           WHERE s.tenant_id = t.id AND s.status IN ('active', 'paused')),
         t.id = (SELECT p.tenant_id FROM profiles p WHERE p.id = auth.uid())
    FROM tenants t
   WHERE public.mfa_satisfied()
     AND t.organisation_id IN (SELECT m.org_id FROM org_members m WHERE m.user_id = auth.uid())
   ORDER BY t.created_at, t.name;
$function$;

-- ---------------------------------------------------------------- starter setup

-- Body of seed_tenant_defaults (20260929_seed_starter_prices.sql), unchanged,
-- minus the caller check. Not callable by users.
CREATE OR REPLACE FUNCTION public._seed_tenant_defaults(p_tenant_id uuid, p_business_type text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _cat_id uuid;
BEGIN
  IF p_business_type = 'gaming' THEN
    INSERT INTO device_types (tenant_id, name, icon, sort_order) VALUES
      (p_tenant_id, 'PS5', 'Gamepad2', 1),
      (p_tenant_id, 'PC', 'Monitor', 2),
      (p_tenant_id, 'Racing Rig', 'Car', 3);

    INSERT INTO rate_cards (tenant_id, label, description, price_per_unit, unit, sort_order,
                            applicable_device_types, is_happy_hour, happy_hour_days, happy_hour_start, happy_hour_end) VALUES
      (p_tenant_id, 'Regular 60', 'Standard hourly rate', 150, 'per hour', 1, ARRAY['PS5','PC'], false, NULL, NULL, NULL),
      (p_tenant_id, 'Regular 30', 'Half-hour rate', 80, 'per 30 min', 2, ARRAY['PS5','PC'], false, NULL, NULL, NULL),
      (p_tenant_id, 'Happy Hour', 'Weekday 10AM-1PM discount', 100, 'per hour', 3, ARRAY['PS5','PC'], true, ARRAY[1,2,3,4,5], 10, 13),
      (p_tenant_id, 'Rig 30 min', 'Racing Rig - 30 min slot', 150, 'fixed', 4, ARRAY['Racing Rig'], false, NULL, NULL, NULL),
      (p_tenant_id, 'Rig 1 hr', 'Racing Rig - 1 hour slot', 250, 'fixed', 5, ARRAY['Racing Rig'], false, NULL, NULL, NULL),
      (p_tenant_id, 'Rig 1.5 hr', 'Racing Rig - 1.5 hour slot', 350, 'fixed', 6, ARRAY['Racing Rig'], false, NULL, NULL, NULL),
      (p_tenant_id, 'Rig 2 hr', 'Racing Rig - 2 hour slot', 450, 'fixed', 7, ARRAY['Racing Rig'], false, NULL, NULL, NULL);

  ELSIF p_business_type = 'barber' THEN
    INSERT INTO device_types (tenant_id, name, icon, sort_order) VALUES
      (p_tenant_id, 'Chair', 'Scissors', 1);

    INSERT INTO service_categories (tenant_id, name, sort_order) VALUES (p_tenant_id, 'Hair', 1) RETURNING id INTO _cat_id;
    INSERT INTO services (tenant_id, category_id, name, price, estimated_minutes, sort_order, applicable_device_types) VALUES
      (p_tenant_id, _cat_id, 'Haircut', 150, 30, 1, ARRAY['Chair']),
      (p_tenant_id, _cat_id, 'Hair + Wash', 250, 45, 2, ARRAY['Chair']),
      (p_tenant_id, _cat_id, 'Hair Color', 800, 60, 5, ARRAY['Chair']);

    INSERT INTO service_categories (tenant_id, name, sort_order) VALUES (p_tenant_id, 'Beard', 2) RETURNING id INTO _cat_id;
    INSERT INTO services (tenant_id, category_id, name, price, estimated_minutes, sort_order, applicable_device_types) VALUES
      (p_tenant_id, _cat_id, 'Beard Trim', 100, 15, 3, ARRAY['Chair']),
      (p_tenant_id, _cat_id, 'Clean Shave', 80, 20, 4, ARRAY['Chair']);

    INSERT INTO service_categories (tenant_id, name, sort_order) VALUES (p_tenant_id, 'Spa', 3) RETURNING id INTO _cat_id;
    INSERT INTO services (tenant_id, category_id, name, price, estimated_minutes, sort_order, applicable_device_types) VALUES
      (p_tenant_id, _cat_id, 'Head Massage', 200, 20, 6, ARRAY['Chair']),
      (p_tenant_id, _cat_id, 'Facial', 500, 30, 7, ARRAY['Chair']);

  ELSIF p_business_type = 'coworking' THEN
    INSERT INTO device_types (tenant_id, name, icon, sort_order) VALUES
      (p_tenant_id, 'Desk', 'Monitor', 1),
      (p_tenant_id, 'Meeting Room', 'Building2', 2);

    INSERT INTO rate_cards (tenant_id, label, description, price_per_unit, unit, sort_order, applicable_device_types) VALUES
      (p_tenant_id, 'Hot Desk - Hourly', 'Per hour desk usage', 100, 'per hour', 1, ARRAY['Desk']),
      (p_tenant_id, 'Hot Desk - Day Pass', 'Full day access', 500, 'fixed', 2, ARRAY['Desk']),
      (p_tenant_id, 'Meeting Room', 'Per hour room rental', 400, 'per hour', 3, ARRAY['Meeting Room']);

  ELSIF p_business_type = 'spa' THEN
    INSERT INTO device_types (tenant_id, name, icon, sort_order) VALUES
      (p_tenant_id, 'Treatment Room', 'Heart', 1);

    INSERT INTO service_categories (tenant_id, name, sort_order) VALUES (p_tenant_id, 'Massage', 1) RETURNING id INTO _cat_id;
    INSERT INTO services (tenant_id, category_id, name, price, estimated_minutes, sort_order, applicable_device_types) VALUES
      (p_tenant_id, _cat_id, 'Swedish Massage', 1500, 60, 1, ARRAY['Treatment Room']),
      (p_tenant_id, _cat_id, 'Deep Tissue', 1800, 60, 2, ARRAY['Treatment Room']),
      (p_tenant_id, _cat_id, 'Aromatherapy', 1600, 45, 3, ARRAY['Treatment Room']);

    INSERT INTO service_categories (tenant_id, name, sort_order) VALUES (p_tenant_id, 'Facial', 2) RETURNING id INTO _cat_id;
    INSERT INTO services (tenant_id, category_id, name, price, estimated_minutes, sort_order, applicable_device_types) VALUES
      (p_tenant_id, _cat_id, 'Classic Facial', 1200, 45, 4, ARRAY['Treatment Room']);

  ELSIF p_business_type = 'repair' THEN
    INSERT INTO device_types (tenant_id, name, icon, sort_order) VALUES
      (p_tenant_id, 'Service Bay', 'Wrench', 1);

    INSERT INTO service_categories (tenant_id, name, sort_order) VALUES (p_tenant_id, 'Service', 1) RETURNING id INTO _cat_id;
    INSERT INTO services (tenant_id, category_id, name, price, estimated_minutes, sort_order, applicable_device_types) VALUES
      (p_tenant_id, _cat_id, 'Express Service', 500, 30, 1, ARRAY['Service Bay']),
      (p_tenant_id, _cat_id, 'Battery Jump Start', 300, 15, 2, ARRAY['Service Bay']),
      (p_tenant_id, _cat_id, 'Oil Refill', 400, 20, 3, ARRAY['Service Bay']);

    INSERT INTO service_categories (tenant_id, name, sort_order) VALUES (p_tenant_id, 'Add-ons', 2) RETURNING id INTO _cat_id;
    INSERT INTO services (tenant_id, category_id, name, price, estimated_minutes, sort_order, applicable_device_types) VALUES
      (p_tenant_id, _cat_id, 'Warranty Extension', 1000, 5, 4, ARRAY['Service Bay']);

  ELSE
    INSERT INTO device_types (tenant_id, name, icon, sort_order) VALUES
      (p_tenant_id, 'Station', 'LayoutGrid', 1);
  END IF;

  INSERT INTO module_config (tenant_id, modules) VALUES (
    p_tenant_id,
    '[{"key":"stations","enabled":true},{"key":"sessions","enabled":true},{"key":"bookings","enabled":true},{"key":"fnb","enabled":false},{"key":"analytics","enabled":true},{"key":"invoices","enabled":true},{"key":"staff","enabled":true}]'::jsonb
  );
END;
$function$;
REVOKE EXECUTE ON FUNCTION public._seed_tenant_defaults(uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.seed_tenant_defaults(p_tenant_id uuid, p_business_type text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Only the venue's own owner, right after create_tenant_with_owner.
  IF p_tenant_id IS NULL
     OR p_tenant_id IS DISTINCT FROM get_my_tenant_id()
     OR get_my_role() IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
  PERFORM public._seed_tenant_defaults(p_tenant_id, p_business_type);
END;
$function$;

-- ---------------------------------------------------------------- new sign-ups

CREATE OR REPLACE FUNCTION public.create_tenant_with_owner(p_user_id uuid, p_business_name text, p_business_type text, p_city text DEFAULT NULL::text, p_billing_mode billing_mode DEFAULT 'time'::billing_mode)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  _tenant_id uuid;
  _org_id uuid;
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

  -- Every business is an organisation; this venue is its first branch.
  INSERT INTO organisations (name) VALUES (p_business_name) RETURNING id INTO _org_id;

  INSERT INTO tenants (name, slug, business_type, billing_mode, city, organisation_id, branch_color)
  VALUES (p_business_name, _slug, p_business_type, p_billing_mode, p_city, _org_id, '#22E5FF')
  RETURNING id INTO _tenant_id;

  UPDATE profiles
  SET tenant_id = _tenant_id, display_name = _display_name, role = 'owner', terms_accepted_at = now()
  WHERE id = p_user_id AND tenant_id IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found or already onboarded';
  END IF;

  INSERT INTO org_members (org_id, user_id, role) VALUES (_org_id, p_user_id, 'owner');

  -- No usable PIN until the owner sets one (see header).
  INSERT INTO staff_pins (tenant_id, name, role, pin_hash)
  VALUES (_tenant_id, _display_name || ' (Owner)', 'owner', crypt(gen_random_uuid()::text, gen_salt('bf')));

  RETURN _tenant_id;
END;
$function$;

-- ---------------------------------------------------------------- add a branch

/**
 * Creates a branch in the caller's organisation (organisation owners only).
 * p_copy_from = an existing branch of the same organisation: copies its
 * settings (tax, GSTIN, hours, happy hour, loyalty rules, plan limits), device
 * types, stations, rate cards, services, F&B menu, modules and membership
 * plans. Customers, sessions, invoices, coupons, staff PINs, address and the
 * booking link are NOT copied. NULL = the starter setup for p_business_type.
 * Each branch gets its own invoice series (prefix from its initials).
 */
CREATE OR REPLACE FUNCTION public.create_branch(p_name text, p_business_type text,
  p_billing_mode billing_mode DEFAULT 'time', p_copy_from uuid DEFAULT NULL)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _org uuid;
  _name text := btrim(coalesce(p_name, ''));
  _src tenants%ROWTYPE;
  _id uuid;
  _slug text;
  _prefix text;
  _n int;
  _color text;
  _owner text;
  _palette text[] := ARRAY['#22E5FF', '#FF4FD8', '#B6FF3B', '#FFC53D', '#B794FF', '#FF6B6B'];
  r record;
  _new_cat uuid;
BEGIN
  IF _uid IS NULL OR NOT public.mfa_satisfied() THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;

  -- The organisation of the caller's home branch, which they must own.
  SELECT t.organisation_id INTO _org
    FROM profiles p JOIN tenants t ON t.id = p.tenant_id
   WHERE p.id = _uid;
  IF _org IS NULL OR NOT EXISTS (
    SELECT 1 FROM org_members m WHERE m.org_id = _org AND m.user_id = _uid AND m.role = 'owner'
  ) THEN
    RAISE EXCEPTION 'Only the business owner can add a branch';
  END IF;

  IF length(_name) = 0 OR length(_name) > 80 THEN
    RAISE EXCEPTION 'Branch name must be 1-80 characters';
  END IF;

  IF p_copy_from IS NOT NULL THEN
    SELECT * INTO _src FROM tenants WHERE id = p_copy_from AND organisation_id = _org;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'That branch is not part of your business';
    END IF;
  END IF;

  _slug := regexp_replace(lower(regexp_replace(_name, '[^a-zA-Z0-9]+', '-', 'g')), '^-|-$', '', 'g');
  IF _slug = '' THEN _slug := 'branch'; END IF;
  WHILE EXISTS (SELECT 1 FROM tenants WHERE slug = _slug) LOOP
    _slug := _slug || '-' || floor(random() * 1000)::text;
  END LOOP;

  -- Invoice prefix from the name's initials ("WAGMI Indiranagar" -> "WI"),
  -- unique within the business so two branches never share a series.
  _prefix := upper(left(regexp_replace(initcap(_name), '[^A-Z0-9]', '', 'g'), 4));
  IF _prefix = '' THEN _prefix := 'BR'; END IF;
  _n := 1;
  WHILE EXISTS (SELECT 1 FROM tenants WHERE organisation_id = _org
                 AND invoice_prefix = CASE WHEN _n = 1 THEN _prefix ELSE _prefix || _n END) LOOP
    _n := _n + 1;
  END LOOP;
  IF _n > 1 THEN _prefix := _prefix || _n; END IF;

  SELECT _palette[1 + (count(*) % array_length(_palette, 1))] INTO _color
    FROM tenants WHERE organisation_id = _org;

  IF p_copy_from IS NULL THEN
    INSERT INTO tenants (name, slug, business_type, billing_mode, organisation_id, branch_color, invoice_prefix)
    VALUES (_name, _slug, coalesce(p_business_type, 'other'), coalesce(p_billing_mode, 'time'), _org, _color, _prefix)
    RETURNING id INTO _id;
    PERFORM public._seed_tenant_defaults(_id, coalesce(p_business_type, 'other'));
  ELSE
    INSERT INTO tenants (name, slug, business_type, billing_mode, organisation_id, branch_color,
                         invoice_prefix, contact_phone, contact_email, currency, tax_rate, tax_label,
                         tax_enabled, gstin, timezone, open_time, close_time, happy_hour_enabled,
                         happy_hour_start, happy_hour_end, happy_hour_days, subscription_tier,
                         max_stations, loyalty_enabled, points_per_rupee, points_redemption_value,
                         min_redeem_points, grace_period_minutes)
    VALUES (_name, _slug, _src.business_type, _src.billing_mode, _org, _color, _prefix,
            _src.contact_phone, _src.contact_email, _src.currency, _src.tax_rate, _src.tax_label,
            _src.tax_enabled, _src.gstin, _src.timezone, _src.open_time, _src.close_time,
            _src.happy_hour_enabled, _src.happy_hour_start, _src.happy_hour_end, _src.happy_hour_days,
            _src.subscription_tier, _src.max_stations, _src.loyalty_enabled, _src.points_per_rupee,
            _src.points_redemption_value, _src.min_redeem_points, _src.grace_period_minutes)
    RETURNING id INTO _id;

    INSERT INTO device_types (tenant_id, name, icon, color, sort_order)
      SELECT _id, name, icon, color, sort_order FROM device_types WHERE tenant_id = _src.id;

    INSERT INTO stations (tenant_id, name, device_type_id, sort_order, billing_mode, advance_amount)
      SELECT _id, s.name, nd.id, s.sort_order, s.billing_mode, s.advance_amount
        FROM stations s
        JOIN device_types od ON od.id = s.device_type_id
        JOIN device_types nd ON nd.tenant_id = _id AND nd.name = od.name
       WHERE s.tenant_id = _src.id;

    INSERT INTO rate_cards (tenant_id, label, description, price_per_unit, unit, applicable_device_types,
                            is_happy_hour, sort_order, active, multiplayer_enabled, max_players,
                            extra_player_price, happy_hour_days, happy_hour_start, happy_hour_end,
                            tiered_pricing_enabled, tier_after_blocks, tier_discounted_price,
                            day_player_pricing, grace_period_minutes)
      SELECT _id, label, description, price_per_unit, unit, applicable_device_types, is_happy_hour,
             sort_order, active, multiplayer_enabled, max_players, extra_player_price, happy_hour_days,
             happy_hour_start, happy_hour_end, tiered_pricing_enabled, tier_after_blocks,
             tier_discounted_price, day_player_pricing, grace_period_minutes
        FROM rate_cards WHERE tenant_id = _src.id;

    FOR r IN SELECT * FROM service_categories WHERE tenant_id = _src.id LOOP
      INSERT INTO service_categories (tenant_id, name, sort_order)
        VALUES (_id, r.name, r.sort_order) RETURNING id INTO _new_cat;
      INSERT INTO services (tenant_id, category_id, name, description, price, tax_rate,
                            estimated_minutes, active, sort_order, applicable_device_types)
        SELECT _id, _new_cat, name, description, price, tax_rate, estimated_minutes, active,
               sort_order, applicable_device_types
          FROM services WHERE tenant_id = _src.id AND category_id = r.id;
    END LOOP;
    INSERT INTO services (tenant_id, category_id, name, description, price, tax_rate,
                          estimated_minutes, active, sort_order, applicable_device_types)
      SELECT _id, NULL, name, description, price, tax_rate, estimated_minutes, active, sort_order,
             applicable_device_types
        FROM services WHERE tenant_id = _src.id AND category_id IS NULL;

    INSERT INTO service_menu (tenant_id, name, category, price, duration_minutes, active, sort_order)
      SELECT _id, name, category, price, duration_minutes, active, sort_order
        FROM service_menu WHERE tenant_id = _src.id;

    FOR r IN SELECT * FROM fnb_categories WHERE tenant_id = _src.id LOOP
      INSERT INTO fnb_categories (tenant_id, name, sort_order)
        VALUES (_id, r.name, r.sort_order) RETURNING id INTO _new_cat;
      -- Stock is per branch: copied items start with no stock count.
      INSERT INTO fnb_items (tenant_id, category_id, name, price, stock, active, sort_order)
        SELECT _id, _new_cat, name, price, NULL, active, sort_order
          FROM fnb_items WHERE tenant_id = _src.id AND category_id = r.id;
    END LOOP;

    INSERT INTO module_config (tenant_id, modules)
      SELECT _id, modules FROM module_config WHERE tenant_id = _src.id;
    IF NOT FOUND THEN
      INSERT INTO module_config (tenant_id, modules) VALUES (_id,
        '[{"key":"stations","enabled":true},{"key":"sessions","enabled":true},{"key":"bookings","enabled":true},{"key":"fnb","enabled":false},{"key":"analytics","enabled":true},{"key":"invoices","enabled":true},{"key":"staff","enabled":true}]'::jsonb);
    END IF;

    INSERT INTO membership_plans (tenant_id, name, description, price, duration_days, discount_percent,
                                  points_multiplier, free_hours_per_month, priority_booking,
                                  fnb_discount_percent, benefits_json, active, sort_order)
      SELECT _id, name, description, price, duration_days, discount_percent, points_multiplier,
             free_hours_per_month, priority_booking, fnb_discount_percent, benefits_json, active, sort_order
        FROM membership_plans WHERE tenant_id = _src.id;
  END IF;

  -- The owner appears on the branch's Staff page, like a new venue's owner.
  SELECT coalesce(display_name, 'Owner') INTO _owner FROM profiles WHERE id = _uid;
  INSERT INTO staff_pins (tenant_id, name, role, pin_hash)
  VALUES (_id, _owner || ' (Owner)', 'owner', crypt(gen_random_uuid()::text, gen_salt('bf')));

  RETURN _id;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.create_branch(text, text, billing_mode, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_branch(text, text, billing_mode, uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.list_my_branches() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_my_branches() TO authenticated;
