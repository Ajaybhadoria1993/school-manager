import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { clock } from "../../../utils/clock";
import { classroomSchool } from "../../../test/classroom";
import { addTiming, auth } from "../../../test/timetable";

/**
 * Teacher timings (2026-12-04, user: "teacher jaldi nahi jaati ... admin side teacher timing, default school ki timing do, magar kisi department ke
 * teacher baad mein jaate hain ya pre-school ke jaldi jaate hain to wahan se manage ho jaye"). A department's teachers may come and leave at hours of
 * their own; it changes only what a teacher's Time table (and home) shows. Today is Tuesday 10 November 2026.
 */
const TODAY = "2026-11-10";
const API = "/api/v1";
const BASE = `${API}/timetable/teacher-timings`;
const WEEKDAYS = [1, 2, 3, 4, 5];

interface Row {
  kind: string;
  period: number | null;
  start: string;
  end: string;
  lessons: unknown[];
}
const periodsIn = (rows: Row[]) => rows.filter((r) => r.kind === "period").map((r) => r.period);

/** Class 5 - A in Junior, Class 1 in Senior; Dev teaches Class 5's English (Tuesday period 2), published. The school: eight periods, Monday to Friday. */
async function ready() {
  const s = await classroomSchool();
  await addTiming(s.token);
  const department = async (name: string, classId: string) => (await request(app).post(`${API}/academics/departments/assign`).set(auth(s.token)).send({ name, classIds: [classId] })).body.data.department.id as string;
  const junior = await department("Junior", s.a.classId);
  const senior = await department("Senior", s.one.classId);
  const saved = await request(app).put(`${API}/timetable/grid`).set(auth(s.token)).send({ ...s.a, cells: [{ day: 2, period: 2, lessons: [{ subjectId: s.english }] }] });
  expect(saved.status, JSON.stringify(saved.body)).toBe(200);
  expect((await request(app).post(`${API}/timetable/grid/publish`).set(auth(s.token)).send(s.a)).status).toBe(200);
  const list = async () => (await request(app).get(BASE).set(auth(s.token))).body.data;
  const set = (departmentId: string, body: object, token: string = s.token) => request(app).put(`${BASE}/${departmentId}`).set(auth(token)).send(body);
  const remove = (departmentId: string) => request(app).delete(`${BASE}/${departmentId}`).set(auth(s.token));
  const week = async () => (await request(app).get(`${API}/timetable/my-week`).set(auth(s.tokens.dev))).body.data;
  return { s, junior, senior, list, set, remove, week };
}

