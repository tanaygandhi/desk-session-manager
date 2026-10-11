import { type LoyaltySettings, type MembershipPlan } from "./model";

/**
 * Membership and loyalty rules (QA round 3, items 2 and 4; 2026-10-03).
 * Plans saved 0-day validity, 150% / 200% discounts and 1,000 free hours a
 * month. Loyalty has no ceiling on purpose -- the owner decides how generous
 * it is -- so the screen spells out what share of a bill it gives back.
 */

const paise = (n: number) => Math.abs(Math.round(n * 100) - n * 100) < 1e-6;
const HOURS_IN_A_MONTH = 31 * 24;

/** Why a plan can't be saved, or null when it can. */
export function planError(p: MembershipPlan): string | null {
  if (!p.name.trim()) return "Plan name is required";
  if (!(p.price >= 0) || !paise(p.price)) return "Price must be 0 or more, with at most 2 decimals";
  if (!Number.isInteger(p.duration_days) || p.duration_days < 1 || p.duration_days > 3650) {
    return "Duration must be a whole number of days, from 1 to 3,650";
  }
  if (!(p.discount_percent >= 0 && p.discount_percent <= 100)) {
    return "Session discount must be between 0% and 100%";
  }
  if (!(p.fnb_discount_percent >= 0 && p.fnb_discount_percent <= 100)) {
    return "F&B discount must be between 0% and 100%";
  }
  if (!(p.points_multiplier >= 0 && p.points_multiplier <= 10)) {
    return "Points multiplier must be between 0 and 10";
  }
  if (!(p.free_hours_per_month >= 0 && p.free_hours_per_month <= HOURS_IN_A_MONTH)) {
    return `Free hours must be between 0 and ${HOURS_IN_A_MONTH} a month`;
  }
  return null;
}

/** Why loyalty settings can't be saved, or null when they can. */
export function loyaltyError(s: LoyaltySettings): string | null {
  if (!(s.pointsPerRupee >= 0)) return "Points earned can't be negative";
  if (!(s.pointValue >= 0)) return "Point value can't be negative";
  if (!Number.isInteger(s.minRedeem) || s.minRedeem < 0) {
    return "Minimum points to redeem must be a whole number, 0 or more";
  }
  return null;
}

/** Share of every bill given back in points, as a percentage (before plan multipliers). */
export function loyaltyReturnPercent(s: LoyaltySettings): number {
  return Math.round(s.pointsPerRupee * s.pointValue * 10000) / 100;
}

/** Above this the screen warns; it never blocks. */
export const GENEROUS_RETURN_PERCENT = 10;
