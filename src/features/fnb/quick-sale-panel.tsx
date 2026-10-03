import { useState, type ComponentType } from "react";
import {
  LayoutGrid,
  Coffee,
  Menu,
  Check,
  Plus,
  Banknote,
  Smartphone,
  Gift,
  ArrowLeft,
  Minus,
  Search,
  Sandwich,
  Package,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { motion } from "framer-motion";
import { useFnbMenu, type MenuCategory, soldOutLast } from "@/features/fnb/menu-store";
import { addSessionOrder, recordStandaloneSale } from "@/features/fnb/api";
import { sessionIdFor } from "@/features/sessions/session-flow";
import { track } from "@/lib/posthog";
import { type FnbItem, type Station, menuStock } from "@/features/stations/model";
import { priceText, useCurrency } from "@/lib/currency";

const CATEGORY_ICONS: Record<string, ComponentType<{ className?: string }>> = {
  All: LayoutGrid,
  Beverages: Coffee,
  Snacks: Sandwich,
  Combos: Package,
};

function categoryIcon(key: string): ComponentType<{ className?: string }> {
  return CATEGORY_ICONS[key] ?? Package;
}

type QuickSaleMethod = "Cash" | "UPI" | "Free";

export function FnbQuickSalePanel({
  stations,
  onUpdateFnb,
  sessionIdFor,
}: {
  stations: Station[];
  onUpdateFnb: (stationId: string, items: FnbItem[]) => void;
  sessionIdFor?: (stationId: string) => string;
}) {
  const cur = useCurrency();
  const { menu, loading: menuLoading, error: menuError, reload } = useFnbMenu();
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<"menu" | "checkout" | "done">("menu");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<"All" | MenuCategory>("All");
  const [attachTo, setAttachTo] = useState<string>("standalone");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [method, setMethod] = useState<QuickSaleMethod>("Cash");
  const [receipt, setReceipt] = useState<{
    total: number;
    method: QuickSaleMethod | null;
    station?: string;
  } | null>(null);

  const occupied = stations.filter((s) => s.status === "Occupied");
  const attachedStation = occupied.find((s) => s.id === attachTo);

  const categories: ("All" | MenuCategory)[] = [
    "All",
    ...Array.from(new Set(menu.map((m) => m.category))),
  ];

  // menuStock is the database's remaining stock, already net of every open tab;
  // only this cart is still unsaved (audit M9: open tabs used to be subtracted twice).
  const availableFor = (name: string) => Math.max(0, menuStock(name) - (cart[name] ?? 0));

  const visible = soldOutLast(
    menu.filter(
      (m) =>
        (category === "All" || m.category === category) &&
        m.name.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  );

  const cartLines = Object.entries(cart)
    .filter(([, q]) => q > 0)
    .map(([name, qty]) => {
      const entry = menu.find((m) => m.name === name);
      const unit = entry?.unit ?? 0;
      return {
        name,
        qty,
        unit,
        total: unit * qty,
        id: entry?.id ?? "",
        stock: entry?.stock ?? 0,
        category: entry?.category ?? "Other",
      };
    });
  const cartCount = cartLines.reduce((a, l) => a + l.qty, 0);
  const cartTotal = cartLines.reduce((a, l) => a + l.total, 0);

  const add = (name: string) => {
    if (availableFor(name) <= 0) {
      toast.error(`${name} is out of stock`);
      return;
    }
    setCart((c) => ({ ...c, [name]: (c[name] ?? 0) + 1 }));
  };

  const dec = (name: string) =>
    setCart((c) => {
      const next = { ...c, [name]: (c[name] ?? 0) - 1 };
      if (next[name] <= 0) delete next[name];
      return next;
    });

  const resetOrder = () => {
    setCart({});
    setMethod("Cash");
    setView("menu");
  };

  const confirm = async () => {
    if (cartLines.length === 0 || busy) return;
    setBusy(true);
    try {
      if (attachedStation) {
        const sessionId = sessionIdFor?.(attachedStation.id) ?? attachedStation.id;
        for (const line of cartLines) {
          if (!line.id) throw new Error(`${line.name} is missing from the menu`);
          await addSessionOrder(sessionId, line.id, line.qty);
        }
        const existing = attachedStation.fnb ?? [];
        const merged: FnbItem[] = [...existing.map((i) => ({ ...i }))];
        for (const line of cartLines) {
          const hit = merged.find((i) => i.name === line.name);
          if (hit) {
            hit.qty += line.qty;
            hit.price = hit.qty * line.unit;
          } else {
            merged.push({ name: line.name, qty: line.qty, price: line.total });
          }
        }
        onUpdateFnb(attachedStation.id, merged);
        setReceipt({ total: cartTotal, method: null, station: attachedStation.name });
        toast.success(`${cur}${priceText(cartTotal)} added to ${attachedStation.name}`);
      } else {
        await recordStandaloneSale(
          cartLines.map((l) => ({
            id: l.id,
            name: l.name,
            category: l.category,
            quantity: l.qty,
            price: l.unit,
            currentStock: l.stock,
          })),
          method.toLowerCase() as "cash" | "upi" | "card",
        );
        setReceipt({ total: cartTotal, method });
        toast.success("Order complete!", {
          description: `${cur}${priceText(cartTotal)} (${method})`,
        });
      }
      track("fnb_checkout", {
        item_count: cartLines.length,
        total: cartTotal,
        payment_method: attachedStation ? null : method,
        attached_to_session: !!attachedStation,
        items: cartLines.map((l) => ({ name: l.name, qty: l.qty, price: l.total })),
      });
      setCart({});
      setView("done");
      await reload();
    } catch (err) {
      console.error("[Supabase] F&B checkout failed:", err);
      toast.error((err as Error)?.message || "Could not complete the order");
    } finally {
      setBusy(false);
    }
  };

  if (view === "done" && receipt) {
    return (
      <div className="mx-auto max-w-md py-10 text-center animate-fade-in">
        <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-500/15 text-emerald-500 animate-scale-in">
          <Check className="h-8 w-8" />
        </div>
        <h2 className="mt-4 text-xl font-semibold tracking-tight">
          {receipt.station ? "Added to session!" : "Sale complete!"}
        </h2>
        <p className="mt-2 text-3xl font-bold tabular-nums">
          {cur}
          {priceText(receipt.total)}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          {receipt.station ? `Charged to ${receipt.station}` : `Paid by ${receipt.method}`}
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <Button onClick={resetOrder}>New Order</Button>
          <Button variant="outline" onClick={resetOrder}>
            Back to Menu
          </Button>
        </div>
      </div>
    );
  }

  if (view === "checkout") {
    return (
      <div className="mx-auto max-w-2xl animate-fade-in">
        <button
          type="button"
          onClick={() => setView("menu")}
          className="flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> Back to menu
        </button>

        <h1 className="mt-4 text-2xl font-semibold tracking-tight">Checkout</h1>
        {attachedStation && (
          <p className="mt-1 text-sm text-muted-foreground">
            Adding to {attachedStation.name} — {attachedStation.customer}
          </p>
        )}

        <Card className="mt-5">
          <CardContent className="p-0">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-2.5 font-medium">Item</th>
                  <th className="px-4 py-2.5 text-center font-medium">Qty</th>
                  <th className="px-4 py-2.5 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody>
                {cartLines.map((l) => (
                  <tr key={l.name} className="border-t border-border">
                    <td className="px-4 py-2.5">{l.name}</td>
                    <td className="px-4 py-2.5 text-center tabular-nums">{l.qty}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {cur}
                      {priceText(l.total)}
                    </td>
                  </tr>
                ))}
                <tr className="border-t border-border bg-muted/30">
                  <td className="px-4 py-3 font-medium" colSpan={2}>
                    Total
                  </td>
                  <td className="px-4 py-3 text-right text-lg font-bold tabular-nums">
                    {cur}
                    {priceText(cartTotal)}
                  </td>
                </tr>
              </tbody>
            </table>
          </CardContent>
        </Card>

        {!attachedStation && (
          <div className="mt-5 space-y-2">
            <Label>Payment method</Label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { key: "Cash", icon: Banknote },
                  { key: "UPI", icon: Smartphone },
                  { key: "Free", icon: Gift },
                ] as const
              ).map(({ key, icon: Icon }) => {
                const active = method === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setMethod(key)}
                    className={cn(
                      "flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-xl border text-sm font-medium transition-all",
                      active
                        ? "border-foreground bg-foreground/5 text-foreground ring-2 ring-foreground/70"
                        : "border-border bg-background text-muted-foreground hover:border-foreground/40 hover:text-foreground",
                    )}
                  >
                    <Icon className="h-5 w-5" />
                    {key}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <Button
          className="mt-6 w-full"
          size="lg"
          onClick={() => void confirm()}
          disabled={cartLines.length === 0 || busy}
        >
          {attachedStation ? "Add to session" : `Confirm — ${cur}${priceText(cartTotal)}`}
        </Button>
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">F&amp;B Quick Sale</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Sell snacks and drinks, standalone or add to an active session
        </p>
      </div>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search items…"
            className="pl-9"
            aria-label="Search menu items"
          />
        </div>
        <Select value={attachTo} onValueChange={setAttachTo}>
          <SelectTrigger className="sm:w-[260px]" aria-label="Attach to">
            <SelectValue placeholder="Attach to" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="standalone">Standalone sale</SelectItem>
            {occupied.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                Add to {s.name} ({s.customer})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="mb-5 flex flex-wrap gap-2">
        {categories.map((key) => {
          const Icon = categoryIcon(key);
          const active = category === key;
          const count = key === "All" ? menu.length : menu.filter((m) => m.category === key).length;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setCategory(key)}
              className={cn(
                "relative z-10 flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-medium transition-colors",
                active
                  ? "border-primary"
                  : "border-border bg-background hover:border-foreground/40",
              )}
            >
              {active && (
                <motion.div
                  layoutId="fnb-category"
                  className="absolute inset-0 rounded-full bg-primary"
                  transition={{ type: "spring", stiffness: 400, damping: 30 }}
                />
              )}
              <Icon
                className={cn(
                  "relative h-4 w-4",
                  active ? "text-primary-foreground" : "text-muted-foreground",
                )}
              />
              <span
                className={cn(
                  "relative",
                  active ? "text-primary-foreground" : "text-muted-foreground",
                )}
              >
                {key}
              </span>
              <span
                className={cn(
                  "relative rounded-full px-1.5 text-[10px] tabular-nums",
                  active
                    ? "bg-primary-foreground/20 text-primary-foreground"
                    : "bg-muted text-muted-foreground",
                )}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex gap-6">
        <div className="min-w-0 flex-1">
          {menuError && (
            <div className="mb-4 flex items-center justify-between rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm">
              <span className="text-destructive">{menuError}</span>
              <Button size="sm" variant="outline" onClick={() => void reload()}>
                Retry
              </Button>
            </div>
          )}
          {menuLoading && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="h-24 animate-pulse rounded-xl bg-muted" />
              ))}
            </div>
          )}
          {!menuLoading && !menuError && menu.length === 0 && (
            <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
              No menu items yet. Add items to your F&amp;B menu to start selling.
            </div>
          )}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {visible.map((m, index) => {
              const inCart = cart[m.name] ?? 0;
              const left = availableFor(m.name);
              const soldOut = menuStock(m.name) <= 0;
              const maxedInCart = !soldOut && left <= 0;
              const disabled = soldOut || maxedInCart;
              const lowStock = !disabled && left <= 3;
              return (
                <motion.div
                  key={m.name}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.03 }}
                  whileHover={disabled ? undefined : { scale: 1.02 }}
                  whileTap={disabled ? undefined : { scale: 0.98 }}
                >
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => add(m.name)}
                    title={
                      soldOut
                        ? `${m.name} is out of stock`
                        : maxedInCart
                          ? `All remaining ${m.name} is already in the cart`
                          : undefined
                    }
                    className={cn(
                      "relative h-full w-full rounded-xl border border-border bg-card p-4 text-left transition-all",
                      disabled
                        ? "cursor-not-allowed opacity-50"
                        : "hover:border-foreground/30 hover:shadow-md",
                      lowStock && "border-amber-500/50",
                    )}
                  >
                    {(soldOut || maxedInCart) && (
                      <span
                        className={cn(
                          "absolute right-2 top-2 rotate-6 rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
                          soldOut
                            ? "bg-destructive/15 text-destructive"
                            : "bg-amber-500/15 text-amber-600 dark:text-amber-400",
                        )}
                      >
                        {soldOut ? "Out of stock" : "Max in cart"}
                      </span>
                    )}
                    {inCart > 0 && (
                      <span className="absolute -right-2 -top-2 grid h-6 w-6 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                        {inCart}
                      </span>
                    )}
                    <div className="text-sm font-medium">{m.name}</div>
                    <div className="mt-1 text-base font-semibold tabular-nums text-primary">
                      {cur}
                      {priceText(m.unit)}
                    </div>
                    {/* Untracked stock has no count to show. */}
                    {Number.isFinite(left) && (
                      <div
                        className={cn(
                          "mt-1 text-xs tabular-nums",
                          soldOut
                            ? "text-destructive"
                            : lowStock || maxedInCart
                              ? "text-amber-600 dark:text-amber-400"
                              : "text-muted-foreground",
                        )}
                      >
                        {soldOut
                          ? "Out of stock"
                          : maxedInCart
                            ? "All stock in cart"
                            : lowStock
                              ? `Only ${left} left`
                              : `${left} left`}
                      </div>
                    )}
                  </button>
                </motion.div>
              );
            })}
          </div>

          {/* An empty menu has its own message above (QA M14). */}
          {visible.length === 0 && menu.length > 0 && (
            <p className="mt-12 text-center text-sm text-muted-foreground">No items match.</p>
          )}
        </div>

        <div className="hidden w-[280px] shrink-0 lg:block">
          <Card className="sticky top-20">
            <CardContent className="p-4">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold">Cart</h2>
                <motion.span
                  key={cartCount}
                  initial={{ scale: 1.5 }}
                  animate={{ scale: 1 }}
                  className="rounded-full bg-primary px-2 py-0.5 text-xs tabular-nums text-primary-foreground"
                >
                  {cartCount}
                </motion.span>
                {cartLines.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCart({})}
                    className="ml-auto text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                  >
                    Clear
                  </button>
                )}
              </div>

              {attachedStation && (
                <p className="mt-2 rounded-md bg-muted/50 px-2 py-1.5 text-xs text-muted-foreground">
                  Adding to {attachedStation.name}
                </p>
              )}

              <div className="mt-3 space-y-3">
                {cartLines.length === 0 && (
                  <p className="py-6 text-center text-sm text-muted-foreground">Cart is empty</p>
                )}
                {cartLines.map((l) => (
                  <div key={l.name} className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{l.name}</div>
                      <div className="text-xs text-muted-foreground tabular-nums">
                        {cur}
                        {priceText(l.unit)} × {l.qty}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-6 w-6"
                        onClick={() => dec(l.name)}
                        aria-label={`Remove one ${l.name}`}
                      >
                        <Minus className="h-3 w-3" />
                      </Button>
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-6 w-6"
                        onClick={() => add(l.name)}
                        disabled={availableFor(l.name) <= 0}
                        aria-label={`Add one ${l.name}`}
                      >
                        <Plus className="h-3 w-3" />
                      </Button>
                    </div>
                    <div className="w-12 text-right text-sm tabular-nums">
                      {cur}
                      {priceText(l.total)}
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-4 border-t border-border pt-3">
                <div className="flex items-baseline justify-between">
                  <span className="text-sm text-muted-foreground">Total</span>
                  <span className="text-xl font-bold tabular-nums">
                    {cur}
                    {priceText(cartTotal)}
                  </span>
                </div>
                <Button
                  className="mt-3 w-full"
                  disabled={cartLines.length === 0}
                  onClick={() => setView("checkout")}
                >
                  Checkout
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {cartLines.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 border-t border-border bg-background/95 px-4 py-3 backdrop-blur lg:hidden">
          <div className="min-w-0 flex-1 text-sm">
            <div className="font-medium">{cartCount} items</div>
            <div className="text-muted-foreground tabular-nums">
              {cur}
              {priceText(cartTotal)}
            </div>
          </div>
          <Button onClick={() => setView("checkout")}>Checkout</Button>
        </div>
      )}
    </div>
  );
}
