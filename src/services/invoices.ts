import { supabase } from "../lib/supabase";

export async function generateInvoice(sessionId: string) {
  const { data, error } = await supabase.rpc("generate_invoice_from_session", {
    p_session_id: sessionId,
  });
  if (error) throw error;
  return data;
}

export async function getInvoiceDetail(invoiceId: string) {
  const { data, error } = await supabase.rpc("get_invoice_detail", {
    p_invoice_id: invoiceId,
  });
  if (error) throw error;
  return data;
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

export async function voidInvoice(invoiceId: string) {
  const { data, error } = await supabase
    .from("invoices")
    .update({ status: "void", voided_at: new Date().toISOString() })
    .eq("id", invoiceId)
    .select()
    .single();
  if (error) throw error;
  return data;
}
