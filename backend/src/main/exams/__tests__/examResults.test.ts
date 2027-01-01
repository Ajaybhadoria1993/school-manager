import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { graceOver } from "../../../test/grace";
import { publishAllClasses } from "../../../test/publish";
import { addTiming, auth } from "../../../test/timetable";

/**
 * Result (2026-12-04, user: "jese exam time table banta hai wese hi har teacher ke paas marksheet aa jaye blank; Result tab; exam hote hi us
 * teacher ke paas sab bachchon ki list; kitne marks aaye aur kitne mein se, dono dynamic; har teacher apne subject ke liye. Admin side bhi Result
 * tab: sab bachchon ka result, kis class ka kaisa gaya"). A marksheet is one paper in one class (or section): its out-of is the paper's until the
 * teacher writes another for that class.
 */

const api = "/api/v1/exams";
const details = (res: request.Response) => res.body.details as { path: string; message: string }[];
const PAST = "2026-09-15";
const LATER = "2027-03-18";
const EXAM = { name: "Half-Yearly Exam", type: "half_yearly", startDate: "2026-04-10", endDate: "2027-03-20" };

async function setUp() {
  const s = await classroomSchool();
  const exam = (await request(app).post(api).set(auth(s.token)).send(EXAM)).body.data as { id: string };
  const addPaper = async (classIds: string[], subjectId: string, date: string, over: object = {}) => {
    const res = await request(app)
      .post(`${api}/${exam.id}/papers`)
      .set(auth(s.token))
      .send({ classIds, papers: [{ subjectId, date, startTime: "09:00", durationMinutes: 60, maxMarks: 50, ...over }] });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body.data.items[0] as { id: string };
  };
  type U = { classId: string; sectionId: string | null };
  const sheet = (paperId: string, token: string, u: U = s.a) => request(app).get(`${api}/papers/${paperId}/marks?classId=${u.classId}&sectionId=${u.sectionId ?? "none"}`).set(auth(token));
  const save = (paperId: string, token: string, marks: object[], over: object = {}, u: U = s.a) =>
    request(app)
      .put(`${api}/papers/${paperId}/marks`)
      .set(auth(token))
      .send({ classId: u.classId, sectionId: u.sectionId, marks, ...over });
  const mine = (token: string, examId = exam.id) => request(app).get(`${api}/teacher/results?examId=${examId}`).set(auth(token));
  const overview = (token: string = s.token) => request(app).get(`${api}/${exam.id}/results`).set(auth(token));
  const classResult = (u: U = s.a, token: string = s.token) => request(app).get(`${api}/${exam.id}/results/class?classId=${u.classId}&sectionId=${u.sectionId ?? "none"}`).set(auth(token));
  const myClass = (token: string, examId = exam.id) => request(app).get(`${api}/teacher/class-results?examId=${examId}`).set(auth(token));
  const got = (studentId: string, marks: number | null, absent = false) => ({ studentId, marks, absent });
  const find = (q: string, token: string = s.token) => request(app).get(`${api}/${exam.id}/results/students`).query({ q }).set(auth(token));
  return { s, exam, addPaper, sheet, save, mine, myClass, overview, classResult, got, find };
}

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("a teacher's marksheets", () => {
  it("are one per paper and class of the subject they teach, blank until marks are entered, the unheld ones too", async () => {
    const { s, exam, addPaper, mine } = await setUp();
    const english = await addPaper([s.class5.id, s.class1.id], s.english, PAST);
    const maths = await addPaper([s.class5.id], s.maths, LATER);

    const dev = await mine(s.tokens.dev);
    expect(dev.status, JSON.stringify(dev.body)).toBe(200);
    expect(dev.body.data.exam).toEqual({ id: exam.id, name: "Half-Yearly Exam" });
    // Dev teaches English in Class 5 only: no sheet for Class 1, none for Mathematics.
    expect(dev.body.data.sheets).toEqual([
      expect.objectContaining({ paperId: english.id, classId: s.a.classId, sectionId: s.a.sectionId, label: "Class 5", subject: { id: s.english, name: "English" }, date: PAST, held: true, maxMarks: 50, children: 2, marked: 0 }),
    ]);

    // The class teacher of Class 5 teaches its Mathematics: their own subject only.
    const meena = (await mine(s.tokens.meena)).body.data.sheets;
    expect(meena.map((x: { paperId: string; held: boolean }) => [x.paperId, x.held])).toEqual([[maths.id, false]]);

    expect((await mine(s.tokens.kiran)).body.data.sheets).toEqual([]);
    // Only the class teacher holds a class: the web gives them the My class marksheet.
    expect((await mine(s.tokens.meena)).body.data.heldClasses).toBe(1);
    expect(dev.body.data.heldClasses).toBe(0);
  });

  it("are for teachers only, of an exam that is there", async () => {
    const { s, mine } = await setUp();
    expect((await mine(s.tokens.ravi)).status).toBe(403);
    expect((await mine(s.token)).status).toBe(403);
    const missing = await mine(s.tokens.dev, "64b64b64b64b64b64b64b64b");
    expect(missing.status).toBe(404);
    expect(missing.body.code).toBe("EXAM_NOT_FOUND");
    expect((await request(app).get(`${api}/teacher/results`).set(auth(s.tokens.dev))).status).toBe(400);
  });

  it("include a subject the published class timetable gives them, and they may enter it", async () => {
    const { s, addPaper, mine, sheet, save, got } = await setUp();
    await addTiming(s.token);
    const grid = "/api/v1/timetable/grid";
    const put = await request(app).put(grid).set(auth(s.token)).send({ ...s.a, cells: [{ day: 1, period: 1, lessons: [{ subjectId: s.maths, teacherId: s.kiran }] }] });
    expect(put.status, JSON.stringify(put.body)).toBe(200);
    expect((await request(app).post(`${grid}/publish`).set(auth(s.token)).send(s.a)).status).toBe(200);
    const maths = await addPaper([s.class5.id], s.maths, PAST);

    expect((await mine(s.tokens.kiran)).body.data.sheets.map((x: { paperId: string }) => x.paperId)).toEqual([maths.id]);
    expect((await sheet(maths.id, s.tokens.kiran)).body.data.canWrite).toBe(true);
    const saved = await save(maths.id, s.tokens.kiran, [got(s.asha.id, 20)]);
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect((await mine(s.tokens.kiran)).body.data.sheets[0].marked).toBe(1);
    // Not the class's other subject: it is not in their Result list and they cannot enter it. (2026-12-09: a teacher the timetable puts in the class
    // is a teacher of the class like one the subject list names, who may look at the class's other sheets: read only.)
    const english = await addPaper([s.class5.id], s.english, PAST, { startTime: "11:00" });
    expect((await mine(s.tokens.kiran)).body.data.sheets.map((x: { paperId: string }) => x.paperId)).toEqual([maths.id]);
    const other = await sheet(english.id, s.tokens.kiran);
    expect(other.status).toBe(200);
    expect(other.body.data.canWrite).toBe(false);
    expect((await save(english.id, s.tokens.kiran, [got(s.asha.id, 20)])).status).toBe(403);
  });
});

