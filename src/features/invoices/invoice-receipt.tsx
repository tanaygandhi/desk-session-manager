import { Printer, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { formatDate, formatTime } from "@/lib/time";
import { motion } from "framer-motion";
import { track } from "@/lib/posthog";
import { type InvoiceRecord, invoiceToText, money } from "@/features/invoices/model";

export function InvoiceReceipt({
  invoice,
  onClose,
}: {
  invoice: InvoiceRecord;
  onClose: () => void;
}) {
  const issued = new Date(invoice.issued_at);

  const handleShare = async () => {
    const text = invoiceToText(invoice);
    try {
      if (typeof navigator !== "undefined" && navigator.share) {
        await navigator.share({ title: invoice.invoice_number, text });
        return;
      }
      await navigator.clipboard.writeText(text);
      toast.success("Invoice copied to clipboard");
    } catch {
      toast.error("Could not share invoice");
    }
  };

  return (
    <motion.div
      initial={{ y: 40, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ type: "spring", stiffness: 320, damping: 28 }}
    >
      <DialogHeader className="sr-only">
        <DialogTitle>Invoice {invoice.invoice_number}</DialogTitle>
      </DialogHeader>

      <div className="byob-receipt m-4 min-w-0 rounded-xl bg-white p-5 text-neutral-900 shadow-sm [overflow-wrap:anywhere]">
        <div className="text-center">
          <div className="text-lg font-semibold tracking-tight">{invoice.business_name}</div>
          {invoice.business_address && (
            <div className="mt-0.5 text-[11px] text-neutral-500">{invoice.business_address}</div>
          )}
          {invoice.gstin && (
            <div className="text-[11px] text-neutral-500">GSTIN: {invoice.gstin}</div>
          )}
          {invoice.business_phone && (
            <div className="text-[11px] text-neutral-500">Phone: {invoice.business_phone}</div>
          )}
        </div>

        <div className="my-3 border-t border-dashed border-neutral-300" />

        <div className="space-y-0.5 text-xs">
          <div className="font-semibold">INVOICE: {invoice.invoice_number}</div>
          {invoice.pricing_system === "legacy" && (
            <div className="text-neutral-600">
              Legacy billing{invoice.issued_as ? ` · issued as ${invoice.issued_as}` : ""}
            </div>
          )}
          <div className="text-neutral-600">
            Date: {formatDate(issued)}, {formatTime(issued)}
          </div>
          <div className="text-neutral-600">Customer: {invoice.customer_name}</div>
        </div>

        <div className="my-3 border-t border-dashed border-neutral-300" />

        <div className="space-y-2">
          {invoice.lines.length === 0 && (
            <div className="text-xs text-neutral-500">No line items.</div>
          )}
          {invoice.lines.map((line, i) => (
            <div key={i} className="flex items-start justify-between gap-3 text-xs">
              <div className="min-w-0">
                <div className="truncate font-medium">
                  {line.label}
                  {line.qty && line.qty > 1 ? ` x${line.qty}` : ""}
                </div>
                {line.detail && <div className="text-[11px] text-neutral-500">{line.detail}</div>}
              </div>
              <div className="shrink-0 font-mono tabular-nums">{money(line.amount)}</div>
            </div>
          ))}
        </div>

        <div className="my-3 border-t border-dashed border-neutral-300" />

        <div className="space-y-1 text-xs">
          <div className="flex justify-between">
            <span className="text-neutral-600">Subtotal</span>
            <span className="font-mono tabular-nums">{money(invoice.subtotal)}</span>
          </div>
          {invoice.discount > 0 && (
            <div className="flex justify-between">
              <span className="text-neutral-600">Discount</span>
              <span className="font-mono tabular-nums">-{money(invoice.discount)}</span>
            </div>
          )}
          {invoice.tax > 0 && (
            <div className="flex justify-between">
              <span className="text-neutral-600">{invoice.tax_label}</span>
              <span className="font-mono tabular-nums">{money(invoice.tax)}</span>
            </div>
          )}
        </div>

        <div className="my-3 border-t border-dashed border-neutral-300" />

        <div className="flex items-center justify-between">
          <span className="text-sm font-bold">TOTAL</span>
          <span className="font-mono text-lg font-bold tabular-nums">{money(invoice.total)}</span>
        </div>

        <div className="my-3 border-t border-dashed border-neutral-300" />

        <div className="flex items-center justify-between text-xs">
          <span className="min-w-0 text-neutral-600">
            Paid via: {invoice.payment_method}
            {invoice.payment_reference ? ` (${invoice.payment_reference})` : ""}
          </span>
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase",
              invoice.status === "paid"
                ? "bg-emerald-100 text-emerald-800"
                : invoice.status === "issued"
                  ? "bg-amber-100 text-amber-900"
                  : "bg-red-100 text-red-800",
            )}
          >
            {invoice.status}
          </span>
        </div>
      </div>

      <div className="byob-no-print flex gap-2 px-4 pb-4">
        <Button
          variant="outline"
          className="flex-1"
          onClick={() => {
            if (typeof window !== "undefined") {
              track("invoice_printed", { invoice_number: invoice.invoice_number });
              window.print();
            }
          }}
        >
          <Printer className="mr-2 h-4 w-4" /> Print
        </Button>
        <Button variant="outline" className="flex-1" onClick={handleShare}>
          <Share2 className="mr-2 h-4 w-4" /> Share
        </Button>
        <Button className="flex-1" onClick={onClose}>
          Close
        </Button>
      </div>
    </motion.div>
  );
}
