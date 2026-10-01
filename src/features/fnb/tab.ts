/**
 * A session's F&B tab as the screen holds it: one line per item, with the
 * line's total price. Pure helpers so the tab only changes the way the server
 * just did (remove_session_order / add_session_order), tested without React.
 */
export interface TabLine {
  name: string;
  qty: number;
  /** Total price for the line. */
  price: number;
  /** fnb_items.id, so removal works even for an item since hidden from the menu. */
  itemId?: string;
}

const unitOf = (l: TabLine) => (l.qty > 0 ? l.price / l.qty : 0);

/** The tab after `quantity` units of `name` came off (null = all of it). */
export function takeOffTab(lines: TabLine[], name: string, quantity: number | null): TabLine[] {
  return lines.flatMap((l) => {
    if (l.name !== name) return [l];
    const left = quantity == null ? 0 : Math.max(0, l.qty - quantity);
    if (left === 0) return [];
    return [{ ...l, qty: left, price: Math.round(unitOf(l) * left * 100) / 100 }];
  });
}

/** The tab after one more unit of `name` was ordered at `unit` each. */
export function addToTab(lines: TabLine[], name: string, unit: number, itemId?: string): TabLine[] {
  const hit = lines.find((l) => l.name === name);
  if (!hit) return [...lines, { name, qty: 1, price: unit, itemId }];
  return lines.map((l) =>
    l.name === name
      ? {
          ...l,
          qty: l.qty + 1,
          price: Math.round((l.price + unit) * 100) / 100,
          itemId: l.itemId ?? itemId,
        }
      : l,
  );
}

/** A tab rebuilt from the stored session_orders rows (several rows per item merge). */
export function tabFromOrders(
  rows: {
    item_id?: string | null;
    item_name: string;
    quantity?: number | null;
    line_total?: number | null;
  }[],
): TabLine[] {
  const out: TabLine[] = [];
  for (const r of rows) {
    const qty = Number(r.quantity ?? 0);
    const price = Number(r.line_total ?? 0);
    const hit = out.find((l) => l.name === r.item_name);
    if (hit) {
      hit.qty += qty;
      hit.price = Math.round((hit.price + price) * 100) / 100;
      hit.itemId = hit.itemId ?? r.item_id ?? undefined;
    } else out.push({ name: r.item_name, qty, price, itemId: r.item_id ?? undefined });
  }
  return out;
}
