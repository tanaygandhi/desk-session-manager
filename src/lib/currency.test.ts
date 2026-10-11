import { afterEach, describe, expect, it } from "vitest";

import {
  currencySymbol,
  formatMoney,
  normalizeCurrency,
  priceText,
  setCurrencySymbol,
} from "./currency";

describe("normalizeCurrency", () => {
  it("keeps a saved symbol as-is", () => {
    expect(normalizeCurrency("₹")).toBe("₹");
    expect(normalizeCurrency("€")).toBe("€");
    expect(normalizeCurrency(" $ ")).toBe("$");
  });

  it("turns a saved ISO code into its symbol", () => {
    expect(normalizeCurrency("INR")).toBe("₹");
    expect(normalizeCurrency("eur")).toBe("€");
    expect(normalizeCurrency("CHF")).toBe("CHF ");
  });

  it("falls back to ₹ when nothing is saved", () => {
    expect(normalizeCurrency("")).toBe("₹");
    expect(normalizeCurrency(null)).toBe("₹");
    expect(normalizeCurrency(undefined)).toBe("₹");
  });
});

describe("setCurrencySymbol", () => {
  afterEach(() => setCurrencySymbol(null));

  it("is what currencySymbol() returns afterwards", () => {
    expect(currencySymbol()).toBe("₹");
    setCurrencySymbol("€");
    expect(currencySymbol()).toBe("€");
    setCurrencySymbol(null);
    expect(currencySymbol()).toBe("₹");
  });
});

describe("formatMoney", () => {
  it("groups rupees the Indian way, others by thousands", () => {
    expect(formatMoney(120000, "₹")).toBe("₹1,20,000");
    expect(formatMoney(13420, "₹")).toBe("₹13,420");
    expect(formatMoney(1200.5, "€")).toBe("€1,200.50");
    expect(formatMoney(1234567, "AED ")).toBe("AED 1,234,567");
  });

  it("keeps whole amounts short and paise to two digits", () => {
    expect(formatMoney(80, "₹")).toBe("₹80");
    expect(formatMoney(365.8, "₹")).toBe("₹365.80");
    expect(formatMoney(4153.6, "₹")).toBe("₹4,153.60");
    expect(formatMoney(0.1 + 0.2, "₹")).toBe("₹0.30");
    expect(formatMoney(2.999, "₹")).toBe("₹3");
  });

  it("invoices always show paise", () => {
    expect(formatMoney(310, "₹", { paise: "always" })).toBe("₹310.00");
    expect(formatMoney(1416, "₹", { paise: "always" })).toBe("₹1,416.00");
  });

  it("puts the minus before the symbol, and never shows −₹0", () => {
    expect(formatMoney(-50, "₹")).toBe("−₹50");
    expect(formatMoney(-0.001, "₹")).toBe("₹0");
    expect(formatMoney(Number.NaN, "₹")).toBe("₹0");
  });

  it("priceText is the same without the symbol", () => {
    expect(priceText(1406.5, "₹")).toBe("1,406.50");
    expect(priceText(-20, "₹")).toBe("−20");
  });
});
