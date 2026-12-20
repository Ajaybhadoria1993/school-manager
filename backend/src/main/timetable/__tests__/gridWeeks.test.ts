import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { addColleague } from "../../../test/schools";
import { addClass, addSubject, addTeacher, addTiming, auth, saveAllotments, timetableSchool } from "../../../test/timetable";
import { Timetable } from "../models/Timetable";
import { weekOfDate } from "../time";

/**
 * A class has one timetable for Week 1 and, when the school wants it, its own for Week 2, 3 and 4 (2026-12-06). A week with none of its own
 * follows Week 1. Week 1 is a school week (Monday to Sunday) whose Monday falls on the 1st to the 7th of a month, Week 2 the 8th to the 14th,
 * Week 3 the 15th to the 21st, Week 4 the 22nd on.
 */
const api = "/api/v1/timetable/grid";
const get = (token: string, unit: { classId: string; sectionId: string | null }, week?: number) =>
  request(app).get(`${api}?classId=${unit.classId}&sectionId=${unit.sectionId ?? "none"}${week ? `&week=${week}` : ""}`).set(auth(token));
const put = (token: string, unit: { classId: string; sectionId: string | null }, cells: object[], week?: number) => request(app).put(api).set(auth(token)).send({ ...unit, cells, ...(week ? { week } : {}) });
const cell = (day: number, period: number, subjectId: string) => ({ day, period, lessons: [{ subjectId }] });
const subjectsOf = (res: request.Response) => (res.body.data.cells as { day: number; period: number; lessons: { subjectId: string }[] }[]).map((c) => `${c.day}-${c.period}-${c.lessons[0].subjectId}`);

async function ready() {
  const s = await timetableSchool();
  const class5 = await addClass(s.token, "Class 5", ["A", "B"]);
  await addTiming(s.token);
  const maths = await addSubject(s.token, "Mathematics");
  const english = await addSubject(s.token, "English");
  const meena = await addTeacher(s.token, "Meena Singh");
  const dev = await addTeacher(s.token, "Dev Patel");
  const a = { classId: class5.id, sectionId: class5.sections[0].id };
  const b = { classId: class5.id, sectionId: class5.sections[1].id };
  const rows = [
    { subjectId: maths, periodsPerWeek: 6, teacherId: meena },
    { subjectId: english, periodsPerWeek: 5, teacherId: dev },
  ];
  await saveAllotments(s.token, a, rows);
  await saveAllotments(s.token, b, rows);
  return { ...s, a, b, maths, english, meena, dev };
}

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("which week a date is in", () => {
  it("a school week is numbered by the day its Monday falls on: 1-7 is Week 1, 8-14 Week 2, 15-21 Week 3, 22 on Week 4", () => {
    expect(weekOfDate("2026-12-07")).toBe(1);
    expect(weekOfDate("2026-12-14")).toBe(2);
    expect(weekOfDate("2026-12-21")).toBe(3);
    expect(weekOfDate("2026-12-28")).toBe(4);
    expect(weekOfDate("2027-01-04")).toBe(1);
  });

  it("every day of a Monday-to-Sunday week is in the same week, even across a month end", () => {
    expect(weekOfDate("2026-12-13")).toBe(1); // the Sunday of the week of Monday 7th
    expect(weekOfDate("2026-12-09")).toBe(1);
    expect(weekOfDate("2026-12-01")).toBe(4); // Tuesday of the week of Monday 30 Nov
    expect(weekOfDate("2026-12-06")).toBe(4);
  });
});

