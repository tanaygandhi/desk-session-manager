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

/**
 * The one way the app writes an amount (design step 4, 2026-10-03). It used
 * to be written five ways side by side: ₹1200, ₹365.8, ₹310.00, ₹4153.60,
 * ₹13,420.
 *
 * - Grouped: lakh/crore for ₹ ("1,20,000"), thousands for others ("1,200").
 * - Whole amounts stay short ("₹80"); anything with paise shows both digits
 *   ("₹2.50", QA M1). `paise: "always"` keeps two decimals for invoices,
 *   which GST invoices print.
 * - Rounded to the paisa first, so float noise never shows.
 */
function groupingLocale(symbol: string): string {
  return symbol.trim() === "₹" ? "en-IN" : "en-US";
}

export type MoneyOptions = { paise?: "auto" | "always" };

/** An amount without its symbol: "80", "2.50", "1,406.50", "1,20,000". */
export function priceText(n: number, symbol: string = current, opts: MoneyOptions = {}): string {
  const r = Math.round(Math.abs(Number(n) || 0) * 100) / 100;
  const digits = opts.paise === "always" || !Number.isInteger(r) ? 2 : 0;
  const text = r.toLocaleString(groupingLocale(symbol), {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return (Number(n) || 0) < 0 && r > 0 ? `−${text}` : text;
}

/** An amount with the venue's symbol: "₹1,416", "₹389.40", "−₹50", "€1,200.50". */
export function formatMoney(n: number, symbol: string = current, opts: MoneyOptions = {}): string {
  const r = Math.round((Number(n) || 0) * 100) / 100;
  const sign = r < 0 ? "−" : "";
  return `${sign}${symbol}${priceText(Math.abs(r), symbol, opts)}`;
}
