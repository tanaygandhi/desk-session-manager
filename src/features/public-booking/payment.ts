/**
 * Razorpay checkout: a thin, pure-logic wrapper around the hosted widget.
 * Card/UPI/netbanking details are entered inside Razorpay's own iframe -- this
 * app never sees or handles them. See create-payment-order and
 * razorpay-webhook (both server-side) for how the order is created and how
 * payment is actually confirmed; this file only opens the widget and reports
 * what the visitor did with it.
 */

import { formatMoney } from "@/lib/currency";

const SCRIPT_SRC = "https://checkout.razorpay.com/v1/checkout.js";

export interface RazorpaySuccess {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

export interface RazorpayOptions {
  key: string;
  amount: number;
  currency: string;
  order_id: string;
  name: string;
  description?: string;
  prefill?: { name?: string; contact?: string };
  theme?: { color?: string };
  handler: (response: RazorpaySuccess) => void;
  modal?: { ondismiss?: () => void };
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => { open: () => void };
  }
}

let loadPromise: Promise<void> | null = null;

/** Injects the Razorpay checkout script once; safe to call repeatedly/concurrently. */
export function loadRazorpayCheckout(): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("no_window"));
  if (window.Razorpay) return Promise.resolve();
  if (loadPromise) return loadPromise;
  const promise: Promise<void> = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT_SRC}"]`);
    if (existing) {
      existing.addEventListener("load", () => resolve());
      existing.addEventListener("error", () => reject(new Error("script_failed")));
      return;
    }
    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("script_failed"));
    document.head.appendChild(script);
  }).catch((e: unknown) => {
    loadPromise = null; // allow a retry after a failed load
    throw e;
  });
  loadPromise = promise;
  return promise;
}

export function buildCheckoutOptions(args: {
  keyId: string;
  amount: number;
  currency: string;
  orderId: string;
  venueName: string;
  stationName: string;
  customerName: string;
  customerPhone: string;
  onSuccess: (paymentId: string) => void;
  onDismiss: () => void;
}): RazorpayOptions {
  return {
    key: args.keyId,
    amount: args.amount,
    currency: args.currency,
    order_id: args.orderId,
    name: args.venueName,
    description: `Booking advance — ${args.stationName}`,
    prefill: { name: args.customerName, contact: args.customerPhone },
    theme: { color: "#0f172a" },
    handler: (r) => args.onSuccess(r.razorpay_payment_id),
    modal: { ondismiss: args.onDismiss },
  };
}

export function openCheckout(options: RazorpayOptions): void {
  if (typeof window === "undefined" || !window.Razorpay) throw new Error("razorpay_not_loaded");
  new window.Razorpay(options).open();
}

/** Rupees (not paise) -> "₹99" / "₹49.50". */
export function formatRupees(amount: number): string {
  return formatMoney(amount, "₹");
}
