-- Branch name, separate from the business name (2026-10-01).
--
-- tenants.name stays the business name (receipts, invoices); tenants.branch_name
-- says which location this is ("Indiranagar"). Set in Settings -> Business
-- Profile and by "Add branch". The switcher shows branch_name, else name.
-- NULL for every existing venue, so nothing changes until an owner sets one.

ALTER TABLE public.tenants
  ADD COLUMN branch_name text CHECK (branch_name IS NULL OR char_length(branch_name) <= 80);

DROP FUNCTION public.list_my_branches();
CREATE FUNCTION public.list_my_branches()
 RETURNS TABLE (id uuid, name text, branch_name text, slug text, color text, business_type text,
                stations integer, live_sessions integer, is_home boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  -- slug = the branch's Workspace ID, which staff type to sign in with a PIN.
  SELECT t.id, t.name, nullif(btrim(t.branch_name), ''), t.slug, coalesce(t.branch_color, '#22E5FF'),
         t.business_type,
         (SELECT count(*)::int FROM stations s WHERE s.tenant_id = t.id),
         (SELECT count(*)::int FROM sessions s
           WHERE s.tenant_id = t.id AND s.status IN ('active', 'paused')),
         t.id = (SELECT p.tenant_id FROM profiles p WHERE p.id = auth.uid())
    FROM tenants t
   WHERE public.mfa_satisfied()
     AND t.organisation_id IN (SELECT m.org_id FROM org_members m WHERE m.user_id = auth.uid())
   ORDER BY t.created_at, t.name;
$function$;
REVOKE EXECUTE ON FUNCTION public.list_my_branches() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_my_branches() TO authenticated;

-- create_branch: p_name is now the BRANCH name. The new venue keeps the
-- business name of the caller's main branch (so receipts read "WAGMI Gaming"
-- at every branch); slug and invoice prefix come from both
-- ("wagmi-gaming-indiranagar", "WGI").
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
  _branch text := btrim(coalesce(p_name, ''));
  _business text;
  _full text;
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

  -- The organisation (and business name) of the caller's main branch, which they must own.
  SELECT t.organisation_id, t.name INTO _org, _business
    FROM profiles p JOIN tenants t ON t.id = p.tenant_id
   WHERE p.id = _uid;
  IF _org IS NULL OR NOT EXISTS (
    SELECT 1 FROM org_members m WHERE m.org_id = _org AND m.user_id = _uid AND m.role = 'owner'
  ) THEN
    RAISE EXCEPTION 'Only the business owner can add a branch';
  END IF;

  IF length(_branch) = 0 OR length(_branch) > 80 THEN
    RAISE EXCEPTION 'Branch name must be 1-80 characters';
  END IF;

  IF p_copy_from IS NOT NULL THEN
    SELECT * INTO _src FROM tenants WHERE id = p_copy_from AND organisation_id = _org;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'That branch is not part of your business';
    END IF;
  END IF;

  _full := btrim(coalesce(_business, '') || ' ' || _branch);

  _slug := regexp_replace(lower(regexp_replace(_full, '[^a-zA-Z0-9]+', '-', 'g')), '^-|-$', '', 'g');
  IF _slug = '' THEN _slug := 'branch'; END IF;
  WHILE EXISTS (SELECT 1 FROM tenants WHERE slug = _slug) LOOP
    _slug := _slug || '-' || floor(random() * 1000)::text;
  END LOOP;

  -- Invoice prefix from the initials ("WAGMI Gaming Indiranagar" -> "WGI"),
  -- unique within the business so two branches never share a series.
  _prefix := upper(left(regexp_replace(initcap(_full), '[^A-Z0-9]', '', 'g'), 4));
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
    INSERT INTO tenants (name, branch_name, slug, business_type, billing_mode, organisation_id,
                         branch_color, invoice_prefix)
    VALUES (coalesce(_business, _branch), _branch, _slug, coalesce(p_business_type, 'other'),
            coalesce(p_billing_mode, 'time'), _org, _color, _prefix)
    RETURNING id INTO _id;
    PERFORM public._seed_tenant_defaults(_id, coalesce(p_business_type, 'other'));
  ELSE
    INSERT INTO tenants (name, branch_name, slug, business_type, billing_mode, organisation_id, branch_color,
                         invoice_prefix, contact_phone, contact_email, currency, tax_rate, tax_label,
                         tax_enabled, gstin, timezone, open_time, close_time, happy_hour_enabled,
                         happy_hour_start, happy_hour_end, happy_hour_days, subscription_tier,
                         max_stations, loyalty_enabled, points_per_rupee, points_redemption_value,
                         min_redeem_points, grace_period_minutes)
    VALUES (coalesce(_business, _src.name), _branch, _slug, _src.business_type, _src.billing_mode, _org,
            _color, _prefix,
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
