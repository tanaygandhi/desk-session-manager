import { supabase } from "@/lib/supabase";
import { activeBranchId } from "@/features/branches/active-branch";

export interface CurrentUserContext {
  userId: string;
  tenantId: string;
  role: string | null;
}

/**
 * Resolves the signed-in user's tenant (and role) in one round trip. This is
 * the single place that pipeline lives — every data-access function that
 * needs tenant scoping should call this instead of re-deriving it inline.
 *
 * Uses getSession(), not getUser(): getUser() re-validates against GoTrue's
 * own session store over the network, which PIN-login sessions (a manually
 * signed JWT from the auth-pin Edge Function, never issued by GoTrue) can
 * fail with no visible error to the caller. getSession() just reads the
 * locally persisted session, which is what AuthProvider's own bootstrap
 * uses and is proven to work for both PIN and email/Google sessions.
 */
export async function getCurrentUserContext(): Promise<CurrentUserContext> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const user = session?.user;
  if (!user) throw new Error("Not authenticated");
  const { data, error } = await supabase
    .from("profiles")
    .select("tenant_id, role")
    .eq("id", user.id)
    .maybeSingle();
  if (error) throw error;
  const row = data as { tenant_id?: string; role?: string } | null;
  if (!row?.tenant_id) throw new Error("No workspace found for this account");
  // The branch this tab is in (the database uses the same one, from the
  // request header); the profile's venue is the home branch.
  return { userId: user.id, tenantId: activeBranchId() ?? row.tenant_id, role: row.role ?? null };
}

/** Convenience wrapper for call sites that only need the tenant id. */
export async function getCurrentTenantId(): Promise<string> {
  return (await getCurrentUserContext()).tenantId;
}
