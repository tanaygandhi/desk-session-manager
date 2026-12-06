import { describe, expect, it } from "vitest";

import { DEFAULT_CAFE_PROFILE } from "@/features/settings/settings-tabs";

import { tenantToProfile } from "./api";

describe("tenantToProfile (what the bill reads for tax)", () => {
  it("GST switched off in the database wins over the built-in default of ON", () => {
    expect(DEFAULT_CAFE_PROFILE.taxEnabled).toBe(true); // the trap: default is ON
    const p = tenantToProfile({ tax_enabled: false, tax_rate: "18.00" }, DEFAULT_CAFE_PROFILE);
    expect(p.taxEnabled).toBe(false);
    expect(p.taxRate).toBe(18);
  });
  it("GST on with a custom rate is respected", () => {
    const p = tenantToProfile({ tax_enabled: true, tax_rate: "5.00" }, DEFAULT_CAFE_PROFILE);
    expect(p.taxEnabled).toBe(true);
    expect(p.taxRate).toBe(5);
  });
  it("falls back only when the column is missing", () => {
    expect(tenantToProfile({}, { ...DEFAULT_CAFE_PROFILE, taxEnabled: false }).taxEnabled).toBe(
      false,
    );
  });
});
