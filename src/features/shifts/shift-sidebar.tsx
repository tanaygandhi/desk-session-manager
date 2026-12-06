import { useCallback, useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Clock,
  Calendar,
  Plus,
  Check,
  Banknote,
  Timer,
  Users,
  Activity,
  RefreshCw,
  WifiOff,
  LogIn,
  Ban,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn, formatClockTime } from "@/lib/utils";
import { APP_TIME_ZONE, formatDateTime, istDateKey, istFields } from "@/lib/time";
import { toast } from "sonner";
import {
  cancelBooking,
  checkinBookingRpc,
  createBookingRpc,
  fetchDeviceTypeOptions,
  fetchStationOptions,
  fetchTodaysBookings,
  subscribeBookings,
  type DbBooking,
  type DeviceTypeOption,
  type StationOption,
} from "@/features/bookings/api";
import { useAuth } from "@/features/auth/auth-provider";
import { offTodayPhrase } from "@/features/staff/time-off-api";
import { fetchStaff } from "@/features/settings/api";
import type { StaffMember } from "@/features/settings/settings-tabs";
import {
  endShiftRpc,
  fetchActiveShift,
  fetchShiftSummary,
  shiftNumbers,
  startShiftRpc,
  subscribeShift,
  type DbShift,
  type ShiftSummaryPayload,
  type ShiftVoids,
} from "@/features/shifts/api";
import { formatMoney, useCurrency } from "@/lib/currency";
import {
  LONG_SHIFT_HOURS,
  cashDifferenceText,
  parseCashCount,
  shiftOpenHours,
} from "@/features/shifts/shift-rules";
import { bookingErrorMessage, bookingSlotError } from "@/features/bookings/booking-rules";
import { announceCheckin, checkedInFrom, useStationNames } from "@/features/bookings/checkin-flow";

export interface ShiftState {
  startedAt: number;
  staffName: string;
  sessions: number;
  revenue: number;
  totalMinutes: number;
  peakOccupancy: number;
  cash: number;
  upi: number;
  card: number;
  /** Cancels at no charge (older callers may not have them). */
  voids?: ShiftVoids;
}

export interface ShiftSummary extends ShiftState {
  endedAt: number;
  cashCounted?: number | null;
  cashDifference?: number | null;
}

export type BookingStatus =
  "pending" | "confirmed" | "checked_in" | "completed" | "cancelled" | "no_show";

export interface Booking {
  id: string;
  customer: string;
  phone?: string;
  deviceType: "PS5" | "PC" | "Racing Rig";
  date: string; // yyyy-mm-dd
  start: string; // HH:MM (24h)
  durationMinutes: number;
  status: BookingStatus;
}

export function newShift(staffName = "Staff"): ShiftState {
  return {
    startedAt: Date.now(),
    staffName,
    sessions: 0,
    revenue: 0,
    totalMinutes: 0,
    peakOccupancy: 0,
    cash: 0,
    upi: 0,
    card: 0,
  };
}

function todayISO(): string {
  return istDateKey(new Date());
}

const STATUS_CLASS: Record<BookingStatus, string> = {
  pending: "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  confirmed: "border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-400",
  checked_in: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  completed: "border-border bg-muted/60 text-muted-foreground",
  cancelled: "border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400",
  no_show: "border-orange-500/30 bg-orange-500/10 text-orange-600 dark:text-orange-400",
};

const STATUS_LABEL: Record<BookingStatus, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  checked_in: "Checked in",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "No show",
};

function fmtHHMM(hhmm: string): string {
  // hhmm is already a wall-clock time, not an instant -- format it directly
  // instead of round-tripping through a Date (which would apply a timezone).
  const [h, m] = hhmm.split(":").map(Number);
  const hh = h || 0;
  const mm = m || 0;
  return `${hh % 12 || 12}:${String(mm).padStart(2, "0")} ${hh < 12 ? "am" : "pm"}`;
}

