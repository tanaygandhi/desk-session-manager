import { useEffect, useMemo, useState } from "react";
import { Search, FileText } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { formatTime } from "@/lib/time";
import { listInvoices, venueHasPricingSystems } from "@/features/invoices/api";
import {
  EMPTY_INVOICE,
  type InvoiceRecord,
  invoiceDayLabel,
  invoiceStatusClass,
  money,
  normalizeInvoice,
  PRICING_SYSTEM_LABEL,
  type PricingSystem,
} from "@/features/invoices/model";

const PAGE = 100;

type SystemTab = "all" | PricingSystem;

export function InvoicesView({ onOpen }: { onOpen: (invoice: InvoiceRecord) => void }) {
  const [invoiceList, setInvoiceList] = useState<InvoiceRecord[]>([]);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<SystemTab>("all");
  const [limit, setLimit] = useState(PAGE);
  // The tabs only appear at venues that moved to the Updated Pricing System.
  const [hasSystems, setHasSystems] = useState(false);

  useEffect(() => {
    venueHasPricingSystems()
      .then(setHasSystems)
      .catch(() => setHasSystems(false));
  }, []);

  // Searched on the server, so old invoices beyond the latest page are found too.
  useEffect(() => {
    const t = setTimeout(() => setSearch(query.trim()), 250);
    return () => clearTimeout(t);
  }, [query]);
  useEffect(() => setLimit(PAGE), [tab, search]);

  // Tracks whether the real fetch succeeded (even with zero rows) so the
  // render can distinguish "empty tenant" from "fetch failed → mock fallback".
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let cancelled = false;
    listInvoices({ limit, system: tab === "all" ? undefined : tab, query: search })
      .then((rows) => {
        if (cancelled) return;
        setLoaded(true);
        const mapped = (Array.isArray(rows) ? rows : []).map((r, i) =>
          normalizeInvoice(r, { ...EMPTY_INVOICE, id: `remote-${i}` }),
        );
        setInvoiceList(mapped);
      })
      .catch((err) => {
        console.warn("[Supabase] Invoice fetch failed:", err?.message);
      });
    return () => {
      cancelled = true;
    };
  }, [limit, tab, search]);

  const groups = useMemo(() => {
    const map = new Map<string, InvoiceRecord[]>();
    for (const inv of invoiceList) {
      const key = invoiceDayLabel(inv.issued_at);
      map.set(key, [...(map.get(key) ?? []), inv]);
    }
    return Array.from(map.entries());
  }, [invoiceList]);

  const revenue = invoiceList
    .filter((i) => i.status !== "void")
    .reduce((sum, i) => sum + i.total, 0);
  const avg = invoiceList.length > 0 ? revenue / invoiceList.length : 0;
  const tabs: { id: SystemTab; label: string }[] = [
    { id: "all", label: "All" },
    { id: "updated", label: PRICING_SYSTEM_LABEL.updated },
    { id: "legacy", label: PRICING_SYSTEM_LABEL.legacy },
  ];

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Invoices</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Billing history and receipts from completed sessions
          </p>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search invoice or customer"
            aria-label="Search invoices by number or customer"
            className="pl-9"
          />
        </div>
      </div>

      {hasSystems && (
        <div role="tablist" aria-label="Pricing system" className="mb-3 flex flex-wrap gap-1.5">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                "h-9 rounded-full px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                tab === t.id
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      <Card className="overflow-hidden">
        <CardContent className="p-0">
          {groups.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <FileText className="h-10 w-10 text-muted-foreground/40" />
              <p className="mt-3 text-sm font-medium">
                {loaded && !search && tab === "updated"
                  ? "No invoices on the updated pricing yet"
                  : loaded && !search && tab === "all"
                    ? "No invoices yet"
                    : "No invoices match this search."}
              </p>
              {loaded && !search && tab === "all" && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Invoices will show up here once you bill your first session.
                </p>
              )}
            </div>
          ) : (
            groups.map(([label, rows]) => (
              <div key={label}>
                <div className="border-b border-border/60 bg-muted/40 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {label}
                </div>
                {rows.map((inv) => (
                  <button
                    key={inv.id}
                    type="button"
                    onClick={() => onOpen(inv)}
                    className="flex w-full items-center gap-3 border-b border-border/40 px-4 py-3 text-left text-sm transition-colors hover:bg-accent/40"
                  >
                    <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="w-24 shrink-0 font-mono text-xs">{inv.invoice_number}</span>
                    <span className="min-w-0 flex-1 truncate">
                      {inv.customer_name}
                      {hasSystems && inv.pricing_system === "legacy" && (
                        <span className="ml-2 rounded-md bg-muted px-1.5 py-0.5 align-middle text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                          Legacy
                        </span>
                      )}
                    </span>
                    <span className="hidden w-16 shrink-0 text-xs text-muted-foreground sm:block">
                      {inv.payment_method}
                    </span>
                    <span
                      className={cn(
                        "hidden shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium capitalize sm:block",
                        invoiceStatusClass(inv.status),
                      )}
                    >
                      {inv.status}
                    </span>
                    <span className="w-20 shrink-0 text-right font-mono tabular-nums">
                      {money(inv.total)}
                    </span>
                    <span className="hidden w-16 shrink-0 text-right text-xs text-muted-foreground sm:block">
                      {formatTime(inv.issued_at)}
                    </span>
                  </button>
                ))}
              </div>
            ))
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs text-muted-foreground">
            <span>
              {invoiceList.length} invoices
              {invoiceList.length >= limit && (
                <button
                  type="button"
                  onClick={() => setLimit((l) => l + PAGE)}
                  className="ml-2 inline-flex h-9 items-center rounded-full px-3 font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Show older
                </button>
              )}
            </span>
            <span>
              {money(revenue)} total · {money(avg)} avg
            </span>
          </div>
        </CardContent>
      </Card>
    </>
  );
}

/* ── Session history view ─────────────────────────────────────────────── */
