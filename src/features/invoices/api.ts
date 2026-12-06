/**
 * Invoice data layer — generation from a session, receipt detail and the
 * per-session invoice lookup used by session history.
 */
import { supabase } from "@/lib/supabase";

export interface GeneratedInvoice {
  invoice_id: string;
  invoice_number: string;
  total: number;
  status: string;
}

export interface InvoiceSummaryRow {
  id: string;
  invoice_number: string;
  total: number;
  status: string;
}

export async function generateInvoiceForSession(sessionId: string): Promise<GeneratedInvoice> {
  const { data, error } = await supabase.rpc("generate_invoice_from_session", {
    p_session_id: sessionId,
  });
  if (error) throw error;
  return (Array.isArray(data) ? data[0] : data) as GeneratedInvoice;
}

export async function fetchInvoiceDetail(invoiceId: string): Promise<any> {
  const { data, error } = await supabase.rpc("get_invoice_detail", {
    p_invoice_id: invoiceId,
  });
  if (error) throw error;
  return Array.isArray(data) ? data[0] : data;
}

export async function fetchInvoiceForSession(
  sessionId: string,
): Promise<InvoiceSummaryRow | null> {
  const { data, error } = await supabase
    .from("invoices")
    .select("id, invoice_number, display_number, total, status")
    .eq("session_id", sessionId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  // Legacy invoices show as INV-L-0001 (display_number); the stored number stays.
  const row = data as unknown as InvoiceSummaryRow & { display_number?: string | null };
  return { ...row, invoice_number: row.display_number || row.invoice_number };
}

export interface InvoiceListOptions {
  limit?: number;
  /** Only Legacy Billing or only Updated Pricing invoices. */
  system?: "legacy" | "updated";
  /** Invoice number (as shown or as issued) or customer name. */
  query?: string;
}

/** Characters that would change the meaning of a PostgREST or() filter. */
const unsafeForFilter = /[,()*%\\:"]/g;

export async function listInvoices(opts: InvoiceListOptions | number = 50) {
  const o = typeof opts === "number" ? { limit: opts } : opts;
  let q = supabase
    .from("invoices")
    .select("*")
    .order("issued_at", { ascending: false })
    .limit(o.limit ?? 50);
  if (o.system) q = q.eq("pricing_system" as never, o.system as never);
  const term = (o.query ?? "").replace(unsafeForFilter, " ").trim();
  if (term) {
    q = q.or(
      `invoice_number.ilike.%${term}%,display_number.ilike.%${term}%,customer_name.ilike.%${term}%`,
    );
  }
  const { data, error } = await q;
  if (error) throw error;
  return data;
}

/** Whether this venue has switched pricing systems (so the invoice list shows the tabs). */
export async function venueHasPricingSystems(): Promise<boolean> {
  const { data, error } = await supabase
    .from("invoices")
    .select("id")
    .not("pricing_system" as never, "is", null)
    .limit(1);
  if (error) throw error;
  return ((data as unknown[] | null) ?? []).length > 0;
}
