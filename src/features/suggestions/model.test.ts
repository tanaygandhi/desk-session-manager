import { describe, expect, it } from "vitest";

import { SUGGESTION_CATEGORIES, suggestionError } from "./model";

describe("suggestionError", () => {
  it("needs a few words, ignoring spaces", () => {
    expect(suggestionError("")).toBe("Write a few words first");
    expect(suggestionError("  a  ")).toBe("Write a few words first");
    expect(suggestionError("Add UPI QR")).toBe(null);
  });

  it("caps the length like the database does", () => {
    expect(suggestionError("x".repeat(2000))).toBe(null);
    expect(suggestionError("x".repeat(2001))).toBe("Keep it under 2,000 characters");
  });
});

describe("categories", () => {
  it("match the database's allowed values", () => {
    expect(SUGGESTION_CATEGORIES.map((c) => c.key)).toEqual(["idea", "problem", "praise", "other"]);
  });
});
