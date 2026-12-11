import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { addTiming, auth } from "../../../test/timetable";
import { clock, instantAt } from "../../../utils/clock";
import { Allotment } from "../../subjects/models/Allotment";
import { Timetable } from "../models/Timetable";

/**
 * A period's teacher changed in the class timetable (2026-12-10, the owner: "puche ki ek din k liye hi kr rhe h arvind ko ya har week ... aur ess subject
 * ka main teacher kon h, kon exam banayega"): the school says how long the new teacher teaches. From now on: the subject is theirs, in every period.
 * This period every week: the main teacher stays (set to the previous teacher when there was none); the new one writes the exam chapters only when
 * ticked. One day: the week stays as it is; that date only, and that day's class work and homework only.
 * Meena teaches 5 - A's Mathematics (and is its class teacher), Dev its English; Kiran teaches nothing. 10 November 2026 is a Tuesday.
 */
const API = "/api/v1";
const TUE = "2026-11-10";
const NEXT_TUE = "2026-11-17";

type School = Awaited<ReturnType<typeof classroomSchool>>;

beforeEach(async () => {
  await seedSuperAdmin();
  vi.spyOn(clock, "now").mockReturnValue(instantAt(TUE, 9 * 60));
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** Tuesday: Maths in period 1, English in period 2; Wednesday: English in period 1. Published. */
async function ready(mainEnglish = true) {
  const s = await classroomSchool();
  await addTiming(s.token);
  if (!mainEnglish) await Allotment.updateOne({ tenantId: s.tenantId, classId: s.a.classId, subjectId: s.english }, { $set: { teacherId: null } });
  const cells = [
    { day: 2, period: 1, lessons: [{ subjectId: s.maths }] },
    { day: 2, period: 2, lessons: [{ subjectId: s.english, teacherId: mainEnglish ? null : s.dev }] },
    { day: 3, period: 1, lessons: [{ subjectId: s.english, teacherId: mainEnglish ? null : s.dev }] },
  ];
  expect((await grid(s, { cells })).status).toBe(200);
  expect((await request(app).post(`${API}/timetable/grid/publish`).set(auth(s.token)).send(s.a)).status).toBe(200);
  return { s, cells };
}

const grid = (s: School, body: object, token = s.token) => request(app).put(`${API}/timetable/grid`).set(auth(token)).send({ ...s.a, ...body });
const readGrid = async (s: School, week = 1) =>
  (await request(app).get(`${API}/timetable/grid`).query({ ...s.a, week }).set(auth(s.token))).body.data as {
    cells: { day: number; period: number; lessons: { subjectId: string; teacherId: string | null }[] }[];
    allotments: { subjectId: string; teacherId: string | null }[];
    oneDay: { id: string; date: string; period: number; subjectId: string; teacher: { id: string; name: string } }[];
  };
const lessons = (view: Awaited<ReturnType<typeof readGrid>>) => view.cells.map((c) => `${c.day}.${c.period} ${c.lessons[0].teacherId ?? "main"}`);
const mainOf = (view: Awaited<ReturnType<typeof readGrid>>, subjectId: string) => view.allotments.find((a) => a.subjectId === subjectId)?.teacherId ?? null;

/** The cells with one period given to another teacher, as the web sends them. */
const withTeacher = (cells: { day: number; period: number; lessons: { subjectId: string; teacherId?: string | null }[] }[], day: number, period: number, teacherId: string) =>
  cells.map((c) => (c.day === day && c.period === period ? { ...c, lessons: [{ ...c.lessons[0], teacherId }] } : c));

const writeDiary = (s: School, token: string, date = TUE) => request(app).put(`${API}/classroom/diary`).set(auth(token)).send({ ...s.a, subjectId: s.english, date, taught: "Poems" });

const mine = async (token: string, date: string) =>
  ((await request(app).get(`${API}/classroom/day-diary`).query({ view: "mine", date }).set(auth(token))).body.data.items as { subjectName: string; canWrite: boolean }[]).map(
    (i) => `${i.subjectName}${i.canWrite ? "" : " (read only)"}`
  );

/** An exam with an English paper for 5 - A's class, and who may write its chapters. */
async function chapters(s: School) {
  const exam = (await request(app).post(`${API}/exams`).set(auth(s.token)).send({ name: "Half-Yearly Exam", type: "half_yearly", startDate: "2027-02-15", endDate: "2027-02-26" })).body.data as { id: string };
  await request(app).post(`${API}/exams/${exam.id}/papers`).set(auth(s.token)).send({ classIds: [s.class5.id], papers: [{ subjectId: s.english, date: "2027-02-16", startTime: "09:00", durationMinutes: 90 }] });
  const paper = async (token: string) => {
    const res = await request(app).get(`${API}/exams/teacher`).set(auth(token));
    return (res.body.data.exam.myPapers as { paperId: string; classId: string; canWriteChapters: boolean }[])[0];
  };
  const { paperId } = await paper(s.tokens.dev);
  const write = (token: string) => request(app).put(`${API}/exams/papers/${paperId}/chapters`).set(auth(token)).send({ classId: s.class5.id, text: "Ch 1 to 3" });
  return { paper, write };
}

describe("from now on", () => {
  it("makes the new teacher the subject's main teacher, in every period of the class", async () => {
    const { s, cells } = await ready();
    const res = await grid(s, { cells: withTeacher(cells, 2, 2, s.kiran), changes: [{ subjectId: s.english, teacherId: s.kiran, previousTeacherId: s.dev, scope: "always" }] });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const view = await readGrid(s);
    expect(mainOf(view, s.english)).toBe(s.kiran);
    expect(lessons(view)).toEqual(["2.1 main", "2.2 main", "3.1 main"]);
    expect((await writeDiary(s, s.tokens.dev)).status).toBe(403);
    expect((await writeDiary(s, s.tokens.kiran)).status).toBe(200);
  });

  it("is also the teacher in a week that has its own timetable", async () => {
    const { s, cells } = await ready();
    expect((await grid(s, { week: 2, cells: withTeacher(cells, 3, 1, s.meena) })).status).toBe(200);
    const res = await grid(s, { cells: withTeacher(cells, 2, 2, s.kiran), changes: [{ subjectId: s.english, teacherId: s.kiran, previousTeacherId: s.dev, scope: "always" }] });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(lessons(await readGrid(s, 2))).toEqual(["2.1 main", "2.2 main", "3.1 main"]);
  });

  it("is refused, and nothing is changed, when the new teacher has another class then", async () => {
    const { s, cells } = await ready();
    // Kiran teaches Class 1 on Wednesday period 1, when 5 - A has English.
    const other = await request(app).put(`${API}/timetable/grid`).set(auth(s.token)).send({ ...s.one, cells: [{ day: 3, period: 1, lessons: [{ subjectId: s.maths, teacherId: s.kiran }] }] });
    expect(other.status, JSON.stringify(other.body)).toBe(200);
    const res = await grid(s, { cells: withTeacher(cells, 2, 2, s.kiran), changes: [{ subjectId: s.english, teacherId: s.kiran, previousTeacherId: s.dev, scope: "always" }] });
    expect(res.status).toBe(409);
    const view = await readGrid(s);
    expect(mainOf(view, s.english)).toBe(s.dev);
    expect(lessons(view)).toEqual(["2.1 main", "2.2 main", "3.1 main"]);
  });
});

describe("this period every week", () => {
  const change = (s: School, topics: boolean) => [{ subjectId: s.english, teacherId: s.kiran, previousTeacherId: s.dev, scope: "period", topics }];

  it("keeps the main teacher; both write the class work, only the main teacher the exam chapters", async () => {
    const { s, cells } = await ready();
    const res = await grid(s, { cells: withTeacher(cells, 2, 2, s.kiran), changes: change(s, false) });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const view = await readGrid(s);
    expect(mainOf(view, s.english)).toBe(s.dev);
    expect(lessons(view)).toEqual(["2.1 main", `2.2 ${s.kiran}`, "3.1 main"]);
    expect((await writeDiary(s, s.tokens.kiran)).status).toBe(200);
    expect((await writeDiary(s, s.tokens.dev)).status).toBe(200);
    const exam = await chapters(s);
    expect((await exam.paper(s.tokens.kiran)).canWriteChapters).toBe(false);
    expect((await exam.paper(s.tokens.dev)).canWriteChapters).toBe(true);
    expect((await exam.write(s.tokens.kiran)).status).toBe(403);
  });

  it("lets the new teacher write the exam chapters too when ticked", async () => {
    const { s, cells } = await ready();
    expect((await grid(s, { cells: withTeacher(cells, 2, 2, s.kiran), changes: change(s, true) })).status).toBe(200);
    const exam = await chapters(s);
    expect((await exam.paper(s.tokens.kiran)).canWriteChapters).toBe(true);
    const sent = await exam.write(s.tokens.kiran);
    expect(sent.status, JSON.stringify(sent.body)).toBe(200);
  });

  it("saves the previous teacher as the main one when the subject had none", async () => {
    const { s, cells } = await ready(false);
    const res = await grid(s, { cells: withTeacher(cells, 2, 2, s.kiran), changes: change(s, false) });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const view = await readGrid(s);
    expect(mainOf(view, s.english)).toBe(s.dev);
    expect(lessons(view)).toEqual(["2.1 main", `2.2 ${s.kiran}`, "3.1 main"]);
  });
});

describe("a subject with no main teacher keeps the previous one as it (the owner: jo pehle se tha wahi main teacher)", () => {
  it("even when another period of the subject names nobody: that one follows the main teacher", async () => {
    const { s, cells } = await ready(false);
    const withNobody = cells.map((c) => (c.day === 3 ? { ...c, lessons: [{ subjectId: s.english, teacherId: null }] } : c));
    expect((await grid(s, { cells: withNobody })).status).toBe(200);
    const res = await grid(s, { cells: withTeacher(withNobody, 2, 2, s.kiran), changes: [{ subjectId: s.english, teacherId: s.kiran, previousTeacherId: s.dev, scope: "period", topics: false }] });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const view = await readGrid(s);
    expect(mainOf(view, s.english)).toBe(s.dev);
    expect(lessons(view)).toEqual(["2.1 main", `2.2 ${s.kiran}`, "3.1 main"]);
  });

  it("also when only one day is given away", async () => {
    const { s } = await ready(false);
    const res = await request(app).put(`${API}/timetable/one-day`).set(auth(s.token)).send({ ...s.a, date: TUE, period: 2, subjectId: s.english, teacherId: s.kiran });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(mainOf(await readGrid(s), s.english)).toBe(s.dev);
  });
});

/**
 * 2026-12-10, the owner: "jo pehle assign kiya wahi main teacher" (and, with two, the one with more periods). 5 - A with no main teacher for
 * English: Dev has it on Tuesday, Kiran on Wednesday and Thursday.
 */
async function noMain(publish = true) {
  const s = await classroomSchool();
  await addTiming(s.token);
  await Allotment.updateOne({ tenantId: s.tenantId, classId: s.a.classId, subjectId: s.english }, { $set: { teacherId: null } });
  const cells = [
    { day: 2, period: 2, lessons: [{ subjectId: s.english, teacherId: s.dev }] },
    { day: 3, period: 1, lessons: [{ subjectId: s.english, teacherId: s.kiran }] },
    { day: 4, period: 1, lessons: [{ subjectId: s.english, teacherId: s.kiran }] },
  ];
  expect((await grid(s, { cells })).status).toBe(200);
  if (publish) expect((await request(app).post(`${API}/timetable/grid/publish`).set(auth(s.token)).send(s.a)).status).toBe(200);
  return { s, cells };
}

/** A timetable saved before this rule: its lessons name their teachers and the subject has no main teacher. */
async function savedBefore() {
  const { s } = await noMain();
  const where = { tenantId: s.tenantId, classId: s.a.classId };
  await Allotment.updateOne({ ...where, subjectId: s.english }, { $set: { teacherId: null } });
  await Timetable.updateMany(where, { $set: { "cells.$[c].lessons.$[].teacherId": s.kiran } }, { arrayFilters: [{ "c.day": { $in: [3, 4] } }] });
  return s;
}

describe("a subject with no main teacher gets the one the timetable gives it to", () => {
  it("when the timetable is published: the one with the most periods, and their lessons follow them", async () => {
    const { s } = await noMain();
    const view = await readGrid(s);
    expect(mainOf(view, s.english)).toBe(s.kiran);
    expect(lessons(view)).toEqual([`2.2 ${s.dev}`, "3.1 main", "4.1 main"]);
  });

  it("at once on a save, and again on a later one when the subject has lost its main teacher", async () => {
    const { s, cells } = await noMain(false);
    expect(mainOf(await readGrid(s), s.english)).toBe(s.kiran);
    await Allotment.updateOne({ tenantId: s.tenantId, classId: s.a.classId, subjectId: s.english }, { $set: { teacherId: null } });
    expect((await grid(s, { cells })).status).toBe(200);
    expect(mainOf(await readGrid(s), s.english)).toBe(s.kiran);
  });

  it("not when that would put them in two places: a lesson naming nobody would follow them", async () => {
    const { s, cells } = await noMain(false);
    await Allotment.updateOne({ tenantId: s.tenantId, classId: s.a.classId, subjectId: s.english }, { $set: { teacherId: null } });
    await request(app).put(`${API}/timetable/grid`).set(auth(s.token)).send({ ...s.one, cells: [{ day: 5, period: 1, lessons: [{ subjectId: s.maths, teacherId: s.kiran }] }] });
    const withNobody = [...cells, { day: 5, period: 1, lessons: [{ subjectId: s.english, teacherId: null }] }];
    expect((await grid(s, { cells: withNobody })).status).toBe(200);
    expect((await request(app).post(`${API}/timetable/grid/publish`).set(auth(s.token)).send(s.a)).status).toBe(200);
    expect(mainOf(await readGrid(s), s.english)).toBeNull();
  });

  it("in a draft, a period given away every week leaves the one with the most periods as main", async () => {
    const { s, cells } = await noMain(false);
    // Tuesday is Dev's; Kiran has the other two, so Kiran stays the main teacher and Meena takes Tuesday's.
    const res = await grid(s, { cells: withTeacher(cells, 2, 2, s.meena), changes: [{ subjectId: s.english, teacherId: s.meena, previousTeacherId: s.dev, scope: "period", topics: false }] });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(mainOf(await readGrid(s), s.english)).toBe(s.kiran);
  });

  it("keeps nobody for a Pre-Primary class teacher: their periods go to whoever is made class teacher next", async () => {
    const s = await classroomSchool();
    await addTiming(s.token);
    const pre = (await request(app).post(`${API}/academics/departments`).set(auth(s.token)).send({ name: "Pre-Primary" })).body.data as { id: string };
    expect((await request(app).patch(`${API}/academics/classes/${s.class5.id}`).set(auth(s.token)).send({ departmentId: pre.id })).status).toBe(200);
    await Allotment.updateOne({ tenantId: s.tenantId, classId: s.a.classId, subjectId: s.english }, { $set: { teacherId: null } });
    // Meena is the class teacher of 5 - A.
    expect((await grid(s, { cells: [{ day: 2, period: 1, lessons: [{ subjectId: s.english, teacherId: s.meena }] }] })).status).toBe(200);
    expect((await request(app).post(`${API}/timetable/grid/publish`).set(auth(s.token)).send(s.a)).status).toBe(200);
    const view = await readGrid(s);
    expect(mainOf(view, s.english)).toBeNull();
    expect(lessons(view)).toEqual([`2.1 ${s.meena}`]);
  });

  it("writes the exam chapters already, before anything is saved again", async () => {
    const s = await savedBefore();
    expect(mainOf(await readGrid(s), s.english)).toBeNull();
    const exam = await chapters(s);
    expect((await exam.paper(s.tokens.kiran)).canWriteChapters).toBe(true);
    expect((await exam.paper(s.tokens.dev)).canWriteChapters).toBe(false);
    expect((await exam.write(s.tokens.dev)).status).toBe(403);
    const sent = await exam.write(s.tokens.kiran);
    expect(sent.status, JSON.stringify(sent.body)).toBe(200);
  });
});

const oneDay = (s: School, body: object = {}, token = s.token) =>
  request(app)
    .put(`${API}/timetable/one-day`)
    .set(auth(token))
    .send({ ...s.a, date: TUE, period: 2, subjectId: s.english, teacherId: s.kiran, ...body });

describe("one day only", () => {
  it("leaves the week as it is and says who takes that date", async () => {
    const { s } = await ready();
    const res = await oneDay(s);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const view = await readGrid(s);
    expect(lessons(view)).toEqual(["2.1 main", "2.2 main", "3.1 main"]);
    expect(mainOf(view, s.english)).toBe(s.dev);
    expect(view.oneDay.map((o) => [o.date, o.period, o.subjectId, o.teacher.name])).toEqual([[TUE, 2, s.english, "Kiran Rao"]]);
  });

  it("lets that teacher write the class work of that date only, and nothing of the exam", async () => {
    const { s } = await ready();
    expect((await writeDiary(s, s.tokens.kiran)).status).toBe(403);
    expect((await oneDay(s)).status).toBe(200);
    expect(await mine(s.tokens.kiran, TUE)).toEqual(["English"]);
    expect((await writeDiary(s, s.tokens.kiran)).status).toBe(200);
    vi.spyOn(clock, "now").mockReturnValue(instantAt(NEXT_TUE, 9 * 60));
    expect(await mine(s.tokens.kiran, NEXT_TUE)).toEqual([]);
    expect((await writeDiary(s, s.tokens.kiran, NEXT_TUE)).status).toBe(403);
    const exam = await chapters(s);
    const res = await request(app).get(`${API}/exams/teacher`).set(auth(s.tokens.kiran));
    expect(res.body.data.exam.myPapers).toEqual([]);
    expect((await exam.write(s.tokens.kiran)).status).toBe(403);
  });

  it("stays when the usual teacher checks in, and is not listed as an arrangement for them", async () => {
    const { s } = await ready();
    expect((await oneDay(s)).status).toBe(200);
    const mark = await request(app).put(`${API}/attendance/teachers/${s.dev}/day`).set(auth(s.token)).send({ date: TUE, status: "present", time: "08:20" });
    expect(mark.status, JSON.stringify(mark.body)).toBe(200);
    expect((await readGrid(s)).oneDay).toHaveLength(1);
    const away = (await request(app).get(`${API}/timetable/arrangements`).query({ date: TUE }).set(auth(s.token))).body.data.away as { teacher: { id: string } }[];
    expect(away.map((a) => a.teacher.id)).not.toContain(s.dev);
  });

  it("can be taken off again", async () => {
    const { s } = await ready();
    await oneDay(s);
    const [made] = (await readGrid(s)).oneDay;
    const res = await request(app).delete(`${API}/timetable/one-day/${made.id}`).set(auth(s.token));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((await readGrid(s)).oneDay).toEqual([]);
    expect((await writeDiary(s, s.tokens.kiran)).status).toBe(403);
  });

  it("is refused for a day that is over, a lesson that is not there, a teacher who is not free, and anyone but the school", async () => {
    const { s } = await ready();
    expect((await oneDay(s, { date: "2026-11-03" })).status).toBe(400);
    expect((await oneDay(s, { period: 4 })).body.code).toBe("NO_LESSON");
    // Meena has 5 - A's Mathematics in period 1.
    expect((await oneDay(s, { period: 2, teacherId: s.dev })).body.code).toBe("SAME_TEACHER");
    const busy = await request(app).put(`${API}/timetable/grid`).set(auth(s.token)).send({ ...s.one, cells: [{ day: 2, period: 2, lessons: [{ subjectId: s.maths, teacherId: s.kiran }] }] });
    expect(busy.status, JSON.stringify(busy.body)).toBe(200);
    expect((await request(app).post(`${API}/timetable/grid/publish`).set(auth(s.token)).send(s.one)).status).toBe(200);
    expect((await oneDay(s)).body.code).toBe("TEACHER_NOT_FREE");
    expect((await oneDay(s, {}, s.tokens.meena)).status).toBe(403);
  });
});
