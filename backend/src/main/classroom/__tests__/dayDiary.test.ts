import { describe, it, expect, beforeEach, vi } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { addColleague } from "../../../test/schools";
import { addTiming, auth, saveAllotments } from "../../../test/timetable";
import { clock, instantAt } from "../../../utils/clock";

/**
 * The day's class work and homework (2026-12-03, user: "jo teacher h unk liye ek section banao jha wo btaye ki aaj class work kya kiya aur
 * homework m kya diya ... admin m side bar m teacher ki activity dkh paye ... class teacher ko bhi dikhe unki class m kis teacher n kya
 * padhaya"). One read of one day, three ways: `mine` (what a teacher teaches), `class` (every subject of the class teacher's class) and
 * `school` (every class). What is written is the class diary; there is no second record.
 * 10 November 2026 is a Tuesday, 11 a Wednesday, 15 a Sunday.
 */
const API = "/api/v1";
const TUE = "2026-11-10";
const WED = "2026-11-11";
const SUN = "2026-11-15";
const TUESDAY = 2;

type View = "mine" | "class" | "school";
interface Item {
  classLabel: string;
  subjectName: string;
  teacherName: string | null;
  times: { start: string; end: string }[];
  due: boolean;
  canWrite: boolean;
  teacherAway: string | null;
  entry: { taught: string; homework: string; writtenBy: { name: string } } | null;
}

const dayDiary = (token: string, view: View, date: string) => request(app).get(`${API}/classroom/day-diary`).query({ view, date }).set(auth(token));
async function read(token: string, view: View, date = TUE) {
  const res = await dayDiary(token, view, date);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body.data as { date: string; holiday: string | null; items: Item[] };
}
const lines = (items: Item[]) => items.map((i) => `${i.classLabel} / ${i.subjectName} / ${i.teacherName ?? "-"}${i.due ? "" : " (not today)"}`);

/** Class 5 (one section): Meena is its class teacher and takes Maths (Tuesday period 1), Dev takes English (Tuesday period 2); published. */
async function ready() {
  const s = await classroomSchool();
  await addTiming(s.token);
  const cells = [
    { day: TUESDAY, period: 1, lessons: [{ subjectId: s.maths }] },
    { day: TUESDAY, period: 2, lessons: [{ subjectId: s.english }] },
  ];
  const saved = await request(app).put(`${API}/timetable/grid`).set(auth(s.token)).send({ ...s.a, cells });
  expect(saved.status, JSON.stringify(saved.body)).toBe(200);
  expect((await request(app).post(`${API}/timetable/grid/publish`).set(auth(s.token)).send(s.a)).status).toBe(200);
  return s;
}
/** Written on its own day: a day's homework closes once the next school day begins (classroom/services/diaryRules.ts). */
const write = async (token: string, unit: object, body: { date: string; [key: string]: unknown }) => {
  const then = vi.spyOn(clock, "now").mockReturnValue(instantAt(body.date, 15 * 60));
  try {
    return await request(app).put(`${API}/classroom/diary`).set(auth(token)).send({ ...unit, ...body });
  } finally {
    then.mockRestore();
  }
};

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("the school's look at a day", () => {
  it("gives every subject of the day with its teacher, its time, and what was written or nothing", async () => {
    const s = await ready();
    expect((await write(s.tokens.meena, s.a, { subjectId: s.maths, date: TUE, taught: "Fractions", homework: "Page 4" })).status).toBe(200);
    const data = await read(s.token, "school");
    expect(data).toMatchObject({ date: TUE, holiday: null });
    expect(lines(data.items)).toEqual(["Class 5 / Mathematics / Meena Singh", "Class 5 / English / Dev Patel"]);
    expect(data.items[0]).toMatchObject({
      classId: s.a.classId,
      sectionId: s.a.sectionId,
      subjectId: s.maths,
      teacherId: s.meena,
      times: [{ start: "08:30", end: "09:10" }],
      teacherAway: null,
      entry: { taught: "Fractions", homework: "Page 4", writtenBy: { name: "Meena Singh" } },
    });
    expect(data.items[1]).toMatchObject({ times: [{ start: "09:10", end: "09:50" }], entry: null });
  });

  it("marks what the day's timetable does not have, and keeps what was written for it", async () => {
    const s = await ready();
    await write(s.tokens.dev, s.a, { subjectId: s.english, date: WED, taught: "Extra class" });
    const items = (await read(s.token, "school", WED)).items;
    expect(items.map((i) => [i.subjectName, i.due, i.times.length, i.entry?.taught ?? null])).toEqual([
      ["English", false, 0, "Extra class"],
      ["Mathematics", false, 0, null],
    ]);
  });

  it("without a published timetable every subject with a teacher is of a weekday, none of a Sunday or a holiday", async () => {
    const s = await classroomSchool();
    expect((await read(s.token, "school", TUE)).items.map((i) => i.due)).toEqual([true, true]);
    expect((await read(s.token, "school", SUN)).items.map((i) => i.due)).toEqual([false, false]);
    const holiday = await request(app).post(`${API}/classroom/calendar`).set(auth(s.token)).send({ kind: "holiday", title: "Foundation day", startDate: TUE, endDate: TUE });
    expect(holiday.status, JSON.stringify(holiday.body)).toBeLessThan(300);
    const closed = await read(s.token, "school", TUE);
    expect(closed.holiday).toBe("Foundation day");
    expect(closed.items.map((i) => i.due)).toEqual([false, false]);
  });

  it("says a teacher was absent or on leave that day", async () => {
    const s = await ready();
    const marked = await request(app).put(`${API}/attendance/teachers/${s.dev}/day`).set(auth(s.token)).send({ date: TUE, status: "absent" });
    expect(marked.status, JSON.stringify(marked.body)).toBe(200);
    expect((await read(s.token, "school")).items.map((i) => [i.subjectName, i.teacherAway])).toEqual([
      ["Mathematics", null],
      ["English", "absent"],
    ]);
  });
});

