/**
 * Staff screen: who's in today, the week's roster (time off, week-offs,
 * closed days, hours on shift) and the dialogs to change them. Rules in
 * time-off.ts; data in time-off-api.ts.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarOff,
  ChevronLeft,
  ChevronRight,
  Plus,
  Store,
  Trash2,
  CalendarDays,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { istDateKey } from "@/lib/time";
import {
  addDays,
  dayStatus,
  daysTaken,
  formatSpan,
  formatWorked,
  KIND_LABEL,
  KIND_OPTIONS,
  MON_FIRST,
  minutesOnShift,
  overlapping,
  spanDays,
  timeOffError,
  upcoming,
  weekOf,
  WEEKDAYS,
  type DayStatus,
  type ShiftSpan,
  type StaffMember,
  type TimeOffKind,
} from "./time-off";
import {
  addClosure,
  addTimeOff,
  countBookingsOn,
  fetchTimeOff,
  fetchWeekShifts,
  removeClosure,
  removeTimeOff,
  setWeekOffs,
  type TimeOffData,
} from "./time-off-api";

const KIND_TONE: Record<TimeOffKind, string> = {
  leave: "bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200",
  sick: "bg-rose-100 text-rose-900 dark:bg-rose-500/15 dark:text-rose-200",
  holiday: "bg-sky-100 text-sky-900 dark:bg-sky-500/15 dark:text-sky-200",
  other: "bg-slate-100 text-slate-800 dark:bg-slate-500/20 dark:text-slate-200",
};

const errText = (e: unknown) => (e as Error)?.message || "Something went wrong";

function StatusPill({ status, worked }: { status: DayStatus; worked?: number }) {
  if (status.type === "off")
    return (
      <span
        title={status.note ?? undefined}
        className={cn(
          "inline-flex rounded-md px-1.5 py-0.5 text-xs font-medium",
          KIND_TONE[status.kind],
        )}
      >
        {KIND_LABEL[status.kind]}
      </span>
    );
  if (status.type === "week_off")
    return <span className="text-xs text-muted-foreground">Week off</span>;
  if (status.type === "closed")
    return <span className="text-xs text-muted-foreground">Closed</span>;
  return worked ? (
    <span className="text-xs tabular-nums">{formatWorked(worked)}</span>
  ) : (
    <span className="text-xs text-muted-foreground/60" aria-label="No shift">
      —
    </span>
  );
}

export function TimeOffSection() {
  const today = istDateKey(Date.now());
  const year = Number(today.slice(0, 4));
  const [data, setData] = useState<TimeOffData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [week, setWeek] = useState(() => weekOf(today)[0]);
  const [shifts, setShifts] = useState<ShiftSpan[]>([]);
  const [reload, setReload] = useState(0);
  const [dialog, setDialog] = useState<null | "add" | "weekoffs" | "closed">(null);

  const refresh = useCallback(() => setReload((k) => k + 1), []);

  useEffect(() => {
    let active = true;
    setError(null);
    fetchTimeOff(year)
      .then((d) => active && setData(d))
      .catch((e) => active && setError(errText(e)));
    return () => {
      active = false;
    };
  }, [year, reload]);

  useEffect(() => {
    let active = true;
    fetchWeekShifts(week)
      .then((s) => active && setShifts(s))
      .catch(() => active && setShifts([]));
    return () => {
      active = false;
    };
  }, [week, reload]);

  const days = useMemo(() => weekOf(week), [week]);
  const now = Date.now();

  if (error) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
          <CalendarOff className="h-7 w-7 text-muted-foreground/60" />
          <p className="text-sm font-medium">Couldn't load time off</p>
          <p className="max-w-sm text-xs text-muted-foreground">{error}</p>
          <Button variant="outline" size="sm" className="mt-1" onClick={refresh}>
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }
  if (!data) {
    return (
      <Card>
        <CardContent className="space-y-3 p-6">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-40 w-full" />
        </CardContent>
      </Card>
    );
  }

  const { staff, timeOff, closures } = data;
  const closedToday = closures.find((c) => c.date === today);
  const next = upcoming(timeOff, today);
  const nameOf = (id: string) => staff.find((s) => s.id === id)?.name ?? "Former staff";
  const isThisWeek = days.includes(today);

  return (
    <Card>
      <CardContent className="p-6">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Who's in</h2>
            <p className="text-xs text-muted-foreground">
              Time off, week-offs and closed days. Hours come from shifts.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" className="h-9" onClick={() => setDialog("closed")}>
              <Store className="mr-1.5 h-4 w-4" aria-hidden />
              Closed days
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-9"
              onClick={() => setDialog("weekoffs")}
              disabled={staff.length === 0}
            >
              <CalendarDays className="mr-1.5 h-4 w-4" aria-hidden />
              Week-offs
            </Button>
            <Button
              size="sm"
              className="h-9"
              onClick={() => setDialog("add")}
              disabled={staff.length === 0}
            >
              <Plus className="mr-1.5 h-4 w-4" aria-hidden />
              Time off
            </Button>
          </div>
        </div>

        {staff.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Add team members in Settings → Staff to plan their time off.
          </p>
        ) : (
          <>
            {/* Today */}
            {closedToday ? (
              <p className="mb-4 rounded-lg bg-muted px-3 py-2 text-sm">
                Closed today{closedToday.reason ? ` · ${closedToday.reason}` : ""}
              </p>
            ) : (
              <ul className="mb-5 flex flex-wrap gap-2" aria-label="Today">
                {staff.map((s) => {
                  const st = dayStatus(s, today, timeOff, closures);
                  const inToday = st.type === "in";
                  return (
                    <li
                      key={s.id}
                      className={cn(
                        "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm",
                        inToday
                          ? "border-border"
                          : "border-dashed border-border text-muted-foreground",
                      )}
                    >
                      <span
                        className={cn(
                          "h-2 w-2 rounded-full",
                          inToday ? "bg-emerald-500" : "bg-muted-foreground/40",
                        )}
                        aria-hidden
                      />
                      <span
                        className={cn(
                          "font-medium",
                          !inToday && "line-through decoration-muted-foreground/40",
                        )}
                      >
                        {s.name}
                      </span>
                      <span className="text-xs">
                        {st.type === "in"
                          ? "In"
                          : st.type === "off"
                            ? KIND_LABEL[st.kind]
                            : "Week off"}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}

            {/* Week */}
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9"
                  aria-label="Previous week"
                  onClick={() => setWeek((w) => addDays(w, -7))}
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <span className="min-w-[8.5rem] text-center text-sm font-medium tabular-nums">
                  {formatSpan(days[0], days[6])}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9"
                  aria-label="Next week"
                  onClick={() => setWeek((w) => addDays(w, 7))}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
              {!isThisWeek && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-9"
                  onClick={() => setWeek(weekOf(today)[0])}
                >
                  This week
                </Button>
              )}
            </div>
            <div className="-mx-6 overflow-x-auto px-6">
              <table className="w-full min-w-[34rem] border-separate border-spacing-0 text-sm">
                <caption className="sr-only">
                  Who is in each day, {formatSpan(days[0], days[6])}
                </caption>
                <thead>
                  <tr>
                    <th className="sticky left-0 z-10 bg-card pb-2 pr-3 text-left text-xs font-medium text-muted-foreground">
                      Staff
                    </th>
                    {days.map((d) => {
                      const closed = closures.find((c) => c.date === d);
                      return (
                        <th
                          key={d}
                          scope="col"
                          title={
                            closed
                              ? `Closed${closed.reason ? ` · ${closed.reason}` : ""}`
                              : undefined
                          }
                          className={cn(
                            "pb-2 text-center text-xs font-medium",
                            d === today ? "text-foreground" : "text-muted-foreground",
                          )}
                        >
                          <div>{WEEKDAYS[new Date(`${d}T00:00:00Z`).getUTCDay()]}</div>
                          <div
                            className={cn(
                              "mx-auto mt-0.5 grid h-6 w-6 place-items-center rounded-full tabular-nums",
                              d === today && "bg-foreground text-background",
                            )}
                          >
                            {Number(d.slice(8))}
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {staff.map((s) => (
                    <tr key={s.id}>
                      <th
                        scope="row"
                        className="sticky left-0 z-10 max-w-[9rem] truncate border-t border-border bg-card py-2.5 pr-3 text-left font-medium"
                      >
                        {s.name}
                      </th>
                      {days.map((d) => {
                        const st = dayStatus(s, d, timeOff, closures);
                        const worked = d <= today ? minutesOnShift(s, d, shifts, now) : 0;
                        return (
                          <td
                            key={d}
                            className={cn(
                              "border-t border-border py-2.5 text-center",
                              st.type === "closed" && "bg-muted/60",
                              d === today && st.type !== "closed" && "bg-muted/30",
                            )}
                          >
                            <StatusPill status={st} worked={worked} />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
              <section aria-labelledby="time-off-next">
                <h3 id="time-off-next" className="mb-2 text-sm font-semibold">
                  Coming up
                </h3>
                {next.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No time off planned.</p>
                ) : (
                  <ul className="divide-y divide-border rounded-lg border border-border">
                    {next.slice(0, 8).map((t) => (
                      <li key={t.id} className="flex items-center gap-3 px-3 py-2">
                        <span
                          className={cn(
                            "shrink-0 rounded-md px-1.5 py-0.5 text-xs font-medium",
                            KIND_TONE[t.kind],
                          )}
                        >
                          {KIND_LABEL[t.kind]}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium">{nameOf(t.staffId)}</div>
                          <div className="truncate text-xs text-muted-foreground">
                            {formatSpan(t.from, t.to)}
                            {t.from !== t.to && ` · ${spanDays(t.from, t.to)} days`}
                            {t.note && ` · ${t.note}`}
                          </div>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-9 w-9 shrink-0"
                          aria-label={`Remove ${nameOf(t.staffId)}'s time off, ${formatSpan(t.from, t.to)}`}
                          onClick={async () => {
                            try {
                              await removeTimeOff(t.id);
                              toast.success("Time off removed");
                              refresh();
                            } catch (e) {
                              toast.error(errText(e));
                            }
                          }}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section aria-labelledby="time-off-year">
                <h3 id="time-off-year" className="mb-2 text-sm font-semibold">
                  Days off in {year}
                </h3>
                <ul className="space-y-1.5 text-sm">
                  {staff.map((s) => {
                    const n = daysTaken(s, year, timeOff, closures);
                    return (
                      <li key={s.id} className="flex items-baseline justify-between gap-3">
                        <span className="truncate">{s.name}</span>
                        <span className="shrink-0 tabular-nums text-muted-foreground">
                          {n} {n === 1 ? "day" : "days"}
                          {s.weekOffDays.length > 0 &&
                            ` · ${MON_FIRST.filter((d) => s.weekOffDays.includes(d))
                              .map((d) => WEEKDAYS[d])
                              .join(", ")} off`}
                        </span>
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-2 text-xs text-muted-foreground">
                  Week-offs and closed days aren't counted.
                </p>
              </section>
            </div>
          </>
        )}
      </CardContent>

      <AddTimeOffDialog
        open={dialog === "add"}
        onClose={() => setDialog(null)}
        staff={staff}
        data={data}
        today={today}
        onSaved={refresh}
      />
      <WeekOffsDialog
        open={dialog === "weekoffs"}
        onClose={() => setDialog(null)}
        staff={staff}
        onSaved={refresh}
      />
      <ClosedDaysDialog
        open={dialog === "closed"}
        onClose={() => setDialog(null)}
        data={data}
        today={today}
        onSaved={refresh}
      />
    </Card>
  );
}

function AddTimeOffDialog({
  open,
  onClose,
  staff,
  data,
  today,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  staff: StaffMember[];
  data: TimeOffData;
  today: string;
  onSaved: () => void;
}) {
  const [staffId, setStaffId] = useState("");
  const [kind, setKind] = useState<TimeOffKind>("leave");
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [tried, setTried] = useState(false);

  useEffect(() => {
    if (!open) return;
    setStaffId(staff.length === 1 ? staff[0].id : "");
    setKind("leave");
    setFrom(today);
    setTo(today);
    setNote("");
    setTried(false);
  }, [open, staff, today]);

  const problem = timeOffError({ staffId, from, to });
  const clash = staffId && !problem ? overlapping(data.timeOff, staffId, from, to) : [];

  const save = async () => {
    setTried(true);
    if (problem) return;
    setSaving(true);
    try {
      await addTimeOff({ staffId, kind, from, to, note });
      toast.success(
        `${staff.find((s) => s.id === staffId)?.name ?? "Time off"}: ${KIND_LABEL[kind].toLowerCase()}, ${formatSpan(from, to)}`,
      );
      onSaved();
      onClose();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add time off</DialogTitle>
          <DialogDescription>For one day or several. It shows on the roster.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="to-staff">Who</Label>
            <select
              id="to-staff"
              value={staffId}
              onChange={(e) => setStaffId(e.target.value)}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">Pick a team member</option>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <fieldset className="space-y-1.5">
            <legend className="mb-1.5 text-sm font-medium">Type</legend>
            <div className="grid grid-cols-4 gap-1.5">
              {KIND_OPTIONS.map((k) => (
                <button
                  key={k.key}
                  type="button"
                  aria-pressed={kind === k.key}
                  onClick={() => setKind(k.key)}
                  className={cn(
                    "h-10 rounded-md border text-sm font-medium transition-colors",
                    kind === k.key
                      ? "border-foreground bg-foreground text-background"
                      : "border-border hover:bg-muted",
                  )}
                >
                  {k.label}
                </button>
              ))}
            </div>
          </fieldset>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="to-from">First day</Label>
              <Input
                id="to-from"
                type="date"
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value);
                  if (e.target.value > to) setTo(e.target.value);
                }}
                className="h-10"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="to-to">Last day</Label>
              <Input
                id="to-to"
                type="date"
                value={to}
                min={from}
                onChange={(e) => setTo(e.target.value)}
                className="h-10"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="to-note">Note (optional)</Label>
            <Input
              id="to-note"
              value={note}
              maxLength={200}
              placeholder="e.g. Sister's wedding"
              onChange={(e) => setNote(e.target.value)}
              className="h-10"
            />
          </div>
          {tried && problem ? (
            <p className="text-sm text-destructive" role="alert">
              {problem}
            </p>
          ) : clash.length > 0 ? (
            <p className="text-sm text-amber-700 dark:text-amber-300">
              Already off {clash.map((c) => formatSpan(c.from, c.to)).join(", ")}. Saving adds
              another entry.
            </p>
          ) : !problem ? (
            <p className="text-sm text-muted-foreground">
              {spanDays(from, to)} {spanDays(from, to) === 1 ? "day" : "days"}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving ? "Saving…" : "Add time off"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function WeekOffsDialog({
  open,
  onClose,
  staff,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  staff: StaffMember[];
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<Record<string, number[]>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setDraft(Object.fromEntries(staff.map((s) => [s.id, s.weekOffDays])));
  }, [open, staff]);

  const toggle = (id: string, d: number) =>
    setDraft((prev) => {
      const cur = prev[id] ?? [];
      return { ...prev, [id]: cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d] };
    });

  const save = async () => {
    setSaving(true);
    try {
      const changed = staff.filter(
        (s) => [...(draft[s.id] ?? [])].sort().join() !== [...s.weekOffDays].sort().join(),
      );
      await Promise.all(changed.map((s) => setWeekOffs(s.id, draft[s.id] ?? [])));
      if (changed.length) toast.success("Week-offs saved");
      onSaved();
      onClose();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Week-offs</DialogTitle>
          <DialogDescription>The days each person is off every week.</DialogDescription>
        </DialogHeader>
        <div className="max-h-[55vh] space-y-3 overflow-y-auto">
          {staff.map((s) => (
            <div key={s.id} className="space-y-1.5">
              <div className="text-sm font-medium" id={`wo-${s.id}`}>
                {s.name}
              </div>
              <div className="grid grid-cols-7 gap-1" role="group" aria-labelledby={`wo-${s.id}`}>
                {MON_FIRST.map((d) => {
                  const on = (draft[s.id] ?? []).includes(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={on}
                      aria-label={`${s.name} off on ${WEEKDAYS[d]}`}
                      onClick={() => toggle(s.id, d)}
                      className={cn(
                        "h-10 rounded-md border text-xs font-medium transition-colors",
                        on
                          ? "border-foreground bg-foreground text-background"
                          : "border-border text-muted-foreground hover:bg-muted",
                      )}
                    >
                      {WEEKDAYS[d]}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ClosedDaysDialog({
  open,
  onClose,
  data,
  today,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  data: TimeOffData;
  today: string;
  onSaved: () => void;
}) {
  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");
  const [bookings, setBookings] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setDate("");
      setReason("");
      setBookings(null);
    }
  }, [open]);

  useEffect(() => {
    setBookings(null);
    if (!date) return;
    let active = true;
    countBookingsOn(date)
      .then((n) => active && setBookings(n))
      .catch(() => active && setBookings(null));
    return () => {
      active = false;
    };
  }, [date]);

  const coming = data.closures.filter((c) => c.date >= today);
  const taken = data.closures.some((c) => c.date === date);

  const add = async () => {
    if (!date || taken) return;
    setSaving(true);
    try {
      await addClosure(date, reason);
      toast.success(`Closed on ${formatSpan(date, date)}`);
      setDate("");
      setReason("");
      onSaved();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Closed days</DialogTitle>
          <DialogDescription>
            No online or counter bookings can be made for a closed day, and the roster shows it.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-[1fr_1.4fr] gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="cd-date">Day</Label>
              <Input
                id="cd-date"
                type="date"
                min={today}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="h-10"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cd-reason">Reason (optional)</Label>
              <Input
                id="cd-reason"
                value={reason}
                maxLength={80}
                placeholder="e.g. Diwali"
                onChange={(e) => setReason(e.target.value)}
                className="h-10"
              />
            </div>
          </div>
          {taken ? (
            <p className="text-sm text-muted-foreground">That day is already closed.</p>
          ) : bookings ? (
            <p className="text-sm text-amber-700 dark:text-amber-300" role="status">
              {bookings} {bookings === 1 ? "booking is" : "bookings are"} on this day. Closing
              doesn't cancel {bookings === 1 ? "it" : "them"}: move or cancel{" "}
              {bookings === 1 ? "it" : "them"} in Bookings.
            </p>
          ) : null}
          <Button className="w-full" onClick={add} disabled={!date || taken || saving}>
            {saving ? "Saving…" : "Close this day"}
          </Button>

          <div className="pt-2">
            <h3 className="mb-1.5 text-sm font-semibold">Coming up</h3>
            {coming.length === 0 ? (
              <p className="text-sm text-muted-foreground">No closed days planned.</p>
            ) : (
              <ul className="divide-y divide-border rounded-lg border border-border">
                {coming.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 px-3 py-1.5">
                    <span className="w-16 shrink-0 text-sm font-medium tabular-nums">
                      {formatSpan(c.date, c.date)}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
                      {c.reason ?? "Closed"}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-9 w-9 shrink-0"
                      aria-label={`Open again on ${formatSpan(c.date, c.date)}`}
                      onClick={async () => {
                        try {
                          await removeClosure(c.id);
                          toast.success(`Open again on ${formatSpan(c.date, c.date)}`);
                          onSaved();
                        } catch (e) {
                          toast.error(errText(e));
                        }
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
