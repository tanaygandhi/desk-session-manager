/**
 * Branch neon colours. The neon is always the FILL with dark text on top:
 * neon text on white fails contrast, dark text on neon reads in both themes.
 * Assigned in this order by create_branch (database); owners may change it.
 */
export const BRANCH_COLORS = [
  { fill: "#22E5FF", ink: "#00363D", name: "Cyan" },
  { fill: "#FF4FD8", ink: "#4A0040", name: "Magenta" },
  { fill: "#B6FF3B", ink: "#233600", name: "Lime" },
  { fill: "#FFC53D", ink: "#4A2E00", name: "Amber" },
  { fill: "#B794FF", ink: "#2A1060", name: "Violet" },
  { fill: "#FF6B6B", ink: "#4A0F0F", name: "Coral" },
] as const;

const HEX = /^#[0-9a-f]{6}$/i;

/** A safe fill colour for a stored branch colour (unknown / bad values → cyan). */
export function branchFill(color: string | null | undefined): string {
  return color && HEX.test(color) ? color.toUpperCase() : BRANCH_COLORS[0].fill;
}

/** Text colour for a branch fill: the palette's dark ink, else near-black. */
export function branchInk(color: string | null | undefined): string {
  const fill = branchFill(color);
  return BRANCH_COLORS.find((c) => c.fill === fill)?.ink ?? "#0B0B0B";
}

/**
 * Short pill label for phones: drops the leading words every branch shares
 * ("WAGMI Indiranagar", "WAGMI HSR" → "Indiranagar", "HSR"), so the part that
 * tells branches apart isn't the part that gets cut off.
 */
export function shortBranchName(name: string, allNames: string[]): string {
  const words = (s: string) => s.trim().split(/\s+/).filter(Boolean);
  const mine = words(name);
  if (allNames.length < 2 || mine.length < 2) return name.trim();
  const lists = allNames.map(words);
  let shared = 0;
  while (
    shared < mine.length - 1 &&
    lists.every(
      (w) => w.length > shared + 1 && w[shared].toLowerCase() === mine[shared].toLowerCase(),
    )
  )
    shared++;
  return mine.slice(shared).join(" ");
}
