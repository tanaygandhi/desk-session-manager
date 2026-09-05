import { supabase } from "@/lib/supabase";

export interface ProvisionInput {
  userId: string;
  businessName: string;
  businessType: string;
  city?: string | null;
  billingMode: "time" | "service";
}

/**
 * Creates the tenant + owner profile and seeds defaults.
 * Throws on failure so the caller can keep the user on the review step.
 */
export async function provisionTenant(input: ProvisionInput): Promise<string | null> {
  const { data: tenantId, error: createError } = await supabase.rpc("create_tenant_with_owner", {
    p_user_id: input.userId,
    p_business_name: input.businessName,
    p_business_type: input.businessType,
    p_city: input.city || null,
    p_billing_mode: input.billingMode,
  });
  if (createError) throw createError;

  const { error: seedError } = await supabase.rpc("seed_tenant_defaults", {
    p_tenant_id: tenantId,
    p_business_type: input.businessType,
  });
  if (seedError) throw seedError;

  return (tenantId as string) ?? null;
}

