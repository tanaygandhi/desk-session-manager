/**
 * Public, no-login booking form for one venue: /<slug>/book<CODE>.
 * One question per screen (Typeform style), built for a phone held in one
 * hand: big tap targets, auto-advance on choices, an action bar that sits above
 * the keyboard, and 16px+ inputs. The server re-validates every answer; a
 * background proof-of-work challenge (use-captcha) guards the final submit.
 */
import { AnimatePresence } from "framer-motion";
import { CheckCircle2, Loader2, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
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
  emptyAnswers,
  firstIncomplete,
  isComplete,
  nextStep,
  prevStep,
  progress,
  STEPS,
  stepIndex,
  withChange,
  type Answers,
  type StepId,
} from "./flow";
import {
  advanceLocal,
  bookingErrorMessage,
  cleanPhone,
  dateOptions,
  DURATIONS,
  formatDateLabel,
  formatTime12,
  groupTimes,
  relativeDayLabel,
  slotOptions,
} from "./slots";
import { formatRupees } from "./payment";
import { PaymentStep } from "./payment-step";
import { ActionBar, BigInput, ChoiceButton, Question, Stepper, TimeChip, TopBar } from "./steps";
import { useCaptcha } from "./use-captcha";

const ADVANCE_DELAY_MS = 160;
const durationLabel = (d: number) =>
  d < 60 ? `${d} minutes` : d === 60 ? "1 hour" : `${d / 60} hours`;

