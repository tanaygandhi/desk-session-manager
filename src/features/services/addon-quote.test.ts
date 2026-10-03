import { describe, expect, it } from "vitest";

import { addonQuote, serviceTaxRateError } from "./addon-quote";

describe("addonQuote", () => {
  it("quotes the QA sale with tax: €3 at 19% is €3.57", () => {
    expect(addonQuote([{ lineTotal: 3 }], 19)).toEqual({
      subtotal: 3,
      tax: 0.57,
      total: 3.57,
      taxes: [{ rate: 19, amount: 0.57 }],
    });
  });

  it("uses a service's own rate, grouping lines by rate", () => {
    const q = addonQuote(
      [{ lineTotal: 100, taxRate: 5 }, { lineTotal: 50 }, { lineTotal: 100, taxRate: 5 }],
      18,
    );
    expect(q.taxes).toEqual([
      { rate: 18, amount: 9 },
      { rate: 5, amount: 10 },
    ]);
    expect(q.total).toBe(269);
  });

  it("charges no tax when the venue doesn't, or the service is 0%", () => {
    expect(addonQuote([{ lineTotal: 100, taxRate: 12 }], 0).total).toBe(100);
    expect(addonQuote([{ lineTotal: 100, taxRate: 0 }], 18).tax).toBe(0);
  });
});

describe("serviceTaxRateError", () => {
  it("allows blank and 0-100, refuses the QA's 150%", () => {
    expect(serviceTaxRateError(null)).toBe(null);
    expect(serviceTaxRateError(0)).toBe(null);
    expect(serviceTaxRateError(18)).toBe(null);
    expect(serviceTaxRateError(150)).toMatch(/between 0% and 100%/);
    expect(serviceTaxRateError(-5)).toMatch(/between/);
    expect(serviceTaxRateError(5.125)).toMatch(/2 decimals/);
  });
});
