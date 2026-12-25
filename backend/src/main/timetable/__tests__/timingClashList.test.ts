import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { addColleague } from "../../../test/schools";
import { NotificationService } from "../../notifications/services/notification.service";
import { Allotment } from "../../subjects/models/Allotment";
import { addClass, addSubject, addTeacher, auth, REGULAR_DAY, saveAllotments, timetableSchool } from "../../../test/timetable";

/**
 * A change of the timings that would put teachers in two places (2026-12-19, owner: "niche time table de do jisme click karke change kar du"):
 * the refusal lists EVERY such clash with both lessons (class, period, the hours they would have) and, for each, the teachers free then;
 * `PUT /timetable/lesson-teacher` gives one period of one lesson to another teacher, after which the same timings can be saved.
 */

const api = "/api/v1/timetable";
const week = (slots: object[]) => [1, 2, 3, 4, 5].map((day) => ({ day, slots }));
const plus = (clock: string, minutes: number) => {
  const [h, m] = clock.split(":").map(Number);
  const total = h * 60 + m + minutes;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
};
/** The school starts half an hour later: period 2 becomes 09:40 to 10:20. */
const LATER = REGULAR_DAY.map((s) => ({ ...s, start: plus(s.start, 30), end: plus(s.end, 30) }));
/** Class 2 keeps hours of its own: its period 1 is 09:50 to 10:30, after Class 1's period 2 (09:10 to 09:50) as the school is now. */
const OWN = [
  { kind: "period", start: "09:50", end: "10:30" },
  { kind: "period", start: "10:30", end: "11:10" },
];

type Lesson = { classId: string | null; sectionId: string | null; label: string; period: number | null; subjectId: string | null; subjectName: string; start: string; end: string; free: { id: string; name: string }[] | null };
type Clash = { code: string; day: number; who: string; week: number; year: string | null; lessons: (Lesson & { week: number })[] };

async function ready() {
  const s = await timetableSchool();
  const token = s.token;
  const one = await addClass(token, "Class 1");
  const two = await addClass(token, "Class 2");
  await request(app).put(`${api}/school-day`).set(auth(token)).send({ days: week(REGULAR_DAY) });
  await request(app).put(`${api}/class-day`).set(auth(token)).send({ classId: two.id, days: week(OWN) });
  const music = await addSubject(token, "Music");
  const deepak = await addTeacher(token, "Deepak Verma");
  const zoya = await addTeacher(token, "Zoya Khan", { subjectIds: [music] });
  const anil = await addTeacher(token, "Anil Rao");
  for (const klass of [one, two]) await saveAllotments(token, { classId: klass.id, sectionId: null }, [{ subjectId: music, periodsPerWeek: 2, teacherId: deepak }]);
  const lesson = (day: number, period: number) => ({ day, period, lessons: [{ subjectId: music }] });
  const grid = (classId: string, cells: object[]) => request(app).put(`${api}/grid`).set(auth(token)).send({ classId, sectionId: null, cells });
  expect((await grid(one.id, [lesson(1, 2), lesson(2, 2)])).status).toBe(200);
  expect((await grid(two.id, [lesson(1, 1), lesson(2, 1)])).status).toBe(200);
  const later = () => request(app).put(`${api}/school-day`).set(auth(token)).send({ days: week(LATER) });
  const give = (classId: string, day: number, period: number, teacherId: string, as = token) =>
    request(app).put(`${api}/lesson-teacher`).set(auth(as)).send({ classId, sectionId: null, day, period, subjectId: music, teacherId });
  return { token, tenantId: s.tenantId, one: one.id, two: two.id, music, deepak, zoya, anil, later, give };
}

