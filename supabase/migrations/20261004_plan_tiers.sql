-- Plan tiers: Free, Delta, Sigma (2026-10-04). No prices yet; this decides
-- what each venue (branch) can use.
--
--   Free   stations and pricing: live sessions, rate cards, service menu,
--          bills and receipts. Up to 6 stations, 1 branch.
--   Delta  + bookings (staff), food & drink, shifts, staff logins, analytics,
--          invoices, customer search, add-on sales. Up to 10 stations.
--   Sigma  + happy hours / per-player / day / tiered pricing, online
--          bookings, memberships & loyalty, more branches (extra branch
--          price 49 per month, stored for later). Unlimited stations.
--
-- Every existing venue (WAGMI included) starts on Sigma, so nothing is
-- locked today; new sign-ups start on Free. Only BYOB changes a venue's plan
-- (SQL / service role) -- an owner can't, even though owners can edit their
-- tenants row.
--
-- The server enforces it with BEFORE INSERT/UPDATE triggers, so every path
-- is covered (the app, SECURITY DEFINER functions, the public booking page):
--   * stations: the plan's station limit
--   * tenants: a new branch needs Sigma and inherits the organisation's plan;
--     owners can't switch on online booking / loyalty / happy hour without it
--   * bookings: online bookings need Sigma, staff bookings need Delta
--   * session_orders / fnb_items: food & drink (Delta)
--   * shifts (Delta), staff_pins other than the owner's (Delta)
--   * membership_plans / customer_memberships: rewards (Sigma)
--   * rate_cards: switching on happy hour / multiplayer / tiered / day pricing
--     (Sigma) -- only when an app user turns it on; existing cards keep
--     working and can still be edited
-- Not enforced on the server yet (read-only screens and the counter add-on
-- sale): analytics, invoices list, customer search, add-ons -- the app hides
-- them. Billing a running session is never blocked by a plan.
--
-- Downgrades never delete anything; they only stop new use of a feature.
--
-- Also: the starter "Happy Hour" rate card is no longer seeded for new
-- gaming venues (they start on Free, which has no happy hours).

CREATE TABLE IF NOT EXISTS public.plans (
  code text PRIMARY KEY,
  name text NOT NULL,
  rank integer NOT NULL UNIQUE,
  max_stations integer,
  max_branches integer,
  extra_branch_price numeric,
  monthly_price numeric,
  features text[] NOT NULL
);

ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS plans_read ON public.plans;
CREATE POLICY plans_read ON public.plans FOR SELECT TO authenticated USING (true);
REVOKE ALL ON public.plans FROM anon;
GRANT SELECT ON public.plans TO authenticated;

INSERT INTO public.plans (code, name, rank, max_stations, max_branches, extra_branch_price, features) VALUES
  ('free', 'Free', 1, 6, 1, NULL,
   ARRAY['stations', 'sessions', 'pricing', 'services']),
  ('delta', 'Delta', 2, 10, 1, NULL,
   ARRAY['stations', 'sessions', 'pricing', 'services',
         'bookings', 'fnb', 'shifts', 'staff', 'analytics', 'invoices', 'customers', 'addons']),
  ('sigma', 'Sigma', 3, NULL, NULL, 49,
   ARRAY['stations', 'sessions', 'pricing', 'services',
         'bookings', 'fnb', 'shifts', 'staff', 'analytics', 'invoices', 'customers', 'addons',
         'smart_pricing', 'online_booking', 'rewards', 'branches'])
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name, rank = EXCLUDED.rank, max_stations = EXCLUDED.max_stations,
  max_branches = EXCLUDED.max_branches, extra_branch_price = EXCLUDED.extra_branch_price,
  features = EXCLUDED.features;

-- Existing venues get Sigma via the column default; new ones Free.
ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS plan_code text NOT NULL DEFAULT 'sigma' REFERENCES public.plans (code);
ALTER TABLE public.tenants ALTER COLUMN plan_code SET DEFAULT 'free';

-- ------------------------------------------------------------ helpers

