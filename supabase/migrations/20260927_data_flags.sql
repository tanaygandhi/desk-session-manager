-- Private flags on records we know are wrong but have chosen not to change yet.
--
-- First use: Incident #6. "Cancel Session (no charge)" billed the full price
-- as payment "other" with no invoice, overstating revenue. The founder decided
-- (2026-09-27) not to correct the venues' books for now, only to mark the
-- sessions so they aren't forgotten. The sessions themselves are untouched.
--
-- Service role only (RLS on, no policies): nothing here is visible in any
-- venue's app, and it never alters the flagged rows.
--
-- Find them later:
--   SELECT f.*, s.total_charged FROM data_flags f JOIN sessions s ON s.id = f.resource_id
--    WHERE f.incident = 'INC-6' AND f.resolved_at IS NULL;
-- Resolve: set resolved_at + resolution when corrected (or deliberately kept).

CREATE TABLE IF NOT EXISTS public.data_flags (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  incident      text NOT NULL,                -- e.g. 'INC-6' (INCIDENTS.md #6)
  tenant_id     uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  resource_type text NOT NULL,                -- e.g. 'session'
  resource_id   uuid NOT NULL,
  amount        numeric(12,2),                -- the amount in question, at flag time
  note          text NOT NULL,
  flagged_at    timestamptz NOT NULL DEFAULT now(),
  resolved_at   timestamptz,
  resolution    text,
  UNIQUE (incident, resource_type, resource_id)
);
ALTER TABLE public.data_flags ENABLE ROW LEVEL SECURITY;  -- no policies: service role only
REVOKE ALL ON public.data_flags FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS data_flags_open_idx ON public.data_flags (incident) WHERE resolved_at IS NULL;

-- Incident #6: every completed session billed as "other" with a charge, no
-- payment reference (a split payment always has one) and no invoice (every real
-- bill gets one). That is the "no charge" cancel button's footprint.
INSERT INTO public.data_flags (incident, tenant_id, resource_type, resource_id, amount, note)
SELECT 'INC-6', s.tenant_id, 'session', s.id, s.total_charged,
       CASE WHEN EXISTS (SELECT 1 FROM public.sessions o
                          WHERE o.tenant_id = s.tenant_id AND o.id <> s.id AND o.ended_at = s.ended_at)
            THEN 'Cancel (no charge) recorded as revenue. Closed at the same instant as other sessions -- may be a bulk/database close rather than the button; confirm with the venue before correcting.'
            ELSE 'Cancel (no charge) recorded as revenue; should be ₹0 / free.'
       END
  FROM public.sessions s
 WHERE s.status = 'completed'
   AND s.payment_method = 'other'
   AND s.total_charged > 0
   AND s.payment_reference IS NULL
   AND NOT EXISTS (SELECT 1 FROM public.invoices i WHERE i.session_id = s.id)
ON CONFLICT (incident, resource_type, resource_id) DO NOTHING;