const clashesOf = (body: { details?: { clash?: Clash }[] }) => (body.details ?? []).flatMap((d) => (d.clash ? [d.clash] : []));

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("a timing change that would put a teacher in two places", () => {
  it("lists every clash, with both lessons at their new hours and the teachers free then (those of the subject first)", async () => {
    const r = await ready();
    const res = await r.later();
    expect(res.status, JSON.stringify(res.body)).toBe(409);
    expect(res.body.code).toBe("TIMETABLE_CLASHES");
    expect(res.body.message).toContain("two places at the same time");

    const found = clashesOf(res.body);
    expect(found.map((c) => [c.day, c.who, c.code])).toEqual([
      [1, "Deepak Verma", "TEACHER_BUSY"],
      [2, "Deepak Verma", "TEACHER_BUSY"],
    ]);
    const monday = [...found[0].lessons].sort((a, b) => a.label.localeCompare(b.label));
    expect(monday.map((l) => [l.label, l.period, l.subjectName, l.start, l.end, l.classId])).toEqual([
      ["Class 1", 2, "Music", "09:40", "10:20", r.one],
      ["Class 2", 1, "Music", "09:50", "10:30", r.two],
    ]);
    expect(monday[0].free?.map((t) => t.name)).toEqual(["Zoya Khan", "Anil Rao"]);
  });

  it("a class's timing sent with the school's week is checked at its new hours, so the clash is gone", async () => {
    const r = await ready();
    const timings = (await request(app).get(`${api}/schedules`).set(auth(r.token))).body.data.items as { id: string; scope: string }[];
    const own = timings.find((t) => t.scope !== "all")!;
    // Class 2 follows the school's later day up to its second period: no period of one class meets another period of the other.
    const res = await request(app).put(`${api}/school-day`).set(auth(r.token)).send({ days: week(LATER), retimed: [{ id: own.id, days: week(LATER.slice(0, 2)) }] });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  });

  it("changes the teacher of that one period only, after which the timings save", async () => {
    const r = await ready();
    const res = await r.give(r.one, 1, 2, r.zoya);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const cells = res.body.data.cells as { day: number; period: number; lessons: { teacherId: string }[] }[];
    expect(cells.map((c) => [c.day, c.period, c.lessons[0].teacherId])).toEqual([
      [1, 2, r.zoya],
      // The main teacher's own periods name nobody.
      [2, 2, null],
    ]);
    expect(clashesOf((await r.later()).body).map((c) => c.day)).toEqual([2]);
    expect((await r.give(r.two, 2, 1, r.anil)).status).toBe(200);
    expect((await r.later()).status).toBe(200);
  });

  it("refuses a teacher who is busy then, and a period that has no such lesson", async () => {
    const r = await ready();
    expect((await r.give(r.one, 1, 2, r.zoya)).status).toBe(200);
    // Zoya is in Class 1 on Monday 09:10 to 09:50: not also in Class 2 when its hours meet that.
    expect((await request(app).put(`${api}/class-day`).set(auth(r.token)).send({ classId: r.two, days: week([{ kind: "period", start: "09:20", end: "10:00" }, { kind: "period", start: "10:00", end: "10:40" }]) })).status).toBe(409);
    const gone = await r.give(r.one, 3, 2, r.zoya);
    expect(gone.status).toBe(409);
    expect(gone.body.code).toBe("LESSON_GONE");
  });

  it("another school cannot change this school's lesson", async () => {
    const r = await ready();
    const other = await timetableSchool("Other School");
    expect((await r.give(r.one, 1, 2, r.zoya, other.token)).status).toBe(404);
  });
});

