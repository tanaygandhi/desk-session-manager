/**
 * The confirm step for "Cancel Session (no charge)" (design step 3). Shows
 * what is being written off, asks why, and asks for an owner or manager PIN
 * when the server says the amount is over the venue's limit. Rules are in
 * features/stations/void-rules.ts.
 */
import { useState } from "react";
import { AlertTriangle, ArrowLeft } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { priceText } from "@/lib/currency";
import { cn } from "@/lib/utils";
import {
  pinMessage,
  VOID_REASONS,
  voidReasonText,
  type VoidOutcome,
  type VoidReason,
} from "@/features/stations/void-rules";

export type PinOutcome = Exclude<VoidOutcome, { kind: "voided" }>;

export function VoidConfirm({
  stationName,
  customer,
  duration,
  amount,
  taxLabel,
  cur,
  onBack,
  onConfirm,
}: {
  stationName: string;
  customer: string;
  duration: string;
  /** Session + food and drink, before tax: what is written off. */
  amount: number;
  /** Set when tax is on, so the amount reads "before GST". */
  taxLabel?: string;
  cur: string;
  onBack: () => void;
  /** Resolves null when the session was cancelled (or the error was shown), or the PIN reply. */
  onConfirm: (d: {
    reason: string;
    amount: number;
    approverPin?: string;
  }) => Promise<PinOutcome | null>;
}) {
  const [choice, setChoice] = useState<VoidReason | null>(null);
  const [note, setNote] = useState("");
  const [pin, setPin] = useState("");
  const [pinReply, setPinReply] = useState<PinOutcome | null>(null);
  const [busy, setBusy] = useState(false);

  const reason = voidReasonText(choice, note);
  const needsPin = pinReply !== null && pinReply.kind !== "pin_locked";
  const ready =
    reason !== null && !busy && pinReply?.kind !== "pin_locked" && (!needsPin || pin.length >= 4);

  const submit = async () => {
    if (!reason || !ready) return;
    setBusy(true);
    try {
      const reply = await onConfirm({ reason, amount, approverPin: needsPin ? pin : undefined });
      if (reply) {
        setPinReply(reply);
        setPin("");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="animate-fade-in">
      <DialogHeader>
        <DialogTitle>Cancel this session with no charge?</DialogTitle>
        <DialogDescription>
          The customer pays nothing and {stationName} becomes free. You can undo it for a few
          seconds afterwards.
        </DialogDescription>
      </DialogHeader>

      <div className="mt-4 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
        <div className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate text-sm">
            {stationName} · {customer} · {duration}
          </span>
          <span className="shrink-0 text-xl font-bold tabular-nums">
            {cur}
            {priceText(amount)}
          </span>
        </div>
        <div className="mt-0.5 text-right text-xs text-muted-foreground">
          written off{taxLabel ? ` · before ${taxLabel}` : ""}
        </div>
      </div>

      <fieldset className="mt-4 space-y-2">
        <legend className="mb-2 text-sm font-medium">Why?</legend>
        <div className="grid grid-cols-2 gap-2">
          {VOID_REASONS.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={choice === r}
              onClick={() => setChoice(r)}
              className={cn(
                "min-h-11 rounded-lg border px-3 py-2 text-left text-sm transition-colors",
                choice === r
                  ? "border-foreground bg-foreground text-background"
                  : "border-border hover:bg-muted",
              )}
            >
              {r}
            </button>
          ))}
        </div>
        {choice && (
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={160}
            placeholder={choice === "Other" ? "What happened? (needed)" : "Add a note (optional)"}
            aria-label="Note"
            autoFocus={choice === "Other"}
          />
        )}
      </fieldset>

      {pinReply && (
        <div className="mt-4 space-y-2">
          {needsPin && (
            <>
              <Label htmlFor="void-pin">Owner or manager PIN</Label>
              <Input
                id="void-pin"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                maxLength={8}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void submit();
                }}
                className="w-40 font-mono tracking-widest"
                autoFocus
              />
            </>
          )}
          <p
            role="status"
            className={cn(
              "flex items-start gap-1.5 text-sm",
              pinReply.kind === "pin_required" ? "text-muted-foreground" : "text-destructive",
            )}
          >
            {pinReply.kind !== "pin_required" && (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            {pinMessage(pinReply)}
          </p>
        </div>
      )}

      <DialogFooter className="mt-6 gap-2 sm:justify-between">
        <Button variant="ghost" onClick={onBack} disabled={busy}>
          <ArrowLeft className="mr-1 h-4 w-4" />
          Back
        </Button>
        <Button variant="destructive" size="lg" disabled={!ready} onClick={() => void submit()}>
          {busy ? "Cancelling…" : `Cancel session · ${cur}${priceText(amount)} off`}
        </Button>
      </DialogFooter>
    </div>
  );
}