describe("a teacher's own day", () => {
  it("cannot be written on a day the teacher was absent: the card says so (QA 2026-12-12)", async () => {
    const s = await ready();
    const marked = await request(app).put(`${API}/attendance/teachers/${s.meena}/day`).set(auth(s.token)).send({ date: TUE, status: "absent" });
    expect(marked.status, JSON.stringify(marked.body)).toBe(200);
    const mine = (await read(s.tokens.meena, "mine", TUE)).items;
    expect(mine.map((i) => [i.subjectName, i.teacherAway, i.canWrite])).toEqual([["Mathematics", "absent", false]]);
  });

  it("is the subjects they teach, wherever they are, ready to write", async () => {
    const s = await ready();
    await saveAllotments(s.token, s.one, [{ subjectId: s.english, periodsPerWeek: 4, teacherId: s.dev }]);
    const data = await read(s.tokens.dev, "mine");
    // The class with periods today first; the one without a timetable after it, still of the day (it is a weekday).
    expect(lines(data.items)).toEqual(["Class 5 / English / Dev Patel", "Class 1 / English / Dev Patel"]);
    expect(data.items.map((i) => i.canWrite)).toEqual([true, true]);
    // The class teacher's own subject only: the rest of the class is the other view.
    expect(lines((await read(s.tokens.meena, "mine")).items)).toEqual(["Class 5 / Mathematics / Meena Singh"]);
    expect((await read(s.tokens.kiran, "mine")).items).toEqual([]);
  });

  it("gives the Mother teacher the subjects her periods of a Mother teacher week say", async () => {
    const s = await classroomSchool();
    const department = (await request(app).post(`${API}/academics/departments`).set(auth(s.token)).send({ name: "Pre-Primary" })).body.data;
    await request(app).patch(`${API}/academics/classes/${s.class5.id}`).set(auth(s.token)).send({ departmentId: department.id });
    await addTiming(s.token);
    const cells = [{ day: TUESDAY, period: 1, lessons: [{ subjectId: s.english, teacherId: s.meena }] }];
    const saved = await request(app).put(`${API}/timetable/grid`).set(auth(s.token)).send({ ...s.a, cells, style: "mother" });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect((await request(app).post(`${API}/timetable/grid/publish`).set(auth(s.token)).send(s.a)).status).toBe(200);
    const english = (await read(s.tokens.meena, "mine")).items.find((i) => i.subjectName === "English");
    expect(english).toMatchObject({ teacherName: "Meena Singh", due: true, canWrite: true, times: [{ start: "08:30", end: "09:10" }] });
  });
});