describe("the clash list: other weeks, the next year, how many, and what a change leaves alone (2026-12-19)", () => {
  /** A week of its own for both classes: they meet only on Wednesday there. */
  async function weekTwo(r: Awaited<ReturnType<typeof ready>>) {
    const save = (classId: string, period: number) =>
      request(app).put(`${api}/grid`).set(auth(r.token)).send({ classId, sectionId: null, week: 2, cells: [{ day: 3, period, lessons: [{ subjectId: r.music }] }] });
    expect((await save(r.one, 2)).status).toBe(200);
    expect((await save(r.two, 1)).status).toBe(200);
  }

  it("a week with its own timetable is checked too, and its lesson can be given to someone else in that week", async () => {
    const r = await ready();
    await weekTwo(r);
    const found = clashesOf((await r.later()).body);
    expect(found.map((c) => [c.week, c.day])).toEqual([[1, 1], [1, 2], [2, 3]]);
    expect(found[2].lessons.map((l) => l.week)).toEqual([2, 2]);
    for (const day of [1, 2]) expect((await r.give(r.one, day, 2, r.zoya)).status).toBe(200);
    const res = await request(app).put(`${api}/lesson-teacher`).set(auth(r.token)).send({ classId: r.one, sectionId: null, week: 2, day: 3, period: 2, subjectId: r.music, teacherId: r.anil });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const after = await r.later();
    expect(after.status, JSON.stringify(after.body)).toBe(200);
  });

  it("does not offer a teacher who is busy then in another week the lesson is taught in", async () => {
    const r = await ready();
    const three = await addClass(r.token, "Class 3");
    await saveAllotments(r.token, { classId: three.id, sectionId: null }, [{ subjectId: r.music, periodsPerWeek: 1, teacherId: r.zoya }]);
    const save = await request(app).put(`${api}/grid`).set(auth(r.token)).send({ classId: three.id, sectionId: null, week: 2, cells: [{ day: 1, period: 2, lessons: [{ subjectId: r.music }] }] });
    expect(save.status, JSON.stringify(save.body)).toBe(200);
    const monday = clashesOf((await r.later()).body).find((c) => c.week === 1 && c.day === 1 && c.lessons.some((l) => l.classId === r.one))!;
    expect(monday.lessons.find((l) => l.classId === r.one)!.free?.map((t) => t.name)).toEqual(["Anil Rao"]);
  });

  it("lists the next year's clash beside this year's, saying which year it is", async () => {
    const r = await ready();
    const next = await request(app).post("/api/v1/academics/academic-years").set(auth(r.token)).send({ name: "2027-2028", startDate: "2027-04-01", endDate: "2028-03-31", copySections: true, copyTimetable: true });
    expect(next.status, JSON.stringify(next.body)).toBe(201);
    const found = clashesOf((await r.later()).body);
    expect(found.map((c) => [c.day, c.year]).sort()).toEqual([[1, null], [1, "2027-2028"], [2, null], [2, "2027-2028"]]);
  });

  it("says how many there are in all when there are more than it lists", async () => {
    const s = await timetableSchool();
    const one = await addClass(s.token, "Class 1");
    const two = await addClass(s.token, "Class 2");
    const six = (slots: object[]) => [1, 2, 3, 4, 5, 6].map((day) => ({ day, slots }));
    // The school's day reaches into the evening (its last period is at 20:30), so Class 2 can be in the afternoon, inside its hours (2026-12-24).
    const spread = [...REGULAR_DAY.slice(0, -1), { kind: "period", start: "20:30", end: "21:10" }];
    expect((await request(app).put(`${api}/school-day`).set(auth(s.token)).send({ days: six(spread) })).status).toBe(200);
    // Class 2 is in the afternoon: nothing meets until the school moves there.
    await request(app).put(`${api}/class-day`).set(auth(s.token)).send({ classId: two.id, days: six(REGULAR_DAY.map((x) => ({ ...x, start: plus(x.start, 360), end: plus(x.end, 360) }))) });
    const teacher = await addTeacher(s.token, "Deepak Verma");
    const subjects = [await addSubject(s.token, "Music"), await addSubject(s.token, "Art"), await addSubject(s.token, "Dance")];
    const cells = [1, 2, 3, 4, 5, 6].flatMap((day) => [1, 2, 3, 4, 5, 6, 7, 8].map((period) => ({ day, period, lessons: [{ subjectId: subjects[(period - 1) % 3] }] })));
    for (const klass of [one, two]) {
      const studied = await saveAllotments(s.token, { classId: klass.id, sectionId: null }, subjects.map((subjectId, i) => ({ subjectId, periodsPerWeek: i < 2 ? 18 : 12, teacherId: teacher })));
      expect(studied.status, JSON.stringify(studied.body)).toBe(200);
      const saved = await request(app).put(`${api}/grid`).set(auth(s.token)).send({ classId: klass.id, sectionId: null, cells });
      expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    }
    const res = await request(app).put(`${api}/school-day`).set(auth(s.token)).send({ days: six(REGULAR_DAY.map((x) => ({ ...x, start: plus(x.start, 360), end: plus(x.end, 360) }))) });
    expect(res.status, JSON.stringify(res.body)).toBe(409);
    expect(clashesOf(res.body)).toHaveLength(40);
    expect(res.body.details[0]).toMatchObject({ path: "timings", total: 48 });
  });

  it("leaves a chapter writer of the subject as one", async () => {
    const r = await ready();
    const where = { tenantId: r.tenantId, classId: r.one };
    await Allotment.updateOne(where, { $set: { chapterWriterIds: [r.zoya] } });
    expect((await r.give(r.one, 1, 2, r.zoya)).status).toBe(200);
    expect((await Allotment.findOne(where).lean())!.chapterWriterIds!.map(String)).toEqual([r.zoya]);
  });

  it("is said in the school's history: who changed it", async () => {
    const r = await ready();
    const principal = await addColleague(r.tenantId, "principal");
    expect((await r.give(r.one, 1, 2, r.zoya, principal)).status).toBe(200);
    await NotificationService.idle();
    const bell = (await request(app).get("/api/v1/notifications").set(auth(r.token))).body.data.items as { title: string }[];
    expect(bell.map((n) => n.title)).toContain("Colleague changed a period's teacher");
  });
});
