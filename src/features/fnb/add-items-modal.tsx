import { useState } from "react";
import { Plus, Minus, Trash2, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { menuItemId, useFnbMenu, type MenuCategory, soldOutLast } from "@/features/fnb/menu-store";
import { addSessionOrder } from "@/features/fnb/api";
import { addToTab } from "@/features/fnb/tab";
import { removeFromSessionTab } from "@/features/fnb/tab-actions";
import { type FnbItem, type Station, menuStock, sessionFnbTotal } from "@/features/stations/model";
import { priceText, useCurrency } from "@/lib/currency";

export function AddItemsModal({
  station,
  fnbUsed,
  onUpdateFnb,
  onDone,
  sessionId,
}: {
  station: Station;
  fnbUsed: Record<string, number>;
  onUpdateFnb: (items: FnbItem[]) => void;
  onDone: () => void;
  sessionId: string;
}) {
  const cur = useCurrency();
  const { menu, loading: menuLoading, error: menuError, reload } = useFnbMenu();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<"All" | MenuCategory>("All");
  const items = station.fnb ?? [];

  const availableFor = (name: string) => {
    const mine = items.find((i) => i.name === name)?.qty ?? 0;
    return mine + Math.max(0, menuStock(name));
  };

  // Server first: the tab only grows once the order is saved (it used to show
  // the item immediately and keep it on screen, unbilled, if the save failed).
  const [adding, setAdding] = useState<string | null>(null);
  const addOne = async (name: string) => {
    const itemId = menuItemId(name);
    if (!itemId) {
      toast.error(`${name} is missing from the menu`);
      return;
    }
    if (adding) return;
    setAdding(name);
    try {
      await addSessionOrder(sessionId, itemId, 1);
      const unit = menu.find((m) => m.name === name)?.unit ?? 0;
      onUpdateFnb(addToTab(items, name, unit, itemId));
      void reload();
    } catch (err) {
      console.error("[Supabase] add_session_order failed:", err);
      toast.error((err as Error)?.message || `Could not add ${name}`);
    } finally {
      setAdding(null);
    }
  };

  const removeOne = async (name: string, quantity: number | null) => {
    if (adding) return;
    setAdding(name);
    try {
      onUpdateFnb(await removeFromSessionTab(sessionId, items, name, quantity));
      void reload();
    } finally {
      setAdding(null);
    }
  };

  const visible = soldOutLast(
    menu.filter(
      (m) =>
        (category === "All" || m.category === category) &&
        m.name.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  );
  const modalCategories: ("All" | MenuCategory)[] = [
    "All",
    ...Array.from(new Set(menu.map((m) => m.category))),
  ];
  const tabTotal = sessionFnbTotal(station);

  return (
    <div>
      <DialogHeader>
        <DialogTitle>Add Items — {station.name}</DialogTitle>
      </DialogHeader>

      <div className="mt-4 space-y-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search items…"
            className="pl-9"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {modalCategories.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              className={cn(
                "min-h-8 rounded-full px-3 py-1 text-xs font-medium transition-colors",
                category === c
                  ? "bg-foreground text-background"
                  : "bg-muted text-muted-foreground hover:text-foreground",
              )}
            >
              {c}
            </button>
          ))}
        </div>

        {menuError && (
          <div className="flex items-center justify-between rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs">
            <span className="text-destructive">{menuError}</span>
            <Button size="sm" variant="outline" onClick={() => void reload()}>
              Retry
            </Button>
          </div>
        )}
        {menuLoading && <div className="h-24 animate-pulse rounded-lg bg-muted" />}

        <div className="max-h-56 space-y-1 overflow-y-auto pr-1">
          {visible.map((m) => {
            const inTab = items.find((i) => i.name === m.name)?.qty ?? 0;
            const left = availableFor(m.name) - inTab;
            return (
              <div
                key={m.name}
                className={cn(
                  "flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm",
                  left <= 0
                    ? "border-destructive/40 bg-destructive/5 opacity-70"
                    : left <= 3
                      ? "border-amber-500/50"
                      : "border-border",
                )}
              >
                <div className="min-w-0">
                  <div className="truncate font-medium">{m.name}</div>
                  <div
                    className={cn(
                      "text-xs",
                      left <= 0
                        ? "text-destructive"
                        : left <= 3
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-muted-foreground",
                    )}
                  >
                    {cur}
                    {priceText(m.unit)}
                    {Number.isFinite(left) &&
                      ` · ${left <= 0 ? "Out of stock" : left <= 3 ? `Only ${left} left` : `${left} left`}`}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {inTab > 0 && (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-7 w-7"
                        aria-label={`Decrease ${m.name}`}
                        disabled={adding !== null}
                        onClick={() => void removeOne(m.name, 1)}
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </Button>
                      <span className="w-5 text-center tabular-nums">{inTab}</span>
                    </>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-7 w-7"
                    disabled={left <= 0 || adding !== null}
                    aria-label={`Add ${m.name}`}
                    onClick={() => void addOne(m.name)}
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            );
          })}
          {visible.length === 0 && (
            <div className="rounded-lg border border-dashed border-border py-6 text-center text-sm text-muted-foreground">
              {menu.length === 0
                ? "No food & drink items yet. Add them in Settings → Menu Items."
                : "No items match your search."}
            </div>
          )}
        </div>

        <div className="border-t border-border pt-3">
          <div className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Session tab
          </div>
          {items.length > 0 ? (
            <div className="space-y-1 text-sm">
              {items.map((i) => (
                <div key={i.name} className="flex items-center justify-between gap-3">
                  <span className="truncate">
                    {i.name} <span className="text-muted-foreground">x{i.qty}</span>
                  </span>
                  <span className="flex items-center gap-2 tabular-nums">
                    {cur}
                    {priceText(i.price)}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 text-muted-foreground hover:text-destructive"
                      aria-label={`Remove ${i.name}`}
                      disabled={adding !== null}
                      onClick={() => void removeOne(i.name, null)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </span>
                </div>
              ))}
              <div className="flex items-center justify-between border-t border-border pt-2 font-medium">
                <span>Tab total</span>
                <span className="tabular-nums">
                  {cur}
                  {priceText(tabTotal)}
                </span>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-border py-4 text-center text-sm text-muted-foreground">
              Nothing on this tab yet.
            </div>
          )}
        </div>

        <Button type="button" className="w-full" onClick={onDone}>
          Done
        </Button>
      </div>
    </div>
  );
}
