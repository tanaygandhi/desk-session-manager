/**
 * Staff performance <-> Supabase wiring.
 *
 * Read-only roster, per-staff performance attribution and shift history.
 * Mirrors src/features/analytics/api.ts: tenant is resolved from the current
 * user's own profile row and the view is restricted to owner/manager roles.
 *
 * SECURITY: `staff_pins.pin_hash` is never selected or returned. PINs are
 * one-way hashed and can never be displayed.
 */
import { supabase } from "@/lib/supabase";
import { getCurrentUserContext } from "@/lib/tenant-context";
import { istMidnightUtc, istWallClockNow } from "@/lib/time";
import { rangeWindow, type PresetKey } from "@/features/analytics/ranges";

export type StaffRange = PresetKey;

export class StaffPermissionError extends Error {
  constructor() {
    super("Staff performance is only available to owners and managers.");
    this.name = "StaffPermissionError";
  }
}

export type PinStatus = "Active" | "Locked" | "Inactive" | "unknown";

export interface RosterMember {
  id: string;
  name: string;
  role: string;
  avatarUrl: string | null;
  createdAt: string | null;
  /** Only present when a matching staff_pins row is readable. */
  phone: string | null;
  /** "unknown" when the staff_pins row is unreadable (owner-only RLS). */
  pinStatus: PinStatus;
  active: boolean | null;
}

export interface StaffPerformance {
  staffId: string;
  name: string;
  role: string;
  sessions: number;
  revenue: number;
  fnbRevenue: number;
  avgTransaction: number;
}

export interface ShiftHistoryRow {
  id: string;
  staffName: string;
  startedAt: string | null;
  endedAt: string | null;
  durationMinutes: number | null;
  totalSessions: number;
  totalRevenue: number;
  cash: number;
  upi: number;
  card: number;
  totalDiscount: number;
}

export interface StaffData {
  roster: RosterMember[];
  performance: StaffPerformance[];
  shifts: ShiftHistoryRow[];
  /** True when staff_pins was denied — phone/PIN status are omitted. */
  pinsUnavailable: boolean;
}

type Row = Record<string, any>;

const num = (v: unknown) => (v == null ? 0 : Number(v) || 0);

function isPermissionError(err: any) {
  const code = err?.code ?? "";
  const msg = String(err?.message ?? "").toLowerCase();
  return code === "42501" || code === "PGRST301" || msg.includes("permission denied");
}

function rangeStart(range: StaffRange): Date {
  // IST midnight on the range's first day (the 1st for This Month).
  const { start } = rangeWindow(range, istWallClockNow());
  return istMidnightUtc(start.getFullYear(), start.getMonth(), start.getDate());
}

function pinStatusOf(row: Row | undefined): PinStatus {
  if (!row) return "unknown";
  if (row["active"] === false) return "Inactive";
  const locked = row["locked_until"] ? new Date(String(row["locked_until"])) : null;
  if (locked && locked.getTime() > Date.now()) return "Locked";
  return "Active";
}

async function getTenantId(): Promise<string> {
  const { tenantId, role: rawRole } = await getCurrentUserContext();
  const role = String(rawRole ?? "").toLowerCase();
  if (role && role !== "owner" && role !== "manager" && role !== "admin") {
    throw new StaffPermissionError();
  }
  return tenantId;
}

