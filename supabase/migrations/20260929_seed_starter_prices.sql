-- Sensible starter prices for new venues (QA 2026-09-29, item 9).
--
-- seed_tenant_defaults gave every new venue placeholder prices alternating
-- 49/99: "Regular 30" cost more than "Regular 60", a 2-hour rig slot cost less
-- than 30 minutes, Happy Hour equalled Regular. New prices are Indian-market
-- starters (gaming ones in line with a live venue: PS5 150/hr, 80 per 30 min),
-- meant to be edited in Settings. Happy Hour is now a real happy-hour card
-- (weekdays 10AM-1PM) and gaming cards apply to the right station types.
-- Labels are unchanged (the app keys rig slots on them). Existing venues are
-- not touched -- this only runs for a venue being created.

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
