-- Receipts at a branch say which branch (QA round 3, item 10).
--
-- A branch keeps the business's name (tenants.name) and its own branch_name,
-- but every invoice path (stop-session, add-ons, counter sales, the app's own
-- invoice call) snapshots only tenants.name. So all of "Test"'s branches
-- printed plain "Test". A trigger fills in the branch once, for every path:
-- "Test · Bristol 2 Branch". Venues without a branch name (WAGMI today) are
-- unchanged, and an invoice that already names the branch is left alone.

CREATE OR REPLACE FUNCTION public.invoices_add_branch_name()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_branch text;
BEGIN
  SELECT nullif(btrim(branch_name), '') INTO v_branch FROM tenants WHERE id = NEW.tenant_id;
  IF v_branch IS NOT NULL
     AND position(lower(v_branch) IN lower(coalesce(NEW.business_name, ''))) = 0 THEN
    NEW.business_name := CASE
      WHEN nullif(btrim(NEW.business_name), '') IS NULL THEN v_branch
      ELSE btrim(NEW.business_name) || ' · ' || v_branch
    END;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS invoices_branch_name ON public.invoices;
CREATE TRIGGER invoices_branch_name
  BEFORE INSERT ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.invoices_add_branch_name();
