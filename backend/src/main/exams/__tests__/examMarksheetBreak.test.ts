import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { auth } from "../../../test/timetable";

/**
 * Ways marks could go missing from a class's marksheets, or be counted wrong: the school changes the template, an exam or a subject after the marks
 * are in, a child is absent, an exam has no column. And the exam timetable the template page fills a template from.
 */

const api = "/api/v1/exams";
const docs = "/api/v1/documents/marksheet";
const PAST = "2026-09-15";
const EXAM = { name: "Half-Yearly Exam", type: "half_yearly", startDate: "2026-09-01", endDate: "2026-09-30" };

async function setUp(schoolName?: string, prefix?: string) {
  const s = await classroomSchool(schoolName, prefix);
  const exam = (await request(app).post(api).set(auth(s.token)).send(EXAM)).body.data as { id: string };
  const addPaper = async (subjectId: string, over: object = {}, examId = exam.id) => {
    const res = await request(app)
      .post(`${api}/${examId}/papers`)
      .set(auth(s.token))
      .send({ classIds: [s.class5.id], papers: [{ subjectId, date: PAST, startTime: "09:00", durationMinutes: 60, maxMarks: 100, ...over }] });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body.data.items[0] as { id: string };
  };
  const save = async (paperId: string, marks: object[], token = s.tokens.dev) => {
    const res = await request(app).put(`${api}/papers/${paperId}/marks`).set(auth(token)).send({ classId: s.a.classId, sectionId: s.a.sectionId, marks });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res;
  };
  const body = (subjects: object[], columns: object[]) => ({ name: "Term wise", classIds: [], studentFields: [], columns, subjects, summary: [{ key: "total", label: "Total marks" }, { key: "percentage", label: "Percentage" }], tableTitle: null, totalColumn: null, totalRow: "Total", percentageRow: null, summaryPairs: false });
  const COLUMN = [{ label: "TERM - I", counts: 100, exam: EXAM.name }];
  const template = async (subjects: object[], columns: object[] = COLUMN) => {
    const res = await request(app).post(`${docs}/templates`).set(auth(s.token)).send(body(subjects, columns));
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body.data.id as string;
  };
  const change = async (id: string, subjects: object[], columns: object[] = COLUMN) => {
    const res = await request(app).put(`${docs}/templates/${id}`).set(auth(s.token)).send(body(subjects, columns));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  };
  const sheets = async () => {
    const res = await request(app).get(`${api}/marksheets?classId=${s.a.classId}&sectionId=${s.a.sectionId}`).set(auth(s.token));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data;
  };
  const childOf = async (id: string) => (await sheets()).students.find((c: { id: string }) => c.id === id).sheet;
  const rowsOf = async (id: string) => {
    const sheet = await childOf(id);
    return [...sheet.lines, ...sheet.graded].map((l: { label: string; cells: string[] }) => [l.label, l.cells[0]]);
  };
  return { s, exam, addPaper, save, template, change, body, sheets, childOf, rowsOf };
}

