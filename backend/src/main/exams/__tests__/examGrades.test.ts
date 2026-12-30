import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { auth } from "../../../test/timetable";
import { graceOver } from "../../../test/grace";

/**
 * A grade where marks would be, the lines of a subject (Written, Oral) from the school's marksheet template, and the class's marksheets drawn on
 * that template (2026-12-20). A grade is one of the school's own (the school admin's scale, 2026-12-22)
 * and is kept with the number it counts as: the middle of its range.
 */

const api = "/api/v1/exams";
const PAST = "2026-09-15";
const EXAM = { name: "Half-Yearly Exam", type: "half_yearly", startDate: "2026-04-10", endDate: "2027-03-20" };
const BANDS = [
  { min: 90, grade: "A+" },
  { min: 80, grade: "A" },
  { min: 60, grade: "B" },
  { min: 0, grade: "E" },
];
/** What those bands are as ranges: each grade runs up to the one above it. */
const SCALE = [
  { name: "A+", from: 90, to: 100 },
  { name: "A", from: 80, to: 89 },
  { name: "B", from: 60, to: 79 },
  { name: "E", from: 0, to: 59 },
];

async function setUp() {
  const s = await classroomSchool();
  const exam = (await request(app).post(api).set(auth(s.token)).send(EXAM)).body.data as { id: string };
  const addPaper = async (subjectId: string, over: object = {}) => {
    const res = await request(app)
      .post(`${api}/${exam.id}/papers`)
      .set(auth(s.token))
      .send({ classIds: [s.class5.id], papers: [{ subjectId, date: PAST, startTime: "09:00", durationMinutes: 60, maxMarks: 50, ...over }] });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body.data.items[0] as { id: string };
  };
  const sheet = async (paperId: string, token: string) => (await request(app).get(`${api}/papers/${paperId}/marks?classId=${s.a.classId}&sectionId=${s.a.sectionId ?? "none"}`).set(auth(token))).body.data;
  const save = (paperId: string, token: string, marks: object[]) => request(app).put(`${api}/papers/${paperId}/marks`).set(auth(token)).send({ classId: s.a.classId, sectionId: s.a.sectionId, marks });
  const settings = (over: object = {}, token = s.token) => request(app).put("/api/v1/documents/settings").set(auth(token)).send({ passPercent: 33, gradeBands: BANDS, showRank: true, principalName: "", ...over });
  const setScale = async (over: object = {}) => {
    const res = await settings(over);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  };
  const template = async (subjects: object[], columns: object[] = [{ label: "TERM - I", counts: 100, exam: EXAM.name }]) => {
    const res = await request(app)
      .post("/api/v1/documents/marksheet/templates")
      .set(auth(s.token))
      .send({ name: "Term wise", classIds: [], studentFields: [{ key: "name", label: "Student Name", size: "full" }], columns, subjects, summary: [{ key: "total", label: "Total marks" }, { key: "percentage", label: "Percentage" }], tableTitle: null, totalColumn: null, totalRow: "Total", percentageRow: null, summaryPairs: false });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
  };
  const marksheets = (token: string) => request(app).get(`${api}/marksheets?classId=${s.a.classId}&sectionId=${s.a.sectionId ?? "none"}`).set(auth(token));
  return { s, exam, addPaper, sheet, save, settings, setScale, template, marksheets };
}

