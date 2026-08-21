import { useCallback, useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Clock,
  Calendar,
  Plus,
  Check,
  IndianRupee,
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
import { cn } from "@/lib/utils";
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
}

export interface ShiftSummary extends ShiftState {
  endedAt: number;
}

export type BookingStatus =
  | "pending"
  | "confirmed"
  | "checked_in"
  | "completed"
  | "cancelled"
  | "no_show";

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
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`;
}

export const MOCK_BOOKINGS: Booking[] = [
  {
    id: "bk-1",
    customer: "Rahul M",
    deviceType: "PS5",
    date: todayISO(),
    start: "14:00",
    durationMinutes: 60,
    status: "confirmed",
  },
  {
    id: "bk-2",
    customer: "Priya S",
    deviceType: "PC",
    date: todayISO(),
    start: "16:30",
    durationMinutes: 60,
    status: "pending",
  },
  {
    id: "bk-3",
    customer: "Arjun K",
    deviceType: "Racing Rig",
    date: todayISO(),
    start: "18:00",
    durationMinutes: 90,
    status: "checked_in",
  },
];

const STATUS_CLASS: Record<BookingStatus, string> = {
  pending:
    "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  confirmed: "border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-400",
  checked_in:
    "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  completed: "border-border bg-muted/60 text-muted-foreground",
  cancelled: "border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400",
  no_show: "border-border bg-muted/60 text-muted-foreground",
};

const STATUS_LABEL: Record<BookingStatus, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  checked_in: "Checked in",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "No show",
};

function fmtClock(ts: number): string {
  return new Date(ts).toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function fmtHHMM(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const d = new Date();
  d.setHours(h || 0, m || 0, 0, 0);
  return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true });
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
  const [tab, setTab] = useState<"shift" | "bookings">("shift");
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [summary, setSummary] = useState<ShiftSummary | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  const handleEnd = () => {
    if (shift) setSummary({ ...shift, endedAt: Date.now() });
    setConfirmEnd(false);
    onEndShift();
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
                    shift={shift}
                    summary={summary}
                    onStartShift={() => {
                      setSummary(null);
                      onStartShift();
                    }}
                    onRequestEnd={() => setConfirmEnd(true)}
                    onDismissSummary={() => setSummary(null)}
                  />
                ) : (
                  <BookingsTab bookings={bookings} onAdd={() => setAddOpen(true)} />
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
            This will generate a shift summary.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmEnd(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleEnd}>
              End shift
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AddBookingModal
        open={addOpen}
        onOpenChange={setAddOpen}
        onCreate={(b) => {
          onAddBooking(b);
          setAddOpen(false);
          toast.success(`Booking added for ${b.customer}`);
        }}
      />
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
            <span className="ml-auto font-semibold tabular-nums">₹{r.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function ShiftTab({
  shift,
  summary,
  onStartShift,
  onRequestEnd,
  onDismissSummary,
}: {
  shift: ShiftState | null;
  summary: ShiftSummary | null;
  onStartShift: () => void;
  onRequestEnd: () => void;
  onDismissSummary: () => void;
}) {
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
              {fmtClock(summary.startedAt)} – {fmtClock(summary.endedAt)} ·{" "}
              {fmtMins(Math.max(0, Math.round((summary.endedAt - summary.startedAt) / 60000)))}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <StatTile icon={Users} label="Sessions" value={String(summary.sessions)} />
              <StatTile icon={IndianRupee} label="Revenue" value={`₹${summary.revenue}`} />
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
          <Button className="mt-4" onClick={onStartShift}>
            Start Shift
          </Button>
        </div>
      </div>
    );
  }

  const avg = shift.sessions ? Math.round(shift.totalMinutes / shift.sessions) : 0;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
        </span>
        <p className="text-sm font-medium">Shift started at {fmtClock(shift.startedAt)}</p>
      </div>
      <p className="-mt-2 text-xs text-muted-foreground">On duty: {shift.staffName}</p>

      <div className="grid grid-cols-2 gap-2">
        <StatTile icon={Users} label="Sessions" value={String(shift.sessions)} />
        <StatTile icon={IndianRupee} label="Revenue" value={`₹${shift.revenue}`} />
        <StatTile icon={Timer} label="Avg duration" value={fmtMins(avg)} />
        <StatTile icon={Activity} label="Peak occupancy" value={String(shift.peakOccupancy)} />
      </div>

      <PaymentBar cash={shift.cash} upi={shift.upi} card={shift.card} />

      <Button variant="destructive" className="w-full" onClick={onRequestEnd}>
        End Shift
      </Button>
    </div>
  );
}

function BookingsTab({ bookings, onAdd }: { bookings: Booking[]; onAdd: () => void }) {
  const today = useMemo(
    () =>
      new Date().toLocaleDateString("en-IN", {
        weekday: "short",
        day: "numeric",
        month: "short",
      }),
    [],
  );

  return (
    <div className="flex h-full flex-col">
      <div className="mb-3">
        <h3 className="text-sm font-semibold">Today's Bookings</h3>
        <p className="text-xs text-muted-foreground">{today}</p>
      </div>

      <div className="flex-1 space-y-2">
        {bookings.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <Calendar className="h-10 w-10 text-muted-foreground/50" />
            <p className="mt-3 text-sm font-medium">No bookings today</p>
          </div>
        ) : (
          bookings.map((b) => (
            <div
              key={b.id}
              className="rounded-xl border border-border/40 bg-background/60 p-3 transition-colors hover:bg-background"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold">{b.customer}</p>
                  <p className="text-xs text-muted-foreground">{b.deviceType}</p>
                </div>
                <span
                  className={cn(
                    "rounded-full border px-2 py-0.5 text-[10px] font-medium",
                    STATUS_CLASS[b.status],
                  )}
                >
                  {STATUS_LABEL[b.status]}
                </span>
              </div>
              <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                <Clock className="h-3.5 w-3.5" />
                {fmtHHMM(b.start)} – {fmtHHMM(addMinutes(b.start, b.durationMinutes))}
                <span className="ml-auto tabular-nums">{fmtMins(b.durationMinutes)}</span>
              </div>
            </div>
          ))
        )}
      </div>

      <Button variant="outline" className="mt-4 w-full gap-1.5" onClick={onAdd}>
        <Plus className="h-4 w-4" />
        Add Booking
      </Button>
    </div>
  );
}

function AddBookingModal({
  open,
  onOpenChange,
  onCreate,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onCreate: (b: Booking) => void;
}) {
  const [customer, setCustomer] = useState("");
  const [phone, setPhone] = useState("");
  const [deviceType, setDeviceType] = useState<Booking["deviceType"]>("PS5");
  const [date, setDate] = useState(todayISO());
  const [start, setStart] = useState("18:00");
  const [duration, setDuration] = useState("60");
  const [error, setError] = useState("");

  const reset = () => {
    setCustomer("");
    setPhone("");
    setDeviceType("PS5");
    setDate(todayISO());
    setStart("18:00");
    setDuration("60");
    setError("");
  };

  const submit = () => {
    if (!customer.trim()) {
      setError("Customer name is required");
      return;
    }
    onCreate({
      id: `bk-${Date.now()}`,
      customer: customer.trim(),
      phone: phone.trim() || undefined,
      deviceType,
      date,
      start,
      durationMinutes: Number(duration),
      status: "confirmed",
    });
    reset();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add Booking</DialogTitle>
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
              onChange={(e) => setPhone(e.target.value)}
              placeholder="9876543210"
              inputMode="numeric"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Device type</Label>
            <Select
              value={deviceType}
              onValueChange={(v) => setDeviceType(v as Booking["deviceType"])}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="PS5">PS5</SelectItem>
                <SelectItem value="PC">PC</SelectItem>
                <SelectItem value="Racing Rig">Racing Rig</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="bk-date">Date</Label>
              <Input
                id="bk-date"
                type="date"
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
                <SelectItem value="60">1 hr</SelectItem>
                <SelectItem value="90">1.5 hr</SelectItem>
                <SelectItem value="120">2 hr</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit}>Book</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
