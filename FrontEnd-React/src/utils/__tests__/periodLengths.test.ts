import { describe, expect, it } from "vitest";
import { dayProblem } from "../schoolWeek";
import { deptProblem, endMessage, hoursClash, hoursFromRows, hoursRows, withHoursPeriodLength, type Hours } from "../departmentDay";
import { breakClash, clashMessage, generateDay, setupFromSlots, withPeriodLength, type DaySetup } from "../timings";

const SETUP: DaySetup = { start: "08:30", periodMinutes: 40, periods: 8, assemblyMinutes: 0, lunchStart: "10:30", lunchEnd: "11:00", breakStart: null, breakEnd: null };
const periodTimes = (setup: DaySetup) => generateDay(setup).slots.filter((s) => s.kind === "period").map((s) => `${s.start}-${s.end}`);
const firstThree35 = [1, 2, 3].reduce((day, period) => withPeriodLength(day, period, 35), SETUP);

describe("each period can have its own time (2026-12-19, owner: fully custom timing)", () => {
  it("first three of 35 minutes, the rest the usual 40; the lunch stays after Period 3", () => {
    expect(periodTimes(firstThree35).slice(0, 5)).toEqual(["08:30-09:05", "09:05-09:40", "09:40-10:15", "10:45-11:25", "11:25-12:05"]);
    expect(firstThree35).toMatchObject({ lunchStart: "10:15", lunchEnd: "10:45", periodLengths: { 1: 35, 2: 35, 3: 35 } });
    expect(generateDay(firstThree35).notes).toEqual([]);
    expect(dayProblem(firstThree35)).toBeUndefined();
  });

  it("a period after the lunch leaves the lunch where it is", () => {
    expect(withPeriodLength(SETUP, 5, 50)).toMatchObject({ lunchStart: "10:30", lunchEnd: "11:00", periodLengths: { 5: 50 } });
  });

  it("back to the usual length, the period is no longer its own", () => {
    const back = [1, 2, 3].reduce((day, period) => withPeriodLength(day, period, 40), firstThree35);
    expect(back).toEqual(SETUP);
    expect("periodLengths" in back).toBe(false);
  });

  it("a saved day with its own lengths is read back as it was", () => {
    expect(setupFromSlots(generateDay(firstThree35).slots)).toEqual(firstThree35);
  });
});

describe("a lunch or an end inside a period is allowed: that period is just shorter (2026-12-19)", () => {
  const early: DaySetup = { ...SETUP, lunchStart: "10:15", lunchEnd: "10:50" };

  it("is said, with the way to move the lunch, and does not stop Save", () => {
    expect(clashMessage(breakClash(early)!)).toBe("Period 3 is 25 min because lunch starts at 10:15 AM.");
    expect(dayProblem(early)).toBeUndefined();
    // The lunch cut it: that is not read back as a time of its own.
    expect(setupFromSlots(generateDay(early).slots)).toMatchObject({ lunchStart: "10:15" });
    expect(setupFromSlots(generateDay(early).slots).periodLengths).toBeUndefined();
  });

  it("changing the period a lunch cut short puts the lunch right after it", () => {
    expect(withPeriodLength(early, 3, 35)).toMatchObject({ lunchStart: "10:25", lunchEnd: "11:00" });
  });

  const hours = (over: Partial<Hours>): Hours => ({ start: "09:00", end: "12:00", lunchStart: null, lunchEnd: null, ...over });

  it("a day of hours may end inside a period", () => {
    expect(endMessage(hoursClash(hours({}), 40).end!)).toBe("Period 5 is 20 min because classes end at 12:00 PM.");
    expect(deptProblem({ kind: "hours", hours: hours({}) }, 40)).toBeUndefined();
  });

  it("a few minutes too short for a period go to the last one, so classes end when they were said to", () => {
    expect(hoursRows(hours({ end: "09:45" }), 40)!.map((r) => `${r.start}-${r.end}`)).toEqual(["09:00-09:45"]);
    expect(endMessage(hoursClash(hours({ end: "09:45" }), 40).end!)).toBe("The last period runs to 9:45 AM, when classes end.");
  });
});

describe("a period cut by the lunch is not read back as a time of its own (2026-12-19)", () => {
  const periodsOf = (setup: DaySetup) => generateDay(setup).slots.filter((s) => s.kind === "period");

  it("keeps its full length, so it grows back when the lunch is moved", () => {
    const cut = generateDay({ ...SETUP, lunchStart: "10:20", lunchEnd: "10:50" });
    expect(cut.slots[2]).toMatchObject({ start: "09:50", end: "10:20", fullMinutes: 40 });
    const back = setupFromSlots(cut.slots);
    expect(back.periodLengths).toBeUndefined();
    expect(periodsOf({ ...back, lunchStart: "10:30", lunchEnd: "11:00" })[2]).toMatchObject({ start: "09:50", end: "10:30" });
  });

  it("a period with a time of its own that is cut keeps that time", () => {
    const cut = generateDay({ ...SETUP, periodLengths: { 3: 45 }, lunchStart: "10:20", lunchEnd: "10:50" });
    expect(setupFromSlots(cut.slots).periodLengths).toEqual({ 3: 45 });
  });

  it("a period of its own length that ends right at the lunch is still its own", () => {
    const rows = generateDay(withPeriodLength(SETUP, 3, 35)).slots;
    expect(setupFromSlots(rows).periodLengths).toEqual({ 3: 35 });
  });
});

describe("a day set by hours (Pre-Primary): each period can have its own time too (2026-12-19)", () => {
  // Classes 9:45 to 12:30 with lunch 11:45: three periods of 40, the lunch, and what is left (25 minutes).
  const DAY: Hours = { start: "09:45", end: "12:30", lunchStart: "11:45", lunchEnd: "12:05", periodMinutes: 40 };
  const times = (hours: Hours) => hoursRows(hours, 40)!.filter((s) => s.kind === "period").map((s) => `${s.start}-${s.end}`);
  const change = (period: number, minutes: number) => withHoursPeriodLength(DAY, 40, period, minutes);

  it("a shorter period brings the ones after it, the lunch and the end of school that much sooner", () => {
    expect(change(1, 30)).toMatchObject({ end: "12:20", lunchStart: "11:35", lunchEnd: "11:55", periodLengths: { 1: 30 } });
    expect(times(change(1, 30))).toEqual(["09:45-10:15", "10:15-10:55", "10:55-11:35", "11:55-12:20"]);
  });

  it("the last period, cut by the end of school, is given its time by ending school later", () => {
    expect(change(4, 40)).toMatchObject({ end: "12:45", lunchStart: "11:45" });
    expect(change(4, 40).periodLengths).toBeUndefined();
    expect(change(4, 55)).toMatchObject({ end: "13:00", periodLengths: { 4: 55 } });
    expect(times(change(4, 55))).toHaveLength(4);
  });

  it("is read back from the rows as it was set; the period the end of school cut is not a time of its own", () => {
    for (const hours of [change(1, 30), change(2, 50), change(4, 55), DAY]) {
      const back = hoursFromRows(hoursRows(hours, 40)!);
      expect(back.periodLengths).toEqual(hours.periodLengths);
      expect(hoursRows(back, 40)).toEqual(hoursRows(hours, 40));
    }
  });

  it("giving the usual time back puts the day as it was", () => {
    expect(withHoursPeriodLength(change(2, 30), 40, 2, 40)).toEqual(DAY);
  });
});