const LINES = [
  { name: "English", parts: [{ name: "Written", cells: [80] }, { name: "Oral", cells: [20] }] },
  { name: "Mathematics", parts: [{ name: "", cells: [50] }] },
];

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("the school's grades", () => {
  const read = async (token: string) => (await request(app).get(`${api}/grade-scale`).set(auth(token))).body.data.grades;

  it("are the usual scale until the admin writes their own, and every teacher sees the same", async () => {
    const { s, addPaper, sheet, setScale } = await setUp();
    expect((await read(s.tokens.dev)).map((g: { name: string }) => g.name)).toEqual(["A1", "A2", "B1", "B2", "C1", "C2", "D", "E"]);
    const paper = await addPaper(s.english);
    expect((await sheet(paper.id, s.tokens.dev)).give).toBe("either");
    await setScale();
    expect(await read(s.tokens.dev)).toEqual(SCALE);
    expect(await read(s.tokens.meena)).toEqual(SCALE);
    expect((await sheet(paper.id, s.tokens.dev)).scale).toEqual(SCALE);
  });

  it("are written by the school only: not by a teacher, and not the old way", async () => {
    const { s, settings } = await setUp();
    expect((await settings({}, s.tokens.dev)).status).toBe(403);
    const old = await request(app).put(`${api}/grade-scale`).set(auth(s.tokens.dev)).send({ grades: [{ name: "A", from: 0, to: 100 }] });
    expect(old.body.code).toBe("GRADES_BY_SCHOOL");
    expect((await settings({ marksEntry: "letters" })).status).toBe(400);
  });

  it("can have any names the school likes", async () => {
    const { s, addPaper, save, setScale } = await setUp();
    await setScale({ gradeBands: [{ min: 75, grade: "Outstanding" }, { min: 0, grade: "Good" }] });
    const paper = await addPaper(s.english);
    expect((await save(paper.id, s.tokens.dev, [{ studentId: s.asha.id, marks: null, grade: "A" }])).body.code).toBe("GRADE_NOT_SET");
    const res = await save(paper.id, s.tokens.dev, [{ studentId: s.asha.id, marks: null, grade: "Outstanding" }]);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    // 75 to 100 per cent: 87.5 of 100 is 44 of 50, to the nearest half.
    expect(res.body.data.students.find((c: { id: string }) => c.id === s.asha.id)).toMatchObject({ grade: "Outstanding", marks: 44 });
  });
});

