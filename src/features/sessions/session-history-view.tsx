import { useMemo, useState } from "react";
import { History, Receipt, Search, Play } from "lucide-react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatClockTime } from "@/lib/utils";
import { fetchInvoiceDetail, fetchInvoiceForSession } from "@/features/invoices/api";
import { InvoicesView } from "@/features/invoices/invoices-view";
import {
  type InvoiceRecord,
  type InvoiceStatus,
  invoiceDayLabel,
  money,
  normalizeInvoice,
} from "@/features/invoices/model";
import { type SessionLogEntry, type Station, formatDurationMins } from "@/features/stations/model";

export function SessionHistoryView({
  log,
  onOpenInvoice,
  onOpenInvoiceAsync,
}: {
  log: SessionLogEntry[];
  onOpenInvoice: (invoice: InvoiceRecord) => void;
  onOpenInvoiceAsync: (loader: () => Promise<InvoiceRecord | null>) => void;
}) {
  const [query, setQuery] = useState("");
  const [stationFilter, setStationFilter] = useState("all");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [receiptFilter, setReceiptFilter] = useState("all");

  const openReceiptFor = (entry: SessionLogEntry) => {
    if (!entry.sessionId) return;
    onOpenInvoiceAsync(async () => {
      const summary = await fetchInvoiceForSession(entry.sessionId!);
      if (!summary) return null;
      const detail = await fetchInvoiceDetail(summary.id);
      const fallback: InvoiceRecord = {
        id: summary.id,
        invoice_number: summary.invoice_number,
        business_name: "",
        customer_name: entry.customer,
        issued_at: new Date(entry.endedAt).toISOString(),
        station_label: entry.stationName,
        lines: [],
        subtotal: entry.total,
        discount: 0,
        tax: 0,
        tax_label: "Tax",
        total: Number(summary.total ?? entry.total),
        payment_method: entry.paymentMethod,
        status: (summary.status as InvoiceStatus) ?? "issued",
      };
      return normalizeInvoice(detail, fallback);
    });
  };

  const stationOptions = useMemo(
    () => Array.from(new Set(log.map((e) => e.stationName))).sort(),
    [log],
  );
  const paymentOptions = useMemo(
    () => Array.from(new Set(log.map((e) => e.paymentMethod))).sort(),
    [log],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return log.filter((e) => {
      if (stationFilter !== "all" && e.stationName !== stationFilter) return false;
      if (paymentFilter !== "all" && e.paymentMethod !== paymentFilter) return false;
      if (receiptFilter === "with" && !e.sessionId) return false;
      if (receiptFilter === "without" && e.sessionId) return false;
      if (!q) return true;
      return (
        e.customer.toLowerCase().includes(q) ||
        e.stationName.toLowerCase().includes(q) ||
        e.paymentMethod.toLowerCase().includes(q) ||
        (e.phone ?? "").toLowerCase().includes(q)
      );
    });
  }, [log, query, stationFilter, paymentFilter, receiptFilter]);

  const groups = useMemo(() => {
    const map = new Map<string, SessionLogEntry[]>();
    for (const e of filtered) {
      const key = invoiceDayLabel(new Date(e.endedAt).toISOString());
      map.set(key, [...(map.get(key) ?? []), e]);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const revenue = filtered.reduce((s, e) => s + e.total, 0);
  const minutes = filtered.reduce((s, e) => s + e.durationMinutes, 0);

  return (
    <>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Session History</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Every ended session with customer, station, duration, charges, and payment
        </p>
      </div>

      <Tabs defaultValue="history">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="history">Sessions</TabsTrigger>
            <TabsTrigger value="invoices">Invoices</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="history" className="mt-0">
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <Card>
              <CardContent className="p-4">
                <div className="text-xs uppercase tracking-wider text-muted-foreground">
                  Sessions
                </div>
                <div className="mt-1 text-2xl font-semibold tabular-nums">{filtered.length}</div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-xs uppercase tracking-wider text-muted-foreground">
                  Collected
                </div>
                <div className="mt-1 text-2xl font-semibold tabular-nums">{money(revenue)}</div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-xs uppercase tracking-wider text-muted-foreground">
                  Play time
                </div>
                <div className="mt-1 text-2xl font-semibold tabular-nums">
                  {formatDurationMins(minutes)}
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="mb-4 flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search customer, station, payment"
                className="pl-9"
              />
            </div>

            <Select value={stationFilter} onValueChange={setStationFilter}>
              <SelectTrigger className="w-[150px]" aria-label="Filter by station">
                <SelectValue placeholder="Station" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All stations</SelectItem>
                {stationOptions.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={paymentFilter} onValueChange={setPaymentFilter}>
              <SelectTrigger className="w-[150px]" aria-label="Filter by payment method">
                <SelectValue placeholder="Payment" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All payments</SelectItem>
                {paymentOptions.map((p) => (
                  <SelectItem key={p} value={p}>
                    {p}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={receiptFilter} onValueChange={setReceiptFilter}>
              <SelectTrigger className="w-[150px]" aria-label="Filter by receipt status">
                <SelectValue placeholder="Receipt" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Any receipt</SelectItem>
                <SelectItem value="with">Has receipt</SelectItem>
                <SelectItem value="without">No receipt</SelectItem>
              </SelectContent>
            </Select>

            {(query ||
              stationFilter !== "all" ||
              paymentFilter !== "all" ||
              receiptFilter !== "all") && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setQuery("");
                  setStationFilter("all");
                  setPaymentFilter("all");
                  setReceiptFilter("all");
                }}
              >
                Clear
              </Button>
            )}
          </div>

          <Card className="overflow-hidden">
            <CardContent className="p-0">
              {groups.length === 0 ? (
                <div className="py-12 text-center text-sm text-muted-foreground">
                  No sessions logged yet.
                </div>
              ) : (
                groups.map(([label, rows]) => (
                  <div key={label}>
                    <div className="border-b border-border/60 bg-muted/40 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      {label}
                    </div>
                    {rows.map((e) => (
                      <div
                        key={e.id}
                        className="border-b border-border/40 px-4 py-3 text-sm transition-colors hover:bg-accent/30"
                      >
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span className="w-20 shrink-0 font-medium">{e.stationName}</span>
                          <span className="min-w-0 flex-1 truncate">{e.customer}</span>
                          <span className="shrink-0 text-xs text-muted-foreground">
                            {formatDurationMins(e.durationMinutes)}
                          </span>
                          <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                            {e.paymentMethod}
                          </span>
                          <span className="w-20 shrink-0 text-right font-mono tabular-nums">
                            {money(e.total)}
                          </span>
                          {e.sessionId && (
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7 shrink-0"
                              aria-label={`View receipt for ${e.stationName}`}
                              onClick={() => openReceiptFor(e)}
                            >
                              <Receipt className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                          <span>{e.deviceType}</span>
                          <span>{e.billing}</span>
                          <span>
                            {formatClockTime(e.startedAt)} – {formatClockTime(e.endedAt)}
                          </span>
                          <span>Session {money(e.sessionCharge)}</span>
                          {e.fnbCharge > 0 && <span>F&B {money(e.fnbCharge)}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="invoices" className="mt-0">
          <InvoicesView onOpen={onOpenInvoice} />
        </TabsContent>
      </Tabs>
    </>
  );
}