export async function fetchStaffData(range: StaffRange): Promise<StaffData> {
  try {
    const tenantId = await getTenantId();
    const startISO = rangeStart(range).toISOString();
    const nowISO = new Date().toISOString();

    // ---- roster: staff_pins is the actual source of truth for who's staff.
    // A staff member added from Settings only ever gets a staff_pins row --
    // profiles is populated lazily, the first time they log in with their PIN
    // (auth-pin creates it then). Building the roster from profiles made
    // freshly-added staff invisible here until their first login, even though
    // their PIN already worked. profiles is now supplementary (avatar only).
    let pinsUnavailable = false;
    const pinsById = new Map<string, Row>();
    {
      const { data, error } = await supabase
        .from("staff_pins")
        .select(
          "id, name, role, phone, active, failed_attempts, locked_until, last_login_at, created_at",
        )
        .eq("tenant_id", tenantId)
        .order("created_at", { ascending: true });
      if (error) {
        pinsUnavailable = true;
      } else {
        for (const r of (data ?? []) as Row[]) pinsById.set(String(r["id"]), r);
      }
    }

    const { data: profileRaw, error: profileErr } = await supabase
      .from("profiles")
      .select("id, display_name, role, avatar_url, created_at")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: true });
    if (profileErr) throw profileErr;
    const profiles = (profileRaw ?? []) as Row[];
    const profilesById = new Map<string, Row>(profiles.map((p) => [String(p["id"]), p]));

    const roster: RosterMember[] = pinsUnavailable
      ? // Degrade to whatever profiles exist if staff_pins is unreadable --
        // shouldn't happen for an owner/manager given current RLS, but better
        // than showing an empty roster.
        profiles.map((p) => ({
          id: String(p["id"]),
          name: String(p["display_name"] ?? "Unnamed"),
          role: String(p["role"] ?? "staff"),
          avatarUrl: (p["avatar_url"] as string | null) ?? null,
          createdAt: (p["created_at"] as string | null) ?? null,
          phone: null,
          pinStatus: "unknown" as PinStatus,
          active: null,
        }))
      : Array.from(pinsById.values()).map((pin) => {
          const profile = profilesById.get(String(pin["id"]));
          return {
            id: String(pin["id"]),
            name: String(pin["name"] ?? profile?.["display_name"] ?? "Unnamed"),
            role: String(pin["role"] ?? profile?.["role"] ?? "staff"),
            avatarUrl: (profile?.["avatar_url"] as string | null) ?? null,
            createdAt:
              (pin["created_at"] as string | null) ??
              (profile?.["created_at"] as string | null) ??
              null,
            phone: (pin["phone"] as string | null) ?? null,
            pinStatus: pinStatusOf(pin),
            active: pin["active"] !== false,
          };
        });

    // ---- performance: completed sessions in range
    const { data: sessionRaw, error: sessionErr } = await supabase
      .from("sessions")
      .select("staff_id, total_charged, ended_at")
      .eq("tenant_id", tenantId)
      .eq("status", "completed")
      .gte("ended_at", startISO)
      .lte("ended_at", nowISO);
    if (sessionErr) throw sessionErr;

    const { data: orderRaw, error: orderErr } = await supabase
      .from("session_orders")
      .select("staff_id, line_total, ordered_at")
      .eq("tenant_id", tenantId)
      .gte("ordered_at", startISO)
      .lte("ordered_at", nowISO);
    if (orderErr) throw orderErr;

    const byStaff = new Map<string, { sessions: number; revenue: number; fnb: number }>();
    const bucket = (id: string) => {
      let b = byStaff.get(id);
      if (!b) {
        b = { sessions: 0, revenue: 0, fnb: 0 };
        byStaff.set(id, b);
      }
      return b;
    };
    for (const r of (sessionRaw ?? []) as Row[]) {
      if (!r["staff_id"]) continue;
      const b = bucket(String(r["staff_id"]));
      b.sessions += 1;
      b.revenue += num(r["total_charged"]);
    }
    for (const r of (orderRaw ?? []) as Row[]) {
      if (!r["staff_id"]) continue;
      bucket(String(r["staff_id"])).fnb += num(r["line_total"]);
    }

    // Sales are credited to whoever was signed in: a PIN staff member (roster)
    // or an account like the owner's (profiles). Owners used to show as
    // "Unknown member" because only the PIN roster was checked (QA 2026-09-29).
    const nameOf = new Map<string, { name: string; role: string }>(
      profiles.map((p) => [
        String(p["id"]),
        { name: String(p["display_name"] ?? "Owner"), role: String(p["role"] ?? "owner") },
      ]),
    );
    for (const m of roster) nameOf.set(m.id, { name: m.name, role: m.role });
    const performance: StaffPerformance[] = Array.from(byStaff.entries())
      .map(([staffId, b]) => ({
        staffId,
        name: nameOf.get(staffId)?.name ?? "Unknown member",
        role: nameOf.get(staffId)?.role ?? "staff",
        sessions: b.sessions,
        revenue: b.revenue,
        fnbRevenue: b.fnb,
        avgTransaction: b.sessions > 0 ? (b.revenue + b.fnb) / b.sessions : 0,
      }))
      .sort((a, b) => b.revenue - a.revenue);

    // ---- shift history
    const { data: shiftRaw, error: shiftErr } = await supabase
      .from("shifts")
      .select(
        "id, staff_name, started_at, ended_at, total_sessions, total_revenue, total_fnb_revenue, total_discount, cash_collected, upi_collected, card_collected",
      )
      .eq("tenant_id", tenantId)
      .eq("status", "ended")
      .order("started_at", { ascending: false })
      .limit(50);
    if (shiftErr) throw shiftErr;

    const shifts: ShiftHistoryRow[] = ((shiftRaw ?? []) as Row[]).map((s) => {
      const start = s["started_at"] ? new Date(String(s["started_at"])) : null;
      const end = s["ended_at"] ? new Date(String(s["ended_at"])) : null;
      return {
        id: String(s["id"]),
        staffName: String(s["staff_name"] ?? "Unknown member"),
        startedAt: (s["started_at"] as string | null) ?? null,
        endedAt: (s["ended_at"] as string | null) ?? null,
        durationMinutes:
          start && end ? Math.max(0, Math.round((end.getTime() - start.getTime()) / 60000)) : null,
        totalSessions: num(s["total_sessions"]),
        totalRevenue: num(s["total_revenue"]),
        cash: num(s["cash_collected"]),
        upi: num(s["upi_collected"]),
        card: num(s["card_collected"]),
        totalDiscount: num(s["total_discount"]),
      };
    });

    return { roster, performance, shifts, pinsUnavailable };
  } catch (err) {
    if (err instanceof StaffPermissionError) throw err;
    if (isPermissionError(err)) throw new StaffPermissionError();
    throw err;
  }
}