describe("what the school says teachers fill", () => {
  const marksOf = (studentId: string, marks: number) => ({ studentId, marks });
  const gradeFor = (studentId: string, grade: string) => ({ studentId, marks: null, grade });

  it("marks only: a grade is refused", async () => {
    const { s, addPaper, sheet, save, setScale } = await setUp();
    await setScale({ marksEntry: "marks" });
    const paper = await addPaper(s.english);
    expect((await sheet(paper.id, s.tokens.dev)).give).toBe("marks");
    expect((await save(paper.id, s.tokens.dev, [gradeFor(s.asha.id, "A")])).body.code).toBe("GRADE_NOT_ALLOWED");
    expect((await save(paper.id, s.tokens.dev, [marksOf(s.asha.id, 40)])).status).toBe(200);
  });

  it("grades only: a number is refused, absent is not", async () => {
    const { s, addPaper, sheet, save, setScale } = await setUp();
    await setScale({ marksEntry: "grades" });
    const paper = await addPaper(s.english);
    expect((await sheet(paper.id, s.tokens.dev)).give).toBe("grades");
    expect((await save(paper.id, s.tokens.dev, [marksOf(s.asha.id, 40)])).body.code).toBe("MARKS_NOT_ALLOWED");
    const res = await save(paper.id, s.tokens.dev, [gradeFor(s.asha.id, "A"), { studentId: s.kabir.id, marks: null, absent: true }]);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  });

  it("changed after marks are in: what is saved stays, and only new boxes follow it", async () => {
    const { s, addPaper, save, setScale } = await setUp();
    await setScale();
    const numbers = await addPaper(s.english);
    const grades = await addPaper(s.maths, { startTime: "11:00" });
    await save(numbers.id, s.tokens.dev, [marksOf(s.asha.id, 40)]);
    await save(grades.id, s.tokens.meena, [gradeFor(s.asha.id, "A")]);

    await setScale({ marksEntry: "grades" });
    const later = await save(numbers.id, s.tokens.dev, [marksOf(s.asha.id, 40), gradeFor(s.kabir.id, "B")]);
    expect(later.status, JSON.stringify(later.body)).toBe(200);

    await setScale({ marksEntry: "marks" });
    const after = await save(grades.id, s.tokens.meena, [gradeFor(s.asha.id, "A"), marksOf(s.kabir.id, 30)]);
    expect(after.status, JSON.stringify(after.body)).toBe(200);
    expect(after.body.data.students.find((c: { id: string }) => c.id === s.asha.id)).toMatchObject({ grade: "A" });
  });

  it('a subject the template marks "G" takes a grade, whatever the school chose, and the sheet prints it', async () => {
    const { s, addPaper, sheet, save, setScale, template, marksheets } = await setUp();
    await setScale({ marksEntry: "marks" });
    await template([...LINES.slice(0, 1), { name: "Mathematics", parts: [{ name: "", cells: ["grade"] }] }]);
    const paper = await addPaper(s.maths);
    expect((await sheet(paper.id, s.tokens.meena)).give).toBe("grades");
    expect((await save(paper.id, s.tokens.meena, [marksOf(s.asha.id, 40)])).body.code).toBe("MARKS_NOT_ALLOWED");
    expect((await save(paper.id, s.tokens.meena, [gradeFor(s.asha.id, "B")])).status).toBe(200);
    const asha = (await marksheets(s.token)).body.data.students.find((c: { id: string }) => c.id === s.asha.id);
    expect(asha.sheet.graded.map((l: { label: string; cells: string[] }) => [l.label, l.cells])).toEqual([["Mathematics", ["B"]]]);
  });

  it("line by line too: a number line follows the school, a grade line always takes a grade", async () => {
    const { s, addPaper, save, setScale, template } = await setUp();
    await template([{ name: "English", parts: [{ name: "Written", cells: [80] }, { name: "Oral", cells: ["grade"] }] }]);
    const paper = await addPaper(s.english);
    const lines = (studentId: string, written: number | null, grade: string | null) => ({ studentId, marks: null, parts: [{ name: "Written", marks: written, grade }, { name: "Oral", marks: null, grade: "A" }] });
    await setScale({ marksEntry: "grades" });
    expect((await save(paper.id, s.tokens.dev, [lines(s.asha.id, 60, null)])).body.code).toBe("MARKS_NOT_ALLOWED");
    await setScale({ marksEntry: "marks" });
    expect((await save(paper.id, s.tokens.dev, [lines(s.asha.id, null, "B")])).body.code).toBe("GRADE_NOT_ALLOWED");
    expect((await save(paper.id, s.tokens.dev, [lines(s.asha.id, 60, null)])).status).toBe(200);
  });
});

