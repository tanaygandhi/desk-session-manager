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

/** What each business type gets seeded with — used for the review summary. */
export const SETUP_SUMMARY: Record<string, string> = {
  gaming: "6 stations (PS5, PC, Rig), 7 rate cards, module config",
  barber: "4 chairs, 7 services (Hair, Beard, Spa), module config",
  coworking: "3 desks + 1 meeting room, 3 rate cards, module config",
  spa: "3 treatment rooms, 4 services, module config",
  repair: "3 service bays, module config",
  other: "3 generic stations, module config",
};
