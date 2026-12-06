/**
 * One phone, one customer (2026-12-06). Pure rules for spotting customers who
 * share a phone number and for what a merge does to the list on screen. The
 * database does the real work: find_or_create_customer (no new duplicates)
 * and merge_customers (owner/manager), in
 * supabase/migrations/20261206_one_phone_one_customer.sql.
 */

export interface PhoneCustomer {
  id: string;
  customer_phone_enc?: string | null;
  total_sessions?: number;
  total_spent?: number;
  loyalty_points?: number;
}

/**
 * The part of a phone number that identifies a customer: its last 10 digits,
 * so "+91 98765-43210" and "9876543210" are the same person. Null when there
 * are fewer than 10 digits (the database matches the same way).
 */
export function phoneKey(phone: string | null | undefined): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : null;
}

/** Whether two phone numbers are the same customer's. */
export function samePhone(a: string | null | undefined, b: string | null | undefined): boolean {
  const ka = phoneKey(a);
  return ka !== null && ka === phoneKey(b);
}

/** The other customers with this customer's phone number. */
export function sharingPhone<T extends PhoneCustomer>(customers: T[], c: PhoneCustomer): T[] {
  const key = phoneKey(c.customer_phone_enc);
  if (!key) return [];
  return customers.filter((o) => o.id !== c.id && phoneKey(o.customer_phone_enc) === key);
}

/** Ids of every customer whose phone number is also on another customer. */
export function duplicateIds(customers: PhoneCustomer[]): Set<string> {
  const byKey = new Map<string, string[]>();
  for (const c of customers) {
    const key = phoneKey(c.customer_phone_enc);
    if (key) byKey.set(key, [...(byKey.get(key) ?? []), c.id]);
  }
  return new Set([...byKey.values()].filter((ids) => ids.length > 1).flat());
}

/** How many phone numbers are on more than one customer. */
export function duplicatePhoneCount(customers: PhoneCustomer[]): number {
  const seen = new Map<string, number>();
  for (const c of customers) {
    const key = phoneKey(c.customer_phone_enc);
    if (key) seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  return [...seen.values()].filter((n) => n > 1).length;
}

/**
 * The list after a merge has succeeded on the server: the merged customer is
 * gone and their visits, spend and points are added to the one kept (the same
 * sums merge_customers makes).
 */
export function applyMerge<T extends PhoneCustomer>(
  customers: T[],
  keepId: string,
  mergeId: string,
): T[] {
  const merged = customers.find((c) => c.id === mergeId);
  if (!merged || !customers.some((c) => c.id === keepId)) return customers;
  return customers
    .filter((c) => c.id !== mergeId)
    .map((c) =>
      c.id === keepId
        ? {
            ...c,
            total_sessions: (c.total_sessions ?? 0) + (merged.total_sessions ?? 0),
            total_spent:
              Math.round(((Number(c.total_spent) || 0) + (Number(merged.total_spent) || 0)) * 100) /
              100,
            loyalty_points: (c.loyalty_points ?? 0) + (merged.loyalty_points ?? 0),
          }
        : c,
    );
}
