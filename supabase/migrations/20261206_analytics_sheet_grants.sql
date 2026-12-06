-- analytics_sheets: signed-in users get SELECT (under RLS) and nothing else.
-- 20261206_analytics_sheet revoked writes but left Supabase's default
-- TRUNCATE / TRIGGER / REFERENCES grants in place. The API can't use them,
-- but the table should say exactly what the app may do.
REVOKE ALL ON public.analytics_sheets FROM anon, authenticated;
GRANT SELECT ON public.analytics_sheets TO authenticated;
