/**
 * Settings <-> Supabase wiring.
 *
 * Every function throws on failure; call sites wrap in try/catch and fall back
 * to the existing mock/local data. Nothing here mutates UI state directly.
 */
import { isUpdatedPricing } from "@/features/pricing/engine";
import { supabase } from "@/lib/supabase";
import type {
  CafeProfile,
  RateCard,
  SettingsDeviceType,
  SettingsStation,
  StaffMember,
} from "@/features/settings/settings-tabs";
import type { Service, ServiceCategory } from "@/features/services/types";
import { friendlyWriteError } from "./errors";

type Row = Record<string, any>;

/* ------------------------------------------------------------- tenant */

export async function fetchTenant(): Promise<Row | null> {
  const { data, error } = await supabase.from("tenants").select("*").limit(1).maybeSingle();
  if (error) throw error;
  return data ?? null;
}

export function tenantToProfile(t: Row, fallback: CafeProfile): CafeProfile {
  return {
    businessName: t.name ?? fallback.businessName,
    branchName: t.branch_name ?? fallback.branchName,
    city: t.city ?? fallback.city,
    businessType: t.business_type ?? fallback.businessType,
    currency: t.currency ?? fallback.currency,
    taxEnabled: t.tax_enabled != null ? Boolean(t.tax_enabled) : fallback.taxEnabled,
    taxRate: t.tax_rate != null ? Number(t.tax_rate) : fallback.taxRate,
    taxLabel: t.tax_label ?? fallback.taxLabel,
    contactPhone: t.contact_phone ?? fallback.contactPhone,
    contactEmail: t.contact_email ?? fallback.contactEmail,
    address: t.address ?? fallback.address,
    openTime: t.open_time ?? fallback.openTime,
    closeTime: t.close_time ?? fallback.closeTime,
    happyHourEnabled:
      t.happy_hour_enabled != null ? Boolean(t.happy_hour_enabled) : fallback.happyHourEnabled,
    happyHourStart: t.happy_hour_start ?? fallback.happyHourStart,
    happyHourEnd: t.happy_hour_end ?? fallback.happyHourEnd,
    happyHourDays: Array.isArray(t.happy_hour_days) ? t.happy_hour_days : fallback.happyHourDays,
    gracePeriodMinutes:
      t.grace_period_minutes != null ? Number(t.grace_period_minutes) : fallback.gracePeriodMinutes,
  };
}

export async function saveTenantProfile(profile: CafeProfile): Promise<void> {
  const tenant = await fetchTenant();
  if (!tenant?.id) throw new Error("No tenant found");
  const { data, error } = await supabase
    .from("tenants")
    .update({
      name: profile.businessName,
      branch_name: profile.branchName.trim() || null,
      city: profile.city,
      address: profile.address,
      contact_phone: profile.contactPhone,
      contact_email: profile.contactEmail,
      currency: profile.currency,
      tax_enabled: profile.taxEnabled,
      tax_rate: profile.taxRate,
      tax_label: profile.taxLabel,
      open_time: profile.openTime,
      close_time: profile.closeTime,
      happy_hour_enabled: profile.happyHourEnabled,
      happy_hour_start: profile.happyHourStart,
      happy_hour_end: profile.happyHourEnd,
      happy_hour_days: profile.happyHourDays,
      grace_period_minutes: profile.gracePeriodMinutes,
      business_type: profile.businessType,
    })
    .eq("id", tenant.id)
    .select("id");
  if (error) throw error;
  // RLS restricts this update to owners; a non-owner's write matches zero rows
  // instead of erroring, so an empty result here means the save silently no-op'd.
  if (!data || data.length === 0) {
    throw new Error("Only the account owner can change business settings.");
  }
}

/**
 * Persist just the "charge tax" switch, immediately. Checkout bills from the
 * database (stop-session reads tenants.tax_enabled), so a switch that only
 * changed on-screen state -- until "Save Changes" was clicked -- left the
 * screen saying "no tax" while the server still billed GST.
 */
export async function saveTaxEnabled(enabled: boolean): Promise<void> {
  const tenant = await fetchTenant();
  if (!tenant?.id) throw new Error("No tenant found");
  const { data, error } = await supabase
    .from("tenants")
    .update({ tax_enabled: enabled })
    .eq("id", tenant.id)
    .select("id");
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error("Only the account owner or a manager can change tax settings.");
  }
}

/**
 * Cancels at no charge above this amount need an owner or manager PIN
 * (tenants.void_pin_above; null = never). Saved on its own, like the tax switch.
 */
