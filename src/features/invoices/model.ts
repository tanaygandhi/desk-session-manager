import { type RateCard, type CafeProfile } from "@/features/settings/settings-tabs";
import { formatDate, formatDateTime, istDateKey } from "@/lib/time";
import { paymentLabel, receiptLines } from "@/features/invoices/receipt-lines";
import { type Station, calcCharge, effectiveStart } from "@/features/stations/model";
import { currencySymbol, formatMoney } from "@/lib/currency";

export type InvoiceStatus = "paid" | "issued" | "void";

interface InvoiceLine {
  label: string;
  detail?: string;
  qty?: number;
  amount: number;
}

export interface InvoiceRecord {
  id: string;
  invoice_number: string;
  business_name: string;
  business_address?: string;
  business_phone?: string;
  gstin?: string;
  customer_name: string;
  issued_at: string; // ISO
  station_label?: string;
  lines: InvoiceLine[];
  subtotal: number;
  discount: number;
  tax: number;
  tax_label: string;
  total: number;
  payment_method: string;
  payment_reference?: string;
  status: InvoiceStatus;
  /**
   * Updated Pricing System venues: "legacy" for everything billed before the
   * switch, "updated" after. Null at venues that never switched.
   */
  pricing_system?: PricingSystem | null;
  /** The number it was issued under, when it now shows differently (INV-0001 -> INV-L-0001). */
  issued_as?: string;
}

export type PricingSystem = "legacy" | "updated";

/** "Legacy billing" / "Updated pricing", for badges and tabs. */
export const PRICING_SYSTEM_LABEL: Record<PricingSystem, string> = {
  legacy: "Legacy billing",
  updated: "Updated pricing",
};

export const EMPTY_INVOICE: InvoiceRecord = {
  id: "",
  invoice_number: "",
  business_name: "",
  customer_name: "Walk-in",
  issued_at: new Date().toISOString(),
  lines: [],
  subtotal: 0,
  discount: 0,
  tax: 0,
  tax_label: "Tax",
  total: 0,
  payment_method: "Cash",
  status: "issued",
};

/** Invoices keep two decimals, as GST invoices print them: "₹1,416.00". */
export function money(n: number): string {
  return formatMoney(n, currencySymbol(), { paise: "always" });
}

export function invoiceStatusClass(status: InvoiceStatus): string {
  if (status === "paid")
    return "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300";
  if (status === "issued")
    return "bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-300";
  return "bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300";
}

/** Map a Supabase invoice row/RPC payload onto the local receipt shape. */
export function normalizeInvoice(raw: any, fallback: InvoiceRecord): InvoiceRecord {
  if (!raw) return fallback;
  const payload = Array.isArray(raw) ? raw[0] : raw;
  if (!payload || typeof payload !== "object") return fallback;
  // get_invoice_detail returns { invoice, line_items }
  const row = payload.invoice
    ? { ...payload.invoice, line_items: payload.line_items, gstin: payload.invoice.business_gstin }
    : payload;
  // receiptLines drops the server's tax line (shown in its own row below the
  // subtotal) and merges repeated items -- GST used to appear twice.
  const lines = Array.isArray(row.lines ?? row.line_items)
    ? receiptLines(row.lines ?? row.line_items)
    : fallback.lines;
  // Legacy invoices show as INV-L-0001; the stored number never changes.
  const stored = String(row.invoice_number ?? fallback.invoice_number);
  const shown = row.display_number ? String(row.display_number) : stored;
  const system =
    row.pricing_system === "legacy" || row.pricing_system === "updated"
      ? (row.pricing_system as PricingSystem)
      : null;
  return {
    id: String(row.id ?? fallback.id),
    invoice_number: shown,
    issued_as: shown !== stored ? stored : undefined,
    pricing_system: system,
    business_name: String(row.business_name ?? fallback.business_name),
    business_address: row.business_address ?? fallback.business_address,
    business_phone: row.business_phone ?? fallback.business_phone,
    gstin: row.gstin ?? fallback.gstin,
    customer_name: String(row.customer_name ?? fallback.customer_name),
    issued_at: String(row.issued_at ?? fallback.issued_at),
    station_label: row.station_label ?? fallback.station_label,
    lines,
    subtotal: Number(row.subtotal ?? fallback.subtotal),
    discount: Number(row.discount ?? row.discount_amount ?? fallback.discount),
    tax: Number(row.tax ?? row.tax_amount ?? fallback.tax),
    tax_label: String(row.tax_label ?? fallback.tax_label),
    total: Number(row.total ?? row.total_amount ?? fallback.total),
    payment_method: paymentLabel(
      String(row.payment_method ?? fallback.payment_method),
      row.payment_reference ?? fallback.payment_reference,
    ),
    payment_reference: row.payment_reference ?? fallback.payment_reference,
    status: (String(row.status ?? fallback.status).toLowerCase() as InvoiceStatus) ?? "paid",
  };
}

