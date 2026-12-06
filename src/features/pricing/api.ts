import { supabase } from "@/lib/supabase";

/**
 * "Holiday today": switch happy hours off (or back on) for the rest of
 * today, India time. Sessions already running keep the price they started
 * with. Returns the date they're off for, or null when back on.
 */
export async function setHappyHoursOffToday(off: boolean): Promise<string | null> {
  const { data, error } = await supabase.rpc(
    "set_happy_hour_off" as never,
    { p_off: off } as never,
  );
  if (error) throw error;
  return (data as string | null) ?? null;
}
