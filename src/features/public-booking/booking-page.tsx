/**
 * Public, no-login booking page for one venue: /<slug>/book<CODE>.
 * Flow: pick a day, length and start time -> see every station for THAT slot
 * (booked ones greyed out) -> pick one -> leave name + number -> done.
 * Nothing here is trusted by the server; it re-validates every field.
 */
import { CheckCircle2, Loader2, MapPin } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

import {
  createBooking,
  fetchAvailability,
  fetchVenue,
  PublicBookingError,
  type BookingReceipt,
  type StationSlot,
  type VenueInfo,
} from "./api";
import {
  advanceLocal,
  bookingErrorMessage,
  cleanPhone,
  dateOptions,
  DURATIONS,
  formatDateLabel,
  formatTime12,
  isValidName,
  isValidPhone,
  slotOptions,
} from "./slots";

const chip = (active: boolean, disabled = false) =>
  `rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
    disabled
      ? "cursor-not-allowed border-border bg-muted/40 text-muted-foreground/60"
      : active
        ? "border-foreground bg-foreground text-background"
        : "border-border bg-background hover:bg-muted"
  }`;

export function BookingPage({ slug, code }: { slug: string; code: string }) {
  const [venue, setVenue] = useState<VenueInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const fetchedAt = useRef(Date.now());

  const [date, setDate] = useState<string | null>(null);
  const [duration, setDuration] = useState<number>(60);
  const [start, setStart] = useState<string | null>(null);
  const [stations, setStations] = useState<StationSlot[] | null>(null);
  const [stationsLoading, setStationsLoading] = useState(false);
  const [stationsError, setStationsError] = useState<string | null>(null);
  const [stationId, setStationId] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [party, setParty] = useState(1);
  const [notes, setNotes] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<BookingReceipt | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchVenue(slug, code)
      .then((v) => {
        if (cancelled) return;
        fetchedAt.current = Date.now();
        setVenue(v);
        setDate(v.now_local.slice(0, 10));
      })
      .catch((e: PublicBookingError) => !cancelled && setLoadError(bookingErrorMessage(e.code)));
    return () => {
      cancelled = true;
    };
  }, [slug, code]);

  // Venue-local "now", advanced by however long this page has been open.
  const nowLocal = useCallback(
    () => (venue ? advanceLocal(venue.now_local, Date.now() - fetchedAt.current) : ""),
    [venue],
  );

  const dates = useMemo(
    () => (venue ? dateOptions(venue.now_local, venue.max_days_ahead) : []),
    [venue],
  );
  const times = useMemo(
    () =>
      venue && date
        ? slotOptions(date, venue.open_time, venue.close_time, duration, nowLocal())
        : [],
    [venue, date, duration, nowLocal],
  );

  // A previously chosen time may stop being valid when the day/length changes.
  useEffect(() => {
    if (start && !times.includes(start)) setStart(null);
  }, [times, start]);

  const loadStations = useCallback(async () => {
    if (!date || !start) return;
    setStationsLoading(true);
    setStationsError(null);
    try {
      setStations(await fetchAvailability(slug, code, date, start, duration));
    } catch (e) {
      setStations(null);
      setStationsError(bookingErrorMessage((e as PublicBookingError).code));
    } finally {
      setStationsLoading(false);
    }
  }, [slug, code, date, start, duration]);

  useEffect(() => {
    setStationId(null);
    setStations(null);
    if (date && start) void loadStations();
  }, [date, start, duration, loadStations]);

  const groups = useMemo(() => {
    const m = new Map<string, StationSlot[]>();
    for (const s of stations ?? []) m.set(s.type, [...(m.get(s.type) ?? []), s]);
    return [...m.entries()];
  }, [stations]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!date || !start || !stationId) return setFormError("Please choose a time and a station.");
    if (!isValidName(name)) return setFormError(bookingErrorMessage("bad_name"));
    if (!isValidPhone(phone)) return setFormError(bookingErrorMessage("bad_phone"));
    setSubmitting(true);
    try {
      const r = await createBooking(slug, code, {
        stationId,
        date,
        start,
        duration,
        name,
        phone: cleanPhone(phone),
        partySize: party,
        notes,
        honeypot,
      });
      setReceipt(r);
    } catch (err) {
      const c = (err as PublicBookingError).code;
      setFormError(bookingErrorMessage(c));
      if (c === "slot_taken" || c === "too_soon") {
        setStationId(null);
        void loadStations();
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loadError)
    return (
      <Shell>
        <div className="py-16 text-center">
          <h1 className="text-xl font-semibold">Booking unavailable</h1>
          <p className="mt-2 text-sm text-muted-foreground">{loadError}</p>
        </div>
      </Shell>
    );

  if (!venue || !date)
    return (
      <Shell>
        <div className="flex justify-center py-24 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      </Shell>
    );

  if (receipt)
    return (
      <Shell>
        <div className="rounded-2xl border border-border p-6 text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-500" />
          <h1 className="mt-3 text-xl font-semibold">Request received</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {receipt.business} will confirm your booking shortly.
          </p>
          <dl className="mx-auto mt-5 max-w-xs space-y-2 text-left text-sm">
            <Row k="Reference" v={receipt.ref} />
            <Row k="Station" v={receipt.station} />
            <Row k="Date" v={formatDateLabel(receipt.date)} />
            <Row k="Time" v={`${formatTime12(receipt.start)} · ${receipt.duration} min`} />
          </dl>
          <p className="mt-5 text-xs text-muted-foreground">
            Please arrive on time. If you can't make it, call the venue so the slot can be released.
          </p>
          <Button
            variant="outline"
            className="mt-5"
            onClick={() => {
              setReceipt(null);
              setStart(null);
              setStationId(null);
              setName("");
              setPhone("");
              setNotes("");
            }}
          >
            Book another
          </Button>
        </div>
      </Shell>
    );

  return (
    <Shell>
      <header className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">{venue.name}</h1>
        {venue.city && (
          <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
            <MapPin className="h-3.5 w-3.5" /> {venue.city}
          </p>
        )}
        <p className="mt-3 text-sm text-muted-foreground">
          Book a session. Open {formatTime12(venue.open_time)} to {formatTime12(venue.close_time)}.
          Bookings need at least {venue.min_lead_minutes} minutes' notice.
        </p>
      </header>

      <form onSubmit={submit} className="space-y-7">
        <Section title="1. Day">
          <div className="flex gap-2 overflow-x-auto pb-1">
            {dates.map((d) => (
              <button
                type="button"
                key={d}
                className={`${chip(d === date)} shrink-0`}
                onClick={() => setDate(d)}
              >
                {formatDateLabel(d)}
              </button>
            ))}
          </div>
        </Section>

        <Section title="2. How long">
          <div className="flex flex-wrap gap-2">
            {DURATIONS.map((d) => (
              <button
                type="button"
                key={d}
                className={chip(d === duration)}
                onClick={() => setDuration(d)}
              >
                {d < 60
                  ? `${d} min`
                  : `${d / 60 === Math.floor(d / 60) ? d / 60 : (d / 60).toFixed(1)} hr`}
              </button>
            ))}
          </div>
        </Section>

        <Section title="3. Start time">
          {times.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No start times left for this day. Try another day.
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {times.map((t) => (
                <button
                  type="button"
                  key={t}
                  className={chip(t === start)}
                  onClick={() => setStart(t)}
                >
                  {formatTime12(t)}
                </button>
              ))}
            </div>
          )}
        </Section>

        {start && (
          <Section title="4. Station">
            {stationsLoading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
            {stationsError && <p className="text-sm text-destructive">{stationsError}</p>}
            {!stationsLoading &&
              groups.map(([type, list]) => (
                <div key={type} className="mb-4">
                  <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {type}
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {list.map((s) => (
                      <button
                        type="button"
                        key={s.id}
                        disabled={!s.available}
                        aria-disabled={!s.available}
                        className={`${chip(s.id === stationId, !s.available)} text-left`}
                        onClick={() => setStationId(s.id)}
                      >
                        <span className={`block ${s.available ? "" : "line-through"}`}>
                          {s.name}
                        </span>
                        <span className="block text-[11px] font-normal no-underline">
                          {s.available ? "Available" : "Booked"}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            {stations && stations.every((s) => !s.available) && (
              <p className="text-sm text-muted-foreground">
                Everything is booked at this time. Try another time.
              </p>
            )}
          </Section>
        )}

        {stationId && (
          <Section title="5. Your details">
            <div className="space-y-3">
              <div>
                <Label htmlFor="pb-name">Name</Label>
                <Input
                  id="pb-name"
                  value={name}
                  maxLength={60}
                  autoComplete="name"
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="pb-phone">Mobile number</Label>
                <Input
                  id="pb-phone"
                  type="tel"
                  inputMode="tel"
                  value={phone}
                  maxLength={20}
                  autoComplete="tel"
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="pb-party">How many people</Label>
                <Input
                  id="pb-party"
                  type="number"
                  min={1}
                  max={10}
                  value={party}
                  onChange={(e) => setParty(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
                />
              </div>
              <div>
                <Label htmlFor="pb-notes">Anything we should know? (optional)</Label>
                <Textarea
                  id="pb-notes"
                  value={notes}
                  maxLength={200}
                  rows={2}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
              {/* Honeypot: invisible to people, tempting to bots. Filled = silently ignored. */}
              <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                <label>
                  Website
                  <input
                    tabIndex={-1}
                    autoComplete="off"
                    value={honeypot}
                    onChange={(e) => setHoneypot(e.target.value)}
                  />
                </label>
              </div>
              {formError && <p className="text-sm text-destructive">{formError}</p>}
              <Button type="submit" className="w-full" disabled={submitting}>
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Request booking"}
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                We only use your details to manage this booking.
              </p>
            </div>
          </Section>
        )}
      </form>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <main className="relative mx-auto max-w-xl px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 text-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}
function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted-foreground">{k}</dt>
      <dd className="font-medium">{v}</dd>
    </div>
  );
}
