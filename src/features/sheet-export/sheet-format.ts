/**
 * The monthly sales sheet format ("December Sales"): one tab per day named
 * DD.MM.YY, one row per bill in rows 3-52, columns
 *
 *   B Sr No. (formula)  C Gaming Entry  D Food & Snacks  E Gaming (₹)
 *   F Food (₹)  G Total (₹) (formula)  H Cash (₹)  I UPI (₹)  J Notes
 *
 * The sheet's Summary and Cash Book add up from those tabs, so BYOB only
 * writes C-F and H-J and never touches the formula columns.
 *
 * Rows BYOB writes carry "BYOB · <invoice number>" in Notes. Filling again
 * replaces only those rows; rows staff typed by hand stay exactly where they
 * are, untouched.
 *
 * This file is copied byte-for-byte to
 * supabase/functions/analytics-sheet/sheet-format.ts (the edge function that
 * fills the sheet). sheet-format.copy.test.ts fails if the two differ, so
 * edit this one and copy it over. No imports, no I/O: it must run in the
 * browser, in Vitest and in Deno unchanged.
 */

/* ---------- Bills in, sheet rows out ---------- */

export type SheetLineType =
  "time_charge" | "fnb_item" | "service_item" | "custom" | "discount" | "tax";

export interface SheetBillLine {
  type: SheetLineType | string;
  description: string;
  quantity: number;
  lineTotal: number;
}

/** One paid bill, as both the app and the edge function load it. */
export interface SheetBill {
  number: string;
  issuedAt: string;
  customer: string | null;
  payment: string | null;
  discount: number;
  tax: number;
  total: number;
  /** From the bill's session, when it had one (counter sales don't). */
  station: string | null;
  rateLabel: string | null;
  minutes: number | null;
  players: number | null;
  lines: SheetBillLine[];
}

/** One row of a day tab. Empty cells are "". */
export interface SheetEntry {
  gamingEntry: string;
  foodEntry: string;
  gaming: number | "";
  food: number | "";
  cash: number | "";
  upi: number | "";
  notes: string;
}

/** Notes on every row BYOB writes start with this; nothing else is BYOB's. */
export const BYOB_NOTE_PREFIX = "BYOB · ";

const GAMING_LINES = new Set(["time_charge", "service_item", "custom"]);

const round2 = (n: number) => Math.round(n * 100) / 100;

/** "1h 30m", "45m", "2h". */
export function durationLabel(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (h === 0) return `${rest}m`;
  return rest === 0 ? `${h}h` : `${h}h ${rest}m`;
}

function gamingText(bill: SheetBill): string {
  const timeLines = bill.lines.filter((l) => l.type === "time_charge");
  const otherLines = bill.lines.filter((l) => l.type === "service_item" || l.type === "custom");
  const parts: string[] = [];
  if (bill.station || bill.rateLabel) {
    if (bill.station) parts.push(bill.station);
    if (bill.rateLabel && bill.rateLabel !== bill.station) parts.push(bill.rateLabel);
    if (bill.minutes != null && bill.minutes > 0) parts.push(durationLabel(bill.minutes));
    if (bill.players != null && bill.players > 1) parts.push(`${bill.players} players`);
  } else {
    parts.push(...timeLines.map((l) => l.description));
  }
  parts.push(...otherLines.map((l) => itemText(l)));
  return parts.filter(Boolean).join(" · ");
}

function itemText(l: SheetBillLine): string {
  const q = Number(l.quantity) || 1;
  return q > 1 ? `${l.description} ×${q}` : l.description;
}

const PAYMENT_NOTE: Record<string, string> = {
  card: "Paid by card",
  free: "Free",
  other: "Other payment",
};

/**
 * A bill as a day-tab row. Gaming and Food add up to the bill's total: the
 * discount comes off gaming first, then food, and any tax is shared between
 * them by size.
 */
