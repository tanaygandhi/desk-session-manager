import { describe, expect, it } from "vitest";

import { formatLastVisit, maskPhone } from "./format";

describe("maskPhone", () => {
  it("masks a 10-digit Indian number without inventing a country code", () => {
    expect(maskPhone("9000000901")).toBe("90xxx xx901");
    expect(maskPhone("98765 43210")).toBe("98xxx xx210");
  });

  it("keeps a real country code", () => {
    expect(maskPhone("+91 98765 43210")).toBe("+91 98xxx xx210");
    expect(maskPhone("919876543210")).toBe("+91 98xxx xx210");
  });

  it("handles empty and short input", () => {
    expect(maskPhone(null)).toBe("—");
    expect(maskPhone("")).toBe("—");
    expect(maskPhone("1234")).toBe("1234");
  });
});

describe("formatLastVisit", () => {
  const now = new Date("2026-09-27T12:00:00Z"); // 17:30 IST

  it("says Today / Yesterday in India time", () => {
    expect(formatLastVisit("2026-09-27T12:21:11.693+00:00", now)).toMatch(/^Today, /);
    expect(formatLastVisit("2026-09-26T08:00:00Z", now)).toMatch(/^Yesterday, /);
  });

  it("shows a date for older visits, never a raw timestamp", () => {
    const out = formatLastVisit("2026-09-20T08:00:00Z", now);
    expect(out).not.toMatch(/T\d{2}:/);
    expect(out).toMatch(/20/);
  });

  it("passes through non-dates and blanks", () => {
    expect(formatLastVisit("Just now", now)).toBe("Just now");
    expect(formatLastVisit(null, now)).toBe("—");
  });
});
