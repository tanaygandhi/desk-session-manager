/**
 * Invoice line items as the receipt should list them.
 *
 * The server's invoice has one line per F&B order and a line for the tax
 * (`item_type = 'tax'`). The receipt already shows tax in its own row under
 * the subtotal, so listing the tax line too made GST appear twice and the
 * items no longer added up to the subtotal. Repeated items ("E2E Cola",
 * "E2E Cola") are merged into one line with a quantity, and the time line's
 * "2.94 min" becomes whole minutes.
 */

export interface RawLine {
  item_type?: string | null;
  description?: string | null;
  label?: string | null;
  item_name?: string | null;
  quantity?: number | null;
  qty?: number | null;
  unit_price?: number | null;
  line_total?: number | null;
  amount?: number | null;
  detail?: string | null;
}

export interface ReceiptLine {
  label: string;
  detail?: string;
  qty?: number;
  amount: number;
}

/** "Regular 60 — 2.94 min" -> "Regular 60 — 3 min"; "— 75.2 min" -> "— 1h 15m". */
export function tidyMinutes(label: string): string {
  return label.replace(/(\d+(?:\.\d+)?)\s*min\b/, (_, m: string) => {
    const mins = Math.max(0, Math.round(Number(m)));
    if (mins < 60) return `${mins} min`;
    return `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, "0")}m`;
  });
}

export function receiptLines(raw: RawLine[] | null | undefined): ReceiptLine[] {
  const out: ReceiptLine[] = [];
  const merged = new Map<string, ReceiptLine>();
  for (const l of raw ?? []) {
    const type = (l.item_type ?? "").toLowerCase();
    if (type === "tax" || type === "discount") continue;
    const label = tidyMinutes(String(l.label ?? l.item_name ?? l.description ?? "Item"));
    const qty = Number(l.qty ?? l.quantity ?? 1) || 1;
    const amount = Number(l.amount ?? l.line_total ?? 0);
    const detail = l.detail ?? undefined;
    if (type === "fnb_item") {
      const unit = Number(l.unit_price ?? (qty > 0 ? amount / qty : amount));
      const key = `${label}|${unit}`;
      const hit = merged.get(key);
      if (hit) {
        hit.qty = (hit.qty ?? 1) + qty;
        hit.amount = Math.round((hit.amount + amount) * 100) / 100;
        continue;
      }
      const line: ReceiptLine = { label, qty, amount, detail };
      merged.set(key, line);
      out.push(line);
      continue;
    }
    out.push({ label, qty: l.qty ?? l.quantity ?? undefined, amount, detail });
  }
  return out;
}

const METHOD_LABELS: Record<string, string> = {
  cash: "Cash",
  upi: "UPI",
  card: "Card",
  free: "Free",
  other: "Other",
};

/**
 * "Paid via" on a receipt. A split is stored as "other" (the DB enum has no
 * "split") with the breakdown in the reference -- it used to read
 * "Paid via: other" (QA 2026-09-29).
 */
export function paymentLabel(method: string | null | undefined, reference?: string | null): string {
  const m = String(method ?? "")
    .trim()
    .toLowerCase();
  if (m === "other" && reference && reference.includes("+")) return "Split";
  return METHOD_LABELS[m] ?? (String(method ?? "").trim() || "—");
}