CREATE OR REPLACE FUNCTION public.tenant_has_feature(p_tenant_id uuid, p_feature text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT coalesce((
    SELECT p_feature = ANY (p.features)
      FROM tenants t JOIN plans p ON p.code = t.plan_code
     WHERE t.id = p_tenant_id
  ), false);
$function$;

-- Raises "<Feature> need(s) the <Plan> plan. This venue is on <Plan>."
CREATE OR REPLACE FUNCTION public._require_feature(p_tenant_id uuid, p_feature text)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_needed text;
  v_current text;
  v_label text;
BEGIN
  IF tenant_has_feature(p_tenant_id, p_feature) THEN
    RETURN;
  END IF;
  SELECT name INTO v_needed FROM plans WHERE p_feature = ANY (features) ORDER BY rank LIMIT 1;
  SELECT p.name INTO v_current FROM tenants t JOIN plans p ON p.code = t.plan_code WHERE t.id = p_tenant_id;
  v_label := CASE p_feature
    WHEN 'bookings' THEN 'Bookings need'
    WHEN 'fnb' THEN 'Food and drink needs'
    WHEN 'shifts' THEN 'Shifts need'
    WHEN 'staff' THEN 'Staff logins need'
    WHEN 'analytics' THEN 'Analytics needs'
    WHEN 'invoices' THEN 'Invoices need'
    WHEN 'customers' THEN 'Customer search needs'
    WHEN 'addons' THEN 'Add-on sales need'
    WHEN 'smart_pricing' THEN 'Happy hours and per-player, day or tiered pricing need'
    WHEN 'online_booking' THEN 'Online bookings need'
    WHEN 'rewards' THEN 'Memberships and loyalty need'
    WHEN 'branches' THEN 'More branches need'
    ELSE initcap(replace(p_feature, '_', ' ')) || ' needs'
  END;
  RAISE EXCEPTION '% the % plan. This venue is on %.', v_label, coalesce(v_needed, 'a higher'), coalesce(v_current, 'Free')
    USING HINT = 'plan_required:' || p_feature;
END;
$function$;

-- What the app shows: this venue's plan, its usage, and every plan to compare.
CREATE OR REPLACE FUNCTION public.my_plan()
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT json_build_object(
    'code', p.code,
    'name', p.name,
    'rank', p.rank,
    'features', p.features,
    'max_stations', p.max_stations,
    'max_branches', p.max_branches,
    'extra_branch_price', p.extra_branch_price,
    'stations_used', (SELECT count(*) FROM stations s WHERE s.tenant_id = t.id),
    'branches_used', (SELECT count(*) FROM tenants b WHERE b.organisation_id = t.organisation_id),
    'plans', (SELECT json_agg(json_build_object(
                'code', x.code, 'name', x.name, 'rank', x.rank, 'features', x.features,
                'max_stations', x.max_stations, 'max_branches', x.max_branches,
                'extra_branch_price', x.extra_branch_price) ORDER BY x.rank)
                FROM plans x)
  )
  FROM tenants t JOIN plans p ON p.code = t.plan_code
  WHERE t.id = get_my_tenant_id();
$function$;

REVOKE ALL ON FUNCTION public.tenant_has_feature(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tenant_has_feature(uuid, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public._require_feature(uuid, text) FROM PUBLIC;
-- Callable by app users only so the two SECURITY INVOKER triggers below can
-- raise the plan message; it reads nothing the caller can't already see.
GRANT EXECUTE ON FUNCTION public._require_feature(uuid, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.my_plan() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.my_plan() TO authenticated, service_role;

-- ------------------------------------------------------------ triggers

-- Stations: the plan's limit.
CREATE OR REPLACE FUNCTION public.plan_check_station()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_limit integer;
  v_plan text;
BEGIN
  SELECT p.max_stations, p.name INTO v_limit, v_plan
    FROM tenants t JOIN plans p ON p.code = t.plan_code WHERE t.id = NEW.tenant_id;
  IF v_limit IS NOT NULL
     AND (SELECT count(*) FROM stations WHERE tenant_id = NEW.tenant_id) >= v_limit THEN
    RAISE EXCEPTION 'The % plan allows up to % stations. Upgrade to add more.', v_plan, v_limit
      USING HINT = 'plan_required:stations_limit';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS plan_check_station ON public.stations;
CREATE TRIGGER plan_check_station BEFORE INSERT ON public.stations
  FOR EACH ROW EXECUTE FUNCTION public.plan_check_station();

-- Tenants: plan on creation (new organisation = Free; new branch = the
-- organisation's plan, which must allow branches), and what owners may change.
-- SECURITY INVOKER on purpose: current_user is then the caller --
-- "authenticated" for the app, the function owner inside the server's own
-- SECURITY DEFINER functions (sign-up, create_branch, starter prices).
CREATE OR REPLACE FUNCTION public.plan_check_tenant()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_org_plan text;
  v_existing integer;
  v_max integer;
  v_any uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT count(*) INTO v_existing FROM tenants WHERE organisation_id = NEW.organisation_id;
    IF NEW.organisation_id IS NULL OR v_existing = 0 THEN
      NEW.plan_code := 'free';
      RETURN NEW;
    END IF;
    SELECT t.plan_code, t.id INTO v_org_plan, v_any
      FROM tenants t JOIN plans p ON p.code = t.plan_code
     WHERE t.organisation_id = NEW.organisation_id
     ORDER BY p.rank DESC LIMIT 1;
    PERFORM _require_feature(v_any, 'branches');
    SELECT max_branches INTO v_max FROM plans WHERE code = v_org_plan;
    IF v_max IS NOT NULL AND v_existing >= v_max THEN
      RAISE EXCEPTION 'This plan allows up to % branches.', v_max USING HINT = 'plan_required:branches';
    END IF;
    NEW.plan_code := v_org_plan;
    RETURN NEW;
  END IF;

  -- UPDATE by an app user (owners can edit their venue's row).
  IF current_user = 'authenticated' THEN
    IF NEW.plan_code IS DISTINCT FROM OLD.plan_code THEN
      RAISE EXCEPTION 'Plans are changed by the BYOB team.' USING HINT = 'plan_required:plan_change';
    END IF;
    IF NEW.booking_enabled AND NOT coalesce(OLD.booking_enabled, false) THEN
      PERFORM _require_feature(NEW.id, 'online_booking');
    END IF;
    IF NEW.loyalty_enabled AND NOT coalesce(OLD.loyalty_enabled, false) THEN
      PERFORM _require_feature(NEW.id, 'rewards');
    END IF;
    IF NEW.happy_hour_enabled AND NOT coalesce(OLD.happy_hour_enabled, false) THEN
      PERFORM _require_feature(NEW.id, 'smart_pricing');
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS plan_check_tenant ON public.tenants;
CREATE TRIGGER plan_check_tenant BEFORE INSERT OR UPDATE ON public.tenants
  FOR EACH ROW EXECUTE FUNCTION public.plan_check_tenant();

-- One feature per table, always enforced.
CREATE OR REPLACE FUNCTION public.plan_check_feature()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_TABLE_NAME = 'bookings' THEN
    PERFORM _require_feature(NEW.tenant_id,
      CASE WHEN NEW.source = 'online' THEN 'online_booking' ELSE 'bookings' END);
  ELSIF TG_TABLE_NAME = 'staff_pins' THEN
    IF NEW.role <> 'owner' THEN
      PERFORM _require_feature(NEW.tenant_id, 'staff');
    END IF;
  ELSE
    PERFORM _require_feature(NEW.tenant_id, TG_ARGV[0]);
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS plan_check_feature ON public.bookings;
CREATE TRIGGER plan_check_feature BEFORE INSERT ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.plan_check_feature();
DROP TRIGGER IF EXISTS plan_check_feature ON public.staff_pins;
CREATE TRIGGER plan_check_feature BEFORE INSERT ON public.staff_pins
  FOR EACH ROW EXECUTE FUNCTION public.plan_check_feature();
DROP TRIGGER IF EXISTS plan_check_feature ON public.session_orders;
CREATE TRIGGER plan_check_feature BEFORE INSERT ON public.session_orders
  FOR EACH ROW EXECUTE FUNCTION public.plan_check_feature('fnb');
DROP TRIGGER IF EXISTS plan_check_feature ON public.fnb_items;
CREATE TRIGGER plan_check_feature BEFORE INSERT ON public.fnb_items
  FOR EACH ROW EXECUTE FUNCTION public.plan_check_feature('fnb');
DROP TRIGGER IF EXISTS plan_check_feature ON public.shifts;
CREATE TRIGGER plan_check_feature BEFORE INSERT ON public.shifts
  FOR EACH ROW EXECUTE FUNCTION public.plan_check_feature('shifts');
DROP TRIGGER IF EXISTS plan_check_feature ON public.membership_plans;
CREATE TRIGGER plan_check_feature BEFORE INSERT ON public.membership_plans
  FOR EACH ROW EXECUTE FUNCTION public.plan_check_feature('rewards');
DROP TRIGGER IF EXISTS plan_check_feature ON public.customer_memberships;
CREATE TRIGGER plan_check_feature BEFORE INSERT ON public.customer_memberships
  FOR EACH ROW EXECUTE FUNCTION public.plan_check_feature('rewards');

-- Rate cards: switching on smart pricing (app users only, so the starter
-- prices and branch copies made by the server aren't affected).
CREATE OR REPLACE FUNCTION public.plan_check_rate_card()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_new boolean;
  v_old boolean := false;
BEGIN
  IF current_user <> 'authenticated' THEN
    RETURN NEW;
  END IF;
  v_new := coalesce(NEW.is_happy_hour, false) OR coalesce(NEW.multiplayer_enabled, false)
        OR coalesce(NEW.tiered_pricing_enabled, false)
        OR coalesce(NEW.day_player_pricing::text NOT IN ('{}', 'null', '[]'), false);
  IF TG_OP = 'UPDATE' THEN
    v_old := coalesce(OLD.is_happy_hour, false) OR coalesce(OLD.multiplayer_enabled, false)
          OR coalesce(OLD.tiered_pricing_enabled, false)
          OR coalesce(OLD.day_player_pricing::text NOT IN ('{}', 'null', '[]'), false);
  END IF;
  IF v_new AND NOT v_old THEN
    PERFORM _require_feature(NEW.tenant_id, 'smart_pricing');
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS plan_check_rate_card ON public.rate_cards;
CREATE TRIGGER plan_check_rate_card BEFORE INSERT OR UPDATE ON public.rate_cards
  FOR EACH ROW EXECUTE FUNCTION public.plan_check_rate_card();

-- ------------------------------------------------------------ starter data
-- Same as before minus the gaming "Happy Hour" card (a Sigma feature).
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