describe("a class's timetable by week", () => {
  it("is Week 1 unless a week is asked for, and Weeks 2 to 4 follow Week 1 until they are changed", async () => {
    const r = await ready();
    await put(r.token, r.a, [cell(1, 1, r.maths), cell(2, 1, r.english)]);
    const one = await get(r.token, r.a);
    expect(one.body.data.week).toBe(1);
    expect(one.body.data.weeks).toEqual([
      { week: 1, own: true },
      { week: 2, own: false },
      { week: 3, own: false },
      { week: 4, own: false },
    ]);
    const two = await get(r.token, r.a, 2);
    expect(two.body.data.week).toBe(2);
    expect(subjectsOf(two)).toEqual(subjectsOf(one));
  });

  it("a change in Week 2 is kept for Week 2 only, and Week 1 stays as it was", async () => {
    const r = await ready();
    await put(r.token, r.a, [cell(1, 1, r.maths)]);
    const saved = await put(r.token, r.a, [cell(1, 1, r.english)], 2);
    expect(saved.status).toBe(200);
    expect(saved.body.data.week).toBe(2);
    expect(subjectsOf(await get(r.token, r.a, 2))).toEqual([`1-1-${r.english}`]);
    expect(subjectsOf(await get(r.token, r.a, 1))).toEqual([`1-1-${r.maths}`]);
    // Week 3 still follows Week 1.
    expect(subjectsOf(await get(r.token, r.a, 3))).toEqual([`1-1-${r.maths}`]);
    const weeks = (await get(r.token, r.a)).body.data.weeks;
    expect(weeks.map((w: { own: boolean }) => w.own)).toEqual([true, true, false, false]);
  });

  it("a change in Week 1 reaches the weeks that follow it and not the weeks with a timetable of their own", async () => {
    const r = await ready();
    await put(r.token, r.a, [cell(1, 1, r.maths)]);
    await put(r.token, r.a, [cell(1, 1, r.english)], 2);
    await put(r.token, r.a, [cell(1, 2, r.maths)]);
    expect(subjectsOf(await get(r.token, r.a, 3))).toEqual([`1-2-${r.maths}`]);
    expect(subjectsOf(await get(r.token, r.a, 2))).toEqual([`1-1-${r.english}`]);
  });

  it("'Same as Week 1' gives a week its own timetable back up", async () => {
    const r = await ready();
    await put(r.token, r.a, [cell(1, 1, r.maths)]);
    await put(r.token, r.a, [cell(1, 1, r.english)], 2);
    const res = await request(app).delete(`${api}/week?classId=${r.a.classId}&sectionId=${r.a.sectionId}&week=2`).set(auth(r.token));
    expect(res.status).toBe(200);
    expect(subjectsOf(await get(r.token, r.a, 2))).toEqual([`1-1-${r.maths}`]);
    expect((await get(r.token, r.a)).body.data.weeks[1]).toEqual({ week: 2, own: false });
  });

  it("Week 1 cannot be taken back, and a week must be 1 to 4", async () => {
    const r = await ready();
    expect((await request(app).delete(`${api}/week?classId=${r.a.classId}&sectionId=${r.a.sectionId}&week=1`).set(auth(r.token))).status).toBe(400);
    expect((await get(r.token, r.a, 5)).status).toBe(400);
    expect((await put(r.token, r.a, [], 0)).status).toBe(200); // 0 is left out: Week 1
  });

  it("a teacher is in one place at a time within a week, but may be in two places at the same time in two different weeks", async () => {
    const r = await ready();
    await put(r.token, r.a, [cell(1, 1, r.maths)]); // Meena: 5-A, Week 1, Monday period 1
    // 5-A's Week 2 follows Week 1, so Meena is in 5-A then too: 5-B cannot have her in Week 2 until 5-A's Week 2 is its own.
    expect((await put(r.token, r.b, [cell(1, 1, r.maths)], 2)).status).toBe(409);
    expect((await put(r.token, r.a, [cell(1, 1, r.english)], 2)).status).toBe(200);
    // Now Week 2 is another week for 5-A: no clash.
    expect((await put(r.token, r.b, [cell(1, 1, r.maths)], 2)).status).toBe(200);
    // ... and in Week 1 it clashes.
    const clash = await put(r.token, r.b, [cell(1, 1, r.maths)], 1);
    expect(clash.status).toBe(409);
    expect(clash.body.code).toBe("TIMETABLE_CLASHES");
  });

  it("a Week 1 change that would put a teacher in two places in a week that follows it is refused", async () => {
    const r = await ready();
    await put(r.token, r.b, [cell(1, 1, r.maths)], 3); // 5-B has Meena Monday period 1 in Week 3
    const clash = await put(r.token, r.a, [cell(1, 1, r.maths)]); // 5-A follows Week 1 in Week 3, so Meena would be in both
    expect(clash.status).toBe(409);
    expect(clash.body.message).toMatch(/Week 3/);
    expect(subjectsOf(await get(r.token, r.a, 1))).toEqual([]);
  });

  it("is live for the class as soon as it is saved, and a teacher reads the week asked for", async () => {
    const r = await ready();
    const teacher = await addColleague(r.tenantId, "teacher");
    expect((await get(teacher, r.a, 2)).status).toBe(404);
    await put(r.token, r.a, [cell(1, 1, r.maths)]);
    await put(r.token, r.a, [cell(1, 1, r.english)], 2);
    expect(subjectsOf(await get(teacher, r.a, 2))).toEqual([`1-1-${r.english}`]);
    expect(subjectsOf(await get(teacher, r.a, 1))).toEqual([`1-1-${r.maths}`]);
    expect(await Timetable.countDocuments({ tenantId: r.tenantId, week: 2 })).toBe(1);
  });
});

/** 2026-12-19: the admin's page says "periods this week", so it must be the week the date is in, not always Week 1. */
describe("a teacher's week as the admin sees it", () => {
  afterEach(() => vi.useRealTimers());

  it("is the timetable of the week today is in", async () => {
    // Wednesday 16 December 2026: its Monday is the 14th, so Week 2.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-16T10:00:00+05:30"));
    const r = await ready();
    await put(r.token, r.a, [cell(1, 1, r.maths)]);
    await put(r.token, r.a, [cell(1, 1, r.maths), cell(1, 2, r.maths)], 2);
    const res = await request(app).get(`/api/v1/timetable/teachers/${r.meena}`).set(auth(r.token));
    expect(res.status).toBe(200);
    expect((res.body.data.lessons as { period: number }[]).map((l) => l.period)).toEqual([1, 2]);
  });
});
