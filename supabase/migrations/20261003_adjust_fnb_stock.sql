-- Menu Items stock +/- adds or subtracts on the server (audit, 2026-10-03).
--
-- The stepper saved the number on screen ("set stock to 8"), loaded when the
-- page opened. A counter sale in between was overwritten: 10 loaded, 3 sold
-- (7 left), owner taps + -> saved 11, not 8. This adds the change to whatever
-- the database holds now, never below 0, and only for items whose stock is
-- counted (NULL = not counted is left alone).
--
-- SECURITY INVOKER: the same row rules as editing an item in Settings apply.

CREATE OR REPLACE FUNCTION public.adjust_fnb_stock(p_item_id uuid, p_delta integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_stock integer;
BEGIN
  IF p_delta IS NULL OR abs(p_delta) > 10000 THEN
    RAISE EXCEPTION 'Stock change must be between -10000 and 10000';
  END IF;
  UPDATE fnb_items
     SET stock = greatest(0, stock + p_delta), updated_at = now()
   WHERE id = p_item_id
     AND tenant_id = get_my_tenant_id()
     AND stock IS NOT NULL
  RETURNING stock INTO v_stock;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That item was not found, or its stock isn''t counted';
  END IF;
  RETURN v_stock;
END;
$function$;

REVOKE ALL ON FUNCTION public.adjust_fnb_stock(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.adjust_fnb_stock(uuid, integer) TO authenticated, service_role;
