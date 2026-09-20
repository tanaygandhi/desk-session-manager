-- Link each audit entry to the login (device) it happened on.
-- Additive: two nullable columns + a BEFORE INSERT trigger. No writer changes.
--
-- Attribution rule: the actor's currently-online login (heartbeat < 5 min old,
-- not signed out). login_candidates records how many such logins the actor had;
-- 1 means the link is certain, >1 means "most recently active of N devices".
-- Login events themselves (auth.pin_*) are linked afterwards by login_heartbeat,
-- because the login row does not exist yet when they are written.

ALTER TABLE public.audit_log
  ADD COLUMN IF NOT EXISTS login_session_id uuid,
  ADD COLUMN IF NOT EXISTS login_candidates integer;

CREATE INDEX IF NOT EXISTS audit_log_login_idx ON public.audit_log (login_session_id) WHERE login_session_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.audit_link_login()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_n int;
  v_id uuid;
BEGIN
  IF NEW.login_session_id IS NULL AND NEW.actor_id IS NOT NULL AND NEW.action NOT LIKE 'auth.%' THEN
    SELECT count(*), (array_agg(id ORDER BY last_seen_at DESC))[1]
      INTO v_n, v_id
      FROM login_sessions
     WHERE user_id = NEW.actor_id
       AND tenant_id = NEW.tenant_id
       AND ended_at IS NULL
       AND last_seen_at > now() - interval '5 minutes';
    IF v_n > 0 THEN
      NEW.login_session_id := v_id;
      NEW.login_candidates := v_n;
    END IF;
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RETURN NEW;  -- never let attribution block a real audit write
END;
$function$;

DROP TRIGGER IF EXISTS audit_link_login ON public.audit_log;
CREATE TRIGGER audit_link_login BEFORE INSERT ON public.audit_log
  FOR EACH ROW EXECUTE FUNCTION public.audit_link_login();

-- Same as before, plus: when a login row is first created, attach the sign-in
-- audit entry (auth.pin_success) written a moment earlier.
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
  v_new    boolean;
BEGIN
  IF v_tenant IS NULL OR v_uid IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;

  SELECT COALESCE(v_claims ->> 'staff_name', p.display_name),
         COALESCE(v_claims ->> 'staff_role', p.role::text)
    INTO v_name, v_role
    FROM profiles p WHERE p.id = v_uid;

  v_new := NOT EXISTS (SELECT 1 FROM login_sessions WHERE id = p_key);

  INSERT INTO login_sessions (id, tenant_id, user_id, display_name, role, device)
  VALUES (p_key, v_tenant, v_uid, v_name, v_role, left(p_device, 80))
  ON CONFLICT (id) DO UPDATE
     SET last_seen_at = now(),
         ended_at     = NULL,
         display_name = EXCLUDED.display_name,
         role         = EXCLUDED.role,
         device       = EXCLUDED.device
   WHERE login_sessions.user_id = v_uid AND login_sessions.tenant_id = v_tenant;

  IF v_new THEN
    UPDATE audit_log
       SET login_session_id = p_key, login_candidates = 1
     WHERE tenant_id = v_tenant AND actor_id = v_uid
       AND action = 'auth.pin_success'
       AND login_session_id IS NULL
       AND created_at > now() - interval '2 minutes';
  END IF;

  DELETE FROM login_sessions WHERE tenant_id = v_tenant AND last_seen_at < now() - interval '30 days';
END;
$function$;

-- What one login did (owners/managers only, same rule as audit_log's own policy).
CREATE OR REPLACE FUNCTION public.list_login_activity(p_login uuid)
 RETURNS TABLE (id uuid, action text, resource_type text, resource_id uuid, created_at timestamptz, login_candidates integer, metadata jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT a.id, a.action, a.resource_type, a.resource_id, a.created_at, a.login_candidates, a.metadata
    FROM audit_log a
   WHERE a.login_session_id = p_login
     AND a.tenant_id = get_my_tenant_id()
     AND get_my_role() = ANY (ARRAY['owner'::staff_role, 'manager'::staff_role])
   ORDER BY a.created_at DESC
   LIMIT 100;
$function$;

REVOKE ALL ON FUNCTION public.list_login_activity(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_login_activity(uuid) TO authenticated;
