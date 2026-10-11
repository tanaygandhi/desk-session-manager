import { describe, expect, it } from "vitest";

import { VENUS_ORIGIN, resolvePublicOrigin } from "./public-origin";

describe("resolvePublicOrigin", () => {
  it("falls back to Venus when nothing is configured", () => {
    expect(resolvePublicOrigin(undefined)).toBe(VENUS_ORIGIN);
    expect(resolvePublicOrigin("")).toBe(VENUS_ORIGIN);
    expect(resolvePublicOrigin("   ")).toBe(VENUS_ORIGIN);
  });

  it("uses a configured origin, dropping any trailing slash or path", () => {
    expect(resolvePublicOrigin("https://byob-earth.vercel.app")).toBe(
      "https://byob-earth.vercel.app",
    );
    expect(resolvePublicOrigin("https://byob-earth.vercel.app/")).toBe(
      "https://byob-earth.vercel.app",
    );
    expect(resolvePublicOrigin(" https://app.example.com/some/path ")).toBe(
      "https://app.example.com",
    );
  });

  it("never hands out a broken link for a malformed value", () => {
    expect(resolvePublicOrigin("byob-earth.vercel.app")).toBe(VENUS_ORIGIN);
    expect(resolvePublicOrigin("javascript:alert(1)")).toBe(VENUS_ORIGIN);
  });
});
