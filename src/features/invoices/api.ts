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
    .select("id, invoice_number, total, status")
    .eq("session_id", sessionId)
    .maybeSingle();
  if (error) throw error;
  return (data as unknown as InvoiceSummaryRow | null) ?? null;
}

export async function listInvoices(limit = 50) {
  const { data, error } = await supabase
    .from("invoices")
    .select("*")
    .order("issued_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data;
}
