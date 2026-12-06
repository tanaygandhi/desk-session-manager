import { describe, expect, it } from "vitest";
import {
  BYOB_NOTE_PREFIX,
  billToEntry,
  dayTabName,
  dayWrites,
  durationLabel,
  entriesForDay,
  isHandRow,
  istDateKey,
  monthLabel,
  monthRange,
  parseDayTab,
  planDay,
  sheetMonth,
  toSheetBill,
  type ExistingRow,
  type SheetBill,
} from "./sheet-format";

const bill = (over: Partial<SheetBill> = {}): SheetBill => ({
  number: "INV-N-0465",
  issuedAt: "2026-12-06T08:00:00Z",
  customer: "Rahul M",
  payment: "upi",
  discount: 0,
  tax: 0,
  total: 0,
  station: null,
  rateLabel: null,
  minutes: null,
  players: null,
  lines: [],
  ...over,
});

describe("billToEntry", () => {
  it("splits a session bill into gaming and food, discount off gaming first", () => {
    // WAGMI's INV-0464 shape: ₹400 of time, ₹145 of snacks, ₹150 off, ₹395 by UPI.
    const e = billToEntry(
      bill({
        number: "INV-0464",
        customer: null,
        discount: 150,
        total: 395,
        station: "PC 2",
        rateLabel: "Regular 60",
        minutes: 284.88,
        players: 1,
        lines: [
          { type: "time_charge", description: "Regular 60", quantity: 1, lineTotal: 400 },
          { type: "fnb_item", description: "LAYS (25)", quantity: 1, lineTotal: 25 },
          { type: "fnb_item", description: "DIET COKE", quantity: 2, lineTotal: 100 },
          { type: "fnb_item", description: "CHIPS (20)", quantity: 1, lineTotal: 20 },
          { type: "discount", description: "Manual ₹150 off", quantity: 1, lineTotal: -150 },
        ],
      }),
    );
    expect(e).toEqual({
      gamingEntry: "PC 2 · Regular 60 · 4h 45m",
      foodEntry: "LAYS (25), DIET COKE ×2, CHIPS (20)",
      gaming: 250,
      food: 145,
      cash: "",
      upi: 395,
      notes: "BYOB · INV-0464 · ₹150 off",
    });
  });

  it("a counter sale is food only, paid in cash", () => {
    const e = billToEntry(
      bill({
        payment: "cash",
        total: 100,
        lines: [
          { type: "fnb_item", description: "Tekken 3 – 5 coins", quantity: 2, lineTotal: 100 },
        ],
      }),
    );
    expect(e.gamingEntry).toBe("");
    expect(e.gaming).toBe("");
    expect(e.food).toBe(100);
    expect(e.cash).toBe(100);
    expect(e.upi).toBe("");
  });

  it("shows players, and notes card payments (not Cash or UPI)", () => {
    const e = billToEntry(
      bill({
        payment: "card",
        total: 250,
        station: "PS5-2",
        rateLabel: "PS5",
        minutes: 60,
        players: 2,
        lines: [{ type: "time_charge", description: "PS5", quantity: 1, lineTotal: 250 }],
      }),
    );
    expect(e.gamingEntry).toBe("PS5-2 · PS5 · 1h · 2 players");
    expect(e.gaming).toBe(250);
    expect(e.cash).toBe("");
    expect(e.upi).toBe("");
    expect(e.notes).toBe("BYOB · INV-N-0465 · Rahul M · Paid by card");
  });

  it("shares tax between gaming and food so they add up to the total", () => {
    const e = billToEntry(
      bill({
        tax: 18,
        total: 118,
        lines: [
          { type: "time_charge", description: "PC", quantity: 1, lineTotal: 80 },
          { type: "fnb_item", description: "Coke", quantity: 1, lineTotal: 20 },
        ],
      }),
    );
    expect(e.food).toBe(23.6);
    expect(e.gaming).toBe(94.4);
  });

  it("a bill without line items is all gaming", () => {
    const e = billToEntry(bill({ total: 300 }));
    expect(e.gaming).toBe(300);
    expect(e.food).toBe("");
    expect(e.upi).toBe(300);
  });
});

describe("days and tabs", () => {
  it("names tabs like the sheet, in India time", () => {
    expect(dayTabName("2026-12-06")).toBe("06.12.26");
    expect(parseDayTab("06.12.26")).toBe("2026-12-06");
    expect(parseDayTab(" 31.12.26 ")).toBe("2026-12-31");
    expect(parseDayTab("Dec Summary")).toBeNull();
    expect(parseDayTab("45.13.26")).toBeNull();
    // 19:00 UTC on 5 Dec is 00:30 on 6 Dec in India.
    expect(istDateKey("2026-12-05T19:00:00Z")).toBe("2026-12-06");
  });

  it("finds the sheet's month from its day tabs", () => {
    const m = sheetMonth(["Dec Summary", "02.12.26", "01.12.26", "Cash Book", "30.11.26"]);
    expect(m?.month).toBe("2026-12");
    expect(m?.days.map((d) => d.tab)).toEqual(["01.12.26", "02.12.26"]);
    expect(sheetMonth(["Sheet1"])).toBeNull();
    expect(monthLabel("2026-12")).toBe("December 2026");
  });

  it("formats durations", () => {
    expect(durationLabel(45)).toBe("45m");
    expect(durationLabel(90)).toBe("1h 30m");
    expect(durationLabel(120)).toBe("2h");
  });

  it("puts a day's bills in time order", () => {
    const later = bill({ number: "B", issuedAt: "2026-12-06T10:00:00Z", total: 1 });
    const earlier = bill({ number: "A", issuedAt: "2026-12-06T05:00:00Z", total: 1 });
    const otherDay = bill({ number: "C", issuedAt: "2026-12-07T05:00:00Z", total: 1 });
    const rows = entriesForDay([later, otherDay, earlier], "2026-12-06");
    expect(rows.map((r) => r.notes.split(" · ")[1])).toEqual(["A", "B"]);
  });
});

