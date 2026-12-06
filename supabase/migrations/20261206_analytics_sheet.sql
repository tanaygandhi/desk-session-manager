-- Analytics sheet (2026-12-06): a venue connects a Google Sheet in the
-- monthly "December Sales" format, and BYOB fills its day tabs.
--
-- Two tables, split on purpose:
--   analytics_sheets        which sheet is connected and how the last test /
--                           fill went. Owners and managers can read it.
--   analytics_sheet_tokens  the Google refresh token. Nobody can read it from
--                           the app; only the analytics-sheet edge function
--                           (service role) uses it.
-- Every write goes through the edge function, except the monthly prompt's
-- answer (answer_analytics_sheet_prompt below).

CREATE TABLE IF NOT EXISTS public.analytics_sheets (
  tenant_id         uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  spreadsheet_id    text NOT NULL,
  spreadsheet_name  text,
  google_email      text,
  connected_by      uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  connected_at      timestamptz NOT NULL DEFAULT now(),
  last_tested_at    timestamptz,
  last_test_ok      boolean,
  last_test_message text,
  last_filled_at    timestamptz,
  last_fill_summary jsonb,
  -- 'YYYY-MM' (India time) of the last monthly "connect a new sheet?" answer,
  -- or of the connection itself. The prompt shows again in a later month.
  prompt_month      text
);

ALTER TABLE public.analytics_sheets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS analytics_sheets_select ON public.analytics_sheets;
CREATE POLICY analytics_sheets_select ON public.analytics_sheets
  FOR SELECT TO authenticated
  USING (tenant_id = get_my_tenant_id() AND get_my_role() IN ('owner', 'manager'));

REVOKE INSERT, UPDATE, DELETE ON public.analytics_sheets FROM anon, authenticated;
REVOKE ALL ON public.analytics_sheets FROM anon;

CREATE TABLE IF NOT EXISTS public.analytics_sheet_tokens (
  tenant_id     uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  refresh_token text NOT NULL,
  google_email  text,
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- RLS on with no policies, and no grants: only the service role reaches it.
ALTER TABLE public.analytics_sheet_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.analytics_sheet_tokens FROM anon, authenticated;

-- The monthly prompt's Yes / No. Either answer settles it for the venue for
-- this month; Yes then opens the sheet picker in the app.
CREATE OR REPLACE FUNCTION public.answer_analytics_sheet_prompt(p_connect_new boolean)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_tenant_id uuid := get_my_tenant_id();
  v_month text := to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM');
BEGIN
  IF v_tenant_id IS NULL THEN
    RAISE EXCEPTION 'No venue for this sign-in';
  END IF;
  IF get_my_role() NOT IN ('owner', 'manager') THEN
    RAISE EXCEPTION 'Only owners and managers can answer this';
  END IF;

  UPDATE analytics_sheets SET prompt_month = v_month WHERE tenant_id = v_tenant_id;

  INSERT INTO audit_log (tenant_id, actor_type, action, resource_type, resource_id, metadata)
  VALUES (v_tenant_id, 'user', 'analytics_sheet.monthly_prompt', 'tenant', v_tenant_id,
          json_build_object('month', v_month, 'connect_new', p_connect_new, 'by', auth.uid()));
  RETURN v_month;
END;
$$;

REVOKE ALL ON FUNCTION public.answer_analytics_sheet_prompt(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.answer_analytics_sheet_prompt(boolean) TO authenticated;
