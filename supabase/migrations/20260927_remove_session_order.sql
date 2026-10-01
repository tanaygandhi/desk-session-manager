-- Taking F&B off a running session's tab (audit H1, docs/audits/2026-09-27-index-tsx.md).
--
-- The Session Details / Add Items "−", remove and "Clear all" buttons only changed
-- the screen; checkout (stop-session) bills the stored session_orders, so a drink
-- taken off the tab was still charged and its stock never came back. This is the
-- server half: the mirror of add_session_order.
--
-- remove_session_order(session, item, quantity):
--   * only for an active/paused session of the caller's own venue;
--   * takes `quantity` units (NULL = all of that item) off the newest orders
--     first, shrinking or deleting rows;
--   * returns the units to fnb_items.stock (when the item tracks stock);
--   * writes an audit_log row (session.fnb_removed) so removals are traceable.

CREATE OR REPLACE FUNCTION public.remove_session_order(
  p_session_id uuid,
  p_item_id uuid,
  p_quantity integer DEFAULT NULL
)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_session sessions;
  v_order session_orders;
  v_want integer;
  v_take integer;
  v_removed integer := 0;
  v_amount numeric := 0;
  v_name text;
BEGIN
  SELECT * INTO v_session FROM sessions
   WHERE id = p_session_id AND tenant_id = get_my_tenant_id()
   FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Session not found'; END IF;
  IF v_session.status NOT IN ('active', 'paused') THEN
    RAISE EXCEPTION 'Session is not active';
  END IF;
  IF p_quantity IS NOT NULL AND p_quantity < 1 THEN
    RAISE EXCEPTION 'Quantity must be at least 1';
  END IF;

  v_want := coalesce(p_quantity, 2147483647);

  FOR v_order IN
    SELECT * FROM session_orders
     WHERE session_id = p_session_id AND item_id = p_item_id
     ORDER BY ordered_at DESC, created_at DESC
     FOR UPDATE
  LOOP
    EXIT WHEN v_removed >= v_want;
    v_take := least(v_order.quantity, v_want - v_removed);
    v_name := v_order.item_name;
    IF v_take >= v_order.quantity THEN
      DELETE FROM session_orders WHERE id = v_order.id;
    ELSE
      UPDATE session_orders
         SET quantity = quantity - v_take,
             line_total = unit_price * (quantity - v_take)
       WHERE id = v_order.id;
    END IF;
    v_removed := v_removed + v_take;
    v_amount := v_amount + v_order.unit_price * v_take;
  END LOOP;

  IF v_removed = 0 THEN
    RAISE EXCEPTION 'That item is not on this tab';
  END IF;

  UPDATE fnb_items
     SET stock = stock + v_removed, updated_at = now()
   WHERE id = p_item_id AND tenant_id = v_session.tenant_id AND stock IS NOT NULL;

  INSERT INTO audit_log (tenant_id, actor_type, actor_id, action, resource_type, resource_id, metadata)
  VALUES (v_session.tenant_id, 'user', auth.uid(), 'session.fnb_removed', 'session', p_session_id,
          jsonb_build_object('item_id', p_item_id, 'item_name', v_name,
                             'quantity', v_removed, 'amount', v_amount));

  RETURN json_build_object(
    'item_name', v_name,
    'removed', v_removed,
    'amount', v_amount,
    'remaining', (SELECT coalesce(sum(quantity), 0) FROM session_orders
                   WHERE session_id = p_session_id AND item_id = p_item_id)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.remove_session_order(uuid, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_session_order(uuid, uuid, integer) TO authenticated, service_role;
