import { useEffect, useMemo, useState } from "react";
import { Search, FileText } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { formatTime } from "@/lib/time";
import { listInvoices } from "@/features/invoices/api";
import {
  EMPTY_INVOICE,
  type InvoiceRecord,
  invoiceDayLabel,
  invoiceStatusClass,
  money,
  normalizeInvoice,
} from "@/features/invoices/model";

export function InvoicesView({ onOpen }: { onOpen: (invoice: InvoiceRecord) => void }) {
  const [invoiceList, setInvoiceList] = useState<InvoiceRecord[]>([]);
  const [query, setQuery] = useState("");

  // Tracks whether the real fetch succeeded (even with zero rows) so the
  // render can distinguish "empty tenant" from "fetch failed → mock fallback".
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let cancelled = false;
    listInvoices(100)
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
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return invoiceList;
    return invoiceList.filter(
      (inv) =>
        inv.invoice_number.toLowerCase().includes(q) || inv.customer_name.toLowerCase().includes(q),
    );
  }, [invoiceList, query]);

  const groups = useMemo(() => {
    const map = new Map<string, InvoiceRecord[]>();
    for (const inv of filtered) {
      const key = invoiceDayLabel(inv.issued_at);
      map.set(key, [...(map.get(key) ?? []), inv]);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const revenue = filtered.filter((i) => i.status !== "void").reduce((sum, i) => sum + i.total, 0);
  const avg = filtered.length > 0 ? revenue / filtered.length : 0;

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
            className="pl-9"
          />
        </div>
      </div>

      <Card className="overflow-hidden">
        <CardContent className="p-0">
          {groups.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <FileText className="h-10 w-10 text-muted-foreground/40" />
              <p className="mt-3 text-sm font-medium">
                {invoiceList.length === 0 && loaded
                  ? "No invoices yet"
                  : "No invoices match this search."}
              </p>
              {invoiceList.length === 0 && loaded && (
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
                    <span className="w-20 shrink-0 font-mono text-xs">{inv.invoice_number}</span>
                    <span className="min-w-0 flex-1 truncate">{inv.customer_name}</span>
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
            <span>{filtered.length} invoices</span>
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