describe("a grade where marks would be", () => {
  it("needs to be one of the school's, and counts as the middle of its range", async () => {
    const { s, addPaper, sheet, save, setScale } = await setUp();
    const paper = await addPaper(s.english);
    const give = [{ studentId: s.asha.id, marks: null, grade: "A" }];
    expect((await save(paper.id, s.tokens.dev, give)).body.code).toBe("GRADE_NOT_SET");
    await setScale();
    expect((await save(paper.id, s.tokens.dev, give)).status).toBe(200);
    const asha = (await sheet(paper.id, s.tokens.dev)).students.find((c: { id: string }) => c.id === s.asha.id);
    // A is 80 to 89 per cent: 84.5 per cent of 50, to the nearest half.
    expect(asha).toMatchObject({ grade: "A", marks: 42.5, locked: false });
    expect((await sheet(paper.id, s.tokens.dev)).scale).toEqual(SCALE);
  });

  it("stays what it was when saved again after the range changed, and another grade is a change the lock holds", async () => {
    const { s, addPaper, sheet, save, setScale } = await setUp();
    const paper = await addPaper(s.english);
    await setScale();
    await save(paper.id, s.tokens.dev, [{ studentId: s.asha.id, marks: null, grade: "A" }]);
    await setScale({ gradeBands: [{ min: 70, grade: "A" }, { min: 50, grade: "B" }, { min: 0, grade: "E" }] });
    expect((await save(paper.id, s.tokens.dev, [{ studentId: s.asha.id, marks: null, grade: "A" }])).status).toBe(200);
    expect((await sheet(paper.id, s.tokens.dev)).students.find((c: { id: string }) => c.id === s.asha.id).marks).toBe(42.5);
    await graceOver();
    expect((await save(paper.id, s.tokens.dev, [{ studentId: s.asha.id, marks: null, grade: "B" }])).body.code).toBe("CHANGE_NEEDS_REQUEST");
  });

  it("is kept when a screen that knows numbers only sends the same number back", async () => {
    const { s, addPaper, sheet, save, setScale } = await setUp();
    const paper = await addPaper(s.english);
    await setScale();
    await save(paper.id, s.tokens.dev, [{ studentId: s.asha.id, marks: null, grade: "A" }]);
    // The website sends the whole sheet with numbers: an unchanged one is no change, and another child can be added.
    const res = await save(paper.id, s.tokens.dev, [
      { studentId: s.asha.id, marks: 42.5, absent: false },
      { studentId: s.kabir.id, marks: 20, absent: false },
    ]);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((await sheet(paper.id, s.tokens.dev)).students.find((c: { id: string }) => c.id === s.asha.id)).toMatchObject({ grade: "A", marks: 42.5 });
  });

  it("is said on the report card as the grade the teacher gave", async () => {
    const { s, exam, addPaper, save, setScale } = await setUp();
    const paper = await addPaper(s.english);
    await setScale();
    await save(paper.id, s.tokens.dev, [{ studentId: s.asha.id, marks: null, grade: "A" }]);
    const cards = await request(app).get(`${api}/${exam.id}/class-report-cards?classId=${s.a.classId}&sectionId=${s.a.sectionId ?? "none"}`).set(auth(s.tokens.meena));
    expect(cards.status, JSON.stringify(cards.body)).toBe(200);
    const asha = cards.body.data.items.find((c: { student: { id: string } }) => c.student.id === s.asha.id);
    expect(asha.subjects[0]).toMatchObject({ subject: "English", given: "A" });
  });
});

describe("what a parent sees of a grade", () => {
  it("is the grade on the child's marks and report card, once the class is published", async () => {
    const { s, exam, addPaper, save, setScale } = await setUp();
    const paper = await addPaper(s.english);
    await setScale();
    await save(paper.id, s.tokens.dev, [
      { studentId: s.asha.id, marks: null, grade: "A" },
      { studentId: s.kabir.id, marks: 30 },
    ]);
    const published = await request(app).post(`${api}/${exam.id}/publish`).set(auth(s.tokens.meena)).send({ classId: s.a.classId, sectionId: s.a.sectionId });
    expect(published.status, JSON.stringify(published.body)).toBe(200);
    // Published is not seen yet: the school sends the child to the parent app first (2026-12-22).
    const sent = await request(app).post(`${api}/${exam.id}/release`).set(auth(s.token)).send({ classId: s.a.classId, sectionId: s.a.sectionId, studentIds: [s.asha.id], allowDues: true });
    expect(sent.status, JSON.stringify(sent.body)).toBe(200);

    const child = `/api/v1/parent/children/${s.asha.id}`;
    const exams = await request(app).get(`${child}/exams`).set(auth(s.tokens.ravi));
    expect(exams.body.data.items[0].papers[0].result).toMatchObject({ grade: "A", marks: 42.5 });
    const card = await request(app).get(`${child}/report-card?examId=${exam.id}`).set(auth(s.tokens.ravi));
    expect(card.body.data.subjects[0]).toMatchObject({ given: "A" });
  });
});

