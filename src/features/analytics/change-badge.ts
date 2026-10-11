/**
 * The "vs last period" badge on the Analytics tiles (design step 5). A −0.4%
 * dip used to get the same red alarm as a −40% one; changes under
 * FLAT_CHANGE_PERCENT now read as flat, in grey.
 */
export const FLAT_CHANGE_PERCENT = 1;

export type ChangeTone = "up" | "down" | "flat";

export function changeTone(change: number): ChangeTone {
  if (!Number.isFinite(change) || Math.abs(change) < FLAT_CHANGE_PERCENT) return "flat";
  return change > 0 ? "up" : "down";
}

/** "+12.5%", "−0.4%", "0%". */
export function changeText(change: number): string {
  const r = Math.round(change * 10) / 10;
  if (r === 0) return "0%";
  return `${r > 0 ? "+" : "−"}${Math.abs(r).toFixed(1)}%`;
}
