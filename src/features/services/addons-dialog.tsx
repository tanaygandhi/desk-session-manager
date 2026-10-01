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
  servicesTotal,
  type Service,
  type ServiceCategory,
  type SessionService,
} from "@/features/services/types";
import { track } from "@/lib/posthog";
import { type CustomerRecord } from "@/features/membership/model";
import { type Station } from "@/features/stations/model";
import { useCurrency } from "@/lib/currency";

/** Standalone add-on sale dialog (tenant services, not F&B). */
export function AddonsDialog({
  open,
  onOpenChange,
  stations,
  sessionCustomers = {},
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  stations: Station[];
  sessionCustomers?: Record<string, CustomerRecord>;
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

  // Reset transient state whenever the dialog opens.
  useEffect(() => {
    if (!open) return;
    setLines([]);
    setAttachStation("");
    setMethod("cash");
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
  const customerId = linkedCustomer?.id ?? null;
  const total = servicesTotal(lines);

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
      toast.success("Add-on sale complete", {
        description: result?.invoice_number
          ? `Invoice ${result.invoice_number} · ${cur}${result.total}`
          : `${cur}${total} (${method})`,
      });
      onOpenChange(false);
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

        {loading ? (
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
            <SelectedServices items={lines} onRemove={handleRemove} />
            <ServicePicker categories={cats} services={services} onAdd={handleAdd} />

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
                      "min-h-8 rounded-full px-3 py-1.5 text-xs font-medium capitalize transition-colors",
                      method === m
                        ? "bg-foreground text-background"
                        : "bg-muted text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm font-semibold">
              <span>Total</span>
              <span className="tabular-nums">
                {cur}
                {total}
              </span>
            </div>
          </div>
        )}

        {!loading && !loadError && services.length > 0 && (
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
                `Confirm · ${cur}${total}`
              )}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