/**
 * GST as set during onboarding (2026-10-11): on/off, rate and the optional
 * GSTIN printed on invoices. Owner-only, like the rest of the business profile.
 */
export async function saveTenantTax(tax: {
  taxEnabled: boolean;
  taxRate: number;
  gstin: string | null;
}): Promise<void> {
  const tenant = await fetchTenant();
  if (!tenant?.id) throw new Error("No tenant found");
  const { data, error } = await supabase
    .from("tenants")
    .update({
      tax_enabled: tax.taxEnabled,
      tax_rate: tax.taxRate,
      tax_label: "GST",
      gstin: tax.gstin,
    })
    .eq("id", tenant.id)
    .select("id");
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error("Only the account owner can change business settings.");
  }
}

export async function saveVoidPinLimit(limit: number | null): Promise<void> {
  const tenant = await fetchTenant();
  if (!tenant?.id) throw new Error("No tenant found");
  const { data, error } = await supabase
    .from("tenants")
    .update({ void_pin_above: limit } as never)
    .eq("id", tenant.id)
    .select("id");
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error("Only the account owner can change this.");
  }
}

export async function saveLoyaltySettings(settings: {
  enabled: boolean;
  pointsPerRupee: number;
  pointValue: number;
  minRedeem: number;
}): Promise<void> {
  const tenant = await fetchTenant();
  if (!tenant?.id) throw new Error("No tenant found");
  const { error } = await supabase
    .from("tenants")
    .update({
      loyalty_enabled: settings.enabled,
      points_per_rupee: settings.pointsPerRupee,
      points_redemption_value: settings.pointValue,
      min_redeem_points: settings.minRedeem,
    })
    .eq("id", tenant.id);
  if (error) throw error;
}

/* ----------------------------------------------------------- stations */

export function normalizeDeviceType(raw?: string | null): SettingsDeviceType {
  const s = String(raw ?? "").trim();
  if (!s) return "PC";
  // Any tenant-defined type name is passed through as-is; the union is a label.
  return s as SettingsDeviceType;
}

export async function fetchSettingsStations(): Promise<SettingsStation[]> {
  const { data, error } = await supabase
    .from("stations")
    .select(
      "id, name, device_type_id, status, sort_order, billing_mode, device_type:device_types(id, name)",
    )
    .order("sort_order");
  if (error) throw error;
  return (data ?? []).map((s: Row) => ({
    id: String(s.id),
    name: String(s.name ?? ""),
    type: normalizeDeviceType(s.device_type?.name),
    status: String(s.status).toLowerCase() === "occupied" ? "Occupied" : "Available",
    deviceTypeId: s.device_type_id ?? null,
    billingMode: s.billing_mode ?? "time",
    sortOrder: Number(s.sort_order ?? 0),
  }));
}

export interface DeviceTypeOption {
  id: string;
  name: string;
  sortOrder: number;
}

/** Tenant device types for the Add/Edit Station picker. Never falls back to mock values. */
export async function fetchDeviceTypeOptions(): Promise<DeviceTypeOption[]> {
  const { data, error } = await supabase
    .from("device_types")
    .select("id, name, sort_order")
    .order("sort_order");
  if (error) throw error;
  return (data ?? []).map((r: Row) => ({
    id: String(r.id),
    name: String(r.name ?? ""),
    sortOrder: Number(r.sort_order ?? 0),
  }));
}

export async function fetchDeviceTypeRows(): Promise<Row[]> {
  const { data, error } = await supabase
    .from("device_types")
    .select("id, name, sort_order")
    .order("sort_order");
  if (error) throw error;
  return data ?? [];
}

/** Resolve a device-type id by name; returns null if not found. */
export async function deviceTypeIdFor(type: SettingsDeviceType): Promise<string | null> {
  const rows = await fetchDeviceTypeRows();
  const wanted = String(type).trim().toLowerCase();
  const match = rows.find(
    (r) =>
      String(r.name ?? "")
        .trim()
        .toLowerCase() === wanted,
  );
  return match ? String(match.id) : null;
}

export async function createStation(input: {
  name: string;
  type: SettingsDeviceType;
  sortOrder: number;
  billingMode?: string;
  deviceTypeId?: string | null;
}): Promise<void> {
  const deviceTypeId =
    input.deviceTypeId !== undefined ? input.deviceTypeId : await deviceTypeIdFor(input.type);
  const tenant = await fetchTenant();
  const { error } = await supabase.from("stations").insert({
    tenant_id: tenant?.id,
    name: input.name,
    device_type_id: deviceTypeId,
    sort_order: input.sortOrder,
    // A new station bills the way the venue does: a salon's chairs are service
    // stations. Defaulting to "time" left later-added chairs on a timer.
    billing_mode: input.billingMode ?? tenant?.billing_mode ?? "time",
  });
  if (error) throw friendlyWriteError(error, { thing: "station", name: input.name });
}

