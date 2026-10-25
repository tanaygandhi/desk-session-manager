/**
 * Staff time off <-> Supabase (2026-10-25). Tables: staff_time_off,
 * venue_closures, staff_pins.week_off_days (migration 20261025_staff_time_off).
 * Owners and managers read and write all of it; RLS enforces that.
 */
import { supabase } from "@/lib/supabase";
import { getCurrentUserContext } from "@/lib/tenant-context";
import { istMidnightUtc } from "@/lib/time";
import {
  addDays,
  dayOfWeek,
  offPhrase,
  type Closure,
  type ShiftSpan,
  type StaffMember,
  type TimeOff,
  type TimeOffKind,
} from "./time-off";

type Row = Record<string, unknown>;

const str = (v: unknown) => (v == null ? null : String(v));

export interface TimeOffData {
  staff: StaffMember[];
  /** Entries that end this year or later. */
  timeOff: TimeOff[];
  /** Closed days from 1 Jan this year on. */
  closures: Closure[];
}

/** Active staff, their time off and the venue's closed days, from 1 Jan of `year`. */
export async function fetchTimeOff(year: number): Promise<TimeOffData> {
  const { tenantId } = await getCurrentUserContext();
  const from = `${year}-01-01`;
  const [pins, entries, closed] = await Promise.all([
    supabase
      .from("staff_pins")
      .select("id, name, week_off_days, active")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: true }),
    supabase
      .from("staff_time_off")
      .select("id, staff_id, kind, from_date, to_date, note")
      .eq("tenant_id", tenantId)
      .gte("to_date", from)
      .order("from_date", { ascending: true }),
    supabase
      .from("venue_closures")
      .select("id, closed_on, reason")
      .eq("tenant_id", tenantId)
      .gte("closed_on", from)
      .order("closed_on", { ascending: true }),
  ]);
  if (pins.error) throw pins.error;
  if (entries.error) throw entries.error;
  if (closed.error) throw closed.error;
  return {
    staff: ((pins.data ?? []) as Row[])
      .filter((r) => r["active"] !== false)
      .map((r) => ({
        id: String(r["id"]),
        name: String(r["name"] ?? "Unnamed"),
        weekOffDays: Array.isArray(r["week_off_days"]) ? (r["week_off_days"] as number[]) : [],
      })),
    timeOff: ((entries.data ?? []) as Row[]).map((r) => ({
      id: String(r["id"]),
      staffId: String(r["staff_id"]),
      kind: String(r["kind"]) as TimeOffKind,
      from: String(r["from_date"]),
      to: String(r["to_date"]),
      note: str(r["note"]),
    })),
    closures: ((closed.data ?? []) as Row[]).map((r) => ({
      id: String(r["id"]),
      date: String(r["closed_on"]),
      reason: str(r["reason"]),
    })),
  };
}

const instantOf = (key: string, plusDays = 0) => {
  const [y, m, d] = key.split("-").map(Number);
  return istMidnightUtc(y, m - 1, d + plusDays);
};

/** Shifts that overlap the 7 days from `weekStart` (India time). */
export async function fetchWeekShifts(weekStart: string): Promise<ShiftSpan[]> {
  const { tenantId } = await getCurrentUserContext();
  const from = instantOf(weekStart).toISOString();
  const to = instantOf(addDays(weekStart, 7)).toISOString();
  const { data, error } = await supabase
    .from("shifts")
    .select("staff_id, staff_name, started_at, ended_at")
    .eq("tenant_id", tenantId)
    .lt("started_at", to)
    .or(`ended_at.is.null,ended_at.gte.${from}`)
    .order("started_at", { ascending: true })
    .limit(500);
  if (error) throw error;
  return ((data ?? []) as Row[]).map((r) => ({
    staffId: str(r["staff_id"]),
    staffName: String(r["staff_name"] ?? ""),
    startedAt: String(r["started_at"]),
    endedAt: str(r["ended_at"]),
  }));
}

export async function addTimeOff(entry: {
  staffId: string;
  kind: TimeOffKind;
  from: string;
  to: string;
  note: string;
}): Promise<void> {
  const { tenantId } = await getCurrentUserContext();
  const { error } = await supabase.from("staff_time_off").insert({
    tenant_id: tenantId,
    staff_id: entry.staffId,
    kind: entry.kind,
    from_date: entry.from,
    to_date: entry.to,
    note: entry.note.trim() || null,
  });
  if (error) throw error;
}

export async function removeTimeOff(id: string): Promise<void> {
  const { error } = await supabase.from("staff_time_off").delete().eq("id", id);
  if (error) throw error;
}

export async function setWeekOffs(staffId: string, days: number[]): Promise<void> {
  const clean = [...new Set(days.filter((d) => d >= 0 && d <= 6))].sort();
  const { error } = await supabase
    .from("staff_pins")
    .update({ week_off_days: clean })
    .eq("id", staffId);
  if (error) throw error;
}

export async function addClosure(date: string, reason: string): Promise<void> {
  const { tenantId } = await getCurrentUserContext();
  const { error } = await supabase
    .from("venue_closures")
    .insert({ tenant_id: tenantId, closed_on: date, reason: reason.trim() || null });
  if (error) {
    if ((error as { code?: string }).code === "23505")
      throw new Error("That day is already closed");
    throw error;
  }
}

export async function removeClosure(id: string): Promise<void> {
  const { error } = await supabase.from("venue_closures").delete().eq("id", id);
  if (error) throw error;
}

/** Bookings still on for a day: to move or cancel before closing it. */
export async function countBookingsOn(date: string): Promise<number> {
  const { tenantId } = await getCurrentUserContext();
  const { count, error } = await supabase
    .from("bookings")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenantId)
    .eq("booking_date", date)
    .not("status", "in", "(cancelled,no_show,completed)");
  if (error) throw error;
  return count ?? 0;
}

/** Today's time off for one person, for the start-shift warning; null if they're in. */
export async function timeOffToday(staffId: string, today: string): Promise<TimeOff | null> {
  const { data, error } = await supabase
    .from("staff_time_off")
    .select("id, staff_id, kind, from_date, to_date, note")
    .eq("staff_id", staffId)
    .lte("from_date", today)
    .gte("to_date", today)
    .limit(1)
    .maybeSingle();
  if (error || !data) return null;
  const r = data as Row;
  return {
    id: String(r["id"]),
    staffId: String(r["staff_id"]),
    kind: String(r["kind"]) as TimeOffKind,
    from: String(r["from_date"]),
    to: String(r["to_date"]),
    note: str(r["note"]),
  };
}

/**
 * "on leave" / "on their week-off" when this person shouldn't be working
 * today, else null: the start-shift warning. Staff can't read staff_pins, so
 * week-offs are only checked when an owner or manager starts the shift.
 */
export async function offTodayPhrase(staffId: string, today: string): Promise<string | null> {
  const entry = await timeOffToday(staffId, today);
  if (entry) return offPhrase(entry.kind);
  const { data } = await supabase
    .from("staff_pins")
    .select("week_off_days")
    .eq("id", staffId)
    .maybeSingle();
  const days = (data as Row | null)?.["week_off_days"];
  return Array.isArray(days) && days.includes(dayOfWeek(today)) ? offPhrase("week_off") : null;
}
