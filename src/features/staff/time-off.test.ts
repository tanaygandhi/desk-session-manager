import { describe, expect, it } from "vitest";

import {
  addDays,
  dayStatus,
  daysTaken,
  formatSpan,
  formatWorked,
  minutesOnShift,
  offPhrase,
  overlapping,
  timeOffError,
  upcoming,
  weekOf,
  type Closure,
  type StaffMember,
  type TimeOff,
} from "./time-off";

const aarav: StaffMember = { id: "a", name: "Aarav", weekOffDays: [2] }; // Tuesdays off
const off = (id: string, from: string, to: string, extra: Partial<TimeOff> = {}): TimeOff => ({
  id,
  staffId: "a",
  kind: "leave",
  from,
  to,
  note: null,
  ...extra,
});
const diwali: Closure = { id: "c", date: "2026-11-08", reason: "Diwali" };

describe("weekOf", () => {
  it("runs Monday to Sunday", () => {
    expect(weekOf("2026-10-25")).toEqual([
      "2026-10-19",
      "2026-10-20",
      "2026-10-21",
      "2026-10-22",
      "2026-10-23",
      "2026-10-24",
      "2026-10-25",
    ]);
    expect(weekOf("2026-10-26")[0]).toBe("2026-10-26");
  });
  it("crosses months and years", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(weekOf("2027-01-01")[0]).toBe("2026-12-28");
  });
});

describe("dayStatus", () => {
  const entries = [off("e1", "2026-10-27", "2026-10-29", { kind: "sick", note: "Fever" })];
  it("puts a closed venue first, then time off, then the week-off", () => {
    expect(dayStatus(aarav, "2026-11-08", entries, [diwali])).toEqual({
      type: "closed",
      reason: "Diwali",
    });
    // 27 Oct is a Tuesday (his week-off) but he's marked sick.
    expect(dayStatus(aarav, "2026-10-27", entries, [])).toEqual({
      type: "off",
      kind: "sick",
      note: "Fever",
      entryId: "e1",
    });
    expect(dayStatus(aarav, "2026-11-03", entries, [])).toEqual({ type: "week_off" });
    expect(dayStatus(aarav, "2026-10-30", entries, [])).toEqual({ type: "in" });
  });
  it("only reads that person's entries", () => {
    expect(dayStatus({ ...aarav, id: "b" }, "2026-10-28", entries, []).type).toBe("in");
  });
});

describe("daysTaken", () => {
  it("counts each day once, leaving out week-offs and closed days", () => {
    const entries = [
      off("e1", "2026-11-02", "2026-11-08"), // Mon-Sun: Tue is a week-off, Sun 8th closed
      off("e2", "2026-11-04", "2026-11-05"), // overlaps e1
    ];
    expect(daysTaken(aarav, 2026, entries, [diwali])).toBe(5);
  });
  it("only counts the days inside the year", () => {
    expect(daysTaken(aarav, 2026, [off("e1", "2026-12-30", "2027-01-02")], [])).toBe(2);
    expect(daysTaken(aarav, 2027, [off("e1", "2026-12-30", "2027-01-02")], [])).toBe(2);
  });
});

describe("entry checks", () => {
  it("needs a person and days in order", () => {
    expect(timeOffError({ staffId: "", from: "2026-10-25", to: "2026-10-25" })).toBe(
      "Pick who is off",
    );
    expect(timeOffError({ staffId: "a", from: "2026-10-26", to: "2026-10-25" })).toBe(
      "The last day is before the first",
    );
    expect(timeOffError({ staffId: "a", from: "2026-10-25", to: "2026-10-25" })).toBeNull();
    expect(timeOffError({ staffId: "a", from: "2026-01-01", to: "2027-06-01" })).toBe(
      "At most a year at a time",
    );
  });
  it("finds clashes with the same person's entries", () => {
    const entries = [off("e1", "2026-10-27", "2026-10-29")];
    expect(overlapping(entries, "a", "2026-10-29", "2026-10-30")).toHaveLength(1);
    expect(overlapping(entries, "a", "2026-10-30", "2026-10-31")).toHaveLength(0);
    expect(overlapping(entries, "b", "2026-10-28", "2026-10-28")).toHaveLength(0);
  });
  it("lists what's under way or still to come, soonest first", () => {
    const entries = [
      off("late", "2026-11-10", "2026-11-11"),
      off("past", "2026-10-01", "2026-10-02"),
      off("now", "2026-10-24", "2026-10-26"),
    ];
    expect(upcoming(entries, "2026-10-25").map((e) => e.id)).toEqual(["now", "late"]);
  });
});

describe("minutesOnShift", () => {
  const now = Date.parse("2026-10-25T18:30:00Z"); // midnight IST, 26 Oct
  it("clips shifts to the India-time day", () => {
    const shifts = [
      // 24 Oct 22:00 IST -> 25 Oct 02:00 IST: 2h on the 25th
      {
        staffId: "a",
        staffName: "Aarav",
        startedAt: "2026-10-24T16:30:00Z",
        endedAt: "2026-10-24T20:30:00Z",
      },
      // 25 Oct 18:00 IST, still open at midnight: 6h
      { staffId: "a", staffName: "Aarav", startedAt: "2026-10-25T12:30:00Z", endedAt: null },
      {
        staffId: "b",
        staffName: "Meera",
        startedAt: "2026-10-25T05:30:00Z",
        endedAt: "2026-10-25T08:30:00Z",
      },
    ];
    expect(minutesOnShift(aarav, "2026-10-25", shifts, now)).toBe(480);
  });
  it("matches shifts started without a staff id by name", () => {
    const shifts = [
      {
        staffId: null,
        staffName: " aarav ",
        startedAt: "2026-10-25T05:30:00Z",
        endedAt: "2026-10-25T06:15:00Z",
      },
    ];
    expect(minutesOnShift(aarav, "2026-10-25", shifts, now)).toBe(45);
  });
});

describe("formats", () => {
  it("writes hours and spans", () => {
    expect(formatWorked(380)).toBe("6h 20m");
    expect(formatWorked(45)).toBe("45m");
    expect(formatSpan("2026-10-25", "2026-10-25")).toBe("25 Oct");
    expect(formatSpan("2026-10-25", "2026-10-27")).toBe("25–27 Oct");
    expect(formatSpan("2026-10-30", "2026-11-02")).toBe("30 Oct – 2 Nov");
    expect(formatSpan("2026-12-30", "2027-01-02")).toBe("30 Dec 2026 – 2 Jan 2027");
  });
});

describe("offPhrase", () => {
  it("reads in a sentence", () => {
    expect(offPhrase("leave")).toBe("on leave");
    expect(offPhrase("sick")).toBe("off sick");
    expect(offPhrase("week_off")).toBe("on their week-off");
    expect(offPhrase("other")).toBe("off");
  });
});
