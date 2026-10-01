import { formatDate, formatTime, istDateKey } from "@/lib/time";

/**
 * Mask a customer's phone for staff screens: "9000000901" -> "90xxx xx901",
 * "+91 98765 43210" -> "+91 98xxx xx210". The old mask read the first two
 * digits of an Indian number as a country code ("+90 0xx xx901").
 */
export function maskPhone(phone?: string | null): string {
  if (!phone) return "—";
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 6) return phone;
  const hasCountry = digits.length > 10;
  const country = hasCountry ? `+${digits.slice(0, digits.length - 10)} ` : "";
  const national = hasCountry ? digits.slice(-10) : digits;
  return `${country}${national.slice(0, 2)}xxx xx${national.slice(-3)}`;
}

/**
 * "Last visit" for staff: "Today, 5:51 pm" / "Yesterday, 9:02 am" / a date.
 * Values that aren't dates (e.g. the screen's own "Just now") pass through.
 */
export function formatLastVisit(value?: string | null, now: Date = new Date()): string {
  if (!value) return "—";
  const d = new Date(value);
  if (!/\d{4}-\d{2}-\d{2}/.test(value) || Number.isNaN(d.getTime())) return value;
  const key = istDateKey(d);
  const today = istDateKey(now);
  const yesterday = istDateKey(new Date(now.getTime() - 86_400_000));
  if (key === today) return `Today, ${formatTime(d)}`;
  if (key === yesterday) return `Yesterday, ${formatTime(d)}`;
  return formatDate(d);
}
