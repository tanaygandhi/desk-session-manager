/**
 * The venue's currency symbol, for every amount the app shows.
 *
 * tenants.currency holds the symbol (onboarding and Settings save "₹", "€",
 * ...). Screens used to print a hard-coded "₹", so a German venue that chose
 * EUR saw "₹58.31 incl. VAT" on its bills (QA 2026-09-29). The dashboard sets
 * the symbol once the venue loads; components read it with useCurrency() and
 * redraw when it changes; plain helpers read currencySymbol().
 *
 * Public booking / online payments stay in ₹: Razorpay charges INR.
 */
import { useSyncExternalStore } from "react";

export const DEFAULT_CURRENCY = "₹";

/** ISO codes -> the symbol shown, for values saved as a code. */
export const CURRENCY_SYMBOLS: Record<string, string> = {
  INR: "₹",
  USD: "$",
  GBP: "£",
  AED: "AED ",
  SGD: "S$",
  AUD: "A$",
  CAD: "C$",
  EUR: "€",
  JPY: "¥",
  BRL: "R$",
};

/** What to print for a saved tenants.currency value ("€", "EUR", "", null...). */
export function normalizeCurrency(value: string | null | undefined): string {
  const v = (value ?? "").trim();
  if (!v) return DEFAULT_CURRENCY;
  const code = v.toUpperCase();
  if (/^[A-Z]{3}$/.test(code)) return CURRENCY_SYMBOLS[code] ?? `${code} `;
  return v;
}

let current = DEFAULT_CURRENCY;
const listeners = new Set<() => void>();

export function setCurrencySymbol(value: string | null | undefined): void {
  const next = normalizeCurrency(value);
  if (next === current) return;
  current = next;
  listeners.forEach((l) => l());
}

export function currencySymbol(): string {
  return current;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The venue's currency symbol; the component redraws when it changes. */
export function useCurrency(): string {
  return useSyncExternalStore(subscribe, currencySymbol, () => DEFAULT_CURRENCY);
}
