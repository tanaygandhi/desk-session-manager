-- Razorpay webhook: decide what a captured advance payment means, atomically.
--
-- Before this, razorpay-webhook flipped deposit_paid on whatever booking had
-- the order id, without looking at its status or checking a row matched. A
-- payment that landed after expire-unpaid-deposit-bookings had cancelled the
-- booking (10-minute deadline) was recorded on a CANCELLED booking: the
-- customer was charged, the slot could already be re-sold, and nothing
-- flagged it.
--
-- Now, under the booking row lock (and the same per-station advisory lock
-- public_create_booking takes, so a new booking can't race a reinstatement):
--   pending                          -> mark paid                  'paid'
--   already paid                     -> no-op (webhook retry)      'already_paid'
--   cancelled for payment_expired,
--     slot still free                -> reinstate as pending, paid 'reinstated'
--   anything else                    -> record the payment and write a
--                                       booking.deposit_needs_refund audit row
--                                       for staff to refund      'needs_refund'
--   no booking with this order id    ->                            'not_found'
--
-- Service role only: called by the razorpay-webhook edge function after it
-- has verified Razorpay's signature.

CREATE OR REPLACE FUNCTION public._pb_confirm_deposit(p_order_id text, p_payment_id text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_b bookings;
BEGIN
  SELECT * INTO v_b FROM bookings WHERE razorpay_order_id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF v_b.deposit_paid THEN RETURN 'already_paid'; END IF;

  IF v_b.status = 'pending' THEN
    UPDATE bookings SET deposit_paid = true, razorpay_payment_id = p_payment_id, payment_deadline = NULL
     WHERE id = v_b.id;
    RETURN 'paid';
  END IF;

  IF v_b.status = 'cancelled' AND v_b.cancel_reason = 'payment_expired' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(v_b.station_id::text, 0));
    IF _pb_station_free(v_b.tenant_id, v_b.station_id, v_b.booking_date, v_b.start_time, v_b.duration_minutes) THEN
      UPDATE bookings
         SET status = 'pending', cancel_reason = NULL, deposit_paid = true,
             razorpay_payment_id = p_payment_id, payment_deadline = NULL
       WHERE id = v_b.id;
      INSERT INTO audit_log (tenant_id, actor_type, action, resource_type, resource_id, metadata)
      VALUES (v_b.tenant_id, 'system', 'booking.deposit_reinstated', 'booking', v_b.id,
              jsonb_build_object('payment_id', p_payment_id, 'order_id', p_order_id, 'amount', v_b.deposit_amount));
      RETURN 'reinstated';
    END IF;
  END IF;

  -- Money was taken but there is no live booking to attach it to.
  UPDATE bookings SET deposit_paid = true, razorpay_payment_id = p_payment_id WHERE id = v_b.id;
  INSERT INTO audit_log (tenant_id, actor_type, action, resource_type, resource_id, metadata)
  VALUES (v_b.tenant_id, 'system', 'booking.deposit_needs_refund', 'booking', v_b.id,
          jsonb_build_object('payment_id', p_payment_id, 'order_id', p_order_id, 'amount', v_b.deposit_amount,
                             'booking_status', v_b.status, 'cancel_reason', v_b.cancel_reason));
  RETURN 'needs_refund';
END;
$function$;

REVOKE ALL ON FUNCTION public._pb_confirm_deposit(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._pb_confirm_deposit(text, text) TO service_role;
