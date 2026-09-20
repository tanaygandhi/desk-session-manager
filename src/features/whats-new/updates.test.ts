import { describe, expect, it } from "vitest";

import { WHATS_NEW_ENTRIES } from "./updates";

describe("What's new entries", () => {
  it("have unique ids (the bell's 'seen' marker is the newest id)", () => {
    const ids = WHATS_NEW_ENTRIES.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("are listed newest first, so the bell picks up the latest", () => {
    const dates = WHATS_NEW_ENTRIES.map((e) => e.date);
    expect(dates).toEqual([...dates].sort().reverse());
  });

  it("have a valid date, a title and a body", () => {
    for (const e of WHATS_NEW_ENTRIES) {
      expect(e.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Number.isNaN(Date.parse(e.date))).toBe(false);
      expect(e.title.trim()).not.toBe("");
      expect(e.body.trim()).not.toBe("");
    }
  });
});
