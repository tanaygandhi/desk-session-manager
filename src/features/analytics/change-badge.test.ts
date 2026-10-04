import { describe, expect, it } from "vitest";

import { changeText, changeTone } from "./change-badge";

describe("changeTone", () => {
  it("treats small moves as flat", () => {
    expect(changeTone(-0.4)).toBe("flat");
    expect(changeTone(0.99)).toBe("flat");
    expect(changeTone(Number.NaN)).toBe("flat");
  });

  it("colours real moves", () => {
    expect(changeTone(12)).toBe("up");
    expect(changeTone(-70.4)).toBe("down");
    expect(changeTone(-1)).toBe("down");
  });
});

describe("changeText", () => {
  it("signs with a real minus and one decimal", () => {
    expect(changeText(12.46)).toBe("+12.5%");
    expect(changeText(-0.4)).toBe("−0.4%");
    expect(changeText(0.02)).toBe("0%");
  });
});