export function invoiceToText(inv: InvoiceRecord): string {
  const lines = inv.lines
    .map((l) => `${l.label}${l.qty && l.qty > 1 ? ` x${l.qty}` : ""}  ${money(l.amount)}`)
    .join("\n");
  return [
    inv.business_name,
    `Invoice: ${inv.invoice_number}`,
    `Date: ${formatDateTime(inv.issued_at)}`,
    `Customer: ${inv.customer_name}`,
    "",
    lines,
    "",
    `Subtotal: ${money(inv.subtotal)}`,
    inv.discount > 0 ? `Discount: -${money(inv.discount)}` : "",
    `${inv.tax_label}: ${money(inv.tax)}`,
    `TOTAL: ${money(inv.total)}`,
    `Paid via: ${inv.payment_method}${inv.payment_reference ? ` (${inv.payment_reference})` : ""}`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Build a receipt locally when the backend is unreachable. */
export function buildLocalInvoice(
  station: Station | undefined,
  amount: number,
  method: string,
  profile: CafeProfile,
  invoiceNumber: string,
  rateCards: RateCard[] = [],
  paymentReference?: string,
): InvoiceRecord {
  const now = Date.now();
  const adjustedStart = station?.startedAt ? effectiveStart(station, now) : undefined;
  const minutes = adjustedStart ? Math.max(0, Math.round((now - adjustedStart) / 60000)) : 0;
  const timeCharge = station
    ? calcCharge(station.billing, adjustedStart, now, {
        ratePrice: station.ratePrice,
        rateCards,
        graceMinutes: profile.gracePeriodMinutes,
        trueStartedAt: station.startedAt,
        deviceType: station.type,
        happyHour: station.happyHour,
      })
    : 0;
  const lines: InvoiceLine[] = [];
  if (station?.billing) {
    lines.push({
      label: station.billing,
      detail: `${station.name} · ${minutes} min`,
      amount: timeCharge,
    });
  }
  for (const item of station?.fnb ?? []) {
    lines.push({ label: item.name, qty: item.qty, amount: item.price });
  }
  const subtotal = lines.reduce((sum, l) => sum + l.amount, 0);
  const total = Math.max(0, amount);
  const discount = Math.max(0, subtotal - total);
  const rate = profile.taxEnabled ? Number(profile.taxRate) || 0 : 0;
  const tax = rate > 0 ? total - total / (1 + rate / 100) : 0;
  return {
    id: `local-${now}`,
    invoice_number: invoiceNumber,
    business_name: profile.businessName,
    business_address: profile.address,
    business_phone: profile.contactPhone,
    gstin: undefined,
    customer_name: station?.customer || "Walk-in",
    issued_at: new Date(now).toISOString(),
    station_label: station ? `${station.name} — ${minutes} min` : undefined,
    lines,
    subtotal,
    discount,
    tax,
    tax_label: `${profile.taxLabel || "Tax"} (${rate}%)`,
    total,
    payment_method: method,
    payment_reference: paymentReference,
    status: total === 0 ? "issued" : "paid",
  };
}

export function invoiceDayLabel(iso: string): string {
  const today = new Date();
  const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1000);
  const key = istDateKey(iso);
  if (key === istDateKey(today)) return "Today";
  if (key === istDateKey(yesterday)) return "Yesterday";
  return formatDate(iso);
}
