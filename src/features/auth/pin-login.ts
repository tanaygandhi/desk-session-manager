import { supabase, supabaseAnonKey, supabaseUrl } from "@/lib/supabase";

export const PIN_MAX_ATTEMPTS = 5;
export const PIN_LOCKOUT_SECONDS = 30;

export interface PinLoginResult {
  ok: boolean;
  error?: string;
}

/**
 * Calls the `auth-pin` edge function and establishes a Supabase session
 * when tokens are returned. Never throws — always resolves a result.
 */
export async function loginWithPin(
  tenantSlug: string,
  pin: string,
): Promise<PinLoginResult> {
  const slug = tenantSlug.trim().toLowerCase();
  if (!slug) return { ok: false, error: "Enter your workspace ID" };
  if (!pin) return { ok: false, error: "Enter a 4-digit PIN" };
  try {
    const response = await fetch(`${supabaseUrl}/functions/v1/auth-pin`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${supabaseAnonKey}`,
      },
      body: JSON.stringify({ tenant_slug: slug, pin }),
    });

    const data = (await response.json().catch(() => ({}))) as {
      token?: string;
      access_token?: string;
      refresh_token?: string;
      error?: string;
      message?: string;
    };

    if (!response.ok || data.error) {
      return { ok: false, error: data.error || data.message || "Incorrect PIN" };
    }

    const accessToken = data.token || data.access_token;
    if (accessToken && data.refresh_token) {
      const { error } = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: data.refresh_token,
      });
      if (error) return { ok: false, error: error.message };
    }

    return { ok: true };
  } catch (err) {
    return { ok: false, error: (err as Error)?.message || "PIN login failed" };
  }
}
