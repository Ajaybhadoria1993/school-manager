import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { schoolDayAfter } from "../../../test/schoolDay";
import { auth } from "../../../test/timetable";
import { NotificationService } from "../../notifications/services/notification.service";
import { Enrolment } from "../../students/models/Enrolment";
import { todayInIndia } from "../../students/schemas/students.schemas";

/**
 * What a class test cannot be (2026-12-13, the owner after the list of what could go wrong): taken away once marks are in, made twice, set
 * outside the school year; and it can be changed. A paper put on its day is told of, and a child who moves section keeps their marks.
 * Fixed days: 17 Sep 2026 is a Thursday, 18 a Friday, 19 a Saturday, 20 a Sunday.
 */
const api = "/api/v1/classroom";
const ahead = schoolDayAfter(todayInIndia(), 3);

type School = Awaited<ReturnType<typeof classroomSchool>>;
const addTest = (s: School, date: string, over: object = {}, token = s.tokens.dev) =>
  request(app).post(`${api}/tests`).set(auth(token)).send({ ...s.a, subjectId: s.english, date, topic: "Poems", maxMarks: 20, ...over });
const change = (token: string, id: string, body: object) => request(app).patch(`${api}/tests/${id}`).set(auth(token)).send(body);
const takeAway = (token: string, id: string) => request(app).delete(`${api}/tests/${id}`).set(auth(token));
const mark = (s: School, id: string, marks: number | null, absent = false) =>
  request(app).put(`${api}/tests/${id}/marks`).set(auth(s.tokens.dev)).send({ marks: [{ studentId: s.asha.id, marks, absent }] });
const bell = async (token: string) => {
  await NotificationService.idle();
  return (await request(app).get("/api/v1/notifications").set(auth(token))).body.data.items as { kind: string; title: string; body: string }[];
};
const childTests = async (s: School) => (await request(app).get(`/api/v1/parent/children/${s.asha.id}/tests`).set(auth(s.tokens.ravi))).body.data;

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("a class test with marks", () => {
  it("is not taken away; with the marks cleared again it can be", async () => {
    const s = await classroomSchool();
    const id = (await addTest(s, "2026-09-17")).body.data.id;
    await mark(s, id, 15);
    const refused = await takeAway(s.tokens.dev, id);
    expect([refused.status, refused.body.code, refused.body.message]).toEqual([409, "TEST_HAS_MARKS", "Marks are entered for this test, so it cannot be taken away."]);
    await mark(s, id, null);
    expect((await takeAway(s.tokens.dev, id)).status).toBe(200);
  });

  it("is not taken away when the only entry is an absent child", async () => {
    const s = await classroomSchool();
    const id = (await addTest(s, "2026-09-17")).body.data.id;
    await mark(s, id, null, true);
    expect((await takeAway(s.tokens.dev, id)).body.code).toBe("TEST_HAS_MARKS");
  });
});

describe("changing a class test", () => {
  it("is its subject teacher's: the day, the topic and what it is out of; the class and the parents hear of it", async () => {
    const s = await classroomSchool();
    const id = (await addTest(s, "2026-09-17")).body.data.id;
    for (const token of [s.tokens.admin, s.tokens.meena]) expect((await change(token, id, { topic: "Prose" })).status).toBe(403);

    const res = await change(s.tokens.dev, id, { date: "2026-09-18", topic: "Prose", maxMarks: 25 });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toMatchObject({ id, date: "2026-09-18", topic: "Prose", maxMarks: 25, canWrite: true });
    expect((await bell(s.tokens.meena))[0]).toMatchObject({ kind: "test.changed", title: "English test for Class 5 is changed" });
    expect((await bell(s.tokens.ravi))[0]).toMatchObject({ kind: "test.changed", title: "English test is now on 18 Sep" });
    // Saved again with the same words: nobody is told twice.
    await change(s.tokens.dev, id, { date: "2026-09-18", topic: "Prose", maxMarks: 25 });
    expect((await bell(s.tokens.meena)).filter((n) => n.kind === "test.changed")).toHaveLength(1);
  });

  it("keeps the rules of a new test for its day, and a holiday declared since does not stop the other changes", async () => {
    const s = await classroomSchool();
    const id = (await addTest(s, "2026-09-17")).body.data.id;
    await addTest(s, "2026-09-18");
    expect((await change(s.tokens.dev, id, { date: "2026-09-20" })).body.code).toBe("NOT_A_SCHOOL_DAY");
    expect((await change(s.tokens.dev, id, { date: "2026-09-18" })).body.code).toBe("TEST_EXISTS");
    expect((await change(s.tokens.dev, id, { date: "2035-01-08" })).status).toBe(400);
    expect((await change(s.tokens.dev, id, {})).status).toBe(400);
    await request(app).post(`${api}/calendar`).set(auth(s.token)).send({ title: "Heavy rain", kind: "holiday", startDate: "2026-09-17" });
    expect((await change(s.tokens.dev, id, { date: "2026-09-17", topic: "Prose" })).status).toBe(200);
  });

  it("with marks in, does not move to a day still to come or go below a mark given", async () => {
    const s = await classroomSchool();
    const id = (await addTest(s, "2026-09-17")).body.data.id;
    await mark(s, id, 18);
    const later = await change(s.tokens.dev, id, { date: ahead });
    expect([later.status, later.body.code]).toEqual([409, "TEST_HAS_MARKS"]);
    const low = await change(s.tokens.dev, id, { maxMarks: 15 });
    expect([low.status, low.body.code, low.body.message]).toEqual([409, "MARKS_ABOVE_MAX", "Marks up to 18 are entered: the test cannot be out of less than 18."]);
    expect((await change(s.tokens.dev, id, { topic: "Prose", maxMarks: 18, date: "2026-09-18" })).status).toBe(200);
  });
});

