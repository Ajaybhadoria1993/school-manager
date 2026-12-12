import { describe, expect, it } from "vitest";
import { teacherTimingWarnings } from "../teacherTiming";

/** The warnings of the teacher timing window (2026-12-04): against the classes' time, and a time very far from the school's. They never stop a save. */
const school = { start: "08:15", end: "14:20" };
const classHours = [1, 2, 3, 4, 5].map((day) => ({ day, start: "08:15", end: "12:20" })).concat({ day: 6, start: "09:00", end: "11:00" });
const warn = (start: string, end: string, days = [1, 2, 3, 4, 5, 6], hours = classHours) => teacherTimingWarnings({ start, end, days }, "Pre-Primary", hours, school);

describe("teacherTimingWarnings", () => {
  it("says nothing when the teachers are there for the whole of the classes", () => {
    expect(warn("08:15", "12:20")).toEqual([]);
    expect(warn("08:00", "14:20")).toEqual([]);
  });

  it("warns when they leave before the classes end, or come after they start", () => {
    expect(warn("08:15", "12:00")).toEqual(["Leaves at 12:00 PM, but Pre-Primary classes run till 12:20 PM."]);
    expect(warn("09:00", "14:20")).toEqual(["Comes at 9:00 AM, but Pre-Primary classes start at 8:15 AM."]);
    expect(warn("09:00", "12:00")).toHaveLength(2);
  });

  it("looks only at the days chosen", () => {
    expect(warn("09:00", "11:00", [6])).toEqual([]);
  });

  it("warns of a time more than two hours before the school starts or after it ends", () => {
    expect(warn("05:00", "14:20")).toEqual(["Comes at 5:00 AM, far before the school starts (8:15 AM). Check the time."]);
    expect(warn("08:15", "20:00")).toEqual(["Leaves at 8:00 PM, far after the school ends (2:20 PM). Check the time."]);
    expect(warn("06:15", "16:20")).toEqual([]);
  });

  it("with no class in the department, warns of a time far from the school's either way", () => {
    expect(warn("11:00", "11:30", [1], [])).toEqual(["Comes at 11:00 AM, far after the school starts (8:15 AM). Check the time.", "Leaves at 11:30 AM, far before the school ends (2:20 PM). Check the time."]);
  });

  it("says nothing of a box that is empty", () => {
    expect(warn("", "")).toEqual([]);
  });
});
