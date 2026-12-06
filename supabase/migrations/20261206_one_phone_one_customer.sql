-- One phone, one customer (2026-12-06, owner-approved).
--
-- Starting a session with a phone number that wasn't picked up by the form's
-- lookup (most often: staff typed the phone, then edited the name, which
-- cleared the match) inserted a second customers row for the same phone.
-- WAGMI has 6 such pairs, each with its visits and points split in two.
--
-- 1. find_or_create_customer: the app's only way to add a customer at the
--    counter. Same phone (last 10 digits) in the same venue -> the existing
--    customer is returned and nothing is inserted. A per-venue+phone lock
--    stops two devices creating the same customer at the same moment.
-- 2. merge_customers: owner/manager only. Moves everything that points at one
--    customer (sessions, invoices, bookings, memberships, points, coupon uses)
--    to the other, adds up visits / spend / points, keeps the merged row in
--    backup.customers_merged, records customer.merge in audit_log, and
--    deletes the merged row.
--
-- No unique index yet: the 6 existing pairs have to be merged first.

CREATE OR REPLACE FUNCTION public.find_or_create_customer(p_name text, p_phone text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant uuid := get_my_tenant_id();
  v_name   text := nullif(btrim(coalesce(p_name, '')), '');
  v_digits text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_c      customers;
  v_created boolean := false;
BEGIN
  IF v_tenant IS NULL THEN RAISE EXCEPTION 'Not signed in to a venue'; END IF;
  IF v_name IS NULL THEN RAISE EXCEPTION 'Customer name is required'; END IF;

  IF length(v_digits) >= 10 THEN
    PERFORM pg_advisory_xact_lock(hashtext('customer-phone:' || v_tenant || ':' || right(v_digits, 10)));
    SELECT * INTO v_c
      FROM customers
     WHERE tenant_id = v_tenant
       AND length(customer_phone_idx) >= 10
       AND right(customer_phone_idx, 10) = right(v_digits, 10)
     ORDER BY total_sessions DESC NULLS LAST, created_at
     LIMIT 1;
  END IF;

  IF v_c.id IS NULL THEN
    INSERT INTO customers (tenant_id, customer_name_enc, customer_name_idx,
                           customer_phone_enc, customer_phone_idx)
    VALUES (v_tenant, v_name, lower(v_name),
            nullif(btrim(coalesce(p_phone, '')), ''), nullif(v_digits, ''))
    RETURNING * INTO v_c;
    v_created := true;
  END IF;

  RETURN json_build_object(
    'created', v_created,
    'customer', row_to_json(v_c)::jsonb || jsonb_build_object(
      'customer_name_enc', decrypt_pii(v_c.customer_name_enc),
      'customer_phone_enc', decrypt_pii(v_c.customer_phone_enc),
      'customer_email_enc', decrypt_pii(v_c.customer_email_enc)));
END;
$function$;

REVOKE ALL ON FUNCTION public.find_or_create_customer(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.find_or_create_customer(text, text) TO authenticated;

CREATE SCHEMA IF NOT EXISTS backup;
CREATE TABLE IF NOT EXISTS backup.customers_merged (
  merged_at timestamptz NOT NULL DEFAULT now(),
  merged_into uuid NOT NULL,
  merged_by uuid,
  row_data jsonb NOT NULL
);
REVOKE ALL ON ALL TABLES IN SCHEMA backup FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.merge_customers(p_keep uuid, p_merge uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant uuid := get_my_tenant_id();
  v_keep   customers;
  v_merge  customers;
  n_sessions int; n_invoices int; n_bookings int; n_memberships int; n_points int; n_coupons int;
BEGIN
  IF v_tenant IS NULL THEN RAISE EXCEPTION 'Not signed in to a venue'; END IF;
  IF get_my_role() NOT IN ('owner', 'manager') THEN
    RAISE EXCEPTION 'Only an owner or manager can merge customers';
  END IF;
  IF p_keep IS NULL OR p_merge IS NULL OR p_keep = p_merge THEN
    RAISE EXCEPTION 'Pick two different customers';
  END IF;

  -- Lock both, in a fixed order so two merges can't deadlock.
  PERFORM 1 FROM customers WHERE id IN (p_keep, p_merge) AND tenant_id = v_tenant
    ORDER BY id FOR UPDATE;
  SELECT * INTO v_keep  FROM customers WHERE id = p_keep  AND tenant_id = v_tenant;
  SELECT * INTO v_merge FROM customers WHERE id = p_merge AND tenant_id = v_tenant;
  IF v_keep.id IS NULL OR v_merge.id IS NULL THEN RAISE EXCEPTION 'Customer not found'; END IF;

  INSERT INTO backup.customers_merged (merged_into, merged_by, row_data)
  VALUES (p_keep, auth.uid(), to_jsonb(v_merge));

  UPDATE sessions             SET customer_id = p_keep WHERE customer_id = p_merge;
  GET DIAGNOSTICS n_sessions = ROW_COUNT;
  UPDATE invoices             SET customer_id = p_keep WHERE customer_id = p_merge;
  GET DIAGNOSTICS n_invoices = ROW_COUNT;
  UPDATE bookings             SET customer_id = p_keep WHERE customer_id = p_merge;
  GET DIAGNOSTICS n_bookings = ROW_COUNT;
  UPDATE customer_memberships SET customer_id = p_keep WHERE customer_id = p_merge;
  GET DIAGNOSTICS n_memberships = ROW_COUNT;
  UPDATE points_ledger        SET customer_id = p_keep WHERE customer_id = p_merge;
  GET DIAGNOSTICS n_points = ROW_COUNT;
  UPDATE coupon_uses          SET customer_id = p_keep WHERE customer_id = p_merge;
  GET DIAGNOSTICS n_coupons = ROW_COUNT;

  -- Totals follow the sessions / points that moved, so the hourly
  -- customer-stats check still matches.
  UPDATE customers SET
    total_sessions  = coalesce(v_keep.total_sessions, 0) + coalesce(v_merge.total_sessions, 0),
    total_spent     = coalesce(v_keep.total_spent, 0) + coalesce(v_merge.total_spent, 0),
    loyalty_points  = coalesce(v_keep.loyalty_points, 0) + coalesce(v_merge.loyalty_points, 0),
    lifetime_points = coalesce(v_keep.lifetime_points, 0) + coalesce(v_merge.lifetime_points, 0),
    first_visit     = least(v_keep.first_visit, v_merge.first_visit),
    last_visit      = greatest(v_keep.last_visit, v_merge.last_visit),
    active_membership_id = coalesce(v_keep.active_membership_id, v_merge.active_membership_id),
    -- Fill only what the kept customer is missing. Decrypted here because the
    -- encrypt trigger encrypts any changed value (copying the ciphertext
    -- would encrypt it twice); an unchanged value is left alone.
    customer_email_enc = coalesce(v_keep.customer_email_enc, decrypt_pii(v_merge.customer_email_enc)),
    customer_email_idx = coalesce(v_keep.customer_email_idx, v_merge.customer_email_idx),
    tags  = (SELECT array_agg(DISTINCT t) FROM unnest(coalesce(v_keep.tags, '{}') || coalesce(v_merge.tags, '{}')) t),
    notes = nullif(concat_ws(E'\n', nullif(v_keep.notes, ''), nullif(v_merge.notes, '')), '')
  WHERE id = p_keep;

  DELETE FROM customers WHERE id = p_merge;

  INSERT INTO audit_log (tenant_id, actor_id, actor_type, action, resource_type, resource_id, metadata)
  VALUES (v_tenant, auth.uid(), 'user', 'customer.merge', 'customer', p_keep,
          jsonb_build_object('merged_id', p_merge,
            'moved', jsonb_build_object('sessions', n_sessions, 'invoices', n_invoices,
              'bookings', n_bookings, 'memberships', n_memberships,
              'points_entries', n_points, 'coupon_uses', n_coupons),
            'added', jsonb_build_object('visits', coalesce(v_merge.total_sessions, 0),
              'spent', coalesce(v_merge.total_spent, 0),
              'points', coalesce(v_merge.loyalty_points, 0))));

  RETURN json_build_object('ok', true, 'kept', p_keep,
    'moved_sessions', n_sessions, 'moved_invoices', n_invoices);
END;
$function$;

REVOKE ALL ON FUNCTION public.merge_customers(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.merge_customers(uuid, uuid) TO authenticated;
