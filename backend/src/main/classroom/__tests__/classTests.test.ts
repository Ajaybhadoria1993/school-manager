import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { schoolDayAfter, schoolDayOnOrBefore } from "../../../test/schoolDay";
import { auth } from "../../../test/timetable";
import { NotificationService } from "../../notifications/services/notification.service";
import { todayInIndia } from "../../students/schemas/students.schemas";

/**
 * Class tests (2026-12-09, owner: "exam management decide karti hai, lekin class test / unit test teacher decide kare: 18 Dec ko apni class mein test lena
 * hai to bana saku; class teacher, admin aur jo teacher le raha hai sabko pata ho; admin side bhi ek tab, wahan bhi number daal paye; bacche ka performance
 * har koi dekh paye"). The test itself is the teacher's `ClassTest` (diary.test.ts); this is the list across classes and who hears of it.
 */
const api = "/api/v1/classroom";
// The last school day up to now (a test is not set on a Sunday), and the nth school day still to come.
const today = schoolDayOnOrBefore(todayInIndia());
const ahead = (n: number) => schoolDayAfter(todayInIndia(), n);
const addTest = (token: string, u: object, body: object) => request(app).post(`${api}/tests`).set(auth(token)).send({ ...u, ...body });
const all = (token: string) => request(app).get(`${api}/tests/all`).set(auth(token));
const bell = async (token: string) => {
  await NotificationService.idle();
  return (await request(app).get("/api/v1/notifications").set(auth(token))).body.data as { items: { kind: string; title: string; body: string; link?: string }[] };
};

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("the list of class tests across classes", () => {
  it("gives the school every test of every class, with its class, who set it and how far its marks are", async () => {
    const s = await classroomSchool();
    const later = (await addTest(s.tokens.dev, s.a, { subjectId: s.english, date: ahead(3), topic: "Poems", maxMarks: 20 })).body.data;
    const held = (await addTest(s.tokens.meena, s.a, { subjectId: s.maths, date: today, topic: "Fractions", maxMarks: 20 })).body.data;
    await request(app).put(`${api}/tests/${held.id}/marks`).set(auth(s.tokens.meena)).send({ marks: [{ studentId: s.asha.id, marks: 15, absent: false }] });

    const res = await all(s.tokens.admin);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    // Held (marks in) comes by date: the coming one first, then the held.
    expect(res.body.data.items.map((t: { id: string }) => t.id)).toEqual([later.id, held.id]);
    expect(res.body.data.items[0]).toMatchObject({ classId: s.a.classId, sectionId: s.a.sectionId, label: "Class 5", subjectName: "English", topic: "Poems", by: "Dev Patel", children: 2, marked: 0, canWrite: false });
    expect(res.body.data.items[1]).toMatchObject({ subjectName: "Mathematics", by: "Meena Singh", marked: 1, average: 75 });
    // The school reads them (it does not set a test or mark it) and sets none of its own.
    expect(res.body.data.classes).toEqual([]);
  });

  it("gives a teacher the tests of the classes they hold or teach in, and the classes and subjects they may set a test for", async () => {
    const s = await classroomSchool();
    const english = (await addTest(s.tokens.dev, s.a, { subjectId: s.english, date: ahead(2), topic: "Poems", maxMarks: 20 })).body.data;
    const maths = (await addTest(s.tokens.meena, s.a, { subjectId: s.maths, date: ahead(4), topic: "Fractions", maxMarks: 20 })).body.data;

    // Dev teaches English in Class 5: sees both tests of the class, writes only his own.
    const dev = (await all(s.tokens.dev)).body.data;
    expect(dev.items.map((t: { id: string; canWrite: boolean }) => [t.id, t.canWrite])).toEqual([
      [english.id, true],
      [maths.id, false],
    ]);
    expect(dev.classes).toEqual([{ classId: s.a.classId, sectionId: s.a.sectionId, label: "Class 5", subjects: [{ id: s.english, name: "English" }] }]);

    // Meena holds the class and teaches its Mathematics: she sees every test, writes (and sets) only Mathematics.
    const meena = (await all(s.tokens.meena)).body.data;
    expect(meena.items.map((t: { subjectName: string; canWrite: boolean }) => [t.subjectName, t.canWrite])).toEqual([["English", false], ["Mathematics", true]]);
    expect(meena.classes[0].subjects.map((x: { name: string }) => x.name)).toEqual(["Mathematics"]);

    // Kiran has no class; nobody sees another class's tests.
    expect((await all(s.tokens.kiran)).body.data).toEqual({ items: [], classes: [] });
    await addTest(s.token, s.one, { subjectId: s.maths, date: today, topic: "x", maxMarks: 10 });
    expect((await all(s.tokens.dev)).body.data.items).toHaveLength(2);
  });

  it("is for the school and teachers; a parent has no way in", async () => {
    const s = await classroomSchool();
    expect((await all(s.tokens.ravi)).status).toBe(403);
  });

  it("is the subject teacher's alone to set, mark and take away: the school and the class teacher only read", async () => {
    const s = await classroomSchool();
    const body = { marks: [{ studentId: s.asha.id, marks: 18, absent: false }, { studentId: s.kabir.id, marks: null, absent: true }] };
    const mine = { subjectId: s.english, date: today, topic: "Poems", maxMarks: 20 };
    // The school and the class teacher (Meena teaches Mathematics, not English) cannot set an English test.
    for (const token of [s.tokens.admin, s.tokens.meena]) {
      const refused = await addTest(token, s.a, mine);
      expect([refused.status, refused.body.code]).toEqual([403, "NOT_THEIR_SUBJECT"]);
    }
    const id = (await addTest(s.tokens.dev, s.a, mine)).body.data.id;
    for (const token of [s.tokens.admin, s.tokens.meena]) {
      expect((await request(app).put(`${api}/tests/${id}/marks`).set(auth(token)).send(body)).status).toBe(403);
      expect((await request(app).delete(`${api}/tests/${id}`).set(auth(token))).status).toBe(403);
    }
    expect((await request(app).put(`${api}/tests/${id}/marks`).set(auth(s.tokens.dev)).send(body)).status).toBe(200);
    // Everyone reads the same sheet.
    for (const token of [s.tokens.admin, s.tokens.meena]) {
      const sheet = (await request(app).get(`${api}/tests/${id}`).set(auth(token))).body.data;
      expect(sheet.canWrite).toBe(false);
      expect(sheet.students.map((c: { name: string; marks: number | null; absent: boolean }) => [c.name, c.marks, c.absent])).toEqual([
        ["Asha Verma", 18, false],
        ["Kabir Rao", null, true],
      ]);
    }
  });

  it("refuses a class test on a day the class writes a full exam, and takes it on any other day", async () => {
    const s = await classroomSchool();
    const day = ahead(5);
    const exam = (await request(app).post("/api/v1/exams").set(auth(s.token)).send({ name: "Half-Yearly Exam", type: "half_yearly", startDate: ahead(4), endDate: ahead(9) })).body.data;
    expect(exam, "exam").toBeTruthy();
    const paper = await request(app).post(`/api/v1/exams/${exam.id}/papers`).set(auth(s.token)).send({ classIds: [s.a.classId], papers: [{ subjectId: s.english, date: day, startTime: "09:00", durationMinutes: 180 }] });
    expect(paper.status, JSON.stringify(paper.body)).toBe(201);
    const refused = await addTest(s.tokens.dev, s.a, { subjectId: s.english, date: day, topic: "Poems", maxMarks: 20 });
    expect([refused.status, refused.body.code]).toEqual([409, "EXAM_DAY"]);
    expect(refused.body.message).toContain("Half-Yearly");
    // The day before has no paper: the test is taken.
    expect((await addTest(s.tokens.dev, s.a, { subjectId: s.english, date: ahead(4), topic: "Poems", maxMarks: 20 })).status).toBe(201);
  });

  it("refuses a class test on a Sunday or a holiday, and takes it on the next school day", async () => {
    const s = await classroomSchool();
    const body = { subjectId: s.english, topic: "Poems", maxMarks: 20 };
    await request(app).post("/api/v1/classroom/calendar").set(auth(s.token)).send({ title: "Gandhi Jayanti", kind: "holiday", startDate: "2026-10-02" });

    const sunday = await addTest(s.tokens.dev, s.a, { ...body, date: "2026-10-04" });
    expect([sunday.status, sunday.body.code, sunday.body.message]).toEqual([409, "NOT_A_SCHOOL_DAY", "4 Oct is a Sunday: choose another day for the test."]);
    const holiday = await addTest(s.tokens.dev, s.a, { ...body, date: "2026-10-02" });
    expect([holiday.status, holiday.body.message]).toEqual([409, "2 Oct is a holiday (Gandhi Jayanti): choose another day for the test."]);
    expect((await all(s.tokens.admin)).body.data.items).toEqual([]);
    expect((await addTest(s.tokens.dev, s.a, { ...body, date: "2026-10-05" })).status).toBe(201);
  });

  it("gives the list of the class's children as soon as the test is set, and takes marks only once the test is held", async () => {
    const s = await classroomSchool();
    const id = (await addTest(s.tokens.dev, s.a, { subjectId: s.english, date: ahead(1), topic: "Poems", maxMarks: 20 })).body.data.id;
    const sheet = (await request(app).get(`${api}/tests/${id}`).set(auth(s.tokens.admin))).body.data;
    expect(sheet.students.map((c: { name: string; marks: number | null }) => [c.name, c.marks])).toEqual([["Asha Verma", null], ["Kabir Rao", null]]);
    const early = await request(app).put(`${api}/tests/${id}/marks`).set(auth(s.tokens.dev)).send({ marks: [{ studentId: s.asha.id, marks: 5, absent: false }] });
    expect([early.status, early.body.code]).toEqual([409, "TEST_NOT_HELD"]);
  });
});