describe("the lines of a subject, from the school's marksheet template", () => {
  it("are asked for line by line, and add up to the paper's marks out of the lines' own total", async () => {
    const { s, addPaper, sheet, save, setScale, template } = await setUp();
    await template(LINES);
    const paper = await addPaper(s.english);
    const blank = await sheet(paper.id, s.tokens.dev);
    expect(blank.lines).toEqual([
      { name: "Written", max: 80 },
      { name: "Oral", max: 20 },
    ]);
    expect(blank.maxMarks).toBe(100);
    await setScale();
    const half = await save(paper.id, s.tokens.dev, [{ studentId: s.asha.id, marks: null, parts: [{ name: "Written", marks: 60, grade: null }] }]);
    expect(half.status).toBe(400);
    const over = await save(paper.id, s.tokens.dev, [{ studentId: s.asha.id, marks: null, parts: [{ name: "Written", marks: 81, grade: null }, { name: "Oral", marks: 1, grade: null }] }]);
    expect(over.status).toBe(400);
    const res = await save(paper.id, s.tokens.dev, [{ studentId: s.asha.id, marks: null, parts: [{ name: "Written", marks: 60, grade: null }, { name: "Oral", marks: null, grade: "B" }] }]);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    // 60 written, and B (60 to 79 per cent, so 69.5) of the 20 for oral.
    expect(res.body.data.students.find((c: { id: string }) => c.id === s.asha.id)).toMatchObject({
      marks: 74,
      grade: null,
      parts: [
        { name: "Written", marks: 60, grade: null },
        { name: "Oral", marks: 14, grade: "B" },
      ],
    });
  });

  it("are not asked for where marks of the whole subject are already in", async () => {
    const { s, addPaper, sheet, save, template } = await setUp();
    const paper = await addPaper(s.english);
    await save(paper.id, s.tokens.dev, [{ studentId: s.asha.id, marks: 30 }]);
    await template(LINES);
    expect((await sheet(paper.id, s.tokens.dev)).lines).toEqual([]);
  });
});

describe("the class's marksheets on the school's template", () => {
  it("show each child's marks and grades in the exam's column, for the class teacher and the school", async () => {
    const { s, addPaper, save, setScale, template, marksheets } = await setUp();
    await template(LINES);
    const english = await addPaper(s.english);
    const maths = await addPaper(s.maths, { startTime: "11:00" });
    await setScale();
    await save(english.id, s.tokens.dev, [{ studentId: s.asha.id, marks: null, parts: [{ name: "Written", marks: 60, grade: null }, { name: "Oral", marks: null, grade: "B" }] }]);
    await save(maths.id, s.tokens.meena, [{ studentId: s.asha.id, marks: 40 }]);

    const res = await marksheets(s.tokens.meena);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((await marksheets(s.token)).status).toBe(200);
    expect((await marksheets(s.tokens.kiran)).status).toBe(403);
    const asha = res.body.data.students.find((c: { id: string }) => c.id === s.asha.id);
    expect(asha.name).toBe("Asha Verma");
    expect(asha.fields).toEqual([{ label: "Student Name", value: "Asha Verma", size: "full" }]);
    expect(asha.sheet.columns).toEqual([{ label: "TERM - I", max: null }]);
    expect(asha.sheet.lines.map((l: { label: string; cells: string[] }) => [l.label, l.cells])).toEqual([
      ["English Written", ["60/80"]],
      ["English Oral", ["B"]],
      ["Mathematics", ["40/50"]],
    ]);
    expect(asha.sheet).toMatchObject({ total: "114", outOf: 150, percent: "76%", totalRow: ["114"] });
    // A child with nothing in yet has empty boxes, and no percentage is made of them.
    const kabir = res.body.data.students.find((c: { id: string }) => c.id !== s.asha.id);
    expect(kabir.sheet.lines[0].cells).toEqual([""]);
    expect(kabir.sheet).toMatchObject({ total: "", percent: "" });
  });

  it("say what is missing while no column is an exam of this year", async () => {
    const { template, marksheets, s } = await setUp();
    await template(LINES, [{ label: "TERM - I", counts: 100 }]);
    expect((await marksheets(s.token)).body.code).toBe("NO_EXAM_COLUMN");
  });
});
