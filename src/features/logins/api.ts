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
