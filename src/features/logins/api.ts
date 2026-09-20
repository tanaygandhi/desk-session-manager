import { supabase } from "@/lib/supabase";

export interface LoginRow {
  id: string;
  userId: string;
  name: string;
  role: string;
  device: string;
  startedAt: string;
  lastSeenAt: string;
  endedAt: string | null;
  online: boolean;
}

/** One key per browser and user, so several tabs count as one login. */
export function loginKeyFor(userId: string): string {
  const k = `byob.loginKey.${userId}`;
  try {
    const existing = window.localStorage.getItem(k);
    if (existing) return existing;
    const fresh = crypto.randomUUID();
    window.localStorage.setItem(k, fresh);
    return fresh;
  } catch {
    return crypto.randomUUID();
  }
}

export async function loginHeartbeat(key: string, device: string): Promise<void> {
  const { error } = await supabase.rpc("login_heartbeat", { p_key: key, p_device: device });
  if (error) throw error;
}

export async function loginEnd(key: string): Promise<void> {
  await supabase.rpc("login_end", { p_key: key });
}

export async function fetchRecentLogins(): Promise<LoginRow[]> {
  const { data, error } = await supabase.rpc("list_recent_logins");
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    userId: String(r.user_id),
    name: (r.display_name as string) || "Unknown",
    role: (r.role as string) || "",
    device: (r.device as string) || "Unknown device",
    startedAt: String(r.started_at),
    lastSeenAt: String(r.last_seen_at),
    endedAt: (r.ended_at as string | null) ?? null,
    online: Boolean(r.is_online),
  }));
}

export interface LoginAction {
  id: string;
  action: string;
  createdAt: string;
  /** How many devices this person was signed in on when it happened (1 = certain). */
  candidates: number;
}

export async function fetchLoginActivity(loginId: string): Promise<LoginAction[]> {
  const { data, error } = await supabase.rpc("list_login_activity", { p_login: loginId });
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    action: String(r.action),
    createdAt: String(r.created_at),
    candidates: Number(r.login_candidates ?? 1),
  }));
}

const ACTION_LABELS: Record<string, string> = {
  "auth.pin_success": "Signed in",
  "auth.pin_failed": "Failed sign-in",
  "session.bill": "Billed a session",
};
export const actionLabel = (a: string): string => ACTION_LABELS[a] ?? a;
