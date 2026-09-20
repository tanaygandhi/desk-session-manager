import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { APP_TIME_ZONE } from "./time";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function isPasswordStrong(pw: string): boolean {
  return pw.length >= 8 && /[a-zA-Z]/.test(pw) && /[0-9]/.test(pw);
}

/** e.g. "2:30 PM". Locale is pinned to en-IN/12-hour rather than the
 * browser default, since every tenant using this app is in India. */
export function formatClockTime(ts: number): string {
  return new Date(ts).toLocaleTimeString("en-IN", {
    timeZone: APP_TIME_ZONE,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}
