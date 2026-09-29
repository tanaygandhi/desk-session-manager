import { describe, expect, it } from "vitest";

import { isIndianMobile, ownerStepError } from "./validate";

describe("isIndianMobile", () => {
  it("accepts 10 digits starting 6-9", () => {
    for (const n of ["9876543210", "6000000000", "7123456789", "8999999999"])
      expect(isIndianMobile(n)).toBe(true);
  });

  it("rejects other starts and lengths", () => {
    for (const n of ["1234567890", "5876543210", "987654321", "98765432100", "98765abcde"])
      expect(isIndianMobile(n)).toBe(false);
  });
});

describe("ownerStepError", () => {
  const ok = { name: "Test User", phone: "9876543210", needsTerms: true, termsAccepted: true };

  it("passes a complete step", () => {
    expect(ownerStepError(ok)).toBe(null);
  });

  it("puts each problem under its own field", () => {
    expect(ownerStepError({ ...ok, name: "  " })?.field).toBe("name");
    expect(ownerStepError({ ...ok, phone: "12345" })?.field).toBe("phone");
    expect(ownerStepError({ ...ok, phone: "1234567890" })).toEqual({
      field: "phone",
      message: "Indian mobile numbers start with 6, 7, 8 or 9",
    });
    expect(ownerStepError({ ...ok, termsAccepted: false })?.field).toBe("terms");
    expect(ownerStepError({ ...ok, needsTerms: false, termsAccepted: false })).toBe(null);
  });
});