export function billToEntry(bill: SheetBill): SheetEntry {
  const sum = (pick: (l: SheetBillLine) => boolean) =>
    bill.lines.filter(pick).reduce((s, l) => s + (Number(l.lineTotal) || 0), 0);
  let gamingGross = sum((l) => GAMING_LINES.has(l.type));
  const foodGross = sum((l) => l.type === "fnb_item");
  if (gamingGross === 0 && foodGross === 0) gamingGross = bill.total;

  const total = round2(bill.total);
  let discount = Math.max(0, bill.discount || 0);
  let g = gamingGross;
  const offGaming = Math.min(discount, g);
  g -= offGaming;
  discount -= offGaming;
  let f = Math.max(0, foodGross - discount);
  const tax = bill.tax || 0;
  if (tax && g + f > 0) f += (tax * f) / (g + f);
  const food = foodGross > 0 ? Math.min(round2(f), total) : 0;
  const gaming = round2(total - food);

  const payment = (bill.payment ?? "").toLowerCase();
  const notes = [
    BYOB_NOTE_PREFIX + bill.number,
    bill.customer?.trim() || null,
    PAYMENT_NOTE[payment] ?? null,
    bill.discount > 0 ? `₹${round2(bill.discount)} off` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return {
    gamingEntry: gamingText(bill),
    foodEntry: bill.lines
      .filter((l) => l.type === "fnb_item")
      .map(itemText)
      .join(", "),
    gaming: gamingGross > 0 || foodGross === 0 ? gaming : "",
    food: foodGross > 0 ? food : "",
    cash: payment === "cash" ? total : "",
    upi: payment === "upi" ? total : "",
    notes,
  };
}

/* ---------- Days and tabs ---------- */

const IST_MS = 5.5 * 60 * 60 * 1000;

/** "2026-12-06": the bill's day in India. */
export function istDateKey(iso: string): string {
  return new Date(new Date(iso).getTime() + IST_MS).toISOString().slice(0, 10);
}

/** "2026-12-06" -> "06.12.26". */
export function dayTabName(dateKey: string): string {
  const [y, m, d] = dateKey.split("-");
  return `${d}.${m}.${y.slice(2)}`;
}

/** "06.12.26" -> "2026-12-06", or null for any other tab. */
export function parseDayTab(name: string): string | null {
  const m = name.trim().match(/^(\d{2})\.(\d{2})\.(\d{2})$/);
  if (!m) return null;
  const [, d, mo, y] = m;
  const day = Number(d);
  const month = Number(mo);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `20${y}-${mo}-${d}`;
}

export interface SheetMonth {
  /** "2026-12". */
  month: string;
  /** Day tabs of that month, in date order: { tab: "06.12.26", date: "2026-12-06" }. */
  days: { tab: string; date: string }[];
}

/** The month a sheet is for: the one most of its day tabs belong to. */
export function sheetMonth(tabNames: string[]): SheetMonth | null {
  const byMonth = new Map<string, { tab: string; date: string }[]>();
  for (const tab of tabNames) {
    const date = parseDayTab(tab);
    if (!date) continue;
    const month = date.slice(0, 7);
    byMonth.set(month, [...(byMonth.get(month) ?? []), { tab, date }]);
  }
  let best: SheetMonth | null = null;
  for (const [month, days] of byMonth) {
    if (!best || days.length > best.days.length) best = { month, days };
  }
  if (best) best.days.sort((a, b) => a.date.localeCompare(b.date));
  return best;
}

/** "2026-12" -> "December 2026". */
export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const names = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];
  return `${names[m - 1] ?? month} ${y}`;
}

/* ---------- Filling a day tab ---------- */

/** Bill rows on a day tab: rows 3 to 52. */
export const FIRST_ROW = 3;
export const ROWS_PER_DAY = 50;

export type Cell = string | number | boolean | null | undefined;

/**
 * One existing row as read from the sheet, columns C to J (8 cells; G, the
 * Total formula, is index 4 and is ignored).
 */
export type ExistingRow = Cell[];

const filled = (c: Cell) => c !== null && c !== undefined && String(c).trim() !== "";

/** A row someone typed by hand: has content, and isn't one BYOB wrote. */
export function isHandRow(row: ExistingRow): boolean {
  const notes = String(row[7] ?? "");
  if (notes.startsWith(BYOB_NOTE_PREFIX)) return false;
  return [0, 1, 2, 3, 5, 6, 7].some((i) => filled(row[i]));
}

export interface DayPlan {
  /** Per row (index 0 = row 3): a bill to write, "clear" (empty it), or "keep" (hand-typed). */
  slots: (SheetEntry | "clear" | "keep")[];
  /** Rows typed by hand, left as they are. */
  kept: number;
  /** BYOB rows written. */
  written: number;
  /** Bills that didn't fit (the tab holds 50 rows). The fill leaves such a day alone and says so. */
  overflow: number;
}

/**
 * Where a day's bills go: into the rows that are empty or were BYOB's, in
 * order, around the hand-typed rows.
 */
