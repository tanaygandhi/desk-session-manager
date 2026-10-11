/**
 * Live F&B menu store. `FNB_MENU` stays a module-level array (so existing
 * helpers keep working) but its contents come from Supabase `fnb_items`.
 */
import { useEffect, useState } from "react";

import { fetchFnbItems } from "./api";

export type MenuCategory = string;

export interface FnbMenuEntry {
  id: string;
  name: string;
  unit: number;
  /** Units left; Infinity when the item's stock isn't counted (null in the database). */
  stock: number;
  category: MenuCategory;
}

export const FNB_MENU: FnbMenuEntry[] = [];

let loading = false;
let loaded = false;
let error: string | null = null;
let version = 0;
const listeners = new Set<() => void>();

function emit() {
  version += 1;
  for (const l of listeners) l();
}

/**
 * Stable ordering for every F&B list: items that can still be sold first,
 * sold-out ones (stock minus units already committed <= 0) at the end. The
 * menu's own order is untouched within each group. Unknown names count as
 * unlimited.
 */
export function soldOutLast<T extends { name: string }>(
  items: T[],
  used: Record<string, number> = {},
): T[] {
  const soldOut = (m: T) =>
    (FNB_MENU.find((x) => x.name === m.name)?.stock ?? Number.POSITIVE_INFINITY) -
      (used[m.name] ?? 0) <=
    0;
  return [...items.filter((m) => !soldOut(m)), ...items.filter(soldOut)];
}

export function menuItemId(name: string): string | null {
  return FNB_MENU.find((m) => m.name === name)?.id ?? null;
}

export async function loadFnbMenu(): Promise<void> {
  loading = true;
  error = null;
  emit();
  try {
    const rows = await fetchFnbItems();
    FNB_MENU.length = 0;
    for (const r of rows) {
      FNB_MENU.push({
        id: String(r.id),
        name: r.name,
        unit: Number(r.price ?? 0),
        stock: r.stock == null ? Number.POSITIVE_INFINITY : Number(r.stock),
        category: r.category || "Other",
      });
    }
    loaded = true;
  } catch (err) {
    error = (err as Error)?.message || "Could not load menu items";
    console.error("[Supabase] fnb_items fetch failed:", err);
  } finally {
    loading = false;
    emit();
  }
}

export function useFnbMenu() {
  const [, setTick] = useState(version);

  useEffect(() => {
    const listener = () => setTick(version);
    listeners.add(listener);
    if (!loaded && !loading) void loadFnbMenu();
    return () => {
      listeners.delete(listener);
    };
  }, []);

  return {
    menu: FNB_MENU,
    loading: loading && !loaded,
    error,
    reload: loadFnbMenu,
    categories: Array.from(new Set(FNB_MENU.map((m) => m.category))),
  };
}
