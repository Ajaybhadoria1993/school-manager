import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { clock } from "../../../utils/clock";
import { classroomSchool } from "../../../test/classroom";
import { addTiming, auth } from "../../../test/timetable";

/**
 * A teacher's own periods (2026-12-03, user: "use kon kon si class m kon kon s subject kitne bje pdane aur uska free period ho to wo bhi
 * dikhe"): the classes and subjects they teach, at what time, and the periods they are free. Today is Tuesday 10 November 2026.
 */
const TODAY = "2026-11-10";
const TUESDAY = 2;
const API = "/api/v1";

const week = (token: string) => request(app).get(`${API}/timetable/my-week`).set(auth(token));
const publish = (token: string, unit: object) => request(app).post(`${API}/timetable/grid/publish`).set(auth(token)).send(unit);
const grid = async (token: string, unit: object, cells: object[], extra: object = {}) => {
  const res = await request(app).put(`${API}/timetable/grid`).set(auth(token)).send({ ...unit, cells, ...extra });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
};

interface Row {
  kind: string;
  period: number | null;
  start: string;
  lessons: { label: string; subjectName: string; helper?: true; inPlaceOf?: string; takenBy?: string }[];
}
/** "2 Class 5 English" for each period with a lesson, "1 free" for one without. */
const lines = (rows: Row[]) =>
  rows
    .filter((r) => r.kind === "period")
    .map((r) =>
      r.lessons.length === 0
        ? `${r.period} free`
        : `${r.period} ${r.lessons.map((l) => `${l.label} ${l.subjectName}${l.helper ? " (helper)" : ""}${l.inPlaceOf ? ` for ${l.inPlaceOf}` : ""}${l.takenBy ? ` > ${l.takenBy}` : ""}`).join(", ")}`
    );

/**
 * Class 5, published: Maths (Meena) Tuesday period 1; English (Dev) Tuesday period 2 and Wednesday period 1. Dev is also given Class 1's
 * English, whose timetable is not published.
 */
async function ready() {
  const s = await classroomSchool();
  await addTiming(s.token);
  await grid(s.token, s.a, [
    { day: TUESDAY, period: 1, lessons: [{ subjectId: s.maths }] },
    { day: TUESDAY, period: 2, lessons: [{ subjectId: s.english }] },
    { day: 3, period: 1, lessons: [{ subjectId: s.english }] },
  ]);
  expect((await publish(s.token, s.a)).status).toBe(200);
  const given = await request(app).put(`${API}/subjects/allotments`).set(auth(s.token)).send({ ...s.one, rows: [{ subjectId: s.english, periodsPerWeek: 4, teacherId: s.dev }] });
  expect(given.status, JSON.stringify(given.body)).toBe(200);
  await grid(s.token, s.one, [{ day: TUESDAY, period: 3, lessons: [{ subjectId: s.english }] }]);
  return s;
}

