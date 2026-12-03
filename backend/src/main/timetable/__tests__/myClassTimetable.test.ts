import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { clock } from "../../../utils/clock";
import { classroomSchool } from "../../../test/classroom";
import { addTiming, auth, REGULAR_DAY } from "../../../test/timetable";

/**
 * My class's timetable (2026-12-03): a teacher who holds a post in a class (class teacher, Mother teacher or helper teacher) sees what the
 * class studies, when, with whom, and who is taking each period today. Today is Tuesday 10 November 2026.
 */
const TODAY = "2026-11-10";
const TUESDAY = 2;
const API = "/api/v1";

const mine = (token: string) => request(app).get(`${API}/timetable/my-class`).set(auth(token));
const publish = (token: string, unit: object) => request(app).post(`${API}/timetable/grid/publish`).set(auth(token)).send(unit);

/** Class 5 - A with a week: Mathematics (Meena) in period 1 and English (Dev) in period 2 on Tuesday. Not published unless asked. */
async function ready(options: { published?: boolean } = { published: true }) {
  const s = await classroomSchool();
  await addTiming(s.token);
  const cells = [
    { day: TUESDAY, period: 1, lessons: [{ subjectId: s.maths }] },
    { day: TUESDAY, period: 2, lessons: [{ subjectId: s.english }] },
    { day: 3, period: 1, lessons: [{ subjectId: s.english }] },
  ];
  const saved = await request(app).put(`${API}/timetable/grid`).set(auth(s.token)).send({ ...s.a, cells });
  expect(saved.status, JSON.stringify(saved.body)).toBe(200);
  if (options.published) expect((await publish(s.token, s.a)).status).toBe(200);
  return s;
}

const todayLines = (item: { today: { lessons: { period: number; subjectName: string; teacherName: string | null; substitute?: { name: string } }[] } }) =>
  item.today.lessons.map((l) => `${l.period} ${l.subjectName} ${l.teacherName}${l.substitute ? ` > ${l.substitute.name}` : ""}`);

