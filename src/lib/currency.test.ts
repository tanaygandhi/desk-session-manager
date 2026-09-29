import { afterEach, describe, expect, it } from "vitest";

import { currencySymbol, normalizeCurrency, setCurrencySymbol } from "./currency";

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