describe("a class test is set once", () => {
  it("one test of a subject for a class on a day, even when two saves arrive together; another subject may share the day", async () => {
    const s = await classroomSchool();
    const both = await Promise.all([addTest(s, "2026-09-17"), addTest(s, "2026-09-17", { topic: "Prose" })]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    const again = await addTest(s, "2026-09-17");
    expect([again.body.code, again.body.message]).toEqual(["TEST_EXISTS", "English already has a test on 17 Sep: change that one instead."]);
    expect((await addTest(s, "2026-09-17", { subjectId: s.maths }, s.tokens.meena)).status).toBe(201);
    expect((await addTest(s, "2026-09-18")).status).toBe(201);
  });
});

describe("the day of a class test", () => {
  it("is a day of the running school year", async () => {
    const s = await classroomSchool();
    for (const date of ["2020-01-06", "2035-01-08"]) {
      const res = await addTest(s, date);
      expect(res.status, date).toBe(400);
      expect(res.body.details, date).toEqual([{ path: "date", message: "That day is not in the school year" }]);
    }
  });
});

describe("an exam paper on the day of a class test", () => {
  const schedule = async (s: School, type = "half_yearly") =>
    (await request(app).post("/api/v1/exams").set(auth(s.token)).send({ name: "Half-Yearly Exam", type, startDate: "2026-09-15", endDate: "2026-09-26" })).body.data.id as string;
  const paper = (s: School, examId: string, date: string) =>
    request(app).post(`/api/v1/exams/${examId}/papers`).set(auth(s.token)).send({ classIds: [s.a.classId], papers: [{ subjectId: s.maths, date, startTime: "09:00", durationMinutes: 180 }] });

  it("is saved, says which test is there, and tells its teacher to move it; moving a paper on to one does the same", async () => {
    const s = await classroomSchool();
    await addTest(s, "2026-09-17");
    const exam = await schedule(s);
    const res = await paper(s, exam, "2026-09-17");
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data.testsThatDay).toEqual([{ label: "Class 5", subjectName: "English", date: "2026-09-17" }]);
    expect((await bell(s.tokens.dev)).find((n) => n.kind === "test.clash")).toMatchObject({ kind: "test.clash", title: "Change the day of your English test for Class 5", body: "17 Sep has the Half-Yearly Exam" });

    await addTest(s, "2026-09-18");
    const moved = await request(app).patch(`/api/v1/exams/${exam}/papers/${res.body.data.items[0].id}`).set(auth(s.token)).send({ date: "2026-09-18" });
    expect(moved.body.data.testsThatDay).toEqual([{ label: "Class 5", subjectName: "English", date: "2026-09-18" }]);
  });

  it("says nothing on a free day, or for a unit test, which goes on top of a school day", async () => {
    const s = await classroomSchool();
    await addTest(s, "2026-09-17");
    expect((await paper(s, await schedule(s), "2026-09-18")).body.data.testsThatDay).toEqual([]);
    const other = await classroomSchool("Hill View School", "hill.");
    await addTest(other, "2026-09-17");
    expect((await paper(other, await schedule(other, "unit_test"), "2026-09-17")).body.data.testsThatDay).toEqual([]);
  });
});

describe("a child who moves to another class or section", () => {
  it("keeps the marks of the tests written before", async () => {
    const s = await classroomSchool();
    const held = (await addTest(s, "2026-09-17")).body.data.id;
    await addTest(s, ahead);
    await mark(s, held, 15);
    await Enrolment.updateOne({ studentId: s.asha.id }, { $set: { classId: s.one.classId, sectionId: null } }).setOptions({ allTenants: true });

    const tests = await childTests(s);
    expect(tests.results.map((t: { id: string; marks: number }) => [t.id, t.marks])).toEqual([[held, 15]]);
    // The old class's coming test is not the child's any more.
    expect(tests.upcoming).toEqual([]);
    expect(tests.average).toBe(75);
  });
});
