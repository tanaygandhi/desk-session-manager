import { describe, expect, it } from "vitest";

import { describeDevice, relativeAge } from "./device";

describe("describeDevice", () => {
  it("names common browser/OS pairs", () => {
    expect(
      describeDevice(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
      ),
    ).toBe("Chrome on macOS");
    expect(
      describeDevice(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
      ),
    ).toBe("Safari on iOS");
    expect(
      describeDevice(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36 Edg/124.0",
      ),
    ).toBe("Edge on Windows");
    expect(
      describeDevice("Mozilla/5.0 (Android 14; Mobile; rv:126.0) Gecko/126.0 Firefox/126.0"),
    ).toBe("Firefox on Android");
  });
  it("handles empty input", () => {
    expect(describeDevice("")).toBe("Unknown device");
    expect(describeDevice(undefined)).toBe("Unknown device");
  });
});

describe("relativeAge", () => {
  it("buckets", () => {
    expect(relativeAge(1000, 1000 + 20_000)).toBe("just now");
    expect(relativeAge(0, 5 * 60_000)).toBe("5 min ago");
    expect(relativeAge(0, 3 * 3_600_000)).toBe("3 h ago");
    expect(relativeAge(5000, 1000)).toBe("just now");
  });
});