describe("what a marksheet is out of", () => {
  it("is what the teacher writes, for that class only: the paper and its other classes keep theirs", async () => {
    const { s, exam, addPaper, sheet, save, mine, got } = await setUp();
    const paper = await addPaper([s.class5.id, s.class1.id], s.english, PAST);
    const res = await save(paper.id, s.tokens.dev, [got(s.asha.id, 90), got(s.kabir.id, null, true)], { maxMarks: 100 });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toMatchObject({ maxMarks: 100, average: 90, marked: 2 });
    expect((await sheet(paper.id, s.token)).body.data.maxMarks).toBe(100);
    expect((await sheet(paper.id, s.token, s.one)).body.data.maxMarks).toBe(50);
    expect((await mine(s.tokens.dev)).body.data.sheets[0]).toMatchObject({ maxMarks: 100, marked: 2 });
    const detail = (await request(app).get(`${api}/${exam.id}`).set(auth(s.token))).body.data;
    expect(detail.papers[0].maxMarks).toBe(50);
  });

  it("stays when marks are saved again without saying it, and the marks are held to it", async () => {
    const { s, addPaper, sheet, save, got } = await setUp();
    const paper = await addPaper([s.class5.id], s.english, PAST);
    await save(paper.id, s.tokens.dev, [got(s.asha.id, 18)], { maxMarks: 20 });
    expect((await save(paper.id, s.tokens.dev, [got(s.kabir.id, 15)])).status).toBe(200);
    expect((await sheet(paper.id, s.token)).body.data).toMatchObject({ maxMarks: 20, average: 83 });
    const over = await save(paper.id, s.token, [got(s.kabir.id, 21)]);
    expect(over.status).toBe(400);
    expect(details(over)).toContainEqual({ path: "marks", message: "Marks are out of 20" });
  });

  it("cannot go below a mark already on the sheet, and is a whole number from 1 to 1000", async () => {
    const { s, addPaper, sheet, save, got } = await setUp();
    const paper = await addPaper([s.class5.id], s.english, PAST);
    await save(paper.id, s.tokens.dev, [got(s.asha.id, 40)]);
    await graceOver();
    // After the 15 minutes a teacher does not change what a sheet with marks is out of (docs/requests.md); the school admin does, never below a mark on it.
    expect((await save(paper.id, s.tokens.dev, [got(s.kabir.id, 10)], { maxMarks: 60 })).body.code).toBe("MARKS_LOCKED");
    const low = await save(paper.id, s.token, [got(s.kabir.id, 10)], { maxMarks: 30 });
    expect(low.status).toBe(400);
    expect(details(low)).toContainEqual({ path: "maxMarks", message: "Marks up to 40 are entered: it cannot be out of less than 40" });
    for (const wrong of [0, 1001, 12.5]) {
      const res = await save(paper.id, s.tokens.dev, [got(s.kabir.id, 1)], { maxMarks: wrong });
      expect(res.status, String(wrong)).toBe(400);
      expect(details(res)[0].path).toBe("maxMarks");
    }
    expect((await sheet(paper.id, s.token)).body.data).toMatchObject({ maxMarks: 50, marked: 1 });
  });

  it("can be written by the teacher when the time table left it empty", async () => {
    const { s, addPaper, sheet, save, got } = await setUp();
    const paper = await addPaper([s.class5.id], s.english, PAST, { maxMarks: null });
    const none = await save(paper.id, s.tokens.dev, [got(s.asha.id, 10)]);
    expect(none.status).toBe(409);
    expect(none.body.code).toBe("NO_MAX_MARKS");
    expect((await save(paper.id, s.tokens.dev, [got(s.asha.id, 10)], { maxMarks: 25 })).status).toBe(200);
    expect((await sheet(paper.id, s.token)).body.data).toMatchObject({ maxMarks: 25, average: 40 });
  });

  it("does not stop the school from changing the paper's own: that sheet keeps what its teacher wrote", async () => {
    const { s, exam, addPaper, sheet, save, got } = await setUp();
    const paper = await addPaper([s.class5.id], s.english, PAST);
    await save(paper.id, s.tokens.dev, [got(s.asha.id, 90)], { maxMarks: 100 });
    const patch = await request(app).patch(`${api}/${exam.id}/papers/${paper.id}`).set(auth(s.token)).send({ maxMarks: 40 });
    expect(patch.status, JSON.stringify(patch.body)).toBe(200);
    expect((await sheet(paper.id, s.token)).body.data.maxMarks).toBe(100);
  });

  it("is what the class's exam list, the parent and the report card count by", async () => {
    const { s, exam, addPaper, save, got } = await setUp();
    await publishAllClasses(s.tenantId, exam.id);
    const paper = await addPaper([s.class5.id], s.english, PAST);
    await save(paper.id, s.tokens.dev, [got(s.asha.id, 80)], { maxMarks: 100 });

    const klass = (await request(app).get(`${api}/class?classId=${s.a.classId}&sectionId=${s.a.sectionId}`).set(auth(s.tokens.dev))).body.data;
    expect(klass.items[0].papers[0].maxMarks).toBe(100);

    const parent = await request(app).get(`/api/v1/parent/children/${s.asha.id}/exams`).set(auth(s.tokens.ravi));
    expect(parent.status, JSON.stringify(parent.body)).toBe(200);
    expect(parent.body.data.items[0].papers[0]).toMatchObject({ maxMarks: 100, result: { marks: 80, percent: 80 } });
    expect(parent.body.data.items[0].summary).toMatchObject({ marks: 80, outOf: 100, percent: 80 });

    const card = await request(app).get(`/api/v1/documents/students/${s.asha.id}/report-card?examId=${exam.id}`).set(auth(s.token));
    expect(card.status, JSON.stringify(card.body)).toBe(200);
    expect(card.body.data.totals).toMatchObject({ marks: 80, outOf: 100, percent: 80 });
  });
});

