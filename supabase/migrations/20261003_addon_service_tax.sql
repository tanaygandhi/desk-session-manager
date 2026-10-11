-- Add-on sales: tax each service at its own rate (QA round 3, item 9).
--
-- record_addon_sale taxed every add-on at the business rate and never read
-- services.tax_rate (the app also never saved it, fixed alongside). Now each
-- line is taxed at its service's rate, or the business rate when the service
-- has none; a venue with tax switched off charges none. Lines are grouped by
-- rate, each group's tax rounded to the paisa, with one tax line per rate on
-- the invoice -- the app's quote (src/features/services/addon-quote.ts)
-- does exactly the same, so the confirm button and the invoice agree.
--
-- Also: a line needs a quantity of 1 to 999 (a negative quantity used to
-- give a negative line), and the reply includes subtotal and tax.
--
-- services.tax_rate gets a 0-100 check (NOT VALID: new and edited rows; every
-- live service has none set today).

CREATE OR REPLACE FUNCTION public.record_addon_sale(
  p_lines jsonb,
  p_payment_method payment_method DEFAULT 'cash'::payment_method,
  p_payment_reference text DEFAULT NULL::text,
  p_customer_id uuid DEFAULT NULL::uuid
)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant_id uuid;
  v_tenant tenants;
  v_customer customers;
  v_inv_num text;
  v_invoice invoices;
  v_subtotal numeric := 0;
  v_tax_amount numeric := 0;
  v_business_rate numeric;
  v_invoice_rate numeric;
  v_total numeric;
  v_line record;
  v_service services;
  v_rate numeric;
  v_rates numeric[] := '{}';
  v_bases numeric[] := '{}';
  v_group record;
  v_group_tax numeric;
  v_sort integer := 0;
BEGIN
  v_tenant_id := get_my_tenant_id();
  SELECT * INTO v_tenant FROM tenants WHERE id = v_tenant_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tenant not found'; END IF;

  IF p_customer_id IS NOT NULL THEN
    SELECT * INTO v_customer FROM customers WHERE id = p_customer_id AND tenant_id = v_tenant_id;
  END IF;

  v_business_rate := CASE WHEN v_tenant.tax_enabled THEN coalesce(v_tenant.tax_rate, 0) ELSE 0 END;
  v_inv_num := next_invoice_num(v_tenant_id);

  INSERT INTO invoices (
    tenant_id, invoice_number, customer_id, customer_name,
    business_name, business_address, business_gstin, business_phone, business_email,
    subtotal, discount_amount, tax_label, tax_rate, tax_amount, total,
    payment_method, payment_reference, status, paid_at
  ) VALUES (
    v_tenant_id, v_inv_num, v_customer.id, COALESCE(decrypt_pii(v_customer.customer_name_enc), 'Walk-in'),
    v_tenant.name, v_tenant.address, v_tenant.gstin, v_tenant.contact_phone, v_tenant.contact_email,
    0, 0, v_tenant.tax_label, v_business_rate, 0, 0,
    p_payment_method, p_payment_reference, 'paid'::invoice_status, now()
  ) RETURNING * INTO v_invoice;

  FOR v_line IN SELECT * FROM jsonb_to_recordset(p_lines) AS x(service_id uuid, quantity int)
  LOOP
    SELECT * INTO v_service FROM services WHERE id = v_line.service_id AND tenant_id = v_tenant_id;
    IF NOT FOUND THEN CONTINUE; END IF;
    IF v_line.quantity IS NULL OR v_line.quantity < 1 OR v_line.quantity > 999 THEN
      RAISE EXCEPTION 'Quantity must be between 1 and 999';
    END IF;
    v_sort := v_sort + 1;
    INSERT INTO invoice_line_items (invoice_id, tenant_id, item_type, description, quantity, unit_price, line_total, sort_order)
    VALUES (v_invoice.id, v_tenant_id, 'service_item', v_service.name, v_line.quantity, v_service.price, v_service.price * v_line.quantity, v_sort);
    v_subtotal := v_subtotal + (v_service.price * v_line.quantity);
    v_rate := CASE WHEN v_business_rate > 0 THEN coalesce(v_service.tax_rate, v_business_rate) ELSE 0 END;
    v_rates := v_rates || v_rate;
    v_bases := v_bases || (v_service.price * v_line.quantity);
  END LOOP;

  IF v_subtotal <= 0 THEN
    DELETE FROM invoices WHERE id = v_invoice.id;
    RAISE EXCEPTION 'At least one valid add-on line is required';
  END IF;

  FOR v_group IN
    SELECT t.rate, sum(t.base) AS base
      FROM unnest(v_rates, v_bases) AS t(rate, base)
     WHERE t.rate > 0
     GROUP BY t.rate
     ORDER BY t.rate DESC
  LOOP
    v_group_tax := ROUND(v_group.base * v_group.rate / 100, 2);
    v_tax_amount := v_tax_amount + v_group_tax;
    IF v_group_tax > 0 THEN
      v_sort := v_sort + 1;
      INSERT INTO invoice_line_items (invoice_id, tenant_id, item_type, description, quantity, unit_price, line_total, sort_order)
      VALUES (v_invoice.id, v_tenant_id, 'tax', v_tenant.tax_label || ' (' || trim_scale(v_group.rate) || '%)', 1, v_group_tax, v_group_tax, v_sort);
    END IF;
  END LOOP;

  v_total := v_subtotal + v_tax_amount;
  -- One rate in use: that rate. Several: the effective blended rate.
  SELECT CASE WHEN count(DISTINCT r) = 1 THEN max(r)
              WHEN count(DISTINCT r) = 0 THEN 0
              ELSE ROUND(v_tax_amount / v_subtotal * 100, 2) END
    INTO v_invoice_rate
    FROM unnest(v_rates) AS r WHERE r > 0;

  UPDATE invoices
     SET subtotal = v_subtotal, tax_amount = v_tax_amount, total = v_total, tax_rate = v_invoice_rate
   WHERE id = v_invoice.id;

  RETURN json_build_object(
    'invoice_id', v_invoice.id,
    'invoice_number', v_inv_num,
    'subtotal', v_subtotal,
    'tax', v_tax_amount,
    'total', v_total,
    'status', 'paid'
  );
END;
$function$;

ALTER TABLE public.services
  ADD CONSTRAINT services_tax_rate_check CHECK (tax_rate IS NULL OR tax_rate BETWEEN 0 AND 100) NOT VALID;
