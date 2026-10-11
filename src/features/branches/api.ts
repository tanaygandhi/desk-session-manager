import { supabase } from "@/lib/supabase";

export interface Branch {
  id: string;
  /** Business name (receipts, invoices). */
  name: string;
  /** Which location this is ("Indiranagar"), set in Settings → Business Profile. */
  branchName: string | null;
  /** Workspace ID: staff type it to sign in to this branch with a PIN. */
  slug: string;
  color: string;
  businessType: string | null;
  stations: number;
  liveSessions: number;
  /** The venue the account was created with. */
  isHome: boolean;
}

type Row = Record<string, unknown>;

export function toBranch(r: Row): Branch {
  return {
    id: String(r.id),
    name: String(r.name ?? ""),
    branchName:
      r.branch_name == null || String(r.branch_name).trim() === ""
        ? null
        : String(r.branch_name).trim(),
    slug: String(r.slug ?? ""),
    color: String(r.color ?? "#22E5FF"),
    businessType: r.business_type == null ? null : String(r.business_type),
    stations: Number(r.stations ?? 0),
    liveSessions: Number(r.live_sessions ?? 0),
    isHome: Boolean(r.is_home),
  };
}

/** What the switcher calls a branch: its branch name, else the business name. */
export const branchLabel = (b: Pick<Branch, "name" | "branchName">) => b.branchName ?? b.name;

/** Branches of the signed-in owner's business (empty for PIN staff). */
export async function listMyBranches(): Promise<Branch[]> {
  const { data, error } = await supabase.rpc("list_my_branches" as never);
  if (error) throw error;
  return ((data ?? []) as Row[]).map(toBranch);
}

export interface NewBranch {
  name: string;
  businessType: string;
  billingMode: "time" | "service";
  /** Copy this branch's setup; null = starter setup for the business type. */
  copyFrom: string | null;
}

/** Creates the branch (and its setup) in one step; returns its id. */
export async function createBranch(input: NewBranch): Promise<string> {
  const { data, error } = await supabase.rpc(
    "create_branch" as never,
    {
      p_name: input.name,
      p_business_type: input.businessType,
      p_billing_mode: input.billingMode,
      p_copy_from: input.copyFrom,
    } as never,
  );
  if (error) throw error;
  return String(data);
}
