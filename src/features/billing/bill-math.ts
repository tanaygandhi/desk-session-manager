/**
 * The checkout screen's bill: discounts, points and tax, in the order the
 * server applies them (stop-session: subtotal - discount, then tax on the
 * rest). Pure, so it can be tested without rendering the dialog.
 *
 * Two money bugs fixed here (docs/audits/2026-09-27-index-tsx.md M1, M2):
 * - A membership's session % used to be applied to the whole bill including
 *   F&B, ignoring the plan's own F&B %. Now each part gets its own rate.
 * - Redeeming more points than the bill was worth used to deduct all of them
 *   while the bill only dropped to ₹0. Now redemption stops at the bill.
 */

export interface BillPlan {
  discount_percent: number;
  fnb_discount_percent?: number | null;
}

export interface BillInput {
  sessionCharge: number;
  fnbCharge: number;
  /**
   * Both apply to the whole bill (session + F&B). "%" used to cover the
   * session charge only, so 5% off a ₹100 session + ₹1,380 F&B bill took
   * ₹5 off, not ₹74 (changed 2026-10-03).
   */
  discountMode: "fixed" | "percent";
  discountInput: number;
  plan?: BillPlan | null;
  /** Points the staff asked to redeem (0 when redemption is off). */
  redeemRequested: number;
  pointsBalance: number;
  /** ₹ value of one point. */
  pointValue: number;
  taxRate: number;
}

export interface Bill {
  total: number;
  discountPercent: number;
  discountValue: number;
  memberDiscount: number;
  redeemPoints: number;
  redeemValue: number;
  /** Pre-tax amount owed after every discount. */
  netAmount: number;
  taxAmount: number;
  /** What the customer pays, tax included. */
  finalAmount: number;
  /** Everything taken off, as the single figure the server needs. */
  totalDiscountAmount: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const pct = (n: number) => Math.max(0, Math.min(100, Number(n) || 0));

export function computeBill(i: BillInput): Bill {
  const session = Math.max(0, i.sessionCharge);
  const fnb = Math.max(0, i.fnbCharge);
  const total = session + fnb;

  const discountPercent = i.discountMode === "percent" ? pct(i.discountInput) : 0;
  const discountValue =
    i.discountMode === "percent"
      ? round2((total * discountPercent) / 100)
      : Math.max(0, Math.min(total, Number(i.discountInput) || 0));

  const memberDiscount = i.plan
    ? Math.round((session * pct(i.plan.discount_percent)) / 100) +
      Math.round((fnb * pct(i.plan.fnb_discount_percent ?? 0)) / 100)
    : 0;

  // Points can only cover what is still owed after the other discounts.
  const owedBeforePoints = Math.max(0, total - discountValue - memberDiscount);
  const pointValue = Math.max(0, Number(i.pointValue) || 0);
  const maxUsefulPoints = pointValue > 0 ? Math.floor(owedBeforePoints / pointValue) : 0;
  const redeemPoints = Math.max(
    0,
    Math.min(
      Math.floor(Number(i.redeemRequested) || 0),
      Math.max(0, i.pointsBalance),
      maxUsefulPoints,
    ),
  );
  const redeemValue = Math.min(owedBeforePoints, Math.round(redeemPoints * pointValue));

  const netAmount = Math.max(0, total - discountValue - memberDiscount - redeemValue);
  const taxAmount = round2((netAmount * Math.max(0, Number(i.taxRate) || 0)) / 100);
  return {
    total,
    discountPercent,
    discountValue,
    memberDiscount,
    redeemPoints,
    redeemValue,
    netAmount,
    taxAmount,
    finalAmount: round2(netAmount + taxAmount),
    totalDiscountAmount: round2(discountValue + memberDiscount + redeemValue),
  };
}
