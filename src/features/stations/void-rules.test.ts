import { describe, expect, it } from "vitest";

import {
  parseVoidPinLimit,
  pinMessage,
  voidOutcome,
  voidPinLimitError,
  voidReasonText,
} from "./void-rules";

describe("voidReasonText", () => {
  it("needs a choice, and a note when the choice is Other", () => {
    expect(voidReasonText(null, "anything")).toBeNull();
    expect(voidReasonText("Other", "  ")).toBeNull();
    expect(voidReasonText("Other", " Console froze ")).toBe("Console froze");
  });

  it("adds an optional note to a listed reason", () => {
    expect(voidReasonText("On the house", "")).toBe("On the house");
    expect(voidReasonText("On the house", "regular")).toBe("On the house: regular");
  });
});

describe("voidOutcome", () => {
  it("reads the PIN replies", () => {
    expect(voidOutcome({ status: "pin_required", limit: 500, amount: 900 })).toEqual({
      kind: "pin_required",
      limit: 500,
    });
    expect(voidOutcome({ status: "pin_wrong", attempts_left: 3 })).toEqual({
      kind: "pin_wrong",
      attemptsLeft: 3,
    });
    expect(voidOutcome({ status: "pin_locked" })).toEqual({ kind: "pin_locked" });
  });

  it("treats every other reply as done, including the old server's", () => {
    expect(voidOutcome({ status: "voided", amount: "350.00" })).toEqual({
      kind: "voided",
      amount: 350,
    });
    expect(voidOutcome({ session_id: "s1", status: "completed" })).toEqual({
      kind: "voided",
      amount: null,
    });
    expect(voidOutcome(null)).toEqual({ kind: "voided", amount: null });
  });
});

describe("pinMessage", () => {
  it("counts the tries left", () => {
    expect(pinMessage({ kind: "pin_wrong", attemptsLeft: 1 })).toMatch(/1 try left/);
    expect(pinMessage({ kind: "pin_wrong", attemptsLeft: 3 })).toMatch(/3 tries left/);
    expect(pinMessage({ kind: "pin_wrong", attemptsLeft: 0 })).not.toMatch(/left/);
    expect(pinMessage({ kind: "voided", amount: 1 })).toBeNull();
  });
});

describe("void PIN limit", () => {
  it("empty means never ask", () => {
    expect(voidPinLimitError("")).toBeNull();
    expect(parseVoidPinLimit(" ")).toBeNull();
  });

  it("refuses negatives and nonsense, keeps paise", () => {
    expect(voidPinLimitError("-5")).toMatch(/0 or more/);
    expect(voidPinLimitError("abc")).toMatch(/0 or more/);
    expect(parseVoidPinLimit("500")).toBe(500);
    expect(parseVoidPinLimit("499.999")).toBe(500);
    expect(parseVoidPinLimit("0")).toBe(0);
  });
});