const one = (name: string, cell: number | "grade" | null) => ({ name, parts: [{ name: "", cells: [cell] }] });
const two = (name: string, a: number | null = 80, b: number | null = 20) => ({ name, parts: [{ name: "Written", cells: [a] }, { name: "Oral", cells: [b] }] });
const linesOf = (studentId: string) => ({ studentId, marks: null, parts: [{ name: "Written", marks: 60, grade: null }, { name: "Oral", marks: 15, grade: null }] });

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("marks never go missing from a marksheet", () => {
  it("when a line is renamed after they were entered line by line: the whole marks are printed", async () => {
    const { s, addPaper, save, template, change, rowsOf, childOf } = await setUp();
    const id = await template([two("English")]);
    const paper = await addPaper(s.english);
    await save(paper.id, [linesOf(s.asha.id)]);
    await change(id, [{ name: "English", parts: [{ name: "Theory", cells: [80] }, { name: "Oral", cells: [20] }] }]);
    expect(await rowsOf(s.asha.id)).toEqual([["English Theory", "75/100"], ["English Oral", "-"]]);
    expect(await childOf(s.asha.id)).toMatchObject({ total: "75", outOf: 100 });
  });

  it("when the lines are made into one after they were entered", async () => {
    const { s, addPaper, save, template, change, rowsOf } = await setUp();
    const id = await template([two("English")]);
    const paper = await addPaper(s.english);
    await save(paper.id, [linesOf(s.asha.id)]);
    await change(id, [one("English", 100)]);
    expect(await rowsOf(s.asha.id)).toEqual([["English", "75"]]);
  });

  it('when the box of that subject and exam says "-"', async () => {
    const { s, addPaper, save, template, rowsOf, childOf } = await setUp();
    await template([two("English", null, null), one("Mathematics", 100)]);
    const paper = await addPaper(s.english);
    await save(paper.id, [{ studentId: s.asha.id, marks: 70 }]);
    expect(await rowsOf(s.asha.id)).toEqual([["English Written", "70"], ["English Oral", "-"], ["Mathematics", ""]]);
    expect(await childOf(s.asha.id)).toMatchObject({ total: "70", outOf: 100 });
  });

  it("when an exam with marks has no column, it is named", async () => {
    const { s, addPaper, save, template, sheets } = await setUp();
    await template([one("English", 100)]);
    const first = await addPaper(s.english);
    await save(first.id, [{ studentId: s.asha.id, marks: 70 }]);
    expect((await sheets()).unplaced).toEqual([]);
    const later = await request(app).post(api).set(auth(s.token)).send({ name: "Surprise Test", type: "unit_test", startDate: "2026-10-01", endDate: "2026-10-31" });
    expect(later.status, JSON.stringify(later.body)).toBe(201);
    const paper = await addPaper(s.english, { date: "2026-10-15" }, later.body.data.id);
    await save(paper.id, [{ studentId: s.asha.id, marks: 10 }]);
    expect((await sheets()).unplaced).toEqual(["Surprise Test"]);
  });
});

describe("renaming after the template was made", () => {
  it("an exam: its column follows, and its marks stay on the sheet", async () => {
    const { s, exam, addPaper, save, template, rowsOf } = await setUp();
    await template([one("English", 100)]);
    const paper = await addPaper(s.english);
    await save(paper.id, [{ studentId: s.asha.id, marks: 70 }]);
    const res = await request(app).patch(`${api}/${exam.id}`).set(auth(s.token)).send({ name: "Half Yearly Examination 2026" });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await rowsOf(s.asha.id)).toEqual([["English", "70"]]);
  });

  it("an exam that a column takes by its heading", async () => {
    const { s, exam, addPaper, save, template, rowsOf, sheets } = await setUp();
    await template([one("English", 100)], [{ label: EXAM.name, counts: 100 }]);
    const paper = await addPaper(s.english);
    await save(paper.id, [{ studentId: s.asha.id, marks: 70 }]);
    await request(app).patch(`${api}/${exam.id}`).set(auth(s.token)).send({ name: "Mid Year" });
    expect(await rowsOf(s.asha.id)).toEqual([["English", "70"]]);
    expect((await sheets()).template.columns[0].label).toBe("Mid Year");
  });

  it("a subject: its line follows", async () => {
    const { s, addPaper, save, template, rowsOf, sheets } = await setUp();
    await template([one("English", 100)]);
    const paper = await addPaper(s.english);
    await save(paper.id, [{ studentId: s.asha.id, marks: 70 }]);
    const res = await request(app).patch(`/api/v1/subjects/${s.english}`).set(auth(s.token)).send({ name: "English Language" });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await rowsOf(s.asha.id)).toEqual([["English Language", "70"]]);
    expect((await sheets()).missing).toEqual([]);
  });
});