beforeEach(async () => {
  await seedSuperAdmin();
  vi.spyOn(clock, "now").mockReturnValue(new Date(`${TODAY}T08:45:00+05:30`));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("teacher timings", () => {
  it("is the school's time for every department until one is given its own", async () => {
    const { junior, senior, list, week } = await ready();
    const got = await list();
    expect(got.school).toEqual({ start: expect.any(String), end: expect.any(String) });
    expect(got.days).toEqual(WEEKDAYS);
    expect(got.departments.map((d: { departmentId: string; name: string; timing: unknown }) => [d.departmentId, d.name, d.timing])).toEqual(expect.arrayContaining([[junior, "Junior", null], [senior, "Senior", null]]));
    const mine = await week();
    expect(periodsIn(mine.days[1].rows)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(mine.today.hours).toBeUndefined();
  });

  it("says when each department's classes are at school, day by day, so the window can warn", async () => {
    const { s, junior, senior, list } = await ready();
    const before = await list();
    const of = (got: { departments: { departmentId: string; classHours: unknown }[] }, id: string) => got.departments.find((d) => d.departmentId === id)!.classHours;
    expect(of(before, junior)).toEqual(WEEKDAYS.map((day) => ({ day, ...before.school })));
    // Class 5 keeps hours of its own on Monday: that is Junior's class time that day.
    const own = await request(app).put(`${API}/timetable/class-day`).set(auth(s.token)).send({ classId: s.a.classId, days: [{ day: 1, slots: [{ kind: "period", start: "08:30", end: "09:10" }] }], removeLessons: true });
    expect(own.status, JSON.stringify(own.body)).toBe(200);
    const after = await list();
    expect(of(after, junior)).toEqual([{ day: 1, start: "08:30", end: "09:10" }, ...WEEKDAYS.slice(1).map((day) => ({ day, ...before.school }))]);
    expect(of(after, senior)).toEqual(of(before, senior));
  });

  it("a department whose teachers leave early: the week stops there, the periods keep the school's numbers, and says the time", async () => {
    const { s, junior, set, week } = await ready();
    const res = await set(junior, { start: "08:15", end: "11:40", days: WEEKDAYS });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.departments.find((d: { departmentId: string }) => d.departmentId === junior).timing).toEqual({ start: "08:15", end: "11:40", days: WEEKDAYS });

    const mine = await week();
    expect(periodsIn(mine.days[1].rows)).toEqual([1, 2, 3, 4]);
    expect(mine.days[1].hours).toEqual({ start: "08:15", end: "11:40" });
    expect(periodsIn(mine.today.rows)).toEqual([1, 2, 3, 4]);
    expect(mine.today.hours).toEqual({ start: "08:15", end: "11:40" });
    // The date arrows on their home read the same.
    const day = (await request(app).get(`${API}/timetable/my-day?date=2026-11-11`).set(auth(s.tokens.dev))).body.data;
    expect(periodsIn(day.rows)).toEqual([1, 2, 3, 4]);
  });

  it("a teacher who comes later has no free period before they come, up to their first lesson", async () => {
    const { junior, set, week } = await ready();
    await set(junior, { start: "09:10", end: "14:20", days: WEEKDAYS });
    const tuesday = (await week()).days[1];
    // Period 2 is their lesson (09:10): they come for it. Period 1 is before they come.
    expect(periodsIn(tuesday.rows).slice(0, 2)).toEqual([2, 3]);
  });

  it("will not send a teacher home before a lesson of theirs, nor have them come after one (2026-12-24)", async () => {
    const { junior, set, list } = await ready();
    const got = (await list()).departments.find((d: { departmentId: string }) => d.departmentId === junior);
    expect(got.lessonHours).toEqual([{ day: 2, first: expect.objectContaining({ label: expect.any(String), start: "09:10", end: "09:50" }), last: expect.objectContaining({ start: "09:10", end: "09:50" }) }]);
    const leaves = await set(junior, { start: "08:15", end: "09:30", days: WEEKDAYS });
    expect(leaves.status).toBe(409);
    expect(leaves.body.code).toBe("TEACHER_HAS_LESSONS");
    expect(leaves.body.message).toMatch(/ has .* on Tuesday till 9:50 AM: set the leaving time after 9:50 AM, or take that period out of the timetable$/);
    const comes = await set(junior, { start: "09:30", end: "14:20", days: WEEKDAYS });
    expect(comes.status).toBe(409);
    expect(comes.body.message).toMatch(/ on Tuesday from 9:10 AM: set the coming time before 9:10 AM, or take that period out of the timetable$/);
    // Nothing was saved; a day without the lesson, or hours that hold it, are fine.
    expect((await list()).departments.find((d: { departmentId: string }) => d.departmentId === junior).timing).toBeNull();
    expect((await set(junior, { start: "08:15", end: "09:30", days: [1, 3, 4, 5] })).status).toBe(200);
    expect((await set(junior, { start: "09:10", end: "09:50", days: WEEKDAYS })).status).toBe(200);
  });

  it("only on the days chosen; the other days are the school's", async () => {
    const { junior, set, week } = await ready();
    await set(junior, { start: "08:15", end: "11:40", days: [2] });
    const mine = await week();
    expect(periodsIn(mine.days[1].rows)).toEqual([1, 2, 3, 4]);
    expect(periodsIn(mine.days[2].rows)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(mine.days[2].hours).toBeUndefined();
  });

  it("a teacher of two departments has the longer time of the two", async () => {
    const { s, junior, senior, set, week } = await ready();
    const given = await request(app).put(`${API}/subjects/allotments`).set(auth(s.token)).send({ ...s.one, rows: [{ subjectId: s.english, periodsPerWeek: 4, teacherId: s.dev }] });
    expect(given.status, JSON.stringify(given.body)).toBe(200);
    await set(junior, { start: "08:15", end: "11:40", days: WEEKDAYS });
    // Senior has none of its own, so the school's: the whole day.
    expect(periodsIn((await week()).days[1].rows)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    await set(senior, { start: "09:00", end: "12:20", days: WEEKDAYS });
    expect((await week()).days[1].hours).toEqual({ start: "08:15", end: "12:20" });
  });

  it("goes back to the school's time when taken away", async () => {
    const { junior, set, remove, list, week } = await ready();
    await set(junior, { start: "08:15", end: "11:40", days: WEEKDAYS });
    const res = await remove(junior);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((await list()).departments.every((d: { timing: unknown }) => d.timing === null)).toBe(true);
    expect(periodsIn((await week()).days[1].rows)).toHaveLength(8);
  });

  it("refuses a leaving time before the coming time, no day, a department that is not there, and a teacher", async () => {
    const { s, junior, set } = await ready();
    const early = await set(junior, { start: "12:00", end: "09:00", days: WEEKDAYS });
    expect(early.status).toBe(400);
    expect(early.body.details[0]).toMatchObject({ path: "end", message: "The leaving time must be after the coming time" });
    expect((await set(junior, { start: "08:00", end: "12:00", days: [] })).body.details[0].message).toBe("Choose at least one day");
    expect((await set("64b64b64b64b64b64b64b64b", { start: "08:00", end: "12:00", days: WEEKDAYS })).status).toBe(404);
    expect((await set(junior, { start: "08:00", end: "12:00", days: WEEKDAYS }, s.tokens.dev)).status).toBe(403);
  });
});