beforeEach(async () => {
  await seedSuperAdmin();
  vi.spyOn(clock, "now").mockReturnValue(new Date(`${TODAY}T08:45:00+05:30`));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("My class's timetable", () => {
  it("gives the class teacher the class's week, what it studies with whom, and today's lessons", async () => {
    const s = await ready();
    const res = await mine(s.tokens.meena);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const [item] = res.body.data.items;
    expect(item).toMatchObject({ classId: s.a.classId, sectionId: s.a.sectionId, label: "Class 5 - A", post: "class_teacher", classTeacher: { name: "Meena Singh" }, helper: null, motherWay: false });
    expect(item.week.days.map((d: { name: string }) => d.name)).toEqual(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]);
    expect(item.week.cells).toHaveLength(3);
    // Each subject with its teacher and the periods it has in the week.
    expect(item.subjects).toEqual([
      { subjectId: s.maths, name: "Mathematics", teacherName: "Meena Singh", periods: 1, days: [TUESDAY] },
      { subjectId: s.english, name: "English", teacherName: "Dev Patel", periods: 2, days: [TUESDAY, 3] },
    ]);
    expect(item.today).toMatchObject({ date: TODAY, day: TUESDAY, off: null, special: null });
    expect(item.today.slots[0]).toMatchObject({ kind: "period", period: 1, start: "08:30", end: "09:10" });
    expect(todayLines(item)).toEqual(["1 Mathematics Meena Singh", "2 English Dev Patel"]);
    // Only the people who teach this class, with nothing but their names.
    expect(item.week.teachers.map((t: object) => Object.keys(t).sort())).toEqual([["id", "name"], ["id", "name"]]);
    expect(item.week.teachers.map((t: { name: string }) => t.name).sort()).toEqual(["Dev Patel", "Meena Singh"]);
  });

  it("gives nothing of the week until the school has published it", async () => {
    const s = await ready({ published: false });
    const [item] = (await mine(s.tokens.meena)).body.data.items;
    expect(item).toMatchObject({ label: "Class 5 - A", week: null, subjects: [], today: null });
  });

  it("says who the school put in for a period today", async () => {
    const s = await ready();
    const marked = await request(app).put(`/api/v1/attendance/teachers/${s.dev}/day`).set(auth(s.token)).send({ date: TODAY, status: "absent" });
    expect(marked.status, JSON.stringify(marked.body)).toBe(200);
    const put = await request(app).put(`${API}/timetable/arrangements`).set(auth(s.token)).send({ date: TODAY, ...s.a, period: 2, absentTeacherId: s.dev, substituteTeacherId: s.kiran });
    expect(put.status, JSON.stringify(put.body)).toBe(200);
    const [item] = (await mine(s.tokens.meena)).body.data.items;
    expect(todayLines(item)).toEqual(["1 Mathematics Meena Singh", "2 English Dev Patel > Kiran Rao"]);
  });

  it("says there are no classes on a holiday, and on a day the class does not come to school", async () => {
    const s = await ready();
    const holiday = await request(app).post(`${API}/classroom/calendar`).set(auth(s.token)).send({ title: "Founders Day", kind: "holiday", startDate: TODAY });
    expect(holiday.status, JSON.stringify(holiday.body)).toBe(201);
    let [item] = (await mine(s.tokens.meena)).body.data.items;
    expect(item.today).toMatchObject({ off: "Founders Day", slots: [], lessons: [] });

    // Sunday.
    vi.spyOn(clock, "now").mockReturnValue(new Date("2026-11-15T09:00:00+05:30"));
    [item] = (await mine(s.tokens.meena)).body.data.items;
    expect(item.today).toMatchObject({ day: 7, off: "No classes today", slots: [], lessons: [] });
    // The week itself stays.
    expect(item.week.cells).toHaveLength(3);
  });

  it("follows a special day's timing: only the periods it has", async () => {
    const s = await ready();
    const special = await request(app).post(`${API}/timetable/special-days`).set(auth(s.token)).send({ date: TODAY, title: "PTM", classIds: [], slots: REGULAR_DAY.slice(0, 1) });
    expect(special.status, JSON.stringify(special.body)).toBe(201);
    const [item] = (await mine(s.tokens.meena)).body.data.items;
    expect(item.today).toMatchObject({ off: null, special: "PTM" });
    expect(item.today.slots).toHaveLength(1);
    expect(todayLines(item)).toEqual(["1 Mathematics Meena Singh"]);
  });

  it("is for the helper teacher too, and says Mother teacher where the week is kept that way", async () => {
    const s = await classroomSchool();
    const department = (await request(app).post(`${API}/academics/departments`).set(auth(s.token)).send({ name: "Pre-Primary" })).body.data;
    await request(app).patch(`${API}/academics/classes/${s.class5.id}`).set(auth(s.token)).send({ departmentId: department.id });
    await addTiming(s.token);
    await request(app).put(`${API}/staff/class-teachers/helper`).set(auth(s.token)).send({ ...s.a, teacherId: s.kiran });
    const cells = [{ day: TUESDAY, period: 1, lessons: [{ subjectId: s.english, teacherId: s.meena }] }];
    const saved = await request(app).put(`${API}/timetable/grid`).set(auth(s.token)).send({ ...s.a, cells, style: "mother" });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect((await publish(s.token, s.a)).status).toBe(200);

    const [item] = (await mine(s.tokens.kiran)).body.data.items;
    expect(item).toMatchObject({ post: "helper_teacher", motherWay: true, classTeacher: { name: "Meena Singh" }, helper: { name: "Kiran Rao" } });
    expect(todayLines(item)).toEqual(["1 English Meena Singh"]);
    // Of this week it has the one period: its teacher is the one in the week, not the subject's usual one.
    expect(item.subjects.find((x: { name: string }) => x.name === "English")).toMatchObject({ teacherName: "Meena Singh", periods: 1 });
    expect((await mine(s.tokens.meena)).body.data.items[0].post).toBe("mother_teacher");
  });

  it("is nothing for a teacher with no class, refused to others, and follows the Permissions page", async () => {
    const s = await ready();
    expect((await mine(s.tokens.dev)).body.data.items).toEqual([]);
    expect((await mine(s.token)).status).toBe(403);
    const off = await request(app).put(`${API}/permissions/teacher`).set(auth(s.token)).send({ permissions: [] });
    expect(off.status, JSON.stringify(off.body)).toBe(200);
    expect((await mine(s.tokens.meena)).status).toBe(403);
  });
});
