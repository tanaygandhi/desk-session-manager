import { describe, expect, it } from "vitest";

import { branchLabel, toBranch } from "./api";
import { BRANCH_COLORS, branchFill, branchInk, shortBranchName } from "./colors";

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe("branch colours", () => {
  it("every neon fill has readable text (WCAG AA, 4.5:1)", () => {
    for (const c of BRANCH_COLORS) expect(contrast(c.fill, c.ink)).toBeGreaterThanOrEqual(4.5);
  });

  it("falls back safely for unknown or bad values", () => {
    expect(branchFill(null)).toBe("#22E5FF");
    expect(branchFill("red; background:url(x)")).toBe("#22E5FF");
    expect(branchFill("#ff4fd8")).toBe("#FF4FD8");
    expect(branchInk("#ff4fd8")).toBe("#4A0040");
    expect(branchInk("#123456")).toBe("#0B0B0B");
  });
});

describe("toBranch", () => {
  it("maps the database row", () => {
    expect(
      toBranch({
        id: "a",
        name: "WAGMI Gaming",
        branch_name: " Indiranagar ",
        slug: "wagmi-gaming-indiranagar",
        color: "#FF4FD8",
        business_type: "gaming",
        stations: 8,
        live_sessions: 2,
        is_home: false,
      }),
    ).toEqual({
      id: "a",
      name: "WAGMI Gaming",
      branchName: "Indiranagar",
      slug: "wagmi-gaming-indiranagar",
      color: "#FF4FD8",
      businessType: "gaming",
      stations: 8,
      liveSessions: 2,
      isHome: false,
    });
  });
});

describe("branchLabel", () => {
  it("prefers the branch name, else the business name", () => {
    const row = { id: "a", name: "WAGMI Gaming", slug: "x", color: "#22E5FF" };
    expect(branchLabel(toBranch({ ...row, branch_name: "Koramangala" }))).toBe("Koramangala");
    expect(branchLabel(toBranch({ ...row, branch_name: "  " }))).toBe("WAGMI Gaming");
    expect(branchLabel(toBranch({ ...row, branch_name: null }))).toBe("WAGMI Gaming");
  });
});

describe("shortBranchName", () => {
  it("drops the words every branch shares", () => {
    const all = ["WAGMI Indiranagar", "WAGMI HSR Layout", "wagmi Koramangala"];
    expect(shortBranchName("WAGMI Indiranagar", all)).toBe("Indiranagar");
    expect(shortBranchName("WAGMI HSR Layout", all)).toBe("HSR Layout");
  });

  it("keeps the whole name when nothing is shared, or a branch is only the shared part", () => {
    expect(shortBranchName("Koramangala", ["Koramangala", "Indiranagar"])).toBe("Koramangala");
    expect(shortBranchName("WAGMI", ["WAGMI", "WAGMI HSR"])).toBe("WAGMI");
    expect(shortBranchName("WAGMI HSR", ["WAGMI", "WAGMI HSR"])).toBe("WAGMI HSR");
    expect(shortBranchName("WAGMI Gaming", ["WAGMI Gaming"])).toBe("WAGMI Gaming");
  });
});
