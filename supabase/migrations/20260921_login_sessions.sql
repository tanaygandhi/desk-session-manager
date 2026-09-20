-- Concurrent logins: who is signed in to a tenant right now, from which device.
-- Additive only (new table + RPCs); nothing existing is altered.
--
-- The app registers a login on load and heartbeats every minute. A login counts
-- as "online" while its last heartbeat is under 3 minutes old and it has not
-- been ended (sign-out). Name and role come from the verified JWT/profile, never
-- from the client; only the device label is client-supplied.

CREATE TABLE IF NOT EXISTS public.login_sessions (
  id           uuid PRIMARY KEY,               -- generated per browser+user by the client
  tenant_id    uuid NOT NULL,
  user_id      uuid NOT NULL,
  display_name text,
  role         text,
  device       text,
  started_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  ended_at     timestamptz
);

CREATE INDEX IF NOT EXISTS login_sessions_tenant_seen_idx
  ON public.login_sessions (tenant_id, last_seen_at DESC);

ALTER TABLE public.login_sessions ENABLE ROW LEVEL SECURITY;

-- Read-only for the tenant's own users; all writes go through the RPCs below.
DROP POLICY IF EXISTS login_sessions_select ON public.login_sessions;
CREATE POLICY login_sessions_select ON public.login_sessions
  FOR SELECT TO authenticated
  USING (tenant_id = get_my_tenant_id());

CREATE OR REPLACE FUNCTION public.login_heartbeat(p_key uuid, p_device text DEFAULT NULL)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant uuid := get_my_tenant_id();
  v_uid    uuid := auth.uid();
  v_claims jsonb := COALESCE(current_setting('request.jwt.claims', true), '{}')::jsonb;
  v_name   text;
  v_role   text;
BEGIN
  IF v_tenant IS NULL OR v_uid IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;

  SELECT COALESCE(v_claims ->> 'staff_name', p.display_name),
         COALESCE(v_claims ->> 'staff_role', p.role::text)
    INTO v_name, v_role
    FROM profiles p WHERE p.id = v_uid;

  INSERT INTO login_sessions (id, tenant_id, user_id, display_name, role, device)
  VALUES (p_key, v_tenant, v_uid, v_name, v_role, left(p_device, 80))
  ON CONFLICT (id) DO UPDATE
     SET last_seen_at = now(),
         ended_at     = NULL,
         display_name = EXCLUDED.display_name,
         role         = EXCLUDED.role,
         device       = EXCLUDED.device
   WHERE login_sessions.user_id = v_uid AND login_sessions.tenant_id = v_tenant;

  -- Keep the table small: history older than 30 days is not useful here.
  DELETE FROM login_sessions WHERE tenant_id = v_tenant AND last_seen_at < now() - interval '30 days';
END;
$function$;

CREATE OR REPLACE FUNCTION public.login_end(p_key uuid)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  UPDATE login_sessions SET ended_at = now()
   WHERE id = p_key AND user_id = auth.uid() AND tenant_id = get_my_tenant_id() AND ended_at IS NULL;
$function$;

-- Logins seen in the last 24h for the caller's tenant, newest activity first.
CREATE OR REPLACE FUNCTION public.list_recent_logins()
 RETURNS TABLE (
   id uuid, user_id uuid, display_name text, role text, device text,
   started_at timestamptz, last_seen_at timestamptz, ended_at timestamptz, is_online boolean
 )
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT l.id, l.user_id, l.display_name, l.role, l.device, l.started_at, l.last_seen_at, l.ended_at,
         (l.ended_at IS NULL AND l.last_seen_at > now() - interval '3 minutes') AS is_online
    FROM login_sessions l
   WHERE l.tenant_id = get_my_tenant_id()
     AND l.last_seen_at > now() - interval '24 hours'
   ORDER BY l.last_seen_at DESC
   LIMIT 200;
$function$;

REVOKE ALL ON FUNCTION public.login_heartbeat(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.login_end(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_recent_logins() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.login_heartbeat(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.login_end(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_recent_logins() TO authenticated;