export function planDay(existing: ExistingRow[], entries: SheetEntry[]): DayPlan {
  const slots: DayPlan["slots"] = [];
  let next = 0;
  let kept = 0;
  for (let i = 0; i < ROWS_PER_DAY; i++) {
    if (isHandRow(existing[i] ?? [])) {
      slots.push("keep");
      kept++;
    } else if (next < entries.length) {
      slots.push(entries[next++]);
    } else {
      slots.push("clear");
    }
  }
  const overflow = entries.length - next;
  return { slots, kept, written: next, overflow: Math.max(0, overflow) };
}

export interface RangeWrite {
  /** A1 range, e.g. "'06.12.26'!C3:F7". */
  range: string;
  values: (string | number)[][];
}

const quoteTab = (tab: string) => `'${tab.replace(/'/g, "''")}'`;

/**
 * The writes for one day: each run of rows that aren't hand-typed, as two
 * ranges (C-F and H-J), so the Total formula and hand rows are never touched.
 * Send them with valueInputOption RAW: text stays text (no formulas run).
 */
export function dayWrites(tab: string, plan: DayPlan): RangeWrite[] {
  const writes: RangeWrite[] = [];
  let i = 0;
  while (i < plan.slots.length) {
    if (plan.slots[i] === "keep") {
      i++;
      continue;
    }
    const start = i;
    while (i < plan.slots.length && plan.slots[i] !== "keep") i++;
    const run = plan.slots.slice(start, i);
    const top = FIRST_ROW + start;
    const bottom = FIRST_ROW + i - 1;
    const left = run.map((s) =>
      s === "clear" || s === "keep"
        ? ["", "", "", ""]
        : [s.gamingEntry, s.foodEntry, s.gaming, s.food],
    );
    const right = run.map((s) =>
      s === "clear" || s === "keep" ? ["", "", ""] : [s.cash, s.upi, s.notes],
    );
    writes.push({ range: `${quoteTab(tab)}!C${top}:F${bottom}`, values: left });
    writes.push({ range: `${quoteTab(tab)}!H${top}:J${bottom}`, values: right });
  }
  return writes;
}

/** A day's bills as rows, oldest first. */
export function entriesForDay(bills: SheetBill[], dateKey: string): SheetEntry[] {
  return bills
    .filter((b) => istDateKey(b.issuedAt) === dateKey)
    .sort((a, b) => a.issuedAt.localeCompare(b.issuedAt))
    .map(billToEntry);
}

/* ---------- Loading bills (same query in the app and the edge function) ---------- */

/** Columns to select from invoices for the sheet. */
export const BILL_SELECT =
  "invoice_number, display_number, issued_at, customer_name, payment_method, discount_amount, tax_amount, total, " +
  "invoice_line_items(item_type, description, quantity, line_total, sort_order), " +
  "session:sessions(rate_label, duration_minutes, player_count, station:stations(name))";

/** Bills that count as sales (not drafts, voids or refunds). */
export const BILL_STATUSES = ["issued", "paid"];

/** A month's start and end in India time, as UTC instants: [from, to). */
export function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number);
  const from = new Date(Date.UTC(y, m - 1, 1) - IST_MS).toISOString();
  const to = new Date(Date.UTC(y, m, 1) - IST_MS).toISOString();
  return { from, to };
}

const num = (v: unknown) => (v == null ? 0 : Number(v) || 0);
type Row = Record<string, unknown>;
/** A joined row: PostgREST gives an object, or an array for to-many joins. */
const one = (v: unknown): Row | null => ((Array.isArray(v) ? v[0] : v) as Row | null) ?? null;

/** An invoices row (selected with BILL_SELECT) as a SheetBill. */
export function toSheetBill(row: Record<string, unknown>): SheetBill {
  const session = one(row.session);
  const station = one(session?.station);
  const lines = ((row.invoice_line_items as Record<string, unknown>[] | null) ?? [])
    .slice()
    .sort((a, b) => num(a.sort_order) - num(b.sort_order))
    .map((l) => ({
      type: String(l.item_type ?? ""),
      description: String(l.description ?? ""),
      quantity: num(l.quantity) || 1,
      lineTotal: num(l.line_total),
    }));
  return {
    number: String(row.display_number || row.invoice_number || ""),
    issuedAt: String(row.issued_at ?? ""),
    customer: (row.customer_name as string | null) ?? null,
    payment: (row.payment_method as string | null) ?? null,
    discount: num(row.discount_amount),
    tax: num(row.tax_amount),
    total: num(row.total),
    station: station?.name ? String(station.name) : null,
    rateLabel: session?.rate_label ? String(session.rate_label) : null,
    minutes: session?.duration_minutes != null ? num(session.duration_minutes) : null,
    players: session?.player_count != null ? num(session.player_count) : null,
    lines,
  };
}