describe("the school's Result", () => {
  it("says how each class did: its children, the subjects fully marked, its average and its best", async () => {
    const { s, addPaper, save, overview, got } = await setUp();
    const english = await addPaper([s.class5.id, s.class1.id], s.english, PAST);
    const maths = await addPaper([s.class5.id], s.maths, PAST, { startTime: "11:00", maxMarks: 100 });
    await save(english.id, s.token, [got(s.asha.id, 40), got(s.kabir.id, 20)]);
    await save(maths.id, s.token, [got(s.asha.id, 90)]);

    const res = await overview();
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    // Asha: 130 of 150 = 87%. Kabir: 20 of 50 = 40%. Class 1 has nothing in yet. In the school's class order.
    expect(res.body.data.classes).toEqual([
      { classId: s.class1.id, sectionId: null, label: "Class 1", students: 1, subjects: 1, done: 0, average: null, highest: null, report: { ready: false, waiting: [{ subject: "English", left: 1 }], canPublish: true, canTakeBack: false, published: null, sent: null } },
      { classId: s.a.classId, sectionId: s.a.sectionId, label: "Class 5", students: 2, subjects: 2, done: 1, average: 64, highest: 87, report: { ready: false, waiting: [{ subject: "Mathematics", left: 1 }], canPublish: true, canTakeBack: false, published: null, sent: null } },
    ]);
  });

  it("gives every child of a class with their marks by paper, their total and percent", async () => {
    const { s, addPaper, save, classResult, got } = await setUp();
    const english = await addPaper([s.class5.id], s.english, PAST);
    const maths = await addPaper([s.class5.id], s.maths, LATER, { maxMarks: 100 });
    await save(english.id, s.token, [got(s.asha.id, 18), got(s.kabir.id, null, true)], { maxMarks: 20 });

    const res = await classResult();
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.label).toBe("Class 5");
    expect(res.body.data.papers).toEqual([
      { id: english.id, subject: { id: s.english, name: "English" }, date: PAST, held: true, maxMarks: 20, gradeOnly: false, marked: 2, takers: 2 },
      { id: maths.id, subject: { id: s.maths, name: "Mathematics" }, date: LATER, held: false, maxMarks: 100, gradeOnly: false, marked: 0, takers: 2 },
    ]);
    const byName = Object.fromEntries(res.body.data.students.map((c: { name: string }) => [c.name, c]));
    expect(byName["Asha Verma"]).toMatchObject({ results: [{ marks: 18, absent: false, outOf: 20 }, null], total: 18, outOf: 20, percent: 90 });
    // Absent is 0 of the paper's marks (2026-12-04); the paper still to be marked is not in the total yet.
    expect(byName["Kabir Rao"]).toMatchObject({ results: [{ marks: null, absent: true, outOf: 20 }, null], total: 0, outOf: 20, percent: 0 });
  });

  it("counts an absent paper as 0 out of its full marks, in the child's percent; the class average leaves it out (2027-01-01)", async () => {
    const { s, addPaper, save, overview, classResult, got } = await setUp();
    const english = await addPaper([s.class5.id], s.english, PAST);
    const maths = await addPaper([s.class5.id], s.maths, PAST, { startTime: "11:00", maxMarks: 100 });
    await save(english.id, s.token, [got(s.asha.id, 40), got(s.kabir.id, 40)]);
    await save(maths.id, s.token, [got(s.asha.id, 90), got(s.kabir.id, null, true)]);

    const byName = Object.fromEntries((await classResult()).body.data.students.map((c: { name: string }) => [c.name, c]));
    // Kabir: 40 of 50 + 100, not 40 of 50.
    expect(byName["Kabir Rao"]).toMatchObject({ total: 40, outOf: 150, percent: 27 });
    expect(byName["Asha Verma"]).toMatchObject({ total: 130, outOf: 150, percent: 87 });
    // The average of what each child sat: 87 and 80.
    expect((await overview()).body.data.classes[0]).toMatchObject({ average: 84, highest: 87 });
  });

  it("finds a student by name or admission number in any class, with their class's columns", async () => {
    const { s, addPaper, save, find, got } = await setUp();
    const english = await addPaper([s.class5.id, s.class1.id], s.english, PAST);
    await save(english.id, s.token, [got(s.asha.id, 40), got(s.kabir.id, 20)]);

    const res = await find("  ASHA ");
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.more).toBe(false);
    expect(res.body.data.classes).toHaveLength(1);
    const five = res.body.data.classes[0];
    expect(five.label).toBe("Class 5");
    expect(five.papers.map((p: { subject: { name: string } }) => p.subject.name)).toEqual(["English"]);
    expect(five.students).toEqual([expect.objectContaining({ name: "Asha Verma", total: 40, outOf: 50, percent: 80 })]);

    const byNumber = await find(five.students[0].admissionNumber);
    expect(byNumber.body.data.classes[0].students.map((c: { name: string }) => c.name)).toEqual(["Asha Verma"]);
    expect((await find("zzzz")).body.data).toEqual({ classes: [], more: false });

    const short = await find("a");
    expect(short.status).toBe(400);
    expect(details(short)[0].message).toBe("Type at least 2 letters");
  });

  it("is not for a teacher or a parent, nor of a class that is not the school's", async () => {
    const { s, overview, classResult } = await setUp();
    expect((await overview(s.tokens.meena)).status).toBe(403);
    expect((await overview(s.tokens.ravi)).status).toBe(403);
    expect((await classResult(s.a, s.tokens.meena)).status).toBe(403);
    expect((await request(app).get(`${api}/64b64b64b64b64b64b64b64b/results/students?q=asha`).set(auth(s.token))).status).toBe(404);
    expect((await request(app).get(`${api}/64b64b64b64b64b64b64b64b/results/students?q=asha`).set(auth(s.tokens.meena))).status).toBe(403);
    expect((await classResult({ classId: "64b64b64b64b64b64b64b64b", sectionId: null })).status).toBe(404);
    expect((await request(app).get(`${api}/64b64b64b64b64b64b64b64b/results`).set(auth(s.token))).status).toBe(404);
  });
});

