import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { auth } from "../../../test/timetable";

/**
 * A grade where marks would be, the lines of a subject (Written, Oral) from the school's marksheet template, and the class's marksheets drawn on
 * that template (2026-12-20). A grade is kept with the number it counts as: the middle of the teacher's own range for it.
 */

const api = "/api/v1/exams";
const PAST = "2026-09-15";
const EXAM = { name: "Half-Yearly Exam", type: "half_yearly", startDate: "2026-04-10", endDate: "2027-03-20" };
const SCALE = [
  { name: "A+", from: 90, to: 100 },
  { name: "A", from: 80, to: 90 },
  { name: "B", from: 60, to: 80 },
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
  const setScale = (token: string, grades: object[] = SCALE) => request(app).put(`${api}/grade-scale`).set(auth(token)).send({ grades });
  const template = async (subjects: object[], columns: object[] = [{ label: "TERM - I", counts: 100, exam: EXAM.name }]) => {
    const res = await request(app)
      .post("/api/v1/documents/marksheet/templates")
      .set(auth(s.token))
      .send({ name: "Term wise", classIds: [], studentFields: [{ key: "name", label: "Student Name", size: "full" }], columns, subjects, summary: [{ key: "total", label: "Total marks" }, { key: "percentage", label: "Percentage" }], tableTitle: null, totalColumn: null, totalRow: "Total", percentageRow: null, summaryPairs: false });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
  };
  const marksheets = (token: string) => request(app).get(`${api}/marksheets?classId=${s.a.classId}&sectionId=${s.a.sectionId ?? "none"}`).set(auth(token));
  return { s, exam, addPaper, sheet, save, setScale, template, marksheets };
}

const LINES = [
  { name: "English", parts: [{ name: "Written", cells: [80] }, { name: "Oral", cells: [20] }] },
  { name: "Mathematics", parts: [{ name: "", cells: [50] }] },
];

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("a teacher's own grade ranges", () => {
  it("are empty until written, then kept for that teacher only", async () => {
    const { s, setScale } = await setUp();
    const read = async (token: string) => (await request(app).get(`${api}/grade-scale`).set(auth(token))).body.data;
    expect(await read(s.tokens.dev)).toEqual({ grades: [] });
    expect((await setScale(s.tokens.dev)).status).toBe(200);
    expect(await read(s.tokens.dev)).toEqual({ grades: SCALE });
    expect(await read(s.tokens.meena)).toEqual({ grades: [] });
  });

  it("take only A to D with or without +, a lower number first, and ranges that do not overlap", async () => {
    const { s, setScale } = await setUp();
    for (const grades of [[{ name: "E", from: 0, to: 10 }], [{ name: "a", from: 0, to: 10 }], [{ name: "A", from: 90, to: 80 }], [{ name: "A", from: 80, to: 101 }], [{ name: "A", from: 80, to: 95 }, { name: "A+", from: 90, to: 100 }], [{ name: "A", from: 0, to: 10 }, { name: "A", from: 10, to: 20 }]]) {
      expect((await setScale(s.tokens.dev, grades)).status, JSON.stringify(grades)).toBe(400);
    }
    expect((await setScale(s.tokens.ravi)).status).toBe(403);
  });
});

describe("a grade where marks would be", () => {
  it("needs the teacher's range for it, and counts as its middle", async () => {
    const { s, addPaper, sheet, save, setScale } = await setUp();
    const paper = await addPaper(s.english);
    const give = [{ studentId: s.asha.id, marks: null, grade: "A" }];
    expect((await save(paper.id, s.tokens.dev, give)).body.code).toBe("GRADE_NOT_SET");
    await setScale(s.tokens.dev);
    expect((await save(paper.id, s.tokens.dev, give)).status).toBe(200);
    const asha = (await sheet(paper.id, s.tokens.dev)).students.find((c: { id: string }) => c.id === s.asha.id);
    // A is 80 to 90 per cent: 85 per cent of 50.
    expect(asha).toMatchObject({ grade: "A", marks: 42.5, locked: true });
    expect((await sheet(paper.id, s.tokens.dev)).scale).toEqual(SCALE);
  });

  it("stays what it was when saved again after the range changed, and another grade is a change the lock holds", async () => {
    const { s, addPaper, sheet, save, setScale } = await setUp();
    const paper = await addPaper(s.english);
    await setScale(s.tokens.dev);
    await save(paper.id, s.tokens.dev, [{ studentId: s.asha.id, marks: null, grade: "A" }]);
    await setScale(s.tokens.dev, [{ name: "A", from: 70, to: 80 }, { name: "B", from: 50, to: 70 }]);
    expect((await save(paper.id, s.tokens.dev, [{ studentId: s.asha.id, marks: null, grade: "A" }])).status).toBe(200);
    expect((await sheet(paper.id, s.tokens.dev)).students.find((c: { id: string }) => c.id === s.asha.id).marks).toBe(42.5);
    expect((await save(paper.id, s.tokens.dev, [{ studentId: s.asha.id, marks: null, grade: "B" }])).body.code).toBe("CHANGE_NEEDS_REQUEST");
  });

  it("is kept when a screen that knows numbers only sends the same number back", async () => {
    const { s, addPaper, sheet, save, setScale } = await setUp();
    const paper = await addPaper(s.english);
    await setScale(s.tokens.dev);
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
    await setScale(s.tokens.dev);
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
    await setScale(s.tokens.dev);
    await save(paper.id, s.tokens.dev, [
      { studentId: s.asha.id, marks: null, grade: "A" },
      { studentId: s.kabir.id, marks: 30 },
    ]);
    const published = await request(app).post(`${api}/${exam.id}/publish`).set(auth(s.tokens.meena)).send({ classId: s.a.classId, sectionId: s.a.sectionId });
    expect(published.status, JSON.stringify(published.body)).toBe(200);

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
    await setScale(s.tokens.dev);
    const half = await save(paper.id, s.tokens.dev, [{ studentId: s.asha.id, marks: null, parts: [{ name: "Written", marks: 60, grade: null }] }]);
    expect(half.status).toBe(400);
    const over = await save(paper.id, s.tokens.dev, [{ studentId: s.asha.id, marks: null, parts: [{ name: "Written", marks: 81, grade: null }, { name: "Oral", marks: 1, grade: null }] }]);
    expect(over.status).toBe(400);
    const res = await save(paper.id, s.tokens.dev, [{ studentId: s.asha.id, marks: null, parts: [{ name: "Written", marks: 60, grade: null }, { name: "Oral", marks: null, grade: "B" }] }]);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    // 60 written, and B (60 to 80 per cent, so 70) of the 20 for oral.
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
    await setScale(s.tokens.dev);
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