function addMinutes(hhmm: string, mins: number): string {
  const [h, m] = hhmm.split(":").map(Number);
  const total = (h || 0) * 60 + (m || 0) + mins;
  return `${String(Math.floor(total / 60) % 24).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function fmtMins(mins: number): string {
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

export function ShiftSidebar({
  open,
  onClose,
  shift,
  onStartShift,
  onEndShift,
  bookings,
  onAddBooking,
}: {
  open: boolean;
  onClose: () => void;
  shift: ShiftState | null;
  onStartShift: () => void;
  onEndShift: () => void;
  bookings: Booking[];
  onAddBooking: (b: Booking) => void;
}) {
  const { user, profile } = useAuth();
  const [tab, setTab] = useState<"shift" | "bookings">("shift");
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [summary, setSummary] = useState<ShiftSummary | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [dbShift, setDbShift] = useState<DbShift | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [endNotes, setEndNotes] = useState("");
  const [cashCount, setCashCount] = useState("");
  const cur = useCurrency();
  const [nowTs, setNowTs] = useState(() => Date.now());
  const [assignableStaff, setAssignableStaff] = useState<StaffMember[]>([]);
  const [assignedStaffId, setAssignedStaffId] = useState<string | null>(null);
  // "Aarav is on leave today": asked once, the next tap starts anyway.
  const [offWarning, setOffWarning] = useState<string | null>(null);
  useEffect(() => setOffWarning(null), [assignedStaffId]);

  // The Duration tile: catch up the moment the panel opens, then tick.
  useEffect(() => {
    if (!open) return;
    setNowTs(Date.now());
    const t = setInterval(() => setNowTs(Date.now()), 15_000);
    return () => clearInterval(t);
  }, [open]);

  const staffName =
    profile?.display_name ||
    (user?.user_metadata as { full_name?: string })?.full_name ||
    user?.email ||
    "Staff";

  const canAssignOthers = profile?.role === "owner" || profile?.role === "manager";

  useEffect(() => {
    if (!open || !canAssignOthers) return;
    fetchStaff()
      .then((rows) => setAssignableStaff(rows.filter((s) => s.active)))
      .catch((err) => {
        console.warn("[Supabase] Staff list fetch failed:", (err as Error)?.message);
      });
  }, [open, canAssignOthers]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setDbShift(await fetchActiveShift());
    } catch (err) {
      console.error("[Supabase] Active shift lookup failed:", err);
      setError((err as Error)?.message || "Could not load the current shift");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  useEffect(() => {
    if (!dbShift?.id) return;
    return subscribeShift(dbShift.id, (row) => setDbShift(row));
  }, [dbShift?.id]);

  // Live totals (QA C2): the shift row is only written when the shift ends, so
  // while it's open the panel asks the database what's been billed so far --
  // on open, then every 20 seconds while the panel is open.
  const [live, setLive] = useState<ShiftSummaryPayload | null>(null);
  useEffect(() => {
    setLive(null);
    if (!open || !dbShift?.id) return;
    const id = dbShift.id;
    let cancelled = false;
    const refresh = () =>
      fetchShiftSummary(id)
        .then((p) => {
          if (!cancelled) setLive(p);
        })
        .catch((err) => console.warn("[Supabase] Shift totals failed:", (err as Error)?.message));
    void refresh();
    const t = setInterval(refresh, 20_000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [open, dbShift?.id]);

  const liveShift: ShiftState | null = dbShift
    ? live && live.shift_id === dbShift.id
      ? shiftNumbers(live, dbShift.staff_name || staffName)
      : shiftNumbers(
          { ...dbShift, shift_id: dbShift.id } as unknown as ShiftSummaryPayload,
          dbShift.staff_name || staffName,
        )
    : null;

  const handleStart = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const assignee = assignedStaffId
        ? assignableStaff.find((s) => s.id === assignedStaffId)
        : null;
      const who = assignedStaffId ?? user?.id ?? null;
      if (who && !offWarning) {
        const off = await offTodayPhrase(who, istDateKey(Date.now())).catch(() => null);
        if (off) {
          setOffWarning(
            assignee
              ? `${assignee.name} is ${off} today.`
              : `You're ${off.replace("their", "your")} today.`,
          );
          return;
        }
      }
      setOffWarning(null);
      await startShiftRpc(assignee?.name ?? staffName, assignedStaffId);
      await load();
      setSummary(null);
      setAssignedStaffId(null);
      onStartShift();
      toast.success(assignee ? `Shift started for ${assignee.name}` : "Shift started");
    } catch (err) {
      console.error("[Supabase] start_shift failed:", err);
      toast.error((err as Error)?.message || "Could not start the shift");
    } finally {
      setBusy(false);
    }
  };

  const handleEnd = async () => {
    if (!dbShift || busy) return;
    const counted = parseCashCount(cashCount);
    if (counted.error) {
      toast.error(counted.error);
      return;
    }
    setBusy(true);
    try {
      const payload: ShiftSummaryPayload = await endShiftRpc(
        dbShift.id,
        endNotes.trim() || null,
        counted.value,
      );
      setSummary({
        ...shiftNumbers(payload, dbShift.staff_name || staffName),
        endedAt: payload.ended_at ? new Date(payload.ended_at).getTime() : Date.now(),
        cashCounted: payload.cash_counted ?? null,
        cashDifference: payload.cash_difference ?? null,
      });
      setDbShift(null);
      setEndNotes("");
      setCashCount("");
      setConfirmEnd(false);
      onEndShift();
      toast.success("Shift ended");
    } catch (err) {
      console.error("[Supabase] end_shift failed:", err);
      toast.error((err as Error)?.message || "Could not end the shift");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <AnimatePresence>
        {open && (
          <>
            <motion.div
              key="shift-scrim"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onClose}
              className="fixed inset-0 z-40 bg-background/60 backdrop-blur-[2px] lg:hidden"
            />
            <motion.aside
              key="shift-sidebar"
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", stiffness: 320, damping: 34 }}
              className="fixed right-0 top-0 z-50 flex h-full w-full flex-col border-l border-border/40 bg-card/85 shadow-2xl backdrop-blur-xl sm:w-[380px]"
            >
              <div className="flex items-center justify-between border-b border-border/40 px-4 py-3">
                <div className="flex gap-1 rounded-full bg-muted/60 p-1">
                  {(["shift", "bookings"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTab(t)}
                      className={cn(
                        "rounded-full px-4 py-1.5 text-xs font-medium capitalize transition-colors",
                        tab === t
                          ? "bg-background text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 rounded-full"
                  onClick={onClose}
                  aria-label="Close panel"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>

              <div className="flex-1 overflow-y-auto p-4">
                {tab === "shift" ? (
                  <ShiftTab
                    shift={liveShift ?? (dbShift ? shift : null)}
                    summary={summary}
                    loading={loading}
                    error={error}
                    nowTs={nowTs}
                    busy={busy}
                    onRetry={() => void load()}
                    onStartShift={() => void handleStart()}
                    onRequestEnd={() => setConfirmEnd(true)}
                    onDismissSummary={() => setSummary(null)}
                    canAssignOthers={canAssignOthers}
                    assignableStaff={assignableStaff}
                    assignedStaffId={assignedStaffId}
                    onAssignedStaffChange={setAssignedStaffId}
                    selfLabel={staffName}
                    offWarning={offWarning}
                  />
                ) : (
                  <BookingsTab
                    bookings={bookings}
                    onAdd={() => setAddOpen(true)}
                    addOpen={addOpen}
                    onAddOpenChange={setAddOpen}
                    onAddBooking={onAddBooking}
                    active={open}
                  />
                )}
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <Dialog open={confirmEnd} onOpenChange={setConfirmEnd}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>End shift?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            This will close the shift and generate a summary.
          </p>
          {/* QA R8: a counted-cash field, so a shortfall is recorded, not just noted. */}
          <div className="space-y-1.5">
            <Label htmlFor="shift-cash">Cash in the drawer ({cur.trim()})</Label>
            <Input
              id="shift-cash"
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              value={cashCount}
              onChange={(e) => setCashCount(e.target.value)}
              placeholder="Count it, or leave blank"
            />
            {liveShift && (
              <p className="text-xs text-muted-foreground">
                Cash billed this shift: {formatMoney(liveShift.cash, cur)}
                {(() => {
                  const c = parseCashCount(cashCount);
                  return c.value != null && !c.error
                    ? ` · ${cashDifferenceText(c.value - liveShift.cash, cur)}`
                    : "";
                })()}
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="shift-notes">Notes (optional)</Label>
            <Textarea
              id="shift-notes"
              value={endNotes}
              onChange={(e) => setEndNotes(e.target.value)}
              placeholder="Handover notes"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmEnd(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={() => void handleEnd()} disabled={busy}>
              {busy ? "Ending…" : "End shift"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function StatTile({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Clock;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-xl border border-border/40 bg-background/60 p-3">
      <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        <Icon className="h-3.5 w-3.5" />
        {label}
      </div>
      <div className="mt-1 text-lg font-semibold tabular-nums">{value}</div>
    </div>
  );
}

function PaymentBar({ cash, upi, card }: { cash: number; upi: number; card: number }) {
  const cur = useCurrency();
  const total = cash + upi + card;
  const pct = (n: number) => (total > 0 ? (n / total) * 100 : 0);
  return (
    <div className="rounded-xl border border-border/40 bg-background/60 p-3">
      <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        Payment breakdown
      </div>
      <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-muted">
        {total > 0 ? (
          <>
            <div className="bg-emerald-500" style={{ width: `${pct(cash)}%` }} />
            <div className="bg-blue-500" style={{ width: `${pct(upi)}%` }} />
            <div className="bg-purple-500" style={{ width: `${pct(card)}%` }} />
          </>
        ) : null}
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
        {[
          { label: "Cash", value: cash, dot: "bg-emerald-500" },
          { label: "UPI", value: upi, dot: "bg-blue-500" },
          { label: "Card", value: card, dot: "bg-purple-500" },
        ].map((r) => (
          <div key={r.label} className="flex items-center gap-1.5">
            <span className={cn("h-2 w-2 rounded-full", r.dot)} />
            <span className="text-muted-foreground">{r.label}</span>
            <span className="ml-auto font-semibold tabular-nums">
              {formatMoney(Number(r.value) || 0, cur)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function ShiftTab({
  shift,
  summary,
  loading = false,
  error = null,
  busy = false,
  nowTs = Date.now(),
  onRetry,
  onStartShift,
  onRequestEnd,
  onDismissSummary,
  canAssignOthers = false,
  assignableStaff = [],
  assignedStaffId = null,
  onAssignedStaffChange,
  selfLabel = "yourself",
  offWarning = null,
}: {
  shift: ShiftState | null;
  summary: ShiftSummary | null;
  loading?: boolean;
  error?: string | null;
  busy?: boolean;
  nowTs?: number;
  onRetry?: () => void;
  onStartShift: () => void;
  onRequestEnd: () => void;
  onDismissSummary: () => void;
  canAssignOthers?: boolean;
  assignableStaff?: StaffMember[];
  assignedStaffId?: string | null;
  onAssignedStaffChange?: (id: string | null) => void;
  selfLabel?: string;
  /** Set when the person starting is marked off today: the button becomes "Start anyway". */
  offWarning?: string | null;
}) {
  const cur = useCurrency();
  if (loading) {
    return (
      <div className="space-y-3">
        <div className="h-5 w-40 animate-pulse rounded-md bg-muted" />
        <div className="grid grid-cols-2 gap-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-16 animate-pulse rounded-xl bg-muted" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <WifiOff className="h-8 w-8 text-muted-foreground/50" />
        <p className="mt-3 text-sm font-medium">{error}</p>
        <Button variant="outline" className="mt-4" onClick={onRetry}>
          <RefreshCw className="mr-2 h-4 w-4" />
          Retry
        </Button>
      </div>
    );
  }

  if (!shift) {
    return (
      <div className="space-y-4">
        {summary && (
          <div className="rounded-xl border border-border/40 bg-background/60 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Check className="h-4 w-4 text-emerald-500" />
              Shift summary
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {formatClockTime(summary.startedAt)} – {formatClockTime(summary.endedAt)} ·{" "}
              {fmtMins(Math.max(0, Math.round((summary.endedAt - summary.startedAt) / 60000)))}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <StatTile icon={Users} label="Sessions" value={String(summary.sessions)} />
              <StatTile
                icon={Banknote}
                label="Revenue"
                value={`${formatMoney(summary.revenue, cur)}`}
              />
              <StatTile
                icon={Timer}
                label="Avg duration"
                value={fmtMins(
                  summary.sessions ? Math.round(summary.totalMinutes / summary.sessions) : 0,
                )}
              />
              <StatTile
                icon={Activity}
                label="Peak occupancy"
                value={String(summary.peakOccupancy)}
              />
            </div>
            <div className="mt-3">
              <PaymentBar cash={summary.cash} upi={summary.upi} card={summary.card} />
            </div>
            {summary.voids && <VoidsLine voids={summary.voids} cur={cur} />}
            {summary.cashCounted != null && summary.cashDifference != null && (
              <p
                className={cn(
                  "mt-3 rounded-lg border p-2 text-xs",
                  summary.cashDifference < 0
                    ? "border-destructive/40 bg-destructive/10 text-destructive"
                    : "border-border bg-muted/40 text-muted-foreground",
                )}
              >
                Cash counted {formatMoney(summary.cashCounted, cur)}:{" "}
                {cashDifferenceText(summary.cashDifference, cur)}
              </p>
            )}
            <Button variant="outline" className="mt-3 w-full" onClick={onDismissSummary}>
              Dismiss
            </Button>
          </div>
        )}

        <div className="flex flex-col items-center justify-center py-16 text-center">
          <Clock className="h-10 w-10 text-muted-foreground/50" />
          <p className="mt-3 text-base font-semibold">No active shift</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Start a shift to track sessions and collections.
          </p>

          {canAssignOthers && assignableStaff.length > 0 && (
            <div className="mt-4 w-full max-w-56 text-left">
              <Label className="text-xs text-muted-foreground">Starting shift for</Label>
              <Select
                value={assignedStaffId ?? "__self__"}
                onValueChange={(v) => onAssignedStaffChange?.(v === "__self__" ? null : v)}
              >
                <SelectTrigger className="mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__self__">Myself ({selfLabel})</SelectItem>
                  {assignableStaff.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {offWarning && (
            <p
              role="alert"
              className="mt-4 rounded-md bg-amber-100 px-3 py-2 text-sm text-amber-900 dark:bg-amber-500/15 dark:text-amber-200"
            >
              {offWarning} Start the shift anyway?
            </p>
          )}
          <Button className="mt-4" onClick={onStartShift} disabled={busy}>
            {busy ? "Starting…" : offWarning ? "Start anyway" : "Start Shift"}
          </Button>
        </div>
      </div>
    );
  }

  const avg = shift.sessions ? Math.round(shift.totalMinutes / shift.sessions) : 0;
  const elapsed = Math.max(0, Math.round((nowTs - shift.startedAt) / 60000));

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
        </span>
        <p className="text-sm font-medium">Shift started at {formatClockTime(shift.startedAt)}</p>
      </div>
      <p className="-mt-2 text-xs text-muted-foreground">On duty: {shift.staffName}</p>
      {shiftOpenHours(shift.startedAt, nowTs) >= LONG_SHIFT_HOURS && (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
          This shift has been open for {shiftOpenHours(shift.startedAt, nowTs)} hours, since{" "}
          {formatDateTime(shift.startedAt)}. If it was left open overnight, end it and start a new
          one so today's totals start fresh.
        </p>
      )}

      <div className="grid grid-cols-2 gap-2">
        <StatTile icon={Clock} label="Duration" value={fmtMins(elapsed)} />
        <StatTile icon={Users} label="Sessions" value={String(shift.sessions)} />
        <StatTile icon={Banknote} label="Revenue" value={`${formatMoney(shift.revenue, cur)}`} />
        <StatTile icon={Timer} label="Avg duration" value={fmtMins(avg)} />
        <StatTile icon={Activity} label="Peak occupancy" value={String(shift.peakOccupancy)} />
      </div>

      <PaymentBar cash={shift.cash} upi={shift.upi} card={shift.card} />

      {shift.voids && <VoidsLine voids={shift.voids} cur={cur} />}

      <Button variant="destructive" className="w-full" onClick={onRequestEnd}>
        End Shift
      </Button>
    </div>
  );
}

/** Sessions cancelled at no charge this shift; not part of the revenue above. */
function VoidsLine({ voids, cur }: { voids: ShiftVoids; cur: string }) {
  if (voids.count === 0) return null;
  return (
    <details className="mt-3 rounded-lg border border-border bg-muted/40 p-2 text-xs">
      <summary className="cursor-pointer select-none text-muted-foreground">
        Cancelled with no charge: {voids.count} · {formatMoney(voids.amount, cur)} written off
      </summary>
      <ul className="mt-2 space-y-1">
        {voids.list.map((v, i) => (
          <li key={i} className="flex justify-between gap-2">
            <span className="min-w-0 truncate">
              {formatClockTime(v.at)} · {v.station} · {v.reason}
              {v.by ? ` · ${v.by}` : ""}
            </span>
            <span className="shrink-0 tabular-nums">
              {v.amount == null ? "—" : `${formatMoney(v.amount, cur)}`}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function nextSlot(): string {
  // Next half-hour boundary on India's clock (an "HH:MM" wall-clock string).
  const f = istFields(new Date());
  const total = f.hour * 60 + f.minute;
  const next = (total + (30 - (total % 30))) % (24 * 60);
  return `${String(Math.floor(next / 60)).padStart(2, "0")}:${String(next % 60).padStart(2, "0")}`;
}

function mockToRow(b: Booking): DbBooking {
  return {
    id: b.id,
    customer_name: b.customer,
    customer_phone: b.phone ?? null,
    party_size: 1,
    device_type_preference: b.deviceType,
    booking_date: b.date,
    start_time: b.start,
    duration_minutes: b.durationMinutes,
    status: b.status,
  };
}

function BookingsTab({
  bookings,
  onAdd,
  addOpen,
  onAddOpenChange,
  onAddBooking,
  active,
}: {
  bookings: Booking[];
  onAdd: () => void;
  addOpen: boolean;
  onAddOpenChange: (o: boolean) => void;
  onAddBooking: (b: Booking) => void;
  active: boolean;
}) {
  const { profile } = useAuth();
  const tenantId = profile?.tenant_id ?? null;
  const [rows, setRows] = useState<DbBooking[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState<string | null>(null);

  const today = useMemo(
    () =>
      new Date().toLocaleDateString("en-IN", {
        timeZone: APP_TIME_ZONE,
        weekday: "short",
        day: "numeric",
        month: "short",
      }),
    [],
  );

  const refetch = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchTodaysBookings();
      setRows(data);
      setOffline(false);
    } catch (err) {
      console.warn("[Bookings] load failed:", (err as Error)?.message);
      setRows(null);
      setOffline(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!active) return;
    void refetch();
  }, [active, refetch]);

  useEffect(() => {
    if (!active) return;
    return subscribeBookings(tenantId, () => {
      void refetch();
    });
  }, [active, tenantId, refetch]);

  const list: DbBooking[] = rows ?? bookings.map(mockToRow);
  const stationNames = useStationNames();

  const doCheckin = async (b: DbBooking) => {
    try {
      const reply = await checkinBookingRpc(b.id);
      toast.success("Checked in!");
      announceCheckin(checkedInFrom(reply, b));
      void refetch();
    } catch (err) {
      console.error("[Bookings] check-in failed:", err);
      toast.error((err as Error)?.message || "Could not check in");
    }
  };

  const doCancel = async (id: string) => {
    setConfirmCancel(null);
    try {
      await cancelBooking(id);
      toast.success("Booking cancelled");
      void refetch();
    } catch (err) {
      console.error("[Bookings] cancel failed:", err);
      toast.error((err as Error)?.message || "Could not cancel booking");
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">Today's Bookings</h3>
          <p className="text-xs text-muted-foreground">{today}</p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 rounded-full"
          aria-label="Refresh bookings"
          onClick={() => void refetch()}
        >
          <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
        </Button>
      </div>

      {offline && (
        <div className="mb-2 flex items-center gap-1.5 rounded-lg border border-border/40 bg-muted/40 px-2 py-1 text-[11px] text-muted-foreground">
          <WifiOff className="h-3 w-3" />
          Could not reach the server — bookings may be out of date
        </div>
      )}

      <div className="flex-1 space-y-2">
        {list.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <Calendar className="h-10 w-10 text-muted-foreground/50" />
            <p className="mt-3 text-sm font-medium">No bookings today</p>
          </div>
        ) : (
          list.map((b) => {
            const actionable = b.status === "pending" || b.status === "confirmed";
            const party = b.party_size ?? 1;
            return (
              <div
                key={b.id}
                className="rounded-xl border border-border/40 bg-background/60 p-3 transition-colors hover:bg-background"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold">
                      {b.customer_name}
                      {party > 1 && (
                        <span className="ml-1.5 text-xs text-muted-foreground">×{party}</span>
                      )}
                    </p>
                    {(b.station_id || b.device_type_preference) && (
                      <p className="text-xs text-muted-foreground">
                        {(b.station_id && stationNames[b.station_id]) || b.device_type_preference}
                      </p>
                    )}
                  </div>
                  <span
                    className={cn(
                      "rounded-full border px-2 py-0.5 text-[10px] font-medium",
                      STATUS_CLASS[b.status],
                    )}
                  >
                    {b.status === "checked_in" ? "In Progress" : STATUS_LABEL[b.status]}
                  </span>
                </div>
                <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                  <Clock className="h-3.5 w-3.5" />
                  {fmtHHMM(b.start_time)}
                  <span className="ml-auto tabular-nums">{b.duration_minutes} min</span>
                </div>
                {actionable && (
                  <div className="mt-2 flex gap-2">
                    <Button
                      size="sm"
                      className="h-7 flex-1 gap-1 text-xs"
                      onClick={() => void doCheckin(b)}
                    >
                      <LogIn className="h-3.5 w-3.5" />
                      Check In
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 flex-1 gap-1 text-xs"
                      onClick={() => setConfirmCancel(b.id)}
                    >
                      <Ban className="h-3.5 w-3.5" />
                      Cancel
                    </Button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <Button variant="outline" className="mt-4 w-full gap-1.5" onClick={onAdd}>
        <Plus className="h-4 w-4" />
        Add Booking
      </Button>

      <Dialog open={!!confirmCancel} onOpenChange={(o) => !o && setConfirmCancel(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Cancel booking?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">Are you sure? This can't be undone.</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmCancel(null)}>
              Keep
            </Button>
            <Button
              variant="destructive"
              onClick={() => confirmCancel && void doCancel(confirmCancel)}
            >
              Cancel booking
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AddBookingModal
        open={addOpen}
        onOpenChange={onAddOpenChange}
        tenantId={tenantId}
        onCreated={() => {
          onAddOpenChange(false);
          void refetch();
        }}
      />
    </div>
  );
}

export function AddBookingModal({
  open,
  onOpenChange,
  tenantId,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  tenantId: string | null;
  onCreated: () => void;
}) {
  const [customer, setCustomer] = useState("");
  const [phone, setPhone] = useState("");
  const [deviceTypeId, setDeviceTypeId] = useState<string>("none");
  const [stationId, setStationId] = useState<string>("none");
  const [date, setDate] = useState(todayISO());
  const [start, setStart] = useState(nextSlot());
  const [duration, setDuration] = useState("60");
  const [partySize, setPartySize] = useState("1");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const [busy, setBusy] = useState(false);
  const [deviceTypes, setDeviceTypes] = useState<DeviceTypeOption[]>([]);
  const [stations, setStations] = useState<StationOption[]>([]);

  useEffect(() => {
    if (!open) return;
    (async () => {
      try {
        setDeviceTypes(await fetchDeviceTypeOptions(tenantId));
      } catch (err) {
        console.warn("[Bookings] device types failed:", (err as Error)?.message);
        setDeviceTypes([]);
      }
      try {
        setStations(await fetchStationOptions(tenantId));
      } catch (err) {
        console.warn("[Bookings] stations failed:", (err as Error)?.message);
        setStations([]);
      }
    })();
  }, [open, tenantId]);

  const reset = () => {
    setCustomer("");
    setPhone("");
    setDeviceTypeId("none");
    setStationId("none");
    setDate(todayISO());
    setStart(nextSlot());
    setDuration("60");
    setPartySize("1");
    setNotes("");
    setError("");
    setPhoneError("");
  };

  const deviceName = deviceTypes.find((d) => d.id === deviceTypeId)?.name ?? null;
  const stationChoices =
    deviceTypeId === "none" ? stations : stations.filter((s) => s.device_type_id === deviceTypeId);

  const submit = async () => {
    if (!customer.trim()) {
      setError("Customer name is required");
      return;
    }
    // Phone stays optional here, but if one is entered it must be a real
    // number -- the session-start form enforces the same 10-digit rule, and a
    // booking with an unusable phone number (e.g. "123") used to sail through
    // only to be rejected later when that customer's session actually starts.
    if (phone.trim() && phone.replace(/\D/g, "").length < 10) {
      setPhoneError("Enter a valid 10-digit phone number");
      return;
    }
    setPhoneError("");
    const slotError = bookingSlotError(date, start, Number(duration));
    if (slotError) {
      toast.error(slotError);
      return;
    }
    setBusy(true);
    try {
      await createBookingRpc({
        customerName: customer.trim(),
        bookingDate: date,
        startTime: start,
        durationMinutes: Number(duration),
        deviceType: deviceName,
        stationId: stationId === "none" ? null : stationId,
        customerPhone: phone.trim() || null,
        partySize: Math.min(10, Math.max(1, Number(partySize) || 1)),
        notes: notes.trim() || null,
      });
      toast.success("Booking confirmed");
      reset();
      onCreated();
    } catch (err) {
      // Nothing is shown in the list unless the server saved it. Any refusal
      // used to add a look-alike booking that existed only on this screen.
      console.error("[Bookings] create failed:", err);
      toast.error(bookingErrorMessage((err as Error)?.message ?? ""));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New Booking</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="bk-name">Customer name</Label>
            <Input
              id="bk-name"
              value={customer}
              onChange={(e) => {
                setCustomer(e.target.value);
                setError("");
              }}
              placeholder="e.g. Rahul M"
            />
            {error && <p className="text-xs text-destructive">{error}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bk-phone">Phone (optional)</Label>
            <Input
              id="bk-phone"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                setPhoneError("");
              }}
              placeholder="9876543210"
              inputMode="numeric"
            />
            {phoneError && <p className="text-xs text-destructive">{phoneError}</p>}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="bk-date">Date</Label>
              <Input
                id="bk-date"
                type="date"
                min={todayISO()}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bk-time">Start time</Label>
              <Input
                id="bk-time"
                type="time"
                value={start}
                onChange={(e) => setStart(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Duration</Label>
            <Select value={duration} onValueChange={setDuration}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="30">30 min</SelectItem>
                <SelectItem value="60">60 min</SelectItem>
                <SelectItem value="90">90 min</SelectItem>
                <SelectItem value="120">120 min</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Station type (optional)</Label>
            <Select
              value={deviceTypeId}
              onValueChange={(v) => {
                setDeviceTypeId(v);
                setStationId("none");
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="Any" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Any</SelectItem>
                {deviceTypes.map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {d.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Station (optional)</Label>
            <Select value={stationId} onValueChange={setStationId}>
              <SelectTrigger>
                <SelectValue placeholder="Any" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Any</SelectItem>
                {stationChoices.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bk-party">Party size</Label>
            <Input
              id="bk-party"
              type="number"
              min={1}
              max={10}
              value={partySize}
              onChange={(e) => setPartySize(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bk-notes">Notes (optional)</Label>
            <Textarea
              id="bk-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Anything the staff should know"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={busy}>
            {busy ? "Saving…" : "Save Booking"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
