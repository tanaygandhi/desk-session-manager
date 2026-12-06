import { describe, expect, it } from "vitest";
import { CSV_HEADERS, csvFileName, monthCsv, monthCsvRows } from "./csv-export";
import type { SheetBill } from "./sheet-format";

const bill = (over: Partial<SheetBill>): SheetBill => ({
  number: "INV-N-0465",
  issuedAt: "2026-12-06T08:00:00Z",
  customer: null,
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

describe("monthCsvRows", () => {
  const bills = [
    bill({
      number: "A",
      total: 250,
      payment: "cash",
      station: "PS5-1",
      rateLabel: "PS5",
      minutes: 60,
      lines: [{ type: "time_charge", description: "PS5", quantity: 1, lineTotal: 250 }],
    }),
    bill({
      number: "B",
      issuedAt: "2026-12-06T09:00:00Z",
      total: 100,
      lines: [{ type: "fnb_item", description: "Coke", quantity: 2, lineTotal: 100 }],
    }),
    bill({ number: "C", issuedAt: "2026-12-07T09:00:00Z", total: 80, payment: "card" }),
  ];

  it("stacks the day tabs with day and month totals", () => {
    const rows = monthCsvRows(bills);
    expect(rows[0]).toEqual(CSV_HEADERS);
    expect(rows[1]).toEqual([
      "06.12.26",
      1,
      "PS5-1 · PS5 · 1h",
      "",
      250,
      "",
      250,
      250,
      "",
      "BYOB · A",
    ]);
    expect(rows[2]).toEqual(["06.12.26", 2, "", "Coke ×2", "", 100, 100, "", 100, "BYOB · B"]);
    expect(rows[3]).toEqual([
      "06.12.26",
      "",
      "Day total",
      "",
      250,
      100,
      350,
      250,
      100,
      "Cash + UPI matches the total",
    ]);
    // A card payment: not Cash or UPI, so the day's check shows the gap.
    expect(rows[5][9]).toBe("Cash + UPI differs from the total by ₹80");
    expect(rows[6]).toEqual([
      "",
      "",
      "Month total",
      "",
      330,
      100,
      430,
      250,
      100,
      expect.any(String),
    ]);
  });

  it("an empty month is just the header", () => {
    expect(monthCsvRows([])).toEqual([CSV_HEADERS]);
  });

  it("is a CSV with quoted cells", () => {
    expect(monthCsv([]).startsWith('"Date","Sr No."')).toBe(true);
  });
});

describe("csvFileName", () => {
  it("names the file after the venue and month", () => {
    expect(csvFileName("WAGMI Gaming Lounge", "2026-12")).toBe(
      "wagmi-gaming-lounge-sales-2026-12.csv",
    );
    expect(csvFileName("", "2026-12")).toBe("byob-sales-2026-12.csv");
  });
});