describe("who hears of a class test", () => {
  it("tells the class teacher and the school when another teacher sets a test, enters its marks or takes it away", async () => {
    const s = await classroomSchool();
    const test = (await addTest(s.tokens.dev, s.a, { subjectId: s.english, date: today, topic: "Poems", maxMarks: 20 })).body.data;
    // The class teacher (Meena) is not the one who set it: she is told, with the day and the topic.
    expect((await bell(s.tokens.meena)).items[0]).toMatchObject({ kind: "test.added", title: "English test for Class 5" });
    expect((await bell(s.tokens.admin)).items[0]).toMatchObject({ kind: "test.added", title: "English test for Class 5" });
    // The teacher who set it is not told of their own act.
    expect((await bell(s.tokens.dev)).items.filter((i) => i.kind === "test.added")).toEqual([]);

    await request(app).put(`${api}/tests/${test.id}/marks`).set(auth(s.tokens.dev)).send({ marks: [{ studentId: s.asha.id, marks: 15, absent: false }] });
    expect((await bell(s.tokens.meena)).items[0]).toMatchObject({ kind: "marks.saved", title: "Marks of English: Poems" });

    // A test with marks stays: they are cleared before it is taken away.
    await request(app).put(`${api}/tests/${test.id}/marks`).set(auth(s.tokens.dev)).send({ marks: [{ studentId: s.asha.id, marks: null }] });
    await request(app).delete(`${api}/tests/${test.id}`).set(auth(s.tokens.dev));
    expect((await bell(s.tokens.meena)).items[0]).toMatchObject({ kind: "test.removed" });
  });
});
