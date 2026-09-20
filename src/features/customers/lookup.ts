/**
 * Pure rules for the Search User table: which customers match a query, and how
 * a column sort orders them. No React -- the view only renders the result.
 */

/** The customer fields the lookup table reads. */
export interface LookupCustomer {
  customer_name_enc: string;
  customer_phone_enc?: string | null;
  total_sessions?: number;
  total_spent?: number;
  loyalty_points?: number;
}

export type SortKey = "name" | "visits" | "spent" | "points";
export type SortDir = "asc" | "desc";
export interface SortState {
  key: SortKey;
  dir: SortDir;
}

/**
 * Match by name (substring, case-insensitive) or by phone digits. A query with
 * no digits never matches a phone, so typing "ra" can't match every number.
 */
export function filterCustomers<T extends LookupCustomer>(customers: T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return customers;
  const qDigits = q.replace(/\D/g, "");
  return customers.filter(
    (c) =>
      c.customer_name_enc.toLowerCase().includes(q) ||
      (qDigits !== "" && (c.customer_phone_enc ?? "").replace(/\D/g, "").includes(qDigits)),
  );
}

const byName = (a: LookupCustomer, b: LookupCustomer) =>
  a.customer_name_enc.localeCompare(b.customer_name_enc, undefined, { sensitivity: "base" });

function value(c: LookupCustomer, key: Exclude<SortKey, "name">): number {
  if (key === "visits") return c.total_sessions ?? 0;
  if (key === "spent") return c.total_spent ?? 0;
  return c.loyalty_points ?? 0;
}

/**
 * Sort a copy of the list. `null` keeps the incoming order. Ties always fall
 * back to name A-Z so equal rows never shuffle between renders.
 */
export function sortCustomers<T extends LookupCustomer>(
  customers: T[],
  sort: SortState | null,
): T[] {
  if (!sort) return customers;
  const sign = sort.dir === "asc" ? 1 : -1;
  return [...customers].sort((a, b) => {
    const primary = sort.key === "name" ? byName(a, b) : value(a, sort.key) - value(b, sort.key);
    return primary !== 0 ? sign * primary : byName(a, b);
  });
}

/**
 * What clicking a column header does: a new column starts in its natural
 * direction (names A-Z, numbers biggest first); clicking the active column
 * flips it.
 */
export function nextSort(current: SortState | null, key: SortKey): SortState {
  if (current?.key === key) return { key, dir: current.dir === "asc" ? "desc" : "asc" };
  return { key, dir: key === "name" ? "asc" : "desc" };
}
