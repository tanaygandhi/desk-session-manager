import { describe, expect, it } from "vitest";

import {
  emptyAnswers,
  firstIncomplete,
  isComplete,
  nextStep,
  prevStep,
  progress,
  withChange,
  type Answers,
} from "./flow";

const full: Answers = {
  date: "2026-09-22",
  duration: 60,
  start: "18:00",
  stationId: "st-1",
  name: "Aaryan Shah",
  phone: "98765 43210",
  party: 2,
  notes: "",
};

describe("step order", () => {
  it("moves forward and back, clamped at the ends", () => {
    expect(nextStep("day")).toBe("duration");
    expect(nextStep("review")).toBe("review");
    expect(prevStep("time")).toBe("duration");
    expect(prevStep("day")).toBe("day");
  });
  it("progress runs 0 -> 1", () => {
    expect(progress("day")).toBe(0);
    expect(progress("review")).toBe(1);
    expect(progress("name")).toBeGreaterThan(progress("station"));
  });
});

describe("completeness", () => {
  it("validates text answers with the same rules as the server", () => {
    expect(isComplete("name", { ...full, name: "A" })).toBe(false);
    expect(isComplete("name", full)).toBe(true);
    expect(isComplete("phone", { ...full, phone: "12345" })).toBe(false);
    expect(isComplete("phone", full)).toBe(true);
    expect(isComplete("party", { ...full, party: 0 })).toBe(false);
    expect(isComplete("party", { ...full, party: 11 })).toBe(false);
  });
  it("notes are optional", () => {
    expect(isComplete("notes", full)).toBe(true);
  });
  it("finds the first missing answer", () => {
    expect(firstIncomplete(full)).toBeNull();
    expect(firstIncomplete({ ...full, stationId: null })).toBe("station");
    expect(firstIncomplete({ ...full, phone: "" })).toBe("phone");
    expect(firstIncomplete(emptyAnswers())).toBe("day");
    expect(firstIncomplete({ ...emptyAnswers(), date: "2026-09-22", duration: 60 })).toBe("time");
  });
});

describe("withChange", () => {
  it("a different day or length clears the time and station", () => {
    expect(withChange(full, { date: "2026-09-23" })).toMatchObject({
      start: null,
      stationId: null,
      name: "Aaryan Shah",
    });
    expect(withChange(full, { duration: 90 })).toMatchObject({ start: null, stationId: null });
  });
  it("a different time clears only the station", () => {
    expect(withChange(full, { start: "19:00" })).toMatchObject({
      start: "19:00",
      stationId: null,
      date: "2026-09-22",
    });
  });
  it("re-choosing the same value keeps later answers", () => {
    expect(withChange(full, { date: "2026-09-22", start: "18:00" })).toMatchObject({
      stationId: "st-1",
    });
  });
  it("text answers never invalidate anything", () => {
    expect(withChange(full, { name: "Someone Else" })).toMatchObject({
      stationId: "st-1",
      start: "18:00",
    });
  });
});
