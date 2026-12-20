import { describe, expect, it } from "vitest";
import { followSchool, type WeekPlan, type DayPlan } from "../schoolWeek";
import { DEFAULT_SETUP, generateDay, type DaySetup } from "../timings";
import type { Slot } from "../../types";

/** A ticked class or department follows the school's times (2026-12-19): each of its days as the school's day, up to as many periods as it has. */
const USUAL: DaySetup = { ...DEFAULT_SETUP, start: "08:30", arrivalMinutes: 15, assemblyMinutes: 20, periodLengths: { 3: 35, 5: 45 }, lunchStart: "11:00", lunchEnd: "11:20" };
const SHORT: DaySetup = { ...DEFAULT_SETUP, periods: 4, lunchStart: null, lunchEnd: null };
const plan = (saturday: DayPlan["mode"] = "usual"): WeekPlan => ({
  usual: USUAL,
  days: Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((d) => [d, d === 7 ? { mode: "off", setup: USUAL } : d === 6 ? { mode: saturday, setup: SHORT } : { mode: "usual", setup: USUAL }])),
});
const own = (periods: number, days: number[] = [1, 2, 3, 4, 5, 6]) => ({
  days,
  slots: Array.from({ length: periods }, (): Slot => ({ kind: "period", label: "", start: "09:00", end: "09:30" })),
});
const times = (rows: Slot[]) => rows.map((s) => `${s.kind} ${s.start}-${s.end}`);
const periods = (rows: Slot[]) => rows.filter((s) => s.kind === "period").length;

describe("followSchool", () => {
  it("is the school's day, assembly and lunch too, up to the timing's own number of periods", () => {
    const days = followSchool([own(5)], plan());
    expect(days.map((d) => d.day)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(times(days[0].slots)).toEqual(["break 08:30-08:45", "break 08:45-09:05", "period 09:05-09:45", "period 09:45-10:25", "period 10:25-11:00", "lunch 11:00-11:20", "period 11:20-12:00", "period 12:00-12:45"]);
  });

  it("with more periods than the school has, goes on at the school's usual length", () => {
    const [monday] = followSchool([own(9, [1])], plan());
    expect(periods(monday.slots)).toBe(9);
    expect(monday.slots.slice(0, -1)).toEqual(generateDay(USUAL).slots);
  });

  it("a day the school keeps shorter is followed too, with no more periods than the school has that day", () => {
    const days = followSchool([own(6)], plan("own"));
    expect(periods(days[0].slots)).toBe(6);
    expect(days[5].day).toBe(6);
    expect(days[5].slots).toEqual(generateDay(SHORT).slots);
  });

  it("a day the school is closed is left out", () => {
    expect(followSchool([own(5)], plan("off")).map((d) => d.day)).toEqual([1, 2, 3, 4, 5]);
    expect(followSchool([own(2, [7])], plan())).toEqual([]);
  });

  it("with several timings, each day keeps the number of periods of the one that covers it; extra days take the main one's", () => {
    const days = followSchool([own(5, [1, 2, 3, 4]), own(3, [5])], plan(), [6]);
    expect(days.map((d) => periods(d.slots))).toEqual([5, 5, 5, 5, 3, 5]);
  });
});
