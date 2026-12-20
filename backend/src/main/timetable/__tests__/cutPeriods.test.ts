import { describe, it, expect } from "vitest";
import { Types } from "mongoose";
import { BellSchedule } from "../models/BellSchedule";
import { markCutPeriods } from "../services/cutPeriods";

/**
 * Timings saved before a period cut by the lunch or a break remembered its length (`fullMinutes`, 2026-12-19): the one-off script gives
 * those periods the day's usual length, so moving the lunch later gives them their minutes back.
 */

const CUTOFF = new Date("2026-12-19T00:00:00+05:30");
const period = (start: number, end: number, more: object = {}) => ({ kind: "period", label: "", start, end, ...more });
const lunch = (start: number, end: number) => ({ kind: "lunch", label: "Lunch", start, end });
/** 40, 40, then 15 before the lunch, then 40. */
const CUT = [period(480, 520), period(520, 560), period(560, 575), lunch(575, 605), period(605, 645)];

async function saved(name: string, slots: object[], updatedAt = new Date("2026-12-01T10:00:00Z")) {
  const tenantId = new Types.ObjectId();
  await BellSchedule.collection.insertOne({ tenantId, name, nameKey: name.toLowerCase(), days: [1], scope: "all", classIds: [], departmentId: null, slots, createdAt: updatedAt, updatedAt });
  return async () => (await BellSchedule.collection.findOne({ tenantId }))!.slots as { end: number; fullMinutes?: number }[];
}

describe("Marking the periods that were cut short before their length was remembered", () => {
  it("gives a short period before the lunch the day's usual length, changes no time, and leaves the others alone", async () => {
    const read = await saved("Regular", CUT);
    expect(await markCutPeriods(CUTOFF)).toEqual(["Regular: 1"]);
    const slots = await read();
    expect(slots.map((s) => s.fullMinutes)).toEqual([undefined, undefined, 40, undefined, undefined]);
    expect(slots.map((s) => s.end)).toEqual(CUT.map((s) => s.end));
  });

  it("does nothing the second time", async () => {
    await saved("Regular", CUT);
    await markCutPeriods(CUTOFF);
    expect(await markCutPeriods(CUTOFF)).toEqual([]);
  });

  it("leaves a short last period, and a short period followed by another period, as they are", async () => {
    const read = await saved("Regular", [period(480, 520), period(520, 540), period(540, 580), period(580, 600)]);
    expect(await markCutPeriods(CUTOFF)).toEqual([]);
    expect((await read()).every((s) => s.fullMinutes === undefined)).toBe(true);
  });

  it("leaves a timing saved since then: a short period there is one the school chose", async () => {
    const read = await saved("Regular", CUT, new Date("2026-12-20T10:00:00Z"));
    expect(await markCutPeriods(CUTOFF)).toEqual([]);
    expect((await read())[2].fullMinutes).toBeUndefined();
  });
});
