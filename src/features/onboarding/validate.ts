/**
 * Onboarding step 1 checks. Phone numbers are Indian mobiles (+91 is fixed on
 * the form): 10 digits starting 6-9. "1234567890" used to pass (QA 2026-09-29).
 */

export type OwnerField = "name" | "phone" | "terms";

export function isIndianMobile(digits: string): boolean {
  return /^[6-9]\d{9}$/.test(digits);
}

/** The first problem with step 1, tied to the field it belongs under, or null. */
export function ownerStepError(input: {
  name: string;
  phone: string;
  needsTerms: boolean;
  termsAccepted: boolean;
}): { field: OwnerField; message: string } | null {
  if (!input.name.trim()) return { field: "name", message: "Your name is required" };
  if (!/^\d{10}$/.test(input.phone))
    return { field: "phone", message: "Enter your 10-digit mobile number" };
  if (!isIndianMobile(input.phone))
    return { field: "phone", message: "Indian mobile numbers start with 6, 7, 8 or 9" };
  if (input.needsTerms && !input.termsAccepted)
    return { field: "terms", message: "Please accept the Terms & Conditions to continue" };
  return null;
}