describe("a class teacher's marksheet of their class", () => {
  it("has every subject of the class and every child, blank before the exam, and fills as the subject teachers enter marks", async () => {
    const { s, addPaper, save, myClass, got } = await setUp();
    const english = await addPaper([s.class5.id], s.english, PAST);
    const maths = await addPaper([s.class5.id], s.maths, LATER, { maxMarks: 100 });

    const before = await myClass(s.tokens.meena);
    expect(before.status, JSON.stringify(before.body)).toBe(200);
    expect(before.body.data.classes).toHaveLength(1);
    const blank = before.body.data.classes[0];
    expect(blank.label).toBe("Class 5");
    expect(blank.papers.map((p: { id: string; held: boolean }) => [p.id, p.held])).toEqual([[english.id, true], [maths.id, false]]);
    expect(blank.students.map((c: { name: string; results: unknown[] }) => [c.name, c.results])).toEqual([
      ["Asha Verma", [null, null]],
      ["Kabir Rao", [null, null]],
    ]);

    // Dev (English teacher) enters his marks: the class teacher sees them, the other column stays blank.
    expect((await save(english.id, s.tokens.dev, [got(s.asha.id, 40), got(s.kabir.id, null, true)])).status).toBe(200);
    const after = (await myClass(s.tokens.meena)).body.data.classes[0];
    const byName = Object.fromEntries(after.students.map((c: { name: string }) => [c.name, c]));
    expect(byName["Asha Verma"]).toMatchObject({ results: [{ marks: 40, absent: false, outOf: 50 }, null], total: 40, outOf: 50, percent: 80 });
    expect(byName["Kabir Rao"]).toMatchObject({ results: [{ marks: null, absent: true, outOf: 50 }, null], total: 0, percent: 0 });
  });

  it("is only of the classes they hold: a subject teacher or a teacher with no class has none; the school and parents are refused", async () => {
    const { s, addPaper, myClass } = await setUp();
    await addPaper([s.class5.id], s.english, PAST);
    expect((await myClass(s.tokens.dev)).body.data.classes).toEqual([]);
    expect((await myClass(s.tokens.kiran)).body.data.classes).toEqual([]);
    expect((await myClass(s.token)).status).toBe(403);
    expect((await myClass(s.tokens.ravi)).status).toBe(403);
  });

  it("leaves out a class with no paper in the exam, and answers 404 for an exam that is not there", async () => {
    const { s, myClass } = await setUp();
    expect((await myClass(s.tokens.meena)).body.data.classes).toEqual([]);
    const missing = await myClass(s.tokens.meena, "64b64b64b64b64b64b64b64b");
    expect(missing.status).toBe(404);
    expect(missing.body.code).toBe("EXAM_NOT_FOUND");
    expect((await request(app).get(`${api}/teacher/class-results`).set(auth(s.tokens.meena))).status).toBe(400);
  });
});
