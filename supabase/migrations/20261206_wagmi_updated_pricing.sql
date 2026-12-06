-- WAGMI Gaming Lounge: Legacy Billing -> Updated Pricing System (2026-12-06).
-- Prices approved by the owner's side on 2026-12-06; the rows below were
-- generated from src/features/pricing/wagmi-rate-card.ts, and
-- wagmi-migration.test.ts checks they still match it.
--
-- Nothing is deleted. Old rate cards are archived (inactive, kept), old
-- invoices keep their amounts and stored numbers (shown as INV-L-xxxx), and
-- a full copy of everything touched is kept in the backup schema first.

DO $$
DECLARE
  w uuid := 'aa2fbdfc-1917-4ac4-a4c3-6faca67f9b0a';
  v_inv_count int;
  v_inv_total numeric;
  v_last text;
BEGIN
  IF (SELECT pricing_system FROM tenants WHERE id = w) = 'updated' THEN
    RAISE NOTICE 'WAGMI is already on the Updated Pricing System; nothing to do';
    RETURN;
  END IF;

  -- 1. Backup --------------------------------------------------------------
  CREATE TABLE IF NOT EXISTS backup.wagmi_20261206_tenant AS SELECT * FROM tenants WHERE id = w;
  CREATE TABLE IF NOT EXISTS backup.wagmi_20261206_rate_cards AS SELECT * FROM rate_cards WHERE tenant_id = w;
  CREATE TABLE IF NOT EXISTS backup.wagmi_20261206_stations AS SELECT * FROM stations WHERE tenant_id = w;
  CREATE TABLE IF NOT EXISTS backup.wagmi_20261206_sessions AS SELECT * FROM sessions WHERE tenant_id = w;
  CREATE TABLE IF NOT EXISTS backup.wagmi_20261206_invoices AS SELECT * FROM invoices WHERE tenant_id = w;
  CREATE TABLE IF NOT EXISTS backup.wagmi_20261206_invoice_line_items AS
    SELECT * FROM invoice_line_items WHERE tenant_id = w;

  SELECT count(*), coalesce(sum(total), 0), max(invoice_number)
    INTO v_inv_count, v_inv_total, v_last
    FROM invoices WHERE tenant_id = w;
  RAISE NOTICE 'WAGMI before: % invoices, total %, last %', v_inv_count, v_inv_total, v_last;

  -- 2. Mark everything so far as Legacy Billing -----------------------------
  -- Without these triggers: update_customer_stats adds a visit for every
  -- update of a completed session (it would double every customer's totals),
  -- and set_updated_at would stamp 900+ old rows as edited today.
  ALTER TABLE sessions DISABLE TRIGGER session_customer_stats;
  ALTER TABLE sessions DISABLE TRIGGER set_updated_at;
  ALTER TABLE invoices DISABLE TRIGGER set_updated_at;

  UPDATE sessions SET pricing_system = 'legacy' WHERE tenant_id = w;
  UPDATE invoices SET pricing_system = 'legacy' WHERE tenant_id = w;

  ALTER TABLE sessions ENABLE TRIGGER session_customer_stats;
  ALTER TABLE sessions ENABLE TRIGGER set_updated_at;
  ALTER TABLE invoices ENABLE TRIGGER set_updated_at;

  UPDATE rate_cards SET pricing_system = 'legacy', active = false WHERE tenant_id = w;

  -- 3. Station types: Racing, VR and Projector get their own prices ---------
  INSERT INTO device_types (tenant_id, name, icon, sort_order)
  SELECT w, x.name, 'Gamepad2', x.sort
    FROM (VALUES ('PS5 Racing', 4), ('PS5 VR', 5), ('PS5 Projector', 6)) AS x(name, sort)
   WHERE NOT EXISTS (SELECT 1 FROM device_types d WHERE d.tenant_id = w AND d.name = x.name);

  UPDATE stations s SET device_type_id = d.id
    FROM device_types d
   WHERE s.tenant_id = w AND d.tenant_id = w
     AND ((s.id = 'd534dd01-cb1f-4f76-858b-c5c2adaf0675' AND d.name = 'PS5 Racing')
       OR (s.id = 'a92416de-7ea0-49f7-8a17-2345b02c5a84' AND d.name = 'PS5 VR')
       OR (s.id = '6bdde976-4143-4d66-acb9-8a0ee119eb80' AND d.name = 'PS5 Projector'));

  -- 4. Updated Pricing System rate cards -------------------------------------
  INSERT INTO rate_cards (tenant_id, label, description, price_per_unit, unit,
                          applicable_device_types, multiplayer_enabled, max_players,
                          sort_order, pricing, pricing_system, is_happy_hour, active)
  SELECT w, r.label, r.description, r.price, r.unit, r.devices, r.multi, r.max_players,
         r.sort, r.pricing, 'updated', false, true
    FROM (VALUES
  ('PC', '₹80/hr, ₹50/30 min. Happy hours ₹50/hr.', 80, 'per hour', ARRAY['PC'], false, 1, 1, '{"v":1,"regular":{"1":{"30":50,"60":80}},"happy":{"1":{"30":25,"60":50}}}'::jsonb),
  ('PS5', '1-4 players. Happy hours Mon-Fri 10 AM-3 PM.', 150, 'per hour', ARRAY['PS5'], true, 4, 2, '{"v":1,"regular":{"1":{"30":80,"60":150},"2":{"30":150,"60":250},"3":{"30":200,"60":300},"4":{"30":220,"60":350}},"happy":{"1":{"30":50,"60":100},"2":{"30":75,"60":150},"3":{"30":100,"60":200},"4":{"30":125,"60":250}}}'::jsonb),
  ('GTA Special', '1 player per station. Sold by the hour; 30-min extension ₹150.', 250, 'per hour', ARRAY['PS5'], false, 1, 3, '{"v":1,"regular":{"1":{"30":150,"60":250}},"minMinutes":60}'::jsonb),
  ('PS5 Night (12-6 AM)', '₹1000 flat, midnight to 6 AM, any number of players.', 1000, 'fixed', ARRAY['PS5'], true, 4, 4, '{"v":1,"flat":1000}'::jsonb),
  ('VR', '15 / 30 / 45 min.', 250, 'per 30 min', ARRAY['PS5 VR'], false, 1, 5, '{"v":1,"regular":{"1":{"15":150,"30":250,"45":350}},"happy":{"1":{"15":50,"30":100,"45":150}}}'::jsonb),
  ('Sim racing', '15 / 30 / 45 min.', 150, 'per 30 min', ARRAY['PS5 Racing'], false, 1, 6, '{"v":1,"regular":{"1":{"15":100,"30":150,"45":250}},"happy":{"1":{"30":100}}}'::jsonb),
  ('Sim + VR', 'Racing rig with the VR headset. Keeps PS5-VR busy too.', 350, 'per 30 min', ARRAY['PS5 Racing'], false, 1, 7, '{"v":1,"regular":{"1":{"15":200,"30":350}},"happy":{"1":{"30":150}},"alsoOccupies":"a92416de-7ea0-49f7-8a17-2345b02c5a84"}'::jsonb),
  ('PS5 on projector', '₹300/hr for up to 2 players, +₹100 per extra player.', 300, 'per hour', ARRAY['PS5 Projector'], true, 6, 8, '{"v":1,"regular":{"2":{"30":150,"60":300},"3":{"30":200,"60":400},"4":{"30":250,"60":500},"5":{"30":300,"60":600},"6":{"30":350,"60":700}},"happy":{"2":{"30":100,"60":200},"3":{"30":125,"60":250},"4":{"30":150,"60":300},"5":{"30":175,"60":350},"6":{"30":200,"60":400}}}'::jsonb)
    ) AS r(label, description, price, unit, devices, multi, max_players, sort, pricing);

  -- 5. Tekken 3 arcade: a counter item -----------------------------------------
  INSERT INTO fnb_categories (tenant_id, name, sort_order)
  SELECT w, 'ARCADE', 7
   WHERE NOT EXISTS (SELECT 1 FROM fnb_categories WHERE tenant_id = w AND name = 'ARCADE');
  INSERT INTO fnb_items (tenant_id, name, price, stock, active, sort_order, category_id)
  SELECT w, 'Tekken 3 – 5 coins', 50, NULL, true, 0, c.id
    FROM fnb_categories c
   WHERE c.tenant_id = w AND c.name = 'ARCADE'
     AND NOT EXISTS (SELECT 1 FROM fnb_items WHERE tenant_id = w AND name = 'Tekken 3 – 5 coins');

  -- 6. Switch the venue over ---------------------------------------------------
  -- Happy hours Mon-Fri 10 AM-3 PM were already set; grace 5 min; new
  -- invoices continue the number series with the INV-N prefix (INV-N-0465
  -- after the last legacy bill, INV-0464).
  UPDATE tenants
     SET pricing_system = 'updated',
         invoice_prefix = 'INV-N',
         grace_period_minutes = 5,
         happy_hour_enabled = true,
         happy_hour_start = '10:00',
         happy_hour_end = '15:00',
         happy_hour_days = ARRAY[1, 2, 3, 4, 5]
   WHERE id = w;

  -- 7. Nothing about the old invoices changed -----------------------------------
  IF (SELECT count(*) FROM invoices WHERE tenant_id = w) <> v_inv_count
     OR (SELECT sum(total) FROM invoices WHERE tenant_id = w) <> v_inv_total
     OR EXISTS (
       SELECT 1 FROM invoices i JOIN backup.wagmi_20261206_invoices b ON b.id = i.id
        WHERE i.invoice_number <> b.invoice_number OR i.total <> b.total
           OR i.subtotal <> b.subtotal OR i.issued_at <> b.issued_at)
     OR (SELECT count(*) FROM invoices WHERE tenant_id = w AND pricing_system = 'legacy') <> v_inv_count
  THEN
    RAISE EXCEPTION 'WAGMI legacy invoices changed during the cut-over; rolled back';
  END IF;
END $$;
