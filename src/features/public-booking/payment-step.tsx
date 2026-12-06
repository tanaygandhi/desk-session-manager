/**
 * Shown after a deposit-required booking is created but not yet paid: a
 * "Pay ₹X" button (opens Razorpay's hosted checkout), then a short poll for
 * the webhook to confirm before the caller moves on to the final receipt
 * screen. The non-refundable notice + consent checkbox lives one step
 * earlier, on Review -- consent has to be captured before the booking (and
 * its tnc_accepted_at) is created, not after.
 */
import { Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";

import {
  createPaymentOrder,
  fetchPaymentStatus,
  PublicBookingError,
  type BookingReceipt,
} from "./api";
import { buildCheckoutOptions, formatRupees, loadRazorpayCheckout, openCheckout } from "./payment";
import { formatDateLabel, formatTime12 } from "./slots";

const POLL_INTERVAL_MS = 1500;
const POLL_MAX_ATTEMPTS = 14; // ~21s of polling before we stop and just say "hang tight"

type Status = "idle" | "opening" | "processing" | "timeout" | "error";

export function PaymentStep({
  slug,
  code,
  venueName,
  receipt,
  customerName,
  customerPhone,
  onPaid,
}: {
  slug: string;
  code: string;
  venueName: string;
  receipt: BookingReceipt;
  customerName: string;
  customerPhone: string;
  onPaid: () => void;
}) {
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const cancelledRef = useRef(false);
  useEffect(
    () => () => {
      cancelledRef.current = true;
    },
    [],
  );

  const poll = async () => {
    for (let i = 0; i < POLL_MAX_ATTEMPTS; i++) {
      if (cancelledRef.current) return;
      await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
      if (cancelledRef.current) return;
      if (await fetchPaymentStatus(receipt.booking_id)) {
        onPaid();
        return;
      }
    }
    if (!cancelledRef.current) setStatus("timeout");
  };

  const pay = async () => {
    setError(null);
    setStatus("opening");
    try {
      await loadRazorpayCheckout();
      const order = await createPaymentOrder(slug, code, receipt.booking_id);
      if (order.already_paid) {
        onPaid();
        return;
      }
      openCheckout(
        buildCheckoutOptions({
          keyId: order.key_id,
          amount: order.amount,
          currency: order.currency,
          orderId: order.order_id,
          venueName,
          stationName: receipt.station,
          customerName,
          customerPhone,
          onSuccess: () => {
            setStatus("processing");
            void poll();
          },
          onDismiss: () => setStatus((s) => (s === "processing" ? s : "idle")),
        }),
      );
    } catch (e) {
      setError(paymentErrorMessage(e instanceof PublicBookingError ? e.code : "unknown"));
      setStatus("error");
    }
  };

  return (
    <div className="mt-10">
      <h1 className="text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">
        Pay the advance to confirm
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {venueName} asks for a {formatRupees(receipt.deposit_amount)} advance to hold{" "}
        {receipt.station} on {formatDateLabel(receipt.date)} at {formatTime12(receipt.start)}.
      </p>

      <p className="mt-4 rounded-xl border border-border p-4 text-sm text-muted-foreground">
        This advance is <strong className="text-foreground">non-refundable</strong>, as you agreed
        on the previous step.
      </p>

      {status === "timeout" && (
        <p className="mt-4 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-800">
          Payment is still settling. Keep reference <strong>{receipt.ref}</strong> — we'll confirm
          your booking as soon as it clears, usually within a minute.
        </p>
      )}
      {error && <p className="mt-4 text-sm text-destructive">{error}</p>}

      <Button
        type="button"
        className="mt-6 h-12 w-full text-base"
        disabled={status === "opening" || status === "processing"}
        onClick={() => void pay()}
      >
        {status === "processing" ? (
          <>
            <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Confirming payment…
          </>
        ) : status === "opening" ? (
          <Loader2 className="h-5 w-5 animate-spin" />
        ) : (
          `Pay ${formatRupees(receipt.deposit_amount)}`
        )}
      </Button>
      <p className="mt-3 text-center text-xs text-muted-foreground">
        Secured by Razorpay. Your card and UPI details never touch this site.
      </p>
    </div>
  );
}

function paymentErrorMessage(code: string): string {
  switch (code) {
    case "expired":
      return "This booking's payment window has passed. Please start again.";
    case "no_payment_required":
    case "not_found":
      return "Something went wrong with this booking. Please start again.";
    case "not_configured":
      return "Payments aren't set up yet — please call the venue to book.";
    default:
      return "Couldn't start payment. Please try again.";
  }
}
