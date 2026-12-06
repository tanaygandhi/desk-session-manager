-- Customer visits / spend: count sessions billed while paused (2026-12-06).
--
-- session_customer_stats only fired on active -> completed. The checkout
-- flow usually bills a session that is paused (278 of WAGMI's 499 billed
-- sessions with a customer), so those visits and that spend were never added
-- to customers.total_sessions / total_spent. Cancelling a paused session
-- (also -> completed, at Rs 0) wasn't counted either, but "Undo cancel"
-- (restore_voided_session) still took one visit off.
--
-- Now any active/paused -> completed counts once. A completed session can't
-- go back to active/paused except through restore_voided_session, which
-- already takes its visit off, so nothing is counted twice.
--
-- Existing totals are NOT recalculated here; that is a separate step, run
-- only once the owner has approved the numbers.

DROP TRIGGER IF EXISTS session_customer_stats ON public.sessions;
CREATE TRIGGER session_customer_stats
  AFTER UPDATE ON public.sessions
  FOR EACH ROW
  WHEN (OLD.status IN ('active'::session_status, 'paused'::session_status)
        AND NEW.status = 'completed'::session_status)
  EXECUTE FUNCTION public.update_customer_stats();
