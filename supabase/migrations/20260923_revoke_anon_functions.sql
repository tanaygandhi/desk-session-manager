-- Privileged functions callable with the public (anon) key.
--
-- Every function Lovable created got EXECUTE for PUBLIC (Postgres's built-in
-- default) and anon (Supabase's default ACL for schema public). On
-- 2026-09-23, 57 SECURITY DEFINER functions were callable by anyone holding
-- the anon key, which ships in the web app. Most check auth.uid() /
-- get_my_tenant_id() themselves, but seven checked nothing:
--   * seed_tenant_defaults(tenant, type) inserted device types, rate cards,
--     services and module config into ANY tenant id it was given. (Existing
--     venues were safe only by accident: module_config is unique per tenant,
--     so a second seed fails and rolls back. A brand-new venue was not.)
--   * rollup_all_tenants / rollup_all_metrics / rollup_daily / rollup_hourly /
--     rollup_service_daily / rollup_station_daily recompute analytics for
--     every venue -- free, unauthenticated, repeatable heavy work.
-- It is also how Incident #5's captcha bypass happened: a new overload
-- silently picked up the default anon grant.
--
-- 1. Nothing is executable by PUBLIC or anon except the five functions the
--    public booking page calls, plus get_my_tenant_id / get_my_role, which
--    every RLS policy calls (TO public) and which return NULL for anon.
-- 2. Logged-in users keep exactly the functions they could run before,
--    except the rollups (pg_cron runs them as postgres; no client calls them).
-- 3. seed_tenant_defaults only seeds the caller's own venue, and only as owner.
-- 4. Default privileges: functions created from now on are NOT executable by
--    PUBLIC or anon unless a migration grants it explicitly. Logged-in users
--    and service_role still get EXECUTE by default, as before.
-- 5. smoke_schema_checks now flags ANY anon-executable function outside that
--    allowlist, not just public_* ones.

DO $$
DECLARE
  f record;
  anon_ok constant text[] := ARRAY[
    'public_booking_info', 'public_booking_availability', 'public_booking_challenge',
    'public_create_booking_v2', 'public_booking_payment_status',
    'get_my_tenant_id', 'get_my_role'];
  no_clients constant text[] := ARRAY[
    'rollup_all_tenants', 'rollup_all_metrics', 'rollup_daily', 'rollup_hourly',
    'rollup_service_daily', 'rollup_station_daily'];
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure AS sig, p.proname,
           has_function_privilege('authenticated', p.oid, 'EXECUTE') AS had_auth
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.prokind = 'f'
       AND has_function_privilege('anon', p.oid, 'EXECUTE')
       AND p.proname <> ALL (anon_ok)
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', f.sig);
    IF f.proname = ANY (no_clients) THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM authenticated', f.sig);
    ELSIF f.had_auth THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f.sig);
    END IF;
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f.sig);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.seed_tenant_defaults(p_tenant_id uuid, p_business_type text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _cat_id uuid;
BEGIN
  -- Only the venue's own owner, right after create_tenant_with_owner.
  IF p_tenant_id IS NULL
     OR p_tenant_id IS DISTINCT FROM get_my_tenant_id()
     OR get_my_role() IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;

  IF p_business_type = 'gaming' THEN
    INSERT INTO device_types (tenant_id, name, icon, sort_order) VALUES
      (p_tenant_id, 'PS5', 'Gamepad2', 1),
      (p_tenant_id, 'PC', 'Monitor', 2),
      (p_tenant_id, 'Racing Rig', 'Car', 3);

    INSERT INTO rate_cards (tenant_id, label, description, price_per_unit, unit, sort_order) VALUES
      (p_tenant_id, 'Regular 60', 'Standard hourly rate', 49, 'per hour', 1),
      (p_tenant_id, 'Regular 30', 'Half-hour rate', 99, 'per 30 min', 2),
      (p_tenant_id, 'Happy Hour', 'Weekday 10AM-1PM discount', 49, 'per hour', 3),
      (p_tenant_id, 'Rig 30 min', 'Racing Rig - 30 min slot', 99, 'fixed', 4),
      (p_tenant_id, 'Rig 1 hr', 'Racing Rig - 1 hour slot', 49, 'fixed', 5),
      (p_tenant_id, 'Rig 1.5 hr', 'Racing Rig - 1.5 hour slot', 99, 'fixed', 6),
      (p_tenant_id, 'Rig 2 hr', 'Racing Rig - 2 hour slot', 49, 'fixed', 7);

  ELSIF p_business_type = 'barber' THEN
    INSERT INTO device_types (tenant_id, name, icon, sort_order) VALUES
      (p_tenant_id, 'Chair', 'Scissors', 1);

    INSERT INTO service_categories (tenant_id, name, sort_order) VALUES (p_tenant_id, 'Hair', 1) RETURNING id INTO _cat_id;
    INSERT INTO services (tenant_id, category_id, name, price, estimated_minutes, sort_order, applicable_device_types) VALUES
      (p_tenant_id, _cat_id, 'Haircut', 49, 30, 1, ARRAY['Chair']),
      (p_tenant_id, _cat_id, 'Hair + Wash', 99, 45, 2, ARRAY['Chair']),
      (p_tenant_id, _cat_id, 'Hair Color', 49, 60, 5, ARRAY['Chair']);

    INSERT INTO service_categories (tenant_id, name, sort_order) VALUES (p_tenant_id, 'Beard', 2) RETURNING id INTO _cat_id;
    INSERT INTO services (tenant_id, category_id, name, price, estimated_minutes, sort_order, applicable_device_types) VALUES
      (p_tenant_id, _cat_id, 'Beard Trim', 99, 15, 3, ARRAY['Chair']),
      (p_tenant_id, _cat_id, 'Clean Shave', 49, 20, 4, ARRAY['Chair']);

    INSERT INTO service_categories (tenant_id, name, sort_order) VALUES (p_tenant_id, 'Spa', 3) RETURNING id INTO _cat_id;
    INSERT INTO services (tenant_id, category_id, name, price, estimated_minutes, sort_order, applicable_device_types) VALUES
      (p_tenant_id, _cat_id, 'Head Massage', 99, 20, 6, ARRAY['Chair']),
      (p_tenant_id, _cat_id, 'Facial', 49, 30, 7, ARRAY['Chair']);

  ELSIF p_business_type = 'coworking' THEN
    INSERT INTO device_types (tenant_id, name, icon, sort_order) VALUES
      (p_tenant_id, 'Desk', 'Monitor', 1),
      (p_tenant_id, 'Meeting Room', 'Building2', 2);

    INSERT INTO rate_cards (tenant_id, label, description, price_per_unit, unit, sort_order) VALUES
      (p_tenant_id, 'Hot Desk - Hourly', 'Per hour desk usage', 49, 'per hour', 1),
      (p_tenant_id, 'Hot Desk - Day Pass', 'Full day access', 99, 'fixed', 2),
      (p_tenant_id, 'Meeting Room', 'Per hour room rental', 49, 'per hour', 3);

  ELSIF p_business_type = 'spa' THEN
    INSERT INTO device_types (tenant_id, name, icon, sort_order) VALUES
      (p_tenant_id, 'Treatment Room', 'Heart', 1);

    INSERT INTO service_categories (tenant_id, name, sort_order) VALUES (p_tenant_id, 'Massage', 1) RETURNING id INTO _cat_id;
    INSERT INTO services (tenant_id, category_id, name, price, estimated_minutes, sort_order, applicable_device_types) VALUES
      (p_tenant_id, _cat_id, 'Swedish Massage', 49, 60, 1, ARRAY['Treatment Room']),
      (p_tenant_id, _cat_id, 'Deep Tissue', 99, 60, 2, ARRAY['Treatment Room']),
      (p_tenant_id, _cat_id, 'Aromatherapy', 49, 45, 3, ARRAY['Treatment Room']);

    INSERT INTO service_categories (tenant_id, name, sort_order) VALUES (p_tenant_id, 'Facial', 2) RETURNING id INTO _cat_id;
    INSERT INTO services (tenant_id, category_id, name, price, estimated_minutes, sort_order, applicable_device_types) VALUES
      (p_tenant_id, _cat_id, 'Classic Facial', 99, 45, 4, ARRAY['Treatment Room']);

  ELSIF p_business_type = 'repair' THEN
    INSERT INTO device_types (tenant_id, name, icon, sort_order) VALUES
      (p_tenant_id, 'Service Bay', 'Wrench', 1);

    INSERT INTO service_categories (tenant_id, name, sort_order) VALUES (p_tenant_id, 'Service', 1) RETURNING id INTO _cat_id;
    INSERT INTO services (tenant_id, category_id, name, price, estimated_minutes, sort_order, applicable_device_types) VALUES
      (p_tenant_id, _cat_id, 'Express Service', 49, 30, 1, ARRAY['Service Bay']),
      (p_tenant_id, _cat_id, 'Battery Jump Start', 99, 15, 2, ARRAY['Service Bay']),
      (p_tenant_id, _cat_id, 'Oil Refill', 49, 20, 3, ARRAY['Service Bay']);

    INSERT INTO service_categories (tenant_id, name, sort_order) VALUES (p_tenant_id, 'Add-ons', 2) RETURNING id INTO _cat_id;
    INSERT INTO services (tenant_id, category_id, name, price, estimated_minutes, sort_order, applicable_device_types) VALUES
      (p_tenant_id, _cat_id, 'Warranty Extension', 99, 5, 4, ARRAY['Service Bay']);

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

-- CREATE OR REPLACE keeps the grants the loop above just set.

ALTER DEFAULT PRIVILEGES FOR ROLE postgres REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon;

CREATE OR REPLACE FUNCTION public.smoke_schema_checks()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'duplicate_functions', coalesce((
      SELECT jsonb_agg(proname ORDER BY proname) FROM (
        SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public' AND (p.proname LIKE 'public\_%' OR p.proname LIKE '\_pb\_%')
         GROUP BY p.proname HAVING count(*) > 1) d), '[]'::jsonb),
    'unexpected_anon_functions', coalesce((
      SELECT jsonb_agg(p.oid::regprocedure::text ORDER BY p.proname)
        FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public'
         AND p.prokind = 'f'
         AND has_function_privilege('anon', p.oid, 'EXECUTE')
         AND p.proname NOT IN ('public_booking_info', 'public_booking_availability',
                               'public_booking_challenge', 'public_create_booking_v2',
                               'public_booking_payment_status',
                               'get_my_tenant_id', 'get_my_role')), '[]'::jsonb),
    'tables_without_rls', coalesce((
      SELECT jsonb_agg(c.relname ORDER BY c.relname)
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND NOT c.relrowsecurity), '[]'::jsonb)
  );
$function$;
