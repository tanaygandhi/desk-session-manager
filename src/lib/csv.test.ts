import { describe, expect, it } from "vitest";

import { csvField, toCsv } from "./csv";

describe("csvField", () => {
  it("quotes and doubles embedded quotes", () => {
    expect(csvField('Rahul "RJ" M')).toBe('"Rahul ""RJ"" M"');
    expect(csvField(null)).toBe('""');
    expect(csvField(42)).toBe('"42"');
  });

  it("neutralises spreadsheet formulas", () => {
    expect(csvField('=HYPERLINK("http://x","y")')).toBe('"\'=HYPERLINK(""http://x"",""y"")"');
    expect(csvField("+1-555")).toBe('"\'+1-555"');
    expect(csvField("-2")).toBe('"\'-2"');
    expect(csvField("@SUM(A1)")).toBe('"\'@SUM(A1)"');
  });

  it("leaves ordinary values alone", () => {
    expect(csvField("9000000901")).toBe('"9000000901"');
    expect(csvField("E2E Walkin")).toBe('"E2E Walkin"');
  });
});

describe("toCsv", () => {
  it("joins cells and rows", () => {
    expect(
      toCsv([
        ["a", "b"],
        ["c", "=d"],
      ]),
    ).toBe('"a","b"\r\n"c","\'=d"');
  });
});