export async function updateStationRow(
  id: string,
  patch: {
    name?: string;
    type?: SettingsDeviceType;
    billingMode?: string;
    deviceTypeId?: string | null;
  },
): Promise<void> {
  const update: Row = {};
  if (patch.name != null) update.name = patch.name;
  if (patch.billingMode != null) update.billing_mode = patch.billingMode;
  if (patch.deviceTypeId !== undefined) update.device_type_id = patch.deviceTypeId;
  else if (patch.type) update.device_type_id = await deviceTypeIdFor(patch.type);
  const { error } = await supabase.from("stations").update(update).eq("id", id);
  if (error) throw friendlyWriteError(error, { thing: "station", name: patch.name });
}

export async function deleteStationRow(id: string): Promise<void> {
  const { error } = await supabase.from("stations").delete().eq("id", id);
  if (error) throw friendlyWriteError(error, { thing: "station" });
}

/** Create a tenant-defined device type (Chair, Treatment Room, ...). */
export async function createDeviceType(name: string): Promise<DeviceTypeOption> {
  const rows = await fetchDeviceTypeRows();
  const tenant = await fetchTenant();
  const { data, error } = await supabase
    .from("device_types")
    .insert({ name, tenant_id: tenant?.id, sort_order: rows.length + 1 })
    .select("id, name, sort_order")
    .single();
  if (error) throw friendlyWriteError(error, { thing: "type", name });
  const row = data as Row;
  return { id: String(row.id), name: String(row.name), sortOrder: Number(row.sort_order ?? 0) };
}

/* --------------------------------------------------------- rate cards */

/**
 * The one mapper from a `rate_cards` row to the client's RateCard. Every place
 * that loads cards must use this -- the dashboard once kept a hand-rolled copy
 * that dropped multiplayer/max players/extra price/the day x player grid/
 * grace/happy-hour fields, so live running totals ignored player count and
 * always showed the base price (server billing was right, the screen wasn't).
 */
export function mapRateCardRow(c: Row): RateCard {
  return {
    id: String(c.id),
    label: String(c.label ?? ""),
    description: c.description ?? "",
    pricePerUnit: Number(c.price_per_unit ?? 0),
    unit: String(c.unit ?? "per hour"),
    applicableTo: c.applicable_device_types ?? [],
    isHappyHour: Boolean(c.is_happy_hour),
    happyHourDays: c.happy_hour_days ?? undefined,
    happyHourStart: c.happy_hour_start ?? undefined,
    happyHourEnd: c.happy_hour_end ?? undefined,
    multiplayerEnabled: Boolean(c.multiplayer_enabled),
    maxPlayers: Number(c.max_players ?? 1),
    extraPlayerPrice: c.extra_player_price != null ? Number(c.extra_player_price) : undefined,
    dayPlayerPricing: c.day_player_pricing ?? null,
    gracePeriodMinutes: c.grace_period_minutes != null ? Number(c.grace_period_minutes) : null,
    pricing: isUpdatedPricing(c.pricing) ? c.pricing : null,
  };
}

export async function fetchRateCards(): Promise<RateCard[]> {
  const { data, error } = await supabase.from("rate_cards").select("*").order("sort_order");
  if (error) throw error;
  return (data ?? []).map((c: Row) => mapRateCardRow(c));
}

/**
 * Raw, unmapped active rate-card rows for billing/operational use (the live
 * session-pricing screens map only the fields they need). Settings screens
 * that manage the full catalog — including inactive cards — should use
 * `fetchRateCards()` instead.
 */
export async function fetchActiveRateCards(): Promise<Row[]> {
  const { data, error } = await supabase
    .from("rate_cards")
    .select("*")
    .eq("active", true)
    .order("sort_order");
  if (error) throw error;
  return data ?? [];
}

