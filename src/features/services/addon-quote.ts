/**
 * What an add-on sale will charge, tax included (QA round 3, items 3 and 9).
 * The confirm button said €3 and the invoice charged €3.57: tax was only
 * added on the server, after confirming. A service's own tax rate was also
 * never saved or used. This mirrors record_addon_sale exactly: each line is
 * taxed at its service's rate (or the business rate when it has none), lines
 * are grouped by rate, and each group's tax is rounded to the paisa.
 */
export interface QuoteLine {
  lineTotal: number;
  /** The service's own rate; null/undefined = the business rate. */
  taxRate?: number | null;
}

export interface AddonQuote {
  subtotal: number;
  tax: number;
  total: number;
  /** One entry per tax rate in use, highest first. */
  taxes: { rate: number; amount: number }[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * @param businessRate the venue's rate, already 0 when the venue doesn't
 *   charge tax (then no line is taxed, whatever its own rate).
 */
export function addonQuote(lines: QuoteLine[], businessRate: number): AddonQuote {
  const byRate = new Map<number, number>();
  let subtotal = 0;
  for (const l of lines) {
    subtotal += l.lineTotal;
    const rate = businessRate > 0 ? (l.taxRate ?? businessRate) : 0;
    if (rate > 0) byRate.set(rate, (byRate.get(rate) ?? 0) + l.lineTotal);
  }
  const taxes = [...byRate.entries()]
    .map(([rate, base]) => ({ rate, amount: round2((base * rate) / 100) }))
    .sort((a, b) => b.rate - a.rate);
  const tax = round2(taxes.reduce((s, t) => s + t.amount, 0));
  subtotal = round2(subtotal);
  return { subtotal, tax, total: round2(subtotal + tax), taxes };
}

/** Why a service's own tax rate can't be saved; blank (null) means the business rate. */
export function serviceTaxRateError(rate: number | null): string | null {
  if (rate === null) return null;
  if (!Number.isFinite(rate) || rate < 0 || rate > 100)
    return "Tax rate must be between 0% and 100%";
  if (Math.abs(Math.round(rate * 100) - rate * 100) > 1e-6)
    return "Tax rate can have at most 2 decimals";
  return null;
}