beforeEach(async () => {
  await seedSuperAdmin();
  vi.spyOn(clock, "now").mockReturnValue(new Date(`${TODAY}T08:45:00+05:30`));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("a teacher's own periods", () => {
  it("gives each day's periods with the class and subject they teach then, and the free ones; a draft class is only named", async () => {
    const s = await ready();
    const res = await week(s.tokens.dev);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const mine = res.body.data;
    expect(mine.days.map((d: { name: string }) => d.name)).toEqual(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]);
    const tuesday = mine.days[1];
    expect(tuesday.off).toBe(false);
    expect(lines(tuesday.rows)).toEqual(["1 free", "2 Class 5 English", "3 free", "4 free", "5 free", "6 free", "7 free", "8 free"]);
    expect(tuesday.rows.find((r: Row) => r.kind === "lunch")).toMatchObject({ start: "10:30", end: "11:00", lessons: [] });
    expect(tuesday.rows[1].lessons[0]).toEqual({ classId: s.a.classId, sectionId: s.a.sectionId, label: "Class 5", subjectName: "English", start: "09:10", end: "09:50" });
    expect(mine.today).toMatchObject({ date: TODAY, day: TUESDAY, holiday: null, off: false });
    expect(lines(mine.today.rows)).toEqual(lines(tuesday.rows));
    // In the school's class order, each with the periods in the published week.
    expect(mine.classes).toEqual([
      { classId: s.one.classId, sectionId: null, label: "Class 1", subjects: ["English"], periods: 0, published: false },
      { classId: s.a.classId, sectionId: s.a.sectionId, label: "Class 5", subjects: ["English"], periods: 2, published: true },
    ]);
  });

  it("says today's arrangement: the period put on them for an absent teacher, and who takes theirs", async () => {
    const s = await ready();
    const mark = (teacherId: string) => request(app).put(`${API}/attendance/teachers/${teacherId}/day`).set(auth(s.token)).send({ date: TODAY, status: "absent" });
    const put = (period: number, absentTeacherId: string, substituteTeacherId: string) =>
      request(app).put(`${API}/timetable/arrangements`).set(auth(s.token)).send({ date: TODAY, ...s.a, period, absentTeacherId, substituteTeacherId });
    await mark(s.meena);
    const first = await put(1, s.meena, s.dev);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    const mine = (await week(s.tokens.dev)).body.data;
    expect(lines(mine.today.rows).slice(0, 3)).toEqual(["1 Class 5 Mathematics for Meena Singh", "2 Class 5 English", "3 free"]);
    // The week itself does not change.
    expect(lines(mine.days[1].rows)[0]).toBe("1 free");
    await mark(s.dev);
    expect((await put(2, s.dev, s.kiran)).status).toBe(200);
    expect(lines((await week(s.tokens.dev)).body.data.today.rows)[1]).toBe("2 Class 5 English > Kiran Rao");
  });

  it("says a holiday, and shows a helper teacher as busy with their class", async () => {
    const s = await ready();
    await request(app).post(`${API}/classroom/calendar`).set(auth(s.token)).send({ title: "Founders Day", kind: "holiday", startDate: TODAY });
    expect((await week(s.tokens.dev)).body.data.today).toMatchObject({ holiday: "Founders Day", rows: [] });

    const department = (await request(app).post(`${API}/academics/departments`).set(auth(s.token)).send({ name: "Pre-Primary" })).body.data;
    await request(app).patch(`${API}/academics/classes/${s.class5.id}`).set(auth(s.token)).send({ departmentId: department.id });
    const helper = await request(app).put(`${API}/staff/class-teachers/helper`).set(auth(s.token)).send({ ...s.a, teacherId: s.kiran });
    expect(helper.status, JSON.stringify(helper.body)).toBe(200);
    await grid(s.token, s.a, [{ day: TUESDAY, period: 1, lessons: [{ subjectId: s.english, teacherId: s.meena }] }], { style: "mother" });
    const kiran = (await week(s.tokens.kiran)).body.data;
    expect(lines(kiran.days[1].rows).slice(0, 2)).toEqual(["1 Class 5 English (helper)", "2 free"]);
    expect(kiran.classes).toEqual([{ classId: s.a.classId, sectionId: s.a.sectionId, label: "Class 5", subjects: ["English"], periods: 1, published: true }]);
  });

  it("is for a teacher only, and follows the Permissions page", async () => {
    const s = await ready();
    expect((await week(s.token)).status).toBe(403);
    await request(app).put(`${API}/permissions/teacher`).set(auth(s.token)).send({ permissions: [] });
    expect((await week(s.tokens.dev)).status).toBe(403);
  });
});

describe("one day of a teacher's periods (their home's date arrows)", () => {
  const dayOf = (token: string, date: string) => request(app).get(`${API}/timetable/my-day?date=${date}`).set(auth(token));

  it("gives the periods of the day asked, with that day's arrangement and holiday", async () => {
    const s = await ready();
    const wednesday = await dayOf(s.tokens.dev, "2026-11-11");
    expect(wednesday.status, JSON.stringify(wednesday.body)).toBe(200);
    expect(wednesday.body.data).toMatchObject({ date: "2026-11-11", day: 3, holiday: null, off: false });
    expect(lines(wednesday.body.data.rows).slice(0, 2)).toEqual(["1 Class 5 English", "2 free"]);

    await request(app).put(`${API}/attendance/teachers/${s.meena}/day`).set(auth(s.token)).send({ date: TODAY, status: "absent" });
    const put = await request(app).put(`${API}/timetable/arrangements`).set(auth(s.token)).send({ date: TODAY, ...s.a, period: 1, absentTeacherId: s.meena, substituteTeacherId: s.dev });
    expect(put.status, JSON.stringify(put.body)).toBe(200);
    expect(lines((await dayOf(s.tokens.dev, TODAY)).body.data.rows)[0]).toBe("1 Class 5 Mathematics for Meena Singh");
    // The Tuesday before had no arrangement.
    expect(lines((await dayOf(s.tokens.dev, "2026-11-03")).body.data.rows).slice(0, 2)).toEqual(["1 free", "2 Class 5 English"]);

    await request(app).post(`${API}/classroom/calendar`).set(auth(s.token)).send({ title: "Founders Day", kind: "holiday", startDate: "2026-11-12" });
    expect((await dayOf(s.tokens.dev, "2026-11-12")).body.data).toMatchObject({ date: "2026-11-12", holiday: "Founders Day", rows: [] });
  });

  it("needs a real date, is for a teacher only, and follows the Permissions page", async () => {
    const s = await ready();
    expect((await request(app).get(`${API}/timetable/my-day`).set(auth(s.tokens.dev))).status).toBe(400);
    expect((await dayOf(s.tokens.dev, "2026-13-45")).status).toBe(400);
    expect((await dayOf(s.token, TODAY)).status).toBe(403);
    await request(app).put(`${API}/permissions/teacher`).set(auth(s.token)).send({ permissions: [] });
    expect((await dayOf(s.tokens.dev, TODAY)).status).toBe(403);
  });
});