describe("two schools with different patterns under the same names", () => {
  const lined = (first: string, a: number, second: string, b: number) => ({ name: "English", parts: [{ name: first, cells: [a] }, { name: second, cells: [b] }] });
  const marked = (studentId: string, first: string, a: number, second: string, b: number) => ({ studentId, marks: null, parts: [{ name: first, marks: a, grade: null }, { name: second, marks: b, grade: null }] });

  async function both() {
    const one = await setUp();
    const two = await setUp("Sunrise Senior Academy", "sen.");
    const oneTemplate = await one.template([lined("Written", 80, "Oral", 20)]);
    const twoTemplate = await two.template([lined("Theory", 70, "Practical", 30)]);
    const onePaper = await one.addPaper(one.s.english);
    const twoPaper = await two.addPaper(two.s.english);
    await one.save(onePaper.id, [marked(one.s.asha.id, "Written", 60, "Oral", 15)]);
    await two.save(twoPaper.id, [marked(two.s.asha.id, "Theory", 50, "Practical", 25)]);
    return { one, two, oneTemplate, twoTemplate, onePaper };
  }

  it("each prints its own lines and marks", async () => {
    const { one, two } = await both();
    expect(await one.rowsOf(one.s.asha.id)).toEqual([["English Written", "60/80"], ["English Oral", "15/20"]]);
    expect(await two.rowsOf(two.s.asha.id)).toEqual([["English Theory", "50/70"], ["English Practical", "25/30"]]);
  });

  it("neither can read or change what is the other's", async () => {
    const { one, two, oneTemplate, onePaper } = await both();
    const as = auth(two.s.token);
    const unit = `classId=${one.s.a.classId}&sectionId=${one.s.a.sectionId}`;
    expect((await request(app).get(`${api}/marksheets?${unit}`).set(as)).status).toBe(404);
    expect((await request(app).get(`${api}/papers/${onePaper.id}/marks?${unit}`).set(as)).status).toBe(404);
    expect((await request(app).put(`${api}/papers/${onePaper.id}/marks`).set(as).send({ classId: one.s.a.classId, sectionId: one.s.a.sectionId, marks: [] })).status).toBe(404);
    expect((await request(app).put(`${docs}/templates/${oneTemplate}`).set(as).send(two.body([{ name: "English", parts: [{ name: "", cells: [1] }] }], [{ label: "X", counts: 100 }]))).status).toBe(404);
    const theirs = { ...two.body([{ name: "English", parts: [{ name: "", cells: [1] }] }], [{ label: "X", counts: 100 }]), name: "Other", classIds: [one.s.class5.id] };
    expect((await request(app).post(`${docs}/templates`).set(as).send(theirs)).status).toBe(404);
    const page = (await request(app).get(docs).set(as)).body.data;
    expect(page.templates).toHaveLength(1);
    expect(page.timetable.flatMap((e: { papers: { classId: string }[] }) => e.papers.map((p) => p.classId))).toEqual([two.s.class5.id]);
  });

  it("one school renaming its exam and subject leaves the other's template as it was", async () => {
    const { one, two } = await both();
    expect((await request(app).patch(`${api}/${two.exam.id}`).set(auth(two.s.token)).send({ name: "Annual" })).status).toBe(200);
    expect((await request(app).patch(`/api/v1/subjects/${two.s.english}`).set(auth(two.s.token)).send({ name: "English Core" })).status).toBe(200);
    const mine = (await one.sheets()).template;
    expect([mine.columns[0].exam, mine.subjects[0].name]).toEqual([EXAM.name, "English"]);
    const theirs = (await two.sheets()).template;
    expect([theirs.columns[0].exam, theirs.subjects[0].name]).toEqual(["Annual", "English Core"]);
    expect(await two.rowsOf(two.s.asha.id)).toEqual([["English Core Theory", "50/70"], ["English Core Practical", "25/30"]]);
  });
});

describe("Save pressed with no child changed", () => {
  it("writes nothing: the sheet does not say marks were entered", async () => {
    const { s, addPaper, save, template } = await setUp();
    await template([two("English")]);
    // The paper is out of more than the lines add up to.
    const paper = await addPaper(s.english, { maxMarks: 150 });
    const res = await save(paper.id, []);
    expect(res.body.data).toMatchObject({ entry: null, marked: 0 });
    // The first marks after it are the first save.
    const first = await save(paper.id, [linesOf(s.asha.id)]);
    expect(first.body.data).toMatchObject({ marked: 1 });
    expect(first.body.data.entry).not.toBeNull();
  });
});