export function BookingPage({ slug, code }: { slug: string; code: string }) {
  const [venue, setVenue] = useState<VenueInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const fetchedAt = useRef(Date.now());

  const [answers, setAnswers] = useState<Answers>(emptyAnswers());
  const [step, setStep] = useState<StepId>("day");
  const [backToReview, setBackToReview] = useState(false);
  const [showErrors, setShowErrors] = useState(false);

  const [stations, setStations] = useState<StationSlot[] | null>(null);
  const [stationsLoading, setStationsLoading] = useState(false);
  const [stationsError, setStationsError] = useState<string | null>(null);

  const [honeypot, setHoneypot] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<BookingReceipt | null>(null);
  const [paid, setPaid] = useState(false);
  const [tncAccepted, setTncAccepted] = useState(false);

  const selectedStation = stations?.find((s) => s.id === answers.stationId) ?? null;
  const depositRequired = !!selectedStation?.advance_amount;
  // A different station (or a change that clears it) may have a different
  // deposit requirement, so a stale acceptance shouldn't carry over.
  useEffect(() => {
    setTncAccepted(false);
  }, [answers.stationId]);

  const captcha = useCaptcha(!!venue);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    let cancelled = false;
    fetchVenue(slug, code)
      .then((v) => {
        if (cancelled) return;
        fetchedAt.current = Date.now();
        setVenue(v);
        setAnswers(emptyAnswers());
      })
      .catch((e: PublicBookingError) => !cancelled && setLoadError(bookingErrorMessage(e.code)));
    return () => {
      cancelled = true;
    };
  }, [slug, code]);

  const today = venue?.now_local.slice(0, 10) ?? "";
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
      venue && answers.date && answers.duration
        ? slotOptions(answers.date, venue.open_time, venue.close_time, answers.duration, nowLocal())
        : [],
    // step is included so the list is recomputed (against the current clock) each time it is shown
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [venue, answers.date, answers.duration, nowLocal, step],
  );

  const loadStations = useCallback(async () => {
    if (!answers.date || !answers.start || !answers.duration) return;
    setStationsLoading(true);
    setStationsError(null);
    try {
      setStations(
        await fetchAvailability(slug, code, answers.date, answers.start, answers.duration),
      );
    } catch (e) {
      setStations(null);
      setStationsError(bookingErrorMessage((e as PublicBookingError).code));
    } finally {
      setStationsLoading(false);
    }
  }, [slug, code, answers.date, answers.start, answers.duration]);

  useEffect(() => {
    if (step === "station") void loadStations();
  }, [step, loadStations]);

  /** Move on after answering `from`; if the visitor came here from the review, return there. */
  const goAfter = (a: Answers, from: StepId) => {
    setShowErrors(false);
    setFormError(null);
    if (backToReview) {
      const missing = firstIncomplete(a);
      setStep(missing ?? "review");
      if (!missing) setBackToReview(false);
    } else setStep(nextStep(from));
  };

  const choose = (patch: Partial<Answers>, from: StepId) => {
    const next = withChange(answers, patch);
    setAnswers(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => goAfter(next, from), ADVANCE_DELAY_MS);
  };

  const tryNext = (from: StepId) => {
    if (!isComplete(from, answers)) return setShowErrors(true);
    goAfter(answers, from);
  };

  const goBack = () => {
    setShowErrors(false);
    setBackToReview(false);
    setStep(prevStep(step));
  };
  const jumpTo = (s: StepId) => {
    setBackToReview(true);
    setStep(s);
  };

  const submit = async () => {
    setFormError(null);
    const missing = firstIncomplete(answers);
    if (missing) return jumpTo(missing);
    const cap = captcha.take();
    if (!cap) return setFormError("Still verifying your browser. One moment, then try again.");
    setSubmitting(true);
    try {
      setReceipt(
        await createBooking(slug, code, {
          stationId: answers.stationId!,
          date: answers.date!,
          start: answers.start!,
          duration: answers.duration!,
          name: answers.name,
          phone: cleanPhone(answers.phone),
          partySize: answers.party,
          notes: answers.notes,
          honeypot,
          captcha: cap,
          tncAccepted,
        }),
      );
    } catch (err) {
      const c = (err as PublicBookingError).code;
      setFormError(bookingErrorMessage(c));
      if (c === "slot_taken") {
        setAnswers((a) => withChange(a, { stationId: null }));
        setBackToReview(true);
        setStep("station");
      } else if (c === "too_soon") {
        setAnswers((a) => withChange(a, { start: null }));
        setBackToReview(true);
        setStep("time");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const restart = () => {
    setReceipt(null);
    setPaid(false);
    setTncAccepted(false);
    setAnswers(emptyAnswers());
    setStep("day");
    setBackToReview(false);
    setFormError(null);
  };

  if (loadError)
    return (
      <Screen>
        <div className="py-24 text-center">
          <h1 className="text-xl font-semibold">Booking unavailable</h1>
          <p className="mt-2 text-sm text-muted-foreground">{loadError}</p>
        </div>
      </Screen>
    );

  if (!venue)
    return (
      <Screen>
        <div className="flex justify-center py-32 text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      </Screen>
    );

  if (receipt && receipt.payment_required && !paid)
    return (
      <Screen>
        <PaymentStep
          slug={slug}
          code={code}
          venueName={venue.name}
          receipt={receipt}
          customerName={answers.name}
          customerPhone={cleanPhone(answers.phone)}
          onPaid={() => setPaid(true)}
        />
      </Screen>
    );

  if (receipt)
    return (
      <Screen>
        <div className="mt-10 text-center">
          <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-500" />
          <h1 className="mt-4 text-2xl font-semibold">
            {receipt.payment_required ? "Payment received" : "Request received"}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {receipt.payment_required
              ? `Your ${receipt.station} slot is booked and paid.`
              : `${receipt.business} will confirm your booking shortly.`}
          </p>
          <dl className="mx-auto mt-8 max-w-xs space-y-3 text-left text-base">
            <Row k="Reference" v={receipt.ref} />
            <Row k="Station" v={receipt.station} />
            <Row k="Date" v={formatDateLabel(receipt.date)} />
            <Row k="Time" v={`${formatTime12(receipt.start)} · ${receipt.duration} min`} />
            {receipt.payment_required && (
              <Row
                k="Advance paid"
                v={`${formatRupees(Number(receipt.deposit_amount) || 0)} (non-refundable)`}
              />
            )}
          </dl>
          <p className="mt-8 text-xs text-muted-foreground">
            Please arrive on time. If you can't make it, call the venue so the slot can be released.
          </p>
          <Button variant="outline" className="mt-6 h-12 px-6" onClick={restart}>
            Book another
          </Button>
        </div>
      </Screen>
    );

  const isText = step === "name" || step === "phone" || step === "party" || step === "notes";
  const err = (msg: string) =>
    showErrors && !isComplete(step, answers) ? (
      <p className="mt-3 text-sm text-destructive">{msg}</p>
    ) : null;

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background text-foreground">
      <TopBar
        venue={venue.name}
        progress={progress(step)}
        onBack={goBack}
        canGoBack={stepIndex(step) > 0}
        label={`${Math.min(stepIndex(step) + 1, STEPS.length - 1)} / ${STEPS.length - 1}`}
      />
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col px-5 pb-8 pt-8">
        <AnimatePresence mode="wait" initial={false}>
          {step === "day" && (
            <Question
              key="day"
              title="Which day?"
              hint={`Open ${formatTime12(venue.open_time)} to ${formatTime12(venue.close_time)}.`}
            >
              <div className="space-y-2.5">
                {dates.map((d) => (
                  <ChoiceButton
                    key={d}
                    selected={d === answers.date}
                    onClick={() => choose({ date: d }, "day")}
                    sub={d === today || d === dates[1] ? formatDateLabel(d) : undefined}
                  >
                    {relativeDayLabel(d, today)}
                  </ChoiceButton>
                ))}
              </div>
            </Question>
          )}

          {step === "duration" && (
            <Question key="duration" title="How long?">
              <div className="space-y-2.5">
                {DURATIONS.map((d) => (
                  <ChoiceButton
                    key={d}
                    selected={d === answers.duration}
                    onClick={() => choose({ duration: d }, "duration")}
                  >
                    {durationLabel(d)}
                  </ChoiceButton>
                ))}
              </div>
            </Question>
          )}

          {step === "time" && (
            <Question
              key="time"
              title="What time do you want to start?"
              hint={`Bookings need at least ${venue.min_lead_minutes} minutes' notice.`}
            >
              {times.length === 0 ? (
                <div>
                  <p className="text-sm text-muted-foreground">
                    No start times left for this day and length.
                  </p>
                  <Button variant="outline" className="mt-4 h-12" onClick={() => setStep("day")}>
                    Pick another day
                  </Button>
                </div>
              ) : (
                groupTimes(times).map((g) => (
                  <div key={g.label} className="mb-5">
                    <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      {g.label}
                    </div>
                    <div className="grid grid-cols-3 gap-2.5">
                      {g.times.map((t) => (
                        <TimeChip
                          key={t}
                          selected={t === answers.start}
                          onClick={() => choose({ start: t }, "time")}
                        >
                          {formatTime12(t)}
                        </TimeChip>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </Question>
          )}

          {step === "station" && (
            <Question
              key="station"
              title="Pick your station"
              hint={
                answers.start
                  ? `${relativeDayLabel(answers.date!, today)}, ${formatTime12(answers.start)} for ${durationLabel(answers.duration!)}. Greyed-out stations are already booked.`
                  : undefined
              }
            >
              {formError && (
                <p className="mb-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {formError}
                </p>
              )}
              {stationsLoading && (
                <div className="space-y-2.5" aria-busy="true">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="h-14 animate-pulse rounded-xl bg-muted" />
                  ))}
                </div>
              )}
              {stationsError && (
                <div>
                  <p className="text-sm text-destructive">{stationsError}</p>
                  <Button
                    variant="outline"
                    className="mt-3 h-11 gap-2"
                    onClick={() => void loadStations()}
                  >
                    <RefreshCw className="h-4 w-4" /> Try again
                  </Button>
                </div>
              )}
              {!stationsLoading &&
                stations &&
                groupByType(stations).map(([type, list]) => (
                  <div key={type} className="mb-5">
                    <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      {type}
                    </div>
                    <div className="space-y-2.5">
                      {list.map((s) => (
                        <ChoiceButton
                          key={s.id}
                          selected={s.id === answers.stationId}
                          disabled={!s.available}
                          sub={
                            s.available
                              ? s.advance_amount
                                ? `Available · ${formatRupees(Number(s.advance_amount) || 0)} advance`
                                : "Available"
                              : "Booked"
                          }
                          onClick={() => choose({ stationId: s.id }, "station")}
                        >
                          {s.name}
                        </ChoiceButton>
                      ))}
                    </div>
                  </div>
                ))}
              {!stationsLoading && stations && stations.every((s) => !s.available) && (
                <div>
                  <p className="text-sm text-muted-foreground">
                    Everything is booked at this time.
                  </p>
                  <Button variant="outline" className="mt-3 h-12" onClick={() => setStep("time")}>
                    Pick another time
                  </Button>
                </div>
              )}
            </Question>
          )}

          {step === "name" && (
            <Question key="name" title="What's your name?">
              <BigInput
                autoFocus
                value={answers.name}
                maxLength={60}
                autoComplete="name"
                enterKeyHint="next"
                placeholder="Type your name"
                invalid={showErrors && !isComplete("name", answers)}
                onChange={(e) => setAnswers(withChange(answers, { name: e.target.value }))}
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), tryNext("name"))}
              />
              {err("Please enter your name.")}
            </Question>
          )}

          {step === "phone" && (
            <Question
              key="phone"
              title="Your mobile number?"
              hint="So the venue can reach you about this booking."
            >
              <BigInput
                autoFocus
                type="tel"
                inputMode="tel"
                value={answers.phone}
                maxLength={20}
                autoComplete="tel"
                enterKeyHint="next"
                placeholder="98765 43210"
                invalid={showErrors && !isComplete("phone", answers)}
                onChange={(e) => setAnswers(withChange(answers, { phone: e.target.value }))}
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), tryNext("phone"))}
              />
              {err("Please enter a valid mobile number (10-13 digits).")}
            </Question>
          )}

          {step === "party" && (
            <Question key="party" title="How many people?" hint="Including you.">
              <Stepper
                value={answers.party}
                min={1}
                max={10}
                onChange={(n) => setAnswers(withChange(answers, { party: n }))}
              />
            </Question>
          )}

          {step === "notes" && (
            <Question
              key="notes"
              title="Anything we should know?"
              hint="Optional. For example a game you'd like, or a celebration."
            >
              <Textarea
                autoFocus
                value={answers.notes}
                maxLength={200}
                rows={4}
                className="text-base"
                onChange={(e) => setAnswers(withChange(answers, { notes: e.target.value }))}
              />
            </Question>
          )}

          {step === "review" && (
            <Question key="review" title="Check and confirm">
              <dl className="divide-y divide-border rounded-xl border border-border">
                <ReviewRow
                  k="When"
                  v={`${relativeDayLabel(answers.date!, today)}, ${formatTime12(answers.start!)} · ${durationLabel(answers.duration!)}`}
                  onEdit={() => jumpTo("day")}
                />
                <ReviewRow
                  k="Station"
                  v={stations?.find((s) => s.id === answers.stationId)?.name ?? "Selected"}
                  onEdit={() => jumpTo("time")}
                />
                <ReviewRow k="Name" v={answers.name} onEdit={() => jumpTo("name")} />
                <ReviewRow k="Mobile" v={answers.phone} onEdit={() => jumpTo("phone")} />
                <ReviewRow k="People" v={String(answers.party)} onEdit={() => jumpTo("party")} />
                {answers.notes.trim() && (
                  <ReviewRow k="Notes" v={answers.notes} onEdit={() => jumpTo("notes")} />
                )}
                {depositRequired && (
                  <ReviewRow
                    k="Advance to pay"
                    v={formatRupees(Number(selectedStation!.advance_amount) || 0)}
                    onEdit={() => jumpTo("station")}
                  />
                )}
              </dl>
              {depositRequired && (
                <label className="mt-4 flex items-start gap-3 rounded-xl border border-border p-4 text-sm">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 shrink-0"
                    checked={tncAccepted}
                    onChange={(e) => setTncAccepted(e.target.checked)}
                  />
                  <span>
                    I understand the {formatRupees(Number(selectedStation!.advance_amount) || 0)}{" "}
                    advance is <strong>non-refundable</strong>, including if I don't show up or
                    cancel.
                  </span>
                </label>
              )}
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
              {formError && <p className="mt-4 text-sm text-destructive">{formError}</p>}
              {captcha.status === "error" && (
                <p className="mt-4 text-sm text-destructive">
                  We couldn't verify your browser.{" "}
                  <button type="button" className="underline" onClick={() => void captcha.retry()}>
                    Try again
                  </button>
                </p>
              )}
              <p className="mt-4 text-xs text-muted-foreground">
                We only use your details to manage this booking.
              </p>
            </Question>
          )}
        </AnimatePresence>
      </main>

      {isText && (
        <ActionBar>
          {step === "notes" && (
            <Button
              type="button"
              variant="ghost"
              className="h-12 px-4"
              onClick={() => {
                const cleared = withChange(answers, { notes: "" });
                setAnswers(cleared);
                goAfter(cleared, "notes");
              }}
            >
              Skip
            </Button>
          )}
          <Button type="button" className="h-12 flex-1 text-base" onClick={() => tryNext(step)}>
            OK
          </Button>
        </ActionBar>
      )}
      {step === "review" && (
        <ActionBar>
          <Button
            type="button"
            className="h-12 flex-1 text-base"
            disabled={
              submitting ||
              captcha.status === "solving" ||
              captcha.status === "error" ||
              (depositRequired && !tncAccepted)
            }
            onClick={() => void submit()}
          >
            {submitting ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : captcha.status === "solving" ? (
              "Securing your booking…"
            ) : depositRequired ? (
              `Pay ${formatRupees(Number(selectedStation!.advance_amount) || 0)} to confirm`
            ) : (
              "Confirm booking"
            )}
          </Button>
        </ActionBar>
      )}
    </div>
  );
}

function groupByType(list: StationSlot[]): [string, StationSlot[]][] {
  const m = new Map<string, StationSlot[]>();
  for (const s of list) m.set(s.type, [...(m.get(s.type) ?? []), s]);
  return [...m.entries()];
}

function Screen({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-[100dvh] bg-background text-foreground">
      <main className="relative mx-auto max-w-lg px-5 py-8">{children}</main>
    </div>
  );
}
function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted-foreground">{k}</dt>
      <dd className="text-right font-medium">{v}</dd>
    </div>
  );
}
function ReviewRow({ k, v, onEdit }: { k: string; v: string; onEdit: () => void }) {
  return (
    <div className="flex items-start justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">{k}</dt>
        <dd className="break-words text-base font-medium">{v}</dd>
      </div>
      <button
        type="button"
        onClick={onEdit}
        className="shrink-0 py-1 text-sm text-muted-foreground underline"
      >
        Change
      </button>
    </div>
  );
}
