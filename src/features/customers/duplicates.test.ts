import { describe, expect, it } from "vitest";

import {
  applyMerge,
  duplicateIds,
  duplicatePhoneCount,
  phoneKey,
  samePhone,
  sharingPhone,
} from "./duplicates";

const list = [
  {
    id: "a",
    customer_phone_enc: "9876543210",
    total_sessions: 4,
    total_spent: 900,
    loyalty_points: 30,
  },
  {
    id: "b",
    customer_phone_enc: "+91 98765-43210",
    total_sessions: 1,
    total_spent: 150.5,
    loyalty_points: 5,
  },
  {
    id: "c",
    customer_phone_enc: "9123456780",
    total_sessions: 2,
    total_spent: 300,
    loyalty_points: 0,
  },
  { id: "d", customer_phone_enc: "12345", total_sessions: 0, total_spent: 0 },
  { id: "e", customer_phone_enc: "12345", total_sessions: 0, total_spent: 0 },
  { id: "f", customer_phone_enc: null },
];

describe("phoneKey / samePhone", () => {
  it("uses the last 10 digits, ignoring spaces, dashes and +91", () => {
    expect(phoneKey("+91 98765-43210")).toBe("9876543210");
    expect(samePhone("09876543210", "98765 43210")).toBe(true);
  });

  it("never matches short or missing numbers", () => {
    expect(phoneKey("12345")).toBeNull();
    expect(samePhone("12345", "12345")).toBe(false);
    expect(samePhone(null, null)).toBe(false);
  });
});

describe("duplicates", () => {
  it("finds who shares a phone", () => {
    expect(sharingPhone(list, list[0]).map((c) => c.id)).toEqual(["b"]);
    expect(sharingPhone(list, list[2])).toEqual([]);
    expect(sharingPhone(list, list[3])).toEqual([]);
  });

  it("counts phone numbers on more than one customer", () => {
    expect([...duplicateIds(list)].sort()).toEqual(["a", "b"]);
    expect(duplicatePhoneCount(list)).toBe(1);
  });
});

describe("applyMerge", () => {
  it("removes the merged customer and adds their numbers to the kept one", () => {
    const after = applyMerge(list, "a", "b");
    expect(after.map((c) => c.id)).toEqual(["a", "c", "d", "e", "f"]);
    expect(after[0]).toMatchObject({ total_sessions: 5, total_spent: 1050.5, loyalty_points: 35 });
  });

  it("changes nothing when either customer is missing", () => {
    expect(applyMerge(list, "a", "zz")).toBe(list);
    expect(applyMerge(list, "zz", "a")).toBe(list);
  });
});