describe("counting", () => {
  it("an absent child is out of the same marks as one who sat the paper", async () => {
    const { s, addPaper, save, template, childOf } = await setUp();
    // The template says 80, the paper is out of 100.
    await template([one("English", 80)]);
    const paper = await addPaper(s.english);
    await save(paper.id, [{ studentId: s.asha.id, marks: 50 }, { studentId: s.kabir.id, marks: null, absent: true }]);
    expect((await childOf(s.asha.id)).outOf).toBe(100);
    expect(await childOf(s.kabir.id)).toMatchObject({ outOf: 100, total: "0", percent: "0%" });
  });

  it("an absent child of a subject with lines shows AB on each line and counts the paper once", async () => {
    const { s, addPaper, save, template, childOf, rowsOf } = await setUp();
    await template([two("English")]);
    const paper = await addPaper(s.english);
    await save(paper.id, [linesOf(s.asha.id), { studentId: s.kabir.id, marks: null, absent: true }]);
    expect(await rowsOf(s.kabir.id)).toEqual([["English Written", "AB"], ["English Oral", "AB"]]);
    expect(await childOf(s.kabir.id)).toMatchObject({ outOf: 100, total: "0" });
  });

  it("marks entered line by line stay out of the lines, whatever the paper is changed to", async () => {
    const { s, exam, addPaper, save, template } = await setUp();
    await template([two("English")]);
    const paper = await addPaper(s.english);
    await save(paper.id, [linesOf(s.asha.id)]);
    const res = await request(app).patch(`${api}/${exam.id}/papers/${paper.id}`).set(auth(s.token)).send({ maxMarks: 150 });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const cards = await request(app).get(`${api}/${exam.id}/class-report-cards?classId=${s.a.classId}&sectionId=${s.a.sectionId}`).set(auth(s.token));
    expect(cards.body.data.items.find((c: { student: { id: string } }) => c.student.id === s.asha.id).subjects[0]).toMatchObject({ marks: 75, outOf: 100 });
  });

  it("two columns cannot take the same exam", async () => {
    const { s, body } = await setUp();
    const columns = [{ label: "TERM - I", counts: 50, exam: EXAM.name }, { label: "TERM - II", counts: 50, exam: EXAM.name }];
    const res = await request(app).post(`${docs}/templates`).set(auth(s.token)).send(body([{ name: "English", parts: [{ name: "", cells: [50, 50] }] }], columns));
    expect(res.status).toBe(400);
  });

  it("an exam with a long name can be chosen for a column", async () => {
    const { template } = await setUp();
    await template([one("English", 100)], [{ label: "TERM - I", counts: 100, exam: "x".repeat(80) }]);
  });
});

describe("the exam timetable on the template page", () => {
  it("lists this year's exams with their papers, class by class", async () => {
    const { s, addPaper } = await setUp();
    await addPaper(s.english, { maxMarks: 50 });
    await addPaper(s.maths, { startTime: "11:00", maxMarks: null });
    const res = await request(app).get(docs).set(auth(s.token));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const [half] = res.body.data.timetable;
    expect(half).toMatchObject({ name: EXAM.name, full: true });
    expect(half.papers).toEqual(
      expect.arrayContaining([
        { classId: s.class5.id, subject: "English", maxMarks: 50, parts: [] },
        { classId: s.class5.id, subject: "Mathematics", maxMarks: null, parts: [] },
      ])
    );
    expect(half.papers).toHaveLength(2);
  });
});

describe("whatever the school does to the template after the marks are in", () => {
  it("the child's total on the sheet is what was entered", async () => {
    const { s, addPaper, save, template, change, childOf } = await setUp();
    const english = two("English");
    const id = await template([english, one("Mathematics", 100)]);
    await save((await addPaper(s.english)).id, [linesOf(s.asha.id)]);
    await save((await addPaper(s.maths, { startTime: "11:00" })).id, [{ studentId: s.asha.id, marks: 40 }], s.tokens.meena);

    let seed = 11;
    const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const NAMES = ["Written", "Oral", "Theory", "Viva"];
    const cell = () => (next(4) === 0 ? null : [10, 20, 50, 80, 100][next(5)]);
    const made = () => {
      const names = [...NAMES].sort(() => next(3) - 1).slice(0, 1 + next(3));
      return names.map((name) => ({ name: names.length === 1 && next(2) ? "" : name, cells: [cell()] }));
    };
    for (let round = 0; round < 60; round += 1) {
      const subjects = [
        { name: "English", parts: made() },
        { name: "Mathematics", parts: made() },
      ];
      await change(id, subjects);
      const sheet = await childOf(s.asha.id);
      expect({ total: sheet.total, outOf: sheet.outOf }, `round ${round}: ${JSON.stringify(subjects)}`).toEqual({ total: "115", outOf: 200 });
    }
  });
});
