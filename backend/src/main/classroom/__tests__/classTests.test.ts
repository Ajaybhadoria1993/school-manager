import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { auth } from "../../../test/timetable";
import { NotificationService } from "../../notifications/services/notification.service";
import { todayInIndia } from "../../students/schemas/students.schemas";

/**
 * Class tests (2026-12-09, owner: "exam management decide karti hai, lekin class test / unit test teacher decide kare: 18 Dec ko apni class mein test lena
 * hai to bana saku; class teacher, admin aur jo teacher le raha hai sabko pata ho; admin side bhi ek tab, wahan bhi number daal paye; bacche ka performance
 * har koi dekh paye"). The test itself is the teacher's `ClassTest` (diary.test.ts); this is the list across classes and who hears of it.
 */
const api = "/api/v1/classroom";
const today = todayInIndia();
const shift = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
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
    const later = (await addTest(s.tokens.dev, s.a, { subjectId: s.english, date: shift(today, 3), topic: "Poems", maxMarks: 20 })).body.data;
    const held = (await addTest(s.tokens.meena, s.a, { subjectId: s.maths, date: today, topic: "Fractions", maxMarks: 20 })).body.data;
    await request(app).put(`${api}/tests/${held.id}/marks`).set(auth(s.tokens.meena)).send({ marks: [{ studentId: s.asha.id, marks: 15, absent: false }] });

    const res = await all(s.tokens.admin);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    // Held (marks in) comes by date: the coming one first, then the held.
    expect(res.body.data.items.map((t: { id: string }) => t.id)).toEqual([later.id, held.id]);
    expect(res.body.data.items[0]).toMatchObject({ classId: s.a.classId, sectionId: s.a.sectionId, label: "Class 5", subjectName: "English", topic: "Poems", by: "Dev Patel", children: 2, marked: 0, canWrite: true });
    expect(res.body.data.items[1]).toMatchObject({ subjectName: "Mathematics", by: "Meena Singh", marked: 1, average: 75 });
    // The school does not set tests of its own here.
    expect(res.body.data.classes).toEqual([]);
  });

  it("gives a teacher the tests of the classes they hold or teach in, and the classes and subjects they may set a test for", async () => {
    const s = await classroomSchool();
    const english = (await addTest(s.tokens.dev, s.a, { subjectId: s.english, date: shift(today, 2), topic: "Poems", maxMarks: 20 })).body.data;
    const maths = (await addTest(s.tokens.meena, s.a, { subjectId: s.maths, date: shift(today, 4), topic: "Fractions", maxMarks: 20 })).body.data;

    // Dev teaches English in Class 5: sees both tests of the class, writes only his own.
    const dev = (await all(s.tokens.dev)).body.data;
    expect(dev.items.map((t: { id: string; canWrite: boolean }) => [t.id, t.canWrite])).toEqual([
      [english.id, true],
      [maths.id, false],
    ]);
    expect(dev.classes).toEqual([{ classId: s.a.classId, sectionId: s.a.sectionId, label: "Class 5", subjects: [{ id: s.english, name: "English" }] }]);

    // Meena holds the class: every subject of it.
    const meena = (await all(s.tokens.meena)).body.data;
    expect(meena.items.every((t: { canWrite: boolean }) => t.canWrite)).toBe(true);
    expect(meena.classes[0].subjects.map((x: { name: string }) => x.name).sort()).toEqual(["English", "Mathematics"]);

    // Kiran has no class; nobody sees another class's tests.
    expect((await all(s.tokens.kiran)).body.data).toEqual({ items: [], classes: [] });
    await addTest(s.token, s.one, { subjectId: s.maths, date: today, topic: "x", maxMarks: 10 });
    expect((await all(s.tokens.dev)).body.data.items).toHaveLength(2);
  });

  it("is for the school and teachers; a parent has no way in", async () => {
    const s = await classroomSchool();
    expect((await all(s.tokens.ravi)).status).toBe(403);
  });

  it("lets the school enter the marks of any class test, so everyone reads the same performance", async () => {
    const s = await classroomSchool();
    const id = (await addTest(s.tokens.dev, s.a, { subjectId: s.english, date: today, topic: "Poems", maxMarks: 20 })).body.data.id;
    const put = await request(app).put(`${api}/tests/${id}/marks`).set(auth(s.tokens.admin)).send({ marks: [{ studentId: s.asha.id, marks: 18, absent: false }, { studentId: s.kabir.id, marks: null, absent: true }] });
    expect(put.status, JSON.stringify(put.body)).toBe(200);
    const sheet = (await request(app).get(`${api}/tests/${id}`).set(auth(s.tokens.meena))).body.data;
    expect(sheet.students.map((c: { name: string; marks: number | null; absent: boolean }) => [c.name, c.marks, c.absent])).toEqual([
      ["Asha Verma", 18, false],
      ["Kabir Rao", null, true],
    ]);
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

    await request(app).delete(`${api}/tests/${test.id}`).set(auth(s.tokens.dev));
    expect((await bell(s.tokens.meena)).items[0]).toMatchObject({ kind: "test.removed" });
  });
});
