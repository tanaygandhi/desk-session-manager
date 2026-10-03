import { useMemo, useState } from "react";
import { Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  applicableServices,
  servicesTotal,
  type Service,
  type ServiceCategory,
  type SessionService,
} from "./types";
import { priceText, useCurrency } from "@/lib/currency";

/** Category tabs + searchable list of active services with an Add button. */
export function ServicePicker({
  categories,
  services,
  deviceType,
  onAdd,
}: {
  categories: ServiceCategory[];
  services: Service[];
  deviceType?: string;
  onAdd: (service: Service) => void;
}) {
  const cur = useCurrency();
  const [category, setCategory] = useState<string>("all");
  const [query, setQuery] = useState("");

  const sortedCats = useMemo(
    () => [...categories].sort((a, b) => a.sortOrder - b.sortOrder),
    [categories],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return applicableServices(services, deviceType)
      .filter((s) => (category === "all" ? true : s.categoryId === category))
      .filter((s) => (q ? s.name.toLowerCase().includes(q) : true))
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }, [services, deviceType, category, query]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {[{ id: "all", name: "All" }, ...sortedCats].map((c) => {
          const active = category === c.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              className={cn(
                "min-h-8 rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
                active
                  ? "bg-foreground text-background"
                  : "bg-muted text-muted-foreground hover:text-foreground",
              )}
            >
              {c.name}
            </button>
          );
        })}
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search services…"
          className="pl-9"
        />
      </div>

      <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
        {visible.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border py-6 text-center text-sm text-muted-foreground">
            No services found
          </div>
        ) : (
          visible.map((s) => (
            <div
              key={s.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2"
            >
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">{s.name}</div>
                <div className="text-xs text-muted-foreground">
                  {cur}
                  {s.price}
                  {s.estimatedMinutes ? ` · ${s.estimatedMinutes} min` : ""}
                </div>
              </div>
              <Button type="button" size="sm" variant="outline" onClick={() => onAdd(s)}>
                <Plus className="mr-1 h-3.5 w-3.5" />
                Add
              </Button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/** Selected services with line totals, remove buttons and a running total. */
export function SelectedServices({
  items,
  onRemove,
  emptyLabel = "No services selected yet",
  showTotal = true,
}: {
  items: SessionService[];
  onRemove: (serviceId: string) => void;
  emptyLabel?: string;
  /** Off where the screen shows its own total (with tax) right below. */
  showTotal?: boolean;
}) {
  const cur = useCurrency();
  if (items.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-border py-5 text-center text-sm text-muted-foreground">
        {emptyLabel}
      </div>
    );
  }
  return (
    <div className="overflow-hidden rounded-lg border border-border">
      {items.map((l) => (
        <div
          key={l.serviceId}
          className="flex items-center justify-between gap-3 border-b border-border px-3 py-2 text-sm last:border-b-0"
        >
          <span className="min-w-0 truncate">
            {l.quantity > 1 && <span className="mr-1 font-medium">{l.quantity}x</span>}
            {l.serviceName}
            <span className="ml-1 text-xs text-muted-foreground">
              {cur}
              {priceText(l.unitPrice)} ea
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-2">
            <span className="tabular-nums">
              {cur}
              {priceText(l.lineTotal)}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground hover:text-destructive"
              aria-label={`Remove ${l.serviceName}`}
              onClick={() => onRemove(l.serviceId)}
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </span>
        </div>
      ))}
      {showTotal && (
        <div className="flex items-center justify-between bg-muted/40 px-3 py-2 text-sm font-semibold">
          <span>Total</span>
          <span className="tabular-nums">
            {cur}
            {priceText(servicesTotal(items))}
          </span>
        </div>
      )}
    </div>
  );
}
