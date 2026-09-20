import { describe, expect, it } from "vitest";

import { filterCustomers, nextSort, sortCustomers, type LookupCustomer } from "./lookup";

const c = (
  name: string,
  phone: string | null,
  visits = 0,
  spent = 0,
  points = 0,
): LookupCustomer => ({
  customer_name_enc: name,
  customer_phone_enc: phone,
  total_sessions: visits,
  total_spent: spent,
  loyalty_points: points,
});

const people = [
  c("Ravi Kumar", "+91 98200 11111", 6, 27411, 120),
  c("abdulla", "9830022222", 7, 2945, 30),
  c("Vedant", null, 4, 1333, 30),
  c("Mohd Saad", "+91 90000 33333", 2, 1180, 0),
];

describe("filterCustomers", () => {
  it("returns everyone for a blank query", () => {
    expect(filterCustomers(people, "   ")).toBe(people);
  });

  it("matches names case-insensitively, as a substring", () => {
    expect(filterCustomers(people, "RAVI").map((p) => p.customer_name_enc)).toEqual(["Ravi Kumar"]);
    expect(filterCustomers(people, "d").map((p) => p.customer_name_enc)).toEqual([
      "abdulla",
      "Vedant",
      "Mohd Saad",
    ]);
  });

  it("matches phone digits, ignoring spaces, plus and dashes", () => {
    expect(filterCustomers(people, "98200").map((p) => p.customer_name_enc)).toEqual([
      "Ravi Kumar",
    ]);
    expect(filterCustomers(people, "+91 90000").map((p) => p.customer_name_enc)).toEqual([
      "Mohd Saad",
    ]);
  });

  it("a query with no digits never matches a phone number", () => {
    expect(filterCustomers(people, "zzz")).toEqual([]);
  });

  it("copes with a customer who has no phone", () => {
    expect(filterCustomers(people, "1111").map((p) => p.customer_name_enc)).toEqual(["Ravi Kumar"]);
  });
});

describe("sortCustomers", () => {
  const names = (list: LookupCustomer[]) => list.map((p) => p.customer_name_enc);

  it("keeps the incoming order when there is no sort", () => {
    expect(sortCustomers(people, null)).toBe(people);
  });

  it("sorts names A-Z ignoring case, and Z-A", () => {
    expect(names(sortCustomers(people, { key: "name", dir: "asc" }))).toEqual([
      "abdulla",
      "Mohd Saad",
      "Ravi Kumar",
      "Vedant",
    ]);
    expect(names(sortCustomers(people, { key: "name", dir: "desc" }))[0]).toBe("Vedant");
  });

  it("sorts numeric columns, biggest first or smallest first", () => {
    expect(names(sortCustomers(people, { key: "spent", dir: "desc" }))).toEqual([
      "Ravi Kumar",
      "abdulla",
      "Vedant",
      "Mohd Saad",
    ]);
    expect(names(sortCustomers(people, { key: "visits", dir: "asc" }))[0]).toBe("Mohd Saad");
  });

  it("breaks ties by name so equal rows never shuffle", () => {
    // abdulla and Vedant both have 30 points
    expect(names(sortCustomers(people, { key: "points", dir: "desc" }))).toEqual([
      "Ravi Kumar",
      "abdulla",
      "Vedant",
      "Mohd Saad",
    ]);
  });

  it("does not mutate the input", () => {
    const before = names(people);
    sortCustomers(people, { key: "name", dir: "asc" });
    expect(names(people)).toEqual(before);
  });
});

describe("nextSort", () => {
  it("starts names A-Z and numbers biggest-first", () => {
    expect(nextSort(null, "name")).toEqual({ key: "name", dir: "asc" });
    expect(nextSort(null, "spent")).toEqual({ key: "spent", dir: "desc" });
    expect(nextSort({ key: "name", dir: "asc" }, "visits")).toEqual({ key: "visits", dir: "desc" });
  });

  it("flips the direction when the active column is clicked again", () => {
    expect(nextSort({ key: "spent", dir: "desc" }, "spent")).toEqual({ key: "spent", dir: "asc" });
    expect(nextSort({ key: "name", dir: "asc" }, "name")).toEqual({ key: "name", dir: "desc" });
  });
});