export async function createRateCard(card: RateCard, sortOrder: number): Promise<void> {
  const tenant = await fetchTenant();
  const { error } = await supabase.from("rate_cards").insert({
    tenant_id: tenant?.id,
    label: card.label,
    description: card.description,
    price_per_unit: card.pricePerUnit,
    unit: card.unit,
    is_happy_hour: Boolean(card.isHappyHour),
    applicable_device_types: card.applicableTo,
    happy_hour_days: card.happyHourDays ?? null,
    happy_hour_start: card.happyHourStart ?? null,
    happy_hour_end: card.happyHourEnd ?? null,
    multiplayer_enabled: Boolean(card.multiplayerEnabled),
    max_players: card.maxPlayers ?? 1,
    extra_player_price: card.multiplayerEnabled ? (card.extraPlayerPrice ?? 0) : null,
    day_player_pricing: card.dayPlayerPricing ?? null,
    grace_period_minutes: card.gracePeriodMinutes ?? null,
    active: true,
    sort_order: sortOrder,
  });
  if (error) throw error;
}

export async function updateRateCard(card: RateCard): Promise<void> {
  const { error } = await supabase
    .from("rate_cards")
    .update({
      label: card.label,
      description: card.description,
      price_per_unit: card.pricePerUnit,
      unit: card.unit,
      is_happy_hour: Boolean(card.isHappyHour),
      applicable_device_types: card.applicableTo,
      happy_hour_days: card.happyHourDays ?? null,
      happy_hour_start: card.happyHourStart ?? null,
      happy_hour_end: card.happyHourEnd ?? null,
      multiplayer_enabled: Boolean(card.multiplayerEnabled),
      max_players: card.maxPlayers ?? 1,
      extra_player_price: card.multiplayerEnabled ? (card.extraPlayerPrice ?? 0) : null,
      day_player_pricing: card.dayPlayerPricing ?? null,
      grace_period_minutes: card.gracePeriodMinutes ?? null,
    })
    .eq("id", card.id);
  if (error) throw error;
}

export async function deleteRateCard(id: string): Promise<void> {
  const { error } = await supabase.from("rate_cards").delete().eq("id", id);
  if (error) throw error;
}

/* -------------------------------------------------------------- staff */

/**
 * Column naming differs between schema versions (name/active vs
 * display_name/is_active), so reads use `*` and writes probe once.
 */
let staffColumns: { name: string; active: string } | null = null;

async function resolveStaffColumns(sample?: Row | null): Promise<{ name: string; active: string }> {
  if (staffColumns) return staffColumns;
  let row = sample ?? null;
  if (!row) {
    const { data } = await supabase.from("staff_pins").select("*").limit(1).maybeSingle();
    row = (data as Row) ?? null;
  }
  staffColumns = {
    name: row && "display_name" in row ? "display_name" : "name",
    active: row && "is_active" in row ? "is_active" : "active",
  };
  return staffColumns;
}

export async function fetchStaff(): Promise<StaffMember[]> {
  const { data, error } = await supabase.from("staff_pins").select("*").order("created_at");
  if (error) throw error;
  const rows = (data ?? []) as Row[];
  await resolveStaffColumns(rows[0]);
  return rows.map((s: Row) => ({
    id: String(s.id),
    name: String(s.display_name ?? s.name ?? ""),
    role: (s.role === "owner" || s.role === "manager" ? s.role : "staff") as StaffMember["role"],
    pin: "••••",
    phone: s.phone ?? undefined,
    active: (s.is_active ?? s.active) !== false,
    createdAt: s.created_at ? new Date(s.created_at).getTime() : Date.now(),
  }));
}

/**
 * Uses the create_staff_member RPC so the PIN is hashed server-side with
 * pgcrypto — a raw table insert can't safely produce pin_hash from the client.
 */
export async function createStaff(member: StaffMember): Promise<void> {
  const { error } = await supabase.rpc("create_staff_member", {
    p_name: member.name,
    p_role: member.role === "owner" ? "manager" : member.role,
    p_pin: member.pin,
    p_phone: member.phone || null,
  });
  if (error) throw error;
}

/** Uses the reset_staff_pin RPC so the new PIN is hashed server-side. */
export async function resetStaffPin(id: string, newPin: string): Promise<void> {
  const { error } = await supabase.rpc("reset_staff_pin", {
    p_staff_id: id,
    p_new_pin: newPin,
  });
  if (error) throw error;
}

export async function updateStaff(member: StaffMember): Promise<void> {
  const cols = await resolveStaffColumns();
  const { data, error } = await supabase
    .from("staff_pins")
    .update({
      [cols.name]: member.name,
      role: member.role,
      phone: member.phone || null,
      [cols.active]: member.active,
    })
    .eq("id", member.id)
    .select("id");
  if (error) throw error;
  // RLS (owner/manager only) matches zero rows instead of erroring for anyone
  // else, so an empty result means the update was silently blocked.
  if (!data || data.length === 0) {
    throw new Error("You don't have permission to edit staff.");
  }
}

