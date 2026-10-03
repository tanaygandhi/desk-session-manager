import { useEffect, useState } from "react";
import { Settings, ShoppingBag, AlertCircle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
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
import { maskPhone } from "@/features/customers/format";
import { fetchServiceCategories, fetchServices } from "@/features/settings/api";
import { ServicePicker, SelectedServices } from "@/features/services/service-picker";
import { recordAddonSale } from "@/features/services/api";
import {
  addServiceLine,
  type Service,
  type ServiceCategory,
  type SessionService,
} from "@/features/services/types";
import { track } from "@/lib/posthog";
import { type CustomerRecord } from "@/features/membership/model";
import { type Station } from "@/features/stations/model";
import { priceText, useCurrency } from "@/lib/currency";
import { searchCustomerByPhone } from "@/features/customers/api";
import { paymentLabel } from "@/features/invoices/receipt-lines";
import { addonQuote } from "@/features/services/addon-quote";

/** Standalone add-on sale dialog (tenant services, not F&B). */
export function AddonsDialog({
  open,
  onOpenChange,
  stations,
  sessionCustomers = {},
  taxRate = 0,
  taxLabel = "Tax",
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  stations: Station[];
  sessionCustomers?: Record<string, CustomerRecord>;
  /** The venue's rate; 0 when it doesn't charge tax. */
  taxRate?: number;
  taxLabel?: string;
}) {
  const cur = useCurrency();
  const [cats, setCats] = useState<ServiceCategory[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lines, setLines] = useState<SessionService[]>([]);
  const [attachStation, setAttachStation] = useState<string>("");
  const [method, setMethod] = useState<"cash" | "upi" | "card">("cash");
  const [busy, setBusy] = useState(false);
  // Walk-in add-ons can name the customer by phone (QA R13: no customer field).
  const [phone, setPhone] = useState("");
  const [phoneCustomer, setPhoneCustomer] = useState<{ id: string; name: string } | null>(null);
  // The finished sale, shown as a receipt instead of only a toast (QA R13).
  const [receipt, setReceipt] = useState<{
    invoiceNumber: string;
    total: number;
    method: string;
    customer: string | null;
  } | null>(null);

  // Reset transient state whenever the dialog opens.
  useEffect(() => {
    if (!open) return;
    setLines([]);
    setAttachStation("");
    setMethod("cash");
    setPhone("");
    setPhoneCustomer(null);
    setReceipt(null);
    setLoadError(null);
    setLoading(true);
    let active = true;
    Promise.all([fetchServiceCategories(), fetchServices()])
      .then(([c, s]) => {
        if (!active) return;
        setCats(c);
        setServices(s);
      })
      .catch((err) => {
        if (!active) return;
        console.error("[Supabase] add-on services fetch failed:", err);
        setLoadError("Could not load your services.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open]);

  const occupied = stations.filter((s) => s.status === "Occupied");
  const linkedCustomer = attachStation ? sessionCustomers[attachStation] : undefined;
  const customerId = linkedCustomer?.id ?? phoneCustomer?.id ?? null;
  const quote = addonQuote(
    lines.map((l) => ({
      lineTotal: l.lineTotal,
      taxRate: services.find((s) => s.id === l.serviceId)?.taxRate,
    })),
    taxRate,
  );
  const total = quote.total;

  const lookUpPhone = async (value: string) => {
    setPhone(value);
    setPhoneCustomer(null);
    const digits = value.replace(/\D/g, "");
    if (digits.length < 10) return;
    try {
      const result: unknown = await searchCustomerByPhone(digits);
      const row = (Array.isArray(result) ? result[0] : result) as
        | {
            customer?: { id?: string; customer_name_enc?: string };
            id?: string;
            customer_name_enc?: string;
          }
        | undefined;
      const cust = row?.customer ?? row;
      if (cust?.id)
        setPhoneCustomer({ id: String(cust.id), name: cust.customer_name_enc ?? "Customer" });
    } catch (err) {
      console.warn("[Supabase] add-on customer lookup failed:", (err as Error)?.message);
    }
  };

  const handleAdd = (service: Service) => {
    setLines((prev) => addServiceLine(prev, service));
  };
  const handleRemove = (serviceId: string) => {
    setLines((prev) => prev.filter((l) => l.serviceId !== serviceId));
  };

  const handleConfirm = async () => {
    if (lines.length === 0 || busy) return;
    setBusy(true);
    try {
      const result = await recordAddonSale(
        lines.map((l) => ({ serviceId: l.serviceId, quantity: l.quantity })),
        method,
        customerId,
      );
      track("fnb_checkout", {
        source: "addons_dialog",
        item_count: lines.length,
        total,
        payment_method: method,
        attached_to_session: !!attachStation,
      });
      setReceipt({
        invoiceNumber: result?.invoice_number ?? "",
        total: Number(result?.total ?? total),
        method,
        customer: linkedCustomer?.customer_name_enc ?? phoneCustomer?.name ?? null,
      });
    } catch (err) {
      console.error("[Supabase] record_addon_sale failed:", err);
      toast.error((err as Error)?.message || "Could not complete the add-on sale");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add-On Sale</DialogTitle>
          <DialogDescription>
            Sell tenant add-on services. A standalone invoice is generated on confirm.
          </DialogDescription>
        </DialogHeader>

        {receipt ? (
          <div className="space-y-3 py-2">
            <div className="rounded-lg border border-border bg-muted/40 p-4 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Invoice</span>
                <span className="font-medium">{receipt.invoiceNumber || "Saved"}</span>
              </div>
              {receipt.customer && (
                <div className="mt-1 flex justify-between">
                  <span className="text-muted-foreground">Customer</span>
                  <span>{receipt.customer}</span>
                </div>
              )}
              <div className="mt-1 flex justify-between">
                <span className="text-muted-foreground">Paid by</span>
                <span>{paymentLabel(receipt.method)}</span>
              </div>
              <div className="mt-2 flex items-baseline justify-between border-t border-border pt-2">
                <span className="font-semibold">Total</span>
                <span className="text-xl font-bold tabular-nums">
                  {cur}
                  {priceText(receipt.total)}
                </span>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              The full receipt is in Invoices, where you can print or share it.
            </p>
          </div>
        ) : loading ? (
          <div className="flex items-center justify-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : loadError ? (
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <AlertCircle className="h-7 w-7 text-muted-foreground" />
            <p className="max-w-sm text-sm text-muted-foreground">{loadError}</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setLoadError(null);
                setLoading(true);
                Promise.all([fetchServiceCategories(), fetchServices()])
                  .then(([c, s]) => {
                    setCats(c);
                    setServices(s);
                  })
                  .catch(() => setLoadError("Could not load your services."))
                  .finally(() => setLoading(false));
              }}
            >
              Retry
            </Button>
          </div>
        ) : services.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <ShoppingBag className="h-7 w-7 text-muted-foreground" />
            <p className="max-w-sm text-sm text-muted-foreground">
              You haven't set up any add-on services yet.
            </p>
            <p className="text-xs text-muted-foreground">
              Add services under <span className="font-medium">Settings → Services</span> to start
              selling add-ons here.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <SelectedServices items={lines} onRemove={handleRemove} showTotal={false} />
            <ServicePicker categories={cats} services={services} onAdd={handleAdd} />

            {!attachStation && (
              <div className="space-y-1.5">
                <Label htmlFor="addon-phone" className="text-xs text-muted-foreground">
                  Customer phone (optional)
                </Label>
                <Input
                  id="addon-phone"
                  inputMode="numeric"
                  placeholder="9876543210"
                  value={phone}
                  onChange={(e) => void lookUpPhone(e.target.value)}
                  className="h-9"
                />
                {phone.replace(/\D/g, "").length >= 10 && (
                  <p className="text-xs text-muted-foreground">
                    {phoneCustomer
                      ? `Customer: ${phoneCustomer.name}`
                      : "No customer with this number; the invoice will say Walk-in."}
                  </p>
                )}
              </div>
            )}

            {occupied.length > 0 && (
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">
                  Attach to active session (optional)
                </Label>
                <Select
                  value={attachStation}
                  onValueChange={(v) => setAttachStation(v === "none" ? "" : v)}
                >
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder="Walk-in (no session)" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Walk-in (no session)</SelectItem>
                    {occupied.map((s) => {
                      const cust = sessionCustomers[s.id];
                      const label = cust
                        ? `${s.name} · ${cust.customer_name_enc}`
                        : `${s.name} · ${s.customer ?? "Walk-in"}`;
                      return (
                        <SelectItem key={s.id} value={s.id}>
                          {label}
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
                {linkedCustomer && (
                  <p className="text-xs text-muted-foreground">
                    Customer: {linkedCustomer.customer_name_enc}
                    {linkedCustomer.customer_phone_enc
                      ? ` · ${maskPhone(linkedCustomer.customer_phone_enc)}`
                      : ""}
                    {linkedCustomer.plan_name ? ` · ${linkedCustomer.plan_name}` : ""}
                  </p>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Payment method</Label>
              <div className="flex flex-wrap gap-1.5">
                {(["cash", "upi", "card"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMethod(m)}
                    className={cn(
                      "min-h-8 rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
                      method === m
                        ? "bg-foreground text-background"
                        : "bg-muted text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {paymentLabel(m)}
                  </button>
                ))}
              </div>
            </div>

            {/* Tax shown before confirming: the button said €3 and the invoice charged €3.57 (QA R3). */}
            <div className="space-y-1 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm">
              {quote.taxes.length > 0 && (
                <>
                  <div className="flex justify-between text-muted-foreground">
                    <span>Subtotal</span>
                    <span className="tabular-nums">
                      {cur}
                      {priceText(quote.subtotal)}
                    </span>
                  </div>
                  {quote.taxes.map((t) => (
                    <div key={t.rate} className="flex justify-between text-muted-foreground">
                      <span>
                        {taxLabel} ({t.rate}%)
                      </span>
                      <span className="tabular-nums">
                        {cur}
                        {priceText(t.amount)}
                      </span>
                    </div>
                  ))}
                </>
              )}
              <div className="flex justify-between font-semibold">
                <span>Total</span>
                <span className="tabular-nums">
                  {cur}
                  {priceText(total)}
                </span>
              </div>
            </div>
          </div>
        )}

        {receipt ? (
          <DialogFooter>
            <Button onClick={() => onOpenChange(false)}>Done</Button>
          </DialogFooter>
        ) : (
          !loading &&
          !loadError &&
          services.length > 0 && (
            <DialogFooter>
              <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
                Cancel
              </Button>
              <Button onClick={handleConfirm} disabled={busy || lines.length === 0}>
                {busy ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Processing…
                  </>
                ) : (
                  `Confirm · ${cur}${priceText(total)}`
                )}
              </Button>
            </DialogFooter>
          )
        )}
      </DialogContent>
    </Dialog>
  );
}