describe("filling a day tab", () => {
  // Columns C..J; index 4 is the Total formula.
  const hand: ExistingRow = [
    "PS5 Rent",
    "",
    3400,
    "",
    "=SUM(E6:F6)",
    "",
    3400,
    "Deposit on Deposits tab",
  ];
  const byob: ExistingRow = ["PC 1", "", 80, "", 80, 80, "", BYOB_NOTE_PREFIX + "INV-N-0465"];
  const empty: ExistingRow = ["", "", "", "", "", "", "", ""];
  const entry = (n: string) => billToEntry(bill({ number: n, total: 100 }));

  it("tells hand-typed rows from BYOB's and empty ones", () => {
    expect(isHandRow(hand)).toBe(true);
    expect(isHandRow(byob)).toBe(false);
    expect(isHandRow(empty)).toBe(false);
    // Only the Total formula: still an empty row.
    expect(isHandRow(["", "", "", "", '=IF(COUNT(E3:F3)=0,"",SUM(E3:F3))'])).toBe(false);
  });

  it("writes around hand rows and replaces only BYOB's own", () => {
    const plan = planDay([byob, hand, byob, empty], [entry("X"), entry("Y")]);
    expect(plan.kept).toBe(1);
    expect(plan.written).toBe(2);
    expect(plan.overflow).toBe(0);
    expect(plan.slots[1]).toBe("keep");
    expect(plan.slots[3]).toBe("clear");

    const writes = dayWrites("06.12.26", plan);
    expect(writes.map((w) => w.range)).toEqual([
      "'06.12.26'!C3:F3",
      "'06.12.26'!H3:J3",
      "'06.12.26'!C5:F52",
      "'06.12.26'!H5:J52",
    ]);
    expect(writes[0].values[0][0]).toBe("");
    expect(writes[1].values[0][2]).toBe("BYOB · X · Rahul M");
    expect(writes[3].values[0][2]).toBe("BYOB · Y · Rahul M");
    expect(writes[3].values[1]).toEqual(["", "", ""]);
  });

  it("filling twice gives the same sheet", () => {
    const first = planDay([], [entry("X")]);
    const asRead: ExistingRow[] = first.slots.map((s) =>
      s === "clear" || s === "keep"
        ? empty
        : [s.gamingEntry, s.foodEntry, s.gaming, s.food, "", s.cash, s.upi, s.notes],
    );
    const second = planDay(asRead, [entry("X")]);
    expect(second.slots).toEqual(first.slots);
  });

  it("reports bills that don't fit in the 50 rows", () => {
    const full = Array.from({ length: 49 }, () => hand);
    const plan = planDay(full, [entry("X"), entry("Y")]);
    expect(plan.written).toBe(1);
    expect(plan.overflow).toBe(1);
  });
});

describe("loading bills", () => {
  it("a month runs midnight to midnight in India", () => {
    expect(monthRange("2026-12")).toEqual({
      from: "2026-11-30T18:30:00.000Z",
      to: "2026-12-31T18:30:00.000Z",
    });
  });

  it("reads an invoices row with its session, station and lines", () => {
    const b = toSheetBill({
      invoice_number: "INV-0210",
      display_number: "INV-L-0210",
      issued_at: "2026-12-06T08:00:00Z",
      customer_name: "Rohit",
      payment_method: "cash",
      discount_amount: "0.00",
      tax_amount: null,
      total: "330.00",
      invoice_line_items: [
        {
          item_type: "fnb_item",
          description: "Coke",
          quantity: "2",
          line_total: "80",
          sort_order: 2,
        },
        {
          item_type: "time_charge",
          description: "PS5",
          quantity: "1",
          line_total: "250",
          sort_order: 1,
        },
      ],
      session: {
        rate_label: "PS5",
        duration_minutes: "62.5",
        player_count: 2,
        station: { name: "PS5-1" },
      },
    });
    expect(b.number).toBe("INV-L-0210");
    expect(b.total).toBe(330);
    expect(b.station).toBe("PS5-1");
    expect(b.players).toBe(2);
    expect(b.lines.map((l) => l.type)).toEqual(["time_charge", "fnb_item"]);
    expect(billToEntry(b).gamingEntry).toBe("PS5-1 · PS5 · 1h 3m · 2 players");
  });

  it("a counter sale has no session", () => {
    const b = toSheetBill({ invoice_number: "INV-N-0466", total: 50, session: null });
    expect(b.station).toBeNull();
    expect(b.lines).toEqual([]);
  });
});
