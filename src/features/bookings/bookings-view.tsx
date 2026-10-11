import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Calendar,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  History,
  Phone,
  Plus,
  RefreshCw,
  Users,
  WifiOff,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { istDateKey, istFields } from "@/lib/time";
import { useAuth } from "@/features/auth/auth-provider";
import { AddBookingModal } from "@/components/shift-sidebar";
import { announceCheckin, checkedInFrom, useStationNames } from "./checkin-flow";
import {
  cancelBooking,
  checkinBookingRpc,
  confirmBooking,
  fetchBookingsRange,
  markNoShow,
  subscribeBookings,
  type DbBooking,
} from "@/features/bookings/api";

const DAY_START = 9; // 9 AM
const DAY_END = 24; // midnight

function toISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`;
}

function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, (m ?? 1) - 1, d);
  dt.setDate(dt.getDate() + n);
  return toISO(dt);
}

function prettyDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d).toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

function shortDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

function hhmm(t: string): string {
  return (t ?? "").slice(0, 5);
}

function minutesOf(t: string): number {
  const [h, m] = hhmm(t).split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function endLabel(b: DbBooking): string {
  const total = minutesOf(b.start_time) + (b.duration_minutes || 0);
  const h = Math.floor(total / 60) % 24;
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

const STATUS_STYLES: Record<DbBooking["status"], string> = {
  pending: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30",
  confirmed: "bg-primary/15 text-primary border-primary/30",
  checked_in:
    "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
  completed: "bg-muted text-muted-foreground border-border",
  cancelled: "bg-destructive/10 text-destructive border-destructive/30",
  no_show: "bg-destructive/10 text-destructive border-destructive/30",
};

const STATUS_LABEL: Record<DbBooking["status"], string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  checked_in: "Checked in",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "No show",
};

function StatusBadge({ status }: { status: DbBooking["status"] }) {
  return (
    <Badge variant="outline" className={cn("shrink-0 text-[11px]", STATUS_STYLES[status])}>
      {STATUS_LABEL[status]}
    </Badge>
  );
}

function BookingRow({
  b,
  stationName,
  onCheckin,
  onConfirm,
  onCancel,
  onNoShow,
  compact,
}: {
  b: DbBooking;
  stationName?: string;
  onCheckin: (id: string) => void;
  onConfirm: (id: string) => void;
  onCancel: (id: string) => void;
  onNoShow: (id: string) => void;
  compact?: boolean;
}) {
  const open = b.status === "pending" || b.status === "confirmed";
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3 transition-colors hover:bg-accent/40">
      <div className="w-20 shrink-0">
        <div className="text-sm font-semibold tabular-nums">{hhmm(b.start_time)}</div>
        <div className="text-[11px] text-muted-foreground tabular-nums">
          → {endLabel(b)}
        </div>
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-medium">{b.customer_name}</span>
          <StatusBadge status={b.status} />
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
          {!compact && <span>{shortDate(b.booking_date)}</span>}
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3 w-3" />
            {b.duration_minutes} min
          </span>
          {(stationName || b.device_type_preference) && (
            <span>{stationName ?? b.device_type_preference}</span>
          )}
          {(b.party_size ?? 1) > 1 && (
            <span className="inline-flex items-center gap-1">
              <Users className="h-3 w-3" />
              {b.party_size}
            </span>
          )}
          {b.customer_phone && (
            <span className="inline-flex items-center gap-1">
              <Phone className="h-3 w-3" />
              {b.customer_phone}
            </span>
          )}
        </div>
      </div>

      {open && (
        <div className="flex shrink-0 items-center gap-1.5">
          {b.status === "pending" && (
            <Button size="sm" variant="outline" onClick={() => onConfirm(b.id)}>
              Confirm
            </Button>
          )}
          <Button size="sm" onClick={() => onCheckin(b.id)}>
            <Check className="mr-1 h-3.5 w-3.5" />
            Check in
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="text-muted-foreground"
            onClick={() => onNoShow(b.id)}
          >
            No show
          </Button>
          <Button
            size="icon"
            variant="ghost"
            aria-label={`Cancel booking for ${b.customer_name}`}
            className="h-8 w-8 text-destructive hover:text-destructive"
            onClick={() => onCancel(b.id)}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      )}
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-16 text-center">
      <Calendar className="h-10 w-10 text-muted-foreground/40" />
      <p className="mt-3 text-sm font-medium">{text}</p>
    </div>
  );
}

function RowsSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="h-[68px] animate-pulse rounded-xl border border-border bg-muted/40" />
      ))}
    </div>
  );
}

export function BookingsView() {
  const { profile } = useAuth();
  const tenantId = profile?.tenant_id ?? null;

  const today = useMemo(() => istDateKey(new Date()), []);
  const [date, setDate] = useState(today);
  const [rows, setRows] = useState<DbBooking[]>([]);
  const stationNames = useStationNames();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [offline, setOffline] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState<string | null>(null);

  const load = useCallback(
    async (initial = false) => {
      if (initial) setLoading(true);
      else setRefreshing(true);
      try {
        // Window: 60 days back through 60 days ahead — enough for day, upcoming, past.
        const data = await fetchBookingsRange(addDays(today, -60), addDays(today, 60));
        setRows(data);
        setOffline(false);
      } catch (err) {
        console.warn("[Bookings] range load failed:", (err as Error)?.message);
        setRows([]);
        setOffline(true);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [today],
  );

  useEffect(() => {
    void load(true);
  }, [load]);

  useEffect(() => subscribeBookings(tenantId, () => void load()), [tenantId, load]);

  const dayRows = useMemo(
    () =>
      rows
        .filter((b) => b.booking_date === date)
        .sort((a, b) => minutesOf(a.start_time) - minutesOf(b.start_time)),
    [rows, date],
  );

  const nowMinutes = (() => {
    const f = istFields(new Date());
    return f.hour * 60 + f.minute;
  })();
  const isToday = date === today;

  const upcoming = useMemo(
    () =>
      rows
        .filter(
          (b) =>
            (b.booking_date > today ||
              (b.booking_date === today && minutesOf(b.start_time) >= nowMinutes)) &&
            b.status !== "cancelled" &&
            b.status !== "completed" &&
            b.status !== "no_show",
        )
        .sort(
          (a, b) =>
            a.booking_date.localeCompare(b.booking_date) ||
            minutesOf(a.start_time) - minutesOf(b.start_time),
        ),
    [rows, today, nowMinutes],
  );

  const past = useMemo(
    () =>
      rows
        .filter(
          (b) =>
            b.booking_date < today ||
            (b.booking_date === today && minutesOf(b.start_time) < nowMinutes) ||
            b.status === "cancelled" ||
            b.status === "completed" ||
            b.status === "no_show",
        )
        .sort(
          (a, b) =>
            b.booking_date.localeCompare(a.booking_date) ||
            minutesOf(b.start_time) - minutesOf(a.start_time),
        ),
    [rows, today, nowMinutes],
  );

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast.success(ok);
      void load();
    } catch (err) {
      console.error("[Bookings] action failed:", err);
      toast.error((err as Error)?.message || "Action failed");
    }
  };

  const handlers = {
    onCheckin: (id: string) =>
      void act(async () => {
        const reply = await checkinBookingRpc(id);
        const b = rows.find((r) => r.id === id);
        if (b) announceCheckin(checkedInFrom(reply, b));
      }, "Checked in"),
    onConfirm: (id: string) => void act(() => confirmBooking(id), "Booking confirmed"),
    onNoShow: (id: string) => void act(() => markNoShow(id), "Marked as no show"),
    onCancel: (id: string) => setConfirmCancel(id),
  };

  const hours = Array.from({ length: DAY_END - DAY_START }, (_, i) => DAY_START + i);
  const activeCount = dayRows.filter(
    (b) => b.status !== "cancelled" && b.status !== "no_show",
  ).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Bookings</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Reserve stations ahead of time and check guests in on arrival.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Refresh bookings"
            onClick={() => void load()}
          >
            <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />
          </Button>
          <Button onClick={() => setAddOpen(true)}>
            <Plus className="mr-1.5 h-4 w-4" />
            New Booking
          </Button>
        </div>
      </div>

      {offline && (
        <div className="flex items-center gap-2 rounded-lg border border-border/60 bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          <WifiOff className="h-3.5 w-3.5" />
          Could not reach the server — showing no bookings until the connection returns.
        </div>
      )}

      <Tabs defaultValue="day">
        <TabsList>
          <TabsTrigger value="day">
            <CalendarDays className="mr-1.5 h-4 w-4" />
            Day view
          </TabsTrigger>
          <TabsTrigger value="upcoming">
            <Clock className="mr-1.5 h-4 w-4" />
            Upcoming ({upcoming.length})
          </TabsTrigger>
          <TabsTrigger value="past">
            <History className="mr-1.5 h-4 w-4" />
            Past ({past.length})
          </TabsTrigger>
        </TabsList>

        {/* Day / calendar view */}
        <TabsContent value="day" className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3">
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="icon"
                aria-label="Previous day"
                onClick={() => setDate((d) => addDays(d, -1))}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <div className="min-w-[190px] text-center">
                <div className="text-sm font-semibold">{prettyDate(date)}</div>
                <div className="text-[11px] text-muted-foreground">
                  {activeCount} booking{activeCount === 1 ? "" : "s"}
                </div>
              </div>
              <Button
                variant="outline"
                size="icon"
                aria-label="Next day"
                onClick={() => setDate((d) => addDays(d, 1))}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
            <div className="flex items-center gap-2">
              <Input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value || today)}
                className="w-[160px]"
                aria-label="Pick a date"
              />
              <Button variant="outline" size="sm" onClick={() => setDate(today)}>
                Today
              </Button>
            </div>
          </div>

          {loading ? (
            <RowsSkeleton count={5} />
          ) : dayRows.length === 0 ? (
            <EmptyState text="No bookings on this day" />
          ) : (
            <div className="rounded-xl border border-border bg-card">
              {hours.map((h) => {
                const slot = dayRows.filter(
                  (b) => Math.floor(minutesOf(b.start_time) / 60) === h,
                );
                const isNow = isToday && Math.floor(nowMinutes / 60) === h;
                return (
                  <div
                    key={h}
                    className={cn(
                      "flex gap-3 border-b border-border/60 p-2 last:border-b-0",
                      isNow && "bg-primary/5",
                    )}
                  >
                    <div
                      className={cn(
                        "w-14 shrink-0 pt-1 text-right text-xs tabular-nums text-muted-foreground",
                        isNow && "font-semibold text-primary",
                      )}
                    >
                      {String(h % 24).padStart(2, "0")}:00
                    </div>
                    <div className="min-w-0 flex-1 space-y-2">
                      {slot.length === 0 ? (
                        <div className="h-6 rounded-md border border-dashed border-border/50" />
                      ) : (
                        slot.map((b) => (
                          <BookingRow
                            key={b.id}
                            b={b}
                            stationName={b.station_id ? stationNames[b.station_id] : undefined}
                            compact
                            {...handlers}
                          />
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* Upcoming */}
        <TabsContent value="upcoming" className="mt-4">
          {loading ? (
            <RowsSkeleton />
          ) : upcoming.length === 0 ? (
            <EmptyState text="No upcoming bookings" />
          ) : (
            <div className="space-y-2">
              {upcoming.map((b) => (
                <BookingRow
                  key={b.id}
                  b={b}
                  stationName={b.station_id ? stationNames[b.station_id] : undefined}
                  {...handlers}
                />
              ))}
            </div>
          )}
        </TabsContent>

        {/* Past */}
        <TabsContent value="past" className="mt-4">
          {loading ? (
            <RowsSkeleton />
          ) : past.length === 0 ? (
            <EmptyState text="No past bookings yet" />
          ) : (
            <div className="space-y-2">
              {past.map((b) => (
                <BookingRow
                  key={b.id}
                  b={b}
                  stationName={b.station_id ? stationNames[b.station_id] : undefined}
                  {...handlers}
                />
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <AddBookingModal
        open={addOpen}
        onOpenChange={setAddOpen}
        tenantId={tenantId}
        onCreated={() => {
          setAddOpen(false);
          void load();
        }}
      />

      <AlertDialog
        open={!!confirmCancel}
        onOpenChange={(o) => !o && setConfirmCancel(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel this booking?</AlertDialogTitle>
            <AlertDialogDescription>
              The slot will be released and the guest marked as cancelled.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep booking</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const id = confirmCancel;
                setConfirmCancel(null);
                if (id) void act(() => cancelBooking(id), "Booking cancelled");
              }}
            >
              Cancel booking
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
