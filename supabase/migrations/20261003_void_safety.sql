-- "Cancel Session (no charge)" gets a confirm, a reason, an undo and a
-- manager PIN for big amounts (design step 3, 2026-10-03).
--
-- It used to void a live session in one tap. A void was saved as a "free"
-- session marked "Ended without billing", so nothing said who voided it, why,
-- or what was written off, and the shift summary counted it as a sale: in
-- total_sessions and free_sessions, and its food and drink in
-- total_fnb_revenue, although none of it was charged.
--
-- sessions: voided_at / voided_by / void_reason / void_amount (what the
-- screen showed, never less than the tab's food and drink) /
-- void_approved_by (the manager whose PIN allowed it) / void_prev_status
-- (active or paused, for undo).
--
-- tenants.void_pin_above: voids above this amount need an owner or manager
-- PIN, unless an owner or manager is the one voiding. NULL = never (the
-- default, so nothing changes until the owner sets it).
--
-- void_session gains p_reason, p_amount, p_approver_pin, all defaulted, so
-- the live app's one-argument call keeps working. A wrong or missing PIN
-- comes back as a status rather than an error, so the failed attempt is
-- logged (an error would roll the log back); 5 wrong PINs in 15 minutes
-- lock PIN approval for that venue until the window passes.
--
-- restore_voided_session undoes a void within 2 minutes, while the station is
-- still free.
--
-- shift_summary leaves voids out of the sales figures and reports them on
-- their own. Older voids (before these columns) are recognised by
-- payment_method 'free' + 'Ended without billing'; no existing row is updated.

ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS voided_at timestamptz,
  ADD COLUMN IF NOT EXISTS voided_by uuid,
  ADD COLUMN IF NOT EXISTS void_reason text,
  ADD COLUMN IF NOT EXISTS void_amount numeric,
  ADD COLUMN IF NOT EXISTS void_approved_by uuid,
  ADD COLUMN IF NOT EXISTS void_prev_status session_status;

ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS void_pin_above numeric;

ALTER TABLE public.tenants
  ADD CONSTRAINT tenants_void_pin_above_check CHECK (void_pin_above IS NULL OR void_pin_above >= 0) NOT VALID;

DROP FUNCTION IF EXISTS public.void_session(uuid);

CREATE FUNCTION public.void_session(
  p_session_id uuid,
  p_reason text DEFAULT NULL::text,
  p_amount numeric DEFAULT NULL::numeric,
  p_approver_pin text DEFAULT NULL::text
)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_session sessions;
  v_tenant tenants;
  v_role text;
  v_amount numeric;
  v_fnb numeric;
  v_reason text;
  v_approver uuid;
  v_failed integer;
BEGIN
  SELECT * INTO v_session FROM sessions
   WHERE id = p_session_id AND tenant_id = get_my_tenant_id();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Session not found';
  END IF;
  IF v_session.status NOT IN ('active', 'paused') THEN
    RAISE EXCEPTION 'Session is not active';
  END IF;
  IF p_amount IS NOT NULL AND (p_amount < 0 OR p_amount > 10000000) THEN
    RAISE EXCEPTION 'Amount must be between 0 and 10000000';
  END IF;

  SELECT * INTO v_tenant FROM tenants WHERE id = v_session.tenant_id;
  SELECT role::text INTO v_role FROM profiles WHERE id = auth.uid();
  SELECT coalesce(sum(line_total), 0) INTO v_fnb FROM session_orders WHERE session_id = p_session_id;
  -- The screen's figure, but never less than the food and drink on the tab.
  v_amount := round(greatest(coalesce(p_amount, 0), v_fnb), 2);
  v_reason := nullif(left(btrim(coalesce(p_reason, '')), 200), '');

  IF v_tenant.void_pin_above IS NOT NULL
     AND v_amount > v_tenant.void_pin_above
     AND coalesce(v_role, '') NOT IN ('owner', 'manager') THEN
    SELECT count(*) INTO v_failed FROM audit_log
     WHERE tenant_id = v_session.tenant_id AND action = 'void.pin_failed'
       AND created_at > now() - interval '15 minutes';
    IF v_failed >= 5 THEN
      RETURN json_build_object('status', 'pin_locked');
    END IF;
    IF p_approver_pin IS NULL OR btrim(p_approver_pin) = '' THEN
      RETURN json_build_object('status', 'pin_required', 'limit', v_tenant.void_pin_above, 'amount', v_amount);
    END IF;
    SELECT sp.id INTO v_approver FROM staff_pins sp
     WHERE sp.tenant_id = v_session.tenant_id
       AND sp.active
       AND sp.role IN ('owner', 'manager')
       AND sp.pin_hash = crypt(p_approver_pin, sp.pin_hash)
       AND (sp.locked_until IS NULL OR sp.locked_until < now())
     LIMIT 1;
    IF v_approver IS NULL THEN
      INSERT INTO audit_log (tenant_id, actor_id, actor_type, action, resource_type, resource_id, metadata)
      VALUES (v_session.tenant_id, auth.uid(), 'staff', 'void.pin_failed', 'session', p_session_id,
              jsonb_build_object('amount', v_amount));
      RETURN json_build_object('status', 'pin_wrong', 'attempts_left', greatest(0, 4 - v_failed));
    END IF;
  END IF;

  UPDATE sessions SET
    status = 'completed',
    ended_at = now(),
    duration_minutes = greatest(
      0,
      extract(epoch FROM (now() - v_session.started_at)) / 60
        - coalesce(v_session.total_paused_seconds, 0) / 60.0
    ),
    subtotal = 0,
    discount_amount = 0,
    discount_reason = 'Ended without billing',
    tax_rate = 0,
    tax_amount = 0,
    total_charged = 0,
    payment_method = 'free',
    voided_at = now(),
    voided_by = auth.uid(),
    void_reason = coalesce(v_reason, 'No reason given'),
    void_amount = v_amount,
    void_approved_by = v_approver,
    void_prev_status = v_session.status
  WHERE id = p_session_id;

  INSERT INTO audit_log (tenant_id, actor_id, actor_type, action, resource_type, resource_id, metadata)
  VALUES (v_session.tenant_id, auth.uid(), 'staff', 'session.voided', 'session', p_session_id,
          jsonb_build_object('amount', v_amount, 'reason', coalesce(v_reason, 'No reason given'),
                             'approved_by', v_approver, 'station_id', v_session.station_id));

  RETURN json_build_object('session_id', p_session_id, 'status', 'voided', 'amount', v_amount);
END;
$function$;

REVOKE ALL ON FUNCTION public.void_session(uuid, text, numeric, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.void_session(uuid, text, numeric, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.restore_voided_session(p_session_id uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_session sessions;
BEGIN
  SELECT * INTO v_session FROM sessions
   WHERE id = p_session_id AND tenant_id = get_my_tenant_id()
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Session not found';
  END IF;
  IF v_session.voided_at IS NULL OR v_session.status <> 'completed' THEN
    RAISE EXCEPTION 'This session was not cancelled';
  END IF;
  IF v_session.voided_at < now() - interval '2 minutes' THEN
    RAISE EXCEPTION 'Too late to undo: a cancel can be undone for 2 minutes';
  END IF;
  IF EXISTS (SELECT 1 FROM sessions s
              WHERE s.station_id = v_session.station_id AND s.id <> p_session_id
                AND s.status IN ('active', 'paused')) THEN
    RAISE EXCEPTION 'Can''t undo: a new session has started on that station';
  END IF;

  UPDATE sessions SET
    status = coalesce(v_session.void_prev_status, 'active'),
    ended_at = NULL,
    duration_minutes = NULL,
    subtotal = 0,
    discount_amount = 0,
    discount_reason = NULL,
    tax_rate = 0,
    tax_amount = 0,
    total_charged = 0,
    payment_method = NULL,
    voided_at = NULL,
    voided_by = NULL,
    void_reason = NULL,
    void_amount = NULL,
    void_approved_by = NULL,
    void_prev_status = NULL
  WHERE id = p_session_id;

  UPDATE stations SET status = 'occupied' WHERE id = v_session.station_id;
  -- The void counted a visit (update_customer_stats); take it back.
  IF v_session.customer_id IS NOT NULL THEN
    UPDATE customers SET total_sessions = greatest(0, total_sessions - 1)
     WHERE id = v_session.customer_id;
  END IF;

  INSERT INTO audit_log (tenant_id, actor_id, actor_type, action, resource_type, resource_id, metadata)
  VALUES (v_session.tenant_id, auth.uid(), 'staff', 'session.void_undone', 'session', p_session_id,
          jsonb_build_object('station_id', v_session.station_id));

  RETURN json_build_object('session_id', p_session_id, 'status', coalesce(v_session.void_prev_status, 'active'));
END;
$function$;

REVOKE ALL ON FUNCTION public.restore_voided_session(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.restore_voided_session(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.shift_summary(p_shift_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v shifts; _to timestamptz; r jsonb;
BEGIN
  SELECT * INTO v FROM shifts WHERE id = p_shift_id AND tenant_id = get_my_tenant_id();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Shift not found';
  END IF;
  _to := coalesce(v.ended_at, now());
  WITH closed AS (
    SELECT s.*,
           (s.voided_at IS NOT NULL
             OR (s.payment_method = 'free' AND s.discount_reason = 'Ended without billing')) AS is_void
      FROM sessions s
     WHERE s.tenant_id = v.tenant_id AND s.status = 'completed' AND s.ended_at >= v.started_at AND s.ended_at < _to
  ),
  billed AS (
    SELECT c.id, c.total_charged, c.discount_amount, c.payment_method::text AS pm,
           c.payment_reference AS ref, c.duration_minutes
      FROM closed c
     WHERE NOT c.is_void
  ),
  voids AS (
    SELECT c.id, c.ended_at, c.void_reason, c.void_amount, st.name AS station_name, p.display_name AS voided_by
      FROM closed c
      LEFT JOIN stations st ON st.id = c.station_id
      LEFT JOIN profiles p ON p.id = c.voided_by
     WHERE c.is_void
  ),
  counter AS (
    SELECT coalesce(o.payment_method::text, 'other') AS pm, o.line_total AS amount, true AS fnb
      FROM session_orders o
     WHERE o.tenant_id = v.tenant_id AND o.session_id IS NULL
       AND coalesce(o.ordered_at, o.created_at) >= v.started_at AND coalesce(o.ordered_at, o.created_at) < _to
    UNION ALL
    SELECT coalesce(i.payment_method::text, 'other'), i.total, false
      FROM invoices i
     WHERE i.tenant_id = v.tenant_id AND i.session_id IS NULL AND i.status IN ('paid', 'issued')
       AND i.created_at >= v.started_at AND i.created_at < _to
  ),
  split AS (
    SELECT b.id FROM billed b WHERE b.pm = 'other' AND coalesce(b.ref, '') LIKE '%+%'
  ),
  money AS (
    SELECT lower(m[1]) AS method, replace(m[2], ',', '')::numeric AS amount
      FROM billed b
      JOIN split sp ON sp.id = b.id,
           regexp_matches(b.ref, '(cash|upi|card)[^0-9]*([0-9][0-9,]*(?:\.[0-9]+)?)', 'gi') AS m
    UNION ALL
    SELECT b.pm, b.total_charged FROM billed b WHERE b.id NOT IN (SELECT id FROM split)
    UNION ALL
    SELECT c.pm, c.amount FROM counter c
  ),
  moments AS (
    SELECT v.started_at AS t
    UNION
    SELECT x.started_at FROM sessions x WHERE x.tenant_id = v.tenant_id AND x.started_at >= v.started_at AND x.started_at < _to
  ),
  peak AS (
    SELECT coalesce(max((
      SELECT count(*) FROM sessions y
       WHERE y.tenant_id = v.tenant_id AND y.status IN ('active', 'paused', 'completed')
         AND y.started_at <= mo.t AND coalesce(y.ended_at, now()) > mo.t
    )), 0) AS n
      FROM moments mo
  )
  SELECT jsonb_build_object(
    'shift_id', v.id, 'status', v.status, 'staff_name', v.staff_name,
    'started_at', v.started_at, 'ended_at', v.ended_at,
    'total_sessions', (SELECT count(*) FROM billed),
    'total_revenue', (SELECT coalesce(sum(total_charged), 0) FROM billed) + (SELECT coalesce(sum(amount), 0) FROM counter),
    'counter_revenue', (SELECT coalesce(sum(amount), 0) FROM counter),
    'total_fnb_revenue', (SELECT coalesce(sum(o.line_total), 0) FROM session_orders o JOIN billed b ON b.id = o.session_id)
                         + (SELECT coalesce(sum(amount), 0) FROM counter WHERE fnb),
    'total_discount', (SELECT coalesce(sum(discount_amount), 0) FROM billed),
    'cash_collected', (SELECT coalesce(sum(amount), 0) FROM money WHERE method = 'cash'),
    'upi_collected', (SELECT coalesce(sum(amount), 0) FROM money WHERE method = 'upi'),
    'card_collected', (SELECT coalesce(sum(amount), 0) FROM money WHERE method = 'card'),
    'other_collected', (SELECT coalesce(sum(amount), 0) FROM money WHERE method = 'other'),
    'free_sessions', (SELECT count(*) FROM billed WHERE pm = 'free'),
    'voided_sessions', (SELECT count(*) FROM voids),
    'void_amount', (SELECT coalesce(sum(void_amount), 0) FROM voids),
    'voids', (SELECT coalesce(jsonb_agg(jsonb_build_object(
                 'station', station_name, 'reason', coalesce(void_reason, 'Not recorded'),
                 'amount', void_amount, 'by', voided_by, 'at', ended_at) ORDER BY ended_at DESC), '[]'::jsonb)
                FROM (SELECT * FROM voids ORDER BY ended_at DESC LIMIT 20) lv),
    'avg_session_duration_min', (SELECT round(coalesce(avg(duration_minutes), 0)::numeric, 1) FROM billed),
    'peak_occupancy', (SELECT n FROM peak)
  ) INTO r;
  RETURN r;
END;
$function$;