export async function setStaffActive(id: string, active: boolean): Promise<void> {
  const cols = await resolveStaffColumns();
  const { data, error } = await supabase
    .from("staff_pins")
    .update({ [cols.active]: active })
    .eq("id", id)
    .select("id");
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error("You don't have permission to change staff status.");
  }
}

export async function deleteStaff(id: string): Promise<void> {
  const { data, error } = await supabase.from("staff_pins").delete().eq("id", id).select("id");
  if (error) throw error;
  // staff_delete is owner-only; a manager's delete matches zero rows silently.
  if (!data || data.length === 0) {
    throw new Error("Only an owner can remove staff.");
  }
}

/* ----------------------------------------------------------- services */

export async function fetchServiceCategories(): Promise<ServiceCategory[]> {
  const { data, error } = await supabase
    .from("service_categories")
    .select("id, name, sort_order")
    .order("sort_order");
  if (error) throw error;
  return (data ?? []).map((c: Row) => ({
    id: String(c.id),
    name: String(c.name ?? ""),
    sortOrder: Number(c.sort_order ?? 0),
  }));
}

export async function fetchServices(): Promise<Service[]> {
  const { data, error } = await supabase
    .from("services")
    .select(
      "id, name, price, estimated_minutes, active, category_id, sort_order, description, tax_rate",
    )
    .order("sort_order");
  if (error) throw error;
  return (data ?? []).map((s: Row) => ({
    id: String(s.id),
    categoryId: String(s.category_id ?? ""),
    name: String(s.name ?? ""),
    price: Number(s.price ?? 0),
    description: s.description ?? undefined,
    estimatedMinutes: s.estimated_minutes != null ? Number(s.estimated_minutes) : undefined,
    // Saved and read since 2026-10-03; it used to be dropped on save (QA round 3).
    taxRate: s.tax_rate != null ? Number(s.tax_rate) : undefined,
    active: s.active !== false,
    sortOrder: Number(s.sort_order ?? 0),
  }));
}

export async function createServiceCategory(name: string, sortOrder: number): Promise<void> {
  const tenant = await fetchTenant();
  const { error } = await supabase
    .from("service_categories")
    .insert({ tenant_id: tenant?.id, name, sort_order: sortOrder });
  if (error) throw error;
}

export async function updateServiceCategory(id: string, name: string): Promise<void> {
  const { error } = await supabase.from("service_categories").update({ name }).eq("id", id);
  if (error) throw error;
}

export async function deleteServiceCategory(id: string): Promise<void> {
  const { error } = await supabase.from("service_categories").delete().eq("id", id);
  if (error) throw error;
}

export async function createService(svc: Service): Promise<void> {
  const tenant = await fetchTenant();
  const { error } = await supabase.from("services").insert({
    tenant_id: tenant?.id,
    name: svc.name,
    price: svc.price,
    description: svc.description ?? null,
    estimated_minutes: svc.estimatedMinutes ?? null,
    tax_rate: svc.taxRate ?? null,
    category_id: svc.categoryId,
    active: true,
    sort_order: svc.sortOrder,
  });
  if (error) throw error;
}

export async function updateService(svc: Service): Promise<void> {
  const { error } = await supabase
    .from("services")
    .update({
      name: svc.name,
      price: svc.price,
      description: svc.description ?? null,
      estimated_minutes: svc.estimatedMinutes ?? null,
      tax_rate: svc.taxRate ?? null,
      active: svc.active,
      category_id: svc.categoryId,
    })
    .eq("id", svc.id);
  if (error) throw error;
}

export async function setServiceActive(id: string, active: boolean): Promise<void> {
  const { error } = await supabase.from("services").update({ active }).eq("id", id);
  if (error) throw error;
}

export async function deleteServiceRow(id: string): Promise<void> {
  const { error } = await supabase.from("services").delete().eq("id", id);
  if (error) throw error;
}

/* ------------------------------------------------------------ modules */

export async function fetchModuleConfig(): Promise<{ id: string; modules: any } | null> {
  const { data, error } = await supabase
    .from("module_config")
    .select("id, modules")
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data ? { id: String(data.id), modules: (data as Row).modules } : null;
}

export async function saveModuleConfig(id: string, modules: unknown): Promise<void> {
  const { error } = await supabase.from("module_config").update({ modules }).eq("id", id);
  if (error) throw error;
}
