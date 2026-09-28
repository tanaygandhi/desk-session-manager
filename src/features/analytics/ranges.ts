export type RangeKey = "1d" | "7d" | "30d" | "90d";

export const RANGE_OPTIONS: { key: RangeKey; label: string }[] = [
  { key: "1d", label: "Today" },
  { key: "7d", label: "7 Days" },
  { key: "30d", label: "30 Days" },
  { key: "90d", label: "90 Days" },
];

export const RANGE_LABEL: Record<RangeKey, string> = {
  "1d": "today",
  "7d": "last 7 days",
  "30d": "last 30 days",
  "90d": "last 90 days",
};
