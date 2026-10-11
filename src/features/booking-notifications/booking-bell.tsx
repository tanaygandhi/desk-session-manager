/**
 * Header bell for online bookings. A pulsing dot means requests nobody has
 * looked at yet (opening the panel marks them seen), or that booking alerts
 * are off on this device -- the panel then leads with how to turn them on. Staff can confirm or
 * decline each request right there, and owners can copy (or switch on) the
 * public booking link.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, BellOff, BellRing, Check, Copy, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  ALERT_STEPS,
  alertSetup,
  alertsNeedAttention,
  browserAlertFacts,
  type AlertSetup,
} from "@/features/push/alert-setup";
import { askForPushPermission, pushSubscribed } from "@/features/push/onesignal";
import { UpgradeButton } from "@/features/plans/plan-ui";
import { planAllows, planFor } from "@/features/plans/plans";
import { usePlan } from "@/features/plans/use-plan";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatDateLabel, formatTime12 } from "@/features/public-booking/slots";

import {
  bookingUrl,
  confirmBooking,
  declineBooking,
  fetchBookingLink,
  fetchOnlineBookings,
  markOnlineBookingsSeen,
  setBookingEnabled,
} from "./api";

const POLL_MS = 20_000;

export function BookingBell({ userId }: { userId: string | undefined }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  // OneSignal's own answer, not the browser's permission: Chrome can allow
  // notifications while this device was never subscribed (no alerts arrive).
  // Starts "on" so the dot doesn't flash before OneSignal has answered.
  const [alerts, setAlerts] = useState<AlertSetup>("on");
  const [turningOn, setTurningOn] = useState(false);
  // Online bookings are a Sigma feature: other plans get no alerts or link.
  const plan = usePlan(!!userId);
  const online = planAllows(plan, "online_booking");
  const onlinePlan = plan ? planFor(plan, "online_booking") : null;
  useEffect(() => {
    let live = true;
    void pushSubscribed().then((subscribed) => {
      if (live) setAlerts(alertSetup({ subscribed, ...browserAlertFacts() }));
    });
    return () => {
      live = false;
    };
  }, [open]);
  const turnOnAlerts = async () => {
    setTurningOn(true);
    try {
      const ok = await askForPushPermission();
      setAlerts(alertSetup({ subscribed: ok, ...browserAlertFacts() }));
      if (ok) toast.success("Alerts on for this device");
      else
        toast.error("Couldn't turn on alerts", {
          description:
            "Check that notifications are allowed for this site, and that no ad blocker is on.",
        });
    } finally {
      setTurningOn(false);
    }
  };
  const announced = useRef<Set<string> | null>(null);

  const { data: bookings = [] } = useQuery({
    queryKey: ["online-bookings"],
    queryFn: fetchOnlineBookings,
    enabled: !!userId,
    refetchInterval: POLL_MS,
    refetchOnWindowFocus: true,
  });
  const { data: link } = useQuery({
    queryKey: ["booking-link"],
    queryFn: fetchBookingLink,
    enabled: !!userId && open,
  });

  const unseen = bookings.filter((b) => !b.seen);

  // Toast each genuinely new request once (not the ones already there at page load).
  useEffect(() => {
    if (announced.current === null) {
      announced.current = new Set(unseen.map((b) => b.id));
      return;
    }
    for (const b of unseen) {
      if (announced.current.has(b.id)) continue;
      announced.current.add(b.id);
      toast.info("New booking request", {
        description: `${b.customerName} · ${b.stationName ?? "any station"} · ${formatDateLabel(b.date)} ${formatTime12(b.start.slice(0, 5))}`,
      });
    }
  }, [unseen]);

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (next && unseen.length > 0) {
      setFresh(new Set(unseen.map((b) => b.id))); // keep the "New" tags while the panel is open
      markOnlineBookingsSeen()
        .then(() => qc.invalidateQueries({ queryKey: ["online-bookings"] }))
        .catch((e) => console.warn("[bookings] mark seen failed:", e));
    }
  };

  const act = async (fn: () => Promise<unknown>, done: string) => {
    try {
      await fn();
      toast.success(done);
      await qc.invalidateQueries({ queryKey: ["online-bookings"] });
    } catch (e) {
      toast.error("That didn't go through", { description: (e as Error)?.message });
    }
  };

  const url = link ? bookingUrl(link) : null;

  if (!userId) return null;

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={
            unseen.length
              ? `Online bookings: ${unseen.length} new`
              : online && alertsNeedAttention(alerts)
                ? "Online bookings: alerts are off on this device"
                : "Online bookings"
          }
        >
          <Bell className="h-4 w-4" />
          {(unseen.length > 0 || (online && alertsNeedAttention(alerts))) && (
            <span className="absolute right-1.5 top-1.5 flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-500" />
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(92vw,26rem)] p-0">
        <div className="border-b border-border px-4 py-3 text-sm font-semibold">
          Online bookings
        </div>
        {online && alerts !== "on" && (
          <div className="border-b border-border bg-red-500/10 px-4 py-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-red-700 dark:text-red-300">
              <BellOff className="h-4 w-4 shrink-0" aria-hidden />
              {ALERT_STEPS[alerts].title}
            </div>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs text-foreground/80">
              {ALERT_STEPS[alerts].steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            {alerts === "ask" && (
              <Button
                size="sm"
                className="mt-3 h-11 w-full sm:h-9"
                disabled={turningOn}
                onClick={() => void turnOnAlerts()}
              >
                <BellRing className="mr-1.5 h-4 w-4" aria-hidden />
                {turningOn ? "Turning on…" : "Turn on booking alerts"}
              </Button>
            )}
          </div>
        )}
        <div className="max-h-[50vh] overflow-y-auto">
          {bookings.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">
              {online
                ? "No online bookings yet. Share your booking link to start receiving them."
                : "No online bookings."}
            </div>
          ) : (
            bookings.map((b) => (
              <div key={b.id} className="border-b border-border px-4 py-3 last:border-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">
                      {b.customerName}
                      {fresh.has(b.id) && (
                        <Badge className="ml-2 px-1.5 py-0 text-[10px]">New</Badge>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {b.stationName ?? "Any station"} · {formatDateLabel(b.date)},{" "}
                      {formatTime12(b.start.slice(0, 5))} · {b.duration} min · {b.partySize}{" "}
                      {b.partySize === 1 ? "person" : "people"}
                    </div>
                    {b.phone && (
                      <div className="text-xs text-muted-foreground">
                        {b.phone} · Ref {b.ref}
                      </div>
                    )}
                  </div>
                  <StatusBadge status={b.status} />
                </div>
                {b.status === "pending" && (
                  <div className="mt-2 flex gap-2">
                    <Button
                      size="sm"
                      className="h-7 gap-1"
                      onClick={() => act(() => confirmBooking(b.id), "Booking confirmed")}
                    >
                      <Check className="h-3.5 w-3.5" /> Confirm
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 gap-1"
                      onClick={() => act(() => declineBooking(b.id), "Booking declined")}
                    >
                      <X className="h-3.5 w-3.5" /> Decline
                    </Button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
        <div className="border-t border-border px-4 py-3">
          {!online && onlinePlan ? (
            <div>
              <p className="text-sm text-muted-foreground">
                A public booking page and booking alerts come with {onlinePlan.name}.
              </p>
              <UpgradeButton to={onlinePlan} className="mt-2 w-full" />
            </div>
          ) : url ? (
            <div className="flex items-center gap-2">
              <input
                readOnly
                value={url}
                onFocus={(e) => e.currentTarget.select()}
                className="min-w-0 flex-1 rounded-md border border-border bg-muted/40 px-2 py-1.5 text-xs"
                aria-label="Public booking link"
              />
              <Button
                size="sm"
                variant="outline"
                className="h-8 gap-1"
                onClick={() =>
                  navigator.clipboard
                    .writeText(url)
                    .then(() => toast.success("Booking link copied"))
                    .catch(() => toast.error("Couldn't copy. Select the link and copy it."))
                }
              >
                <Copy className="h-3.5 w-3.5" /> Copy
              </Button>
            </div>
          ) : (
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                setBookingEnabled(true)
                  .then(() => qc.invalidateQueries({ queryKey: ["booking-link"] }))
                  .catch((e) =>
                    toast.error("Couldn't turn on online booking", {
                      description: (e as Error)?.message,
                    }),
                  )
              }
            >
              Turn on online booking
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function StatusBadge({ status }: { status: string }) {
  if (status === "pending") return <Badge variant="outline">Pending</Badge>;
  if (status === "confirmed") return <Badge>Confirmed</Badge>;
  return (
    <Badge variant="secondary" className="capitalize">
      {status.replace("_", " ")}
    </Badge>
  );
}