describe("the class teacher's look at their class", () => {
  it("gives every subject of the class with who teaches it and what they wrote", async () => {
    const s = await ready();
    await write(s.tokens.dev, s.a, { subjectId: s.english, date: TUE, taught: "Poem", homework: "Learn it" });
    const data = await read(s.tokens.meena, "class");
    expect(lines(data.items)).toEqual(["Class 5 / Mathematics / Meena Singh", "Class 5 / English / Dev Patel"]);
    // They only read another teacher's subject, and write their own.
    expect(data.items.map((i) => i.canWrite)).toEqual([true, false]);
    expect((await write(s.tokens.meena, s.a, { subjectId: s.english, date: TUE, taught: "Mine", homework: "" })).body.code).toBe("NOT_THEIR_SUBJECT");
    expect(data.items[1]).toMatchObject({ canWrite: false, entry: { taught: "Poem", homework: "Learn it", writtenBy: { name: "Dev Patel" } } });
    // A teacher with no class of their own has nothing here.
    expect((await read(s.tokens.dev, "class")).items).toEqual([]);
  });

  it("gives the helper the same look, to read only", async () => {
    const s = await classroomSchool();
    const department = (await request(app).post(`${API}/academics/departments`).set(auth(s.token)).send({ name: "Pre-Primary" })).body.data;
    await request(app).patch(`${API}/academics/classes/${s.class5.id}`).set(auth(s.token)).send({ departmentId: department.id });
    const helper = await request(app).put(`${API}/staff/class-teachers/helper`).set(auth(s.token)).send({ ...s.a, teacherId: s.kiran });
    expect(helper.status, JSON.stringify(helper.body)).toBe(200);
    const items = (await read(s.tokens.kiran, "class")).items;
    expect(items.map((i) => [i.subjectName, i.canWrite])).toEqual([
      ["English", false],
      ["Mathematics", false],
    ]);
  });
});

describe("who may look", () => {
  it("the school and the staff it allows see every class; a teacher only their own two views; a parent none", async () => {
    const s = await ready();
    expect((await dayDiary(s.tokens.meena, "school", TUE)).status).toBe(403);
    expect((await dayDiary(s.token, "mine", TUE)).status).toBe(403);
    expect((await dayDiary(s.token, "class", TUE)).status).toBe(403);
    expect((await dayDiary(s.tokens.ravi, "mine", TUE)).status).toBe(403);
    const reception = await addColleague(s.tenantId, "receptionist");
    expect((await dayDiary(reception, "school", TUE)).status).toBe(403);
    await request(app).put(`${API}/permissions/receptionist`).set(auth(s.token)).send({ permissions: ["progress.view"] });
    expect((await read(reception, "school")).items).toHaveLength(2);
    // Another school has nothing of this one.
    await write(s.tokens.meena, s.a, { subjectId: s.maths, date: TUE, taught: "Fractions" });
    const other = await classroomSchool("Other Public School", "oth.");
    expect((await read(other.token, "school")).items.map((i) => i.entry)).toEqual([null, null]);
    expect((await request(app).get(`${API}/classroom/day-diary`).query({ view: "all", date: TUE }).set(auth(s.token))).status).toBe(400);
    expect((await request(app).get(`${API}/classroom/day-diary`).query({ view: "school" }).set(auth(s.token))).status).toBe(400);
  });
});

describe("a lesson not over yet is not 'not written' yet (QA 2026-12-12)", () => {
  const at = (date: string, minutes: number) => vi.spyOn(clock, "now").mockReturnValue(instantAt(date, minutes));
  const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

  it("`over` is false while the subject's last period of the day has not ended, true after it, and for any day gone by", async () => {
    const s = await ready();
    const first = (await read(s.token, "school", TUE)).items.filter((i) => i.due).sort((a, b) => a.times[0].start.localeCompare(b.times[0].start));
    const [early, late] = first;
    expect(early.times.length, "two lessons expected: Maths and English").toBeGreaterThan(0);

    try {
      at(TUE, minutesOf(early.times[0].start) + 5);
      const during = (await read(s.token, "school", TUE)).items.filter((i) => i.due) as (Item & { over: boolean })[];
      expect(during.map((i) => i.over)).toEqual([false, false]);

      at(TUE, minutesOf(early.times.at(-1)!.end) + 1);
      const between = (await read(s.token, "school", TUE)).items.filter((i) => i.due) as (Item & { over: boolean })[];
      expect(between.find((i) => i.subjectName === early.subjectName)!.over).toBe(true);
      expect(between.find((i) => i.subjectName === late.subjectName)!.over).toBe(false);

      at(TUE, 23 * 60);
      expect(((await read(s.token, "school", TUE)).items.filter((i) => i.due) as (Item & { over: boolean })[]).every((i) => i.over)).toBe(true);

      at(WED, 8 * 60);
      expect(((await read(s.token, "school", TUE)).items.filter((i) => i.due) as (Item & { over: boolean })[]).every((i) => i.over)).toBe(true);
    } finally {
      vi.restoreAllMocks();
    }
  });
});
