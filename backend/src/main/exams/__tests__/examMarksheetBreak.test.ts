import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { auth } from "../../../test/timetable";
import { MarksheetTemplate } from "../../documents/models/MarksheetTemplate";
import { ExamMark } from "../models/ExamMark";

/**
 * The marksheet is made from the class's exam timetable (2027-01-01, the owner), and marks never go missing from it or are counted wrong: an exam or a subject is
 * renamed after the marks are in, a child is absent, the teacher gives marks out of something else, an old template is still saved.
 */

const api = "/api/v1/exams";
const docs = "/api/v1/documents/marksheet";
const PAST = "2026-09-15";
const EXAM = { name: "Half-Yearly Exam", type: "half_yearly", startDate: "2026-09-01", endDate: "2026-09-30" };
const PARTS = [{ name: "Written", max: 80 }, { name: "Oral", max: 20 }];

async function setUp(schoolName?: string, prefix?: string) {
  const s = await classroomSchool(schoolName, prefix);
  const makeExam = async (over: object = {}) => {
    const res = await request(app).post(api).set(auth(s.token)).send({ ...EXAM, ...over });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body.data as { id: string };
  };
  const exam = await makeExam();
  const addPaper = async (subjectId: string, over: object = {}, examId = exam.id, classId = s.class5.id) => {
    const res = await request(app)
      .post(`${api}/${examId}/papers`)
      .set(auth(s.token))
      .send({ classIds: [classId], papers: [{ subjectId, date: PAST, startTime: "09:00", durationMinutes: 60, ...("parts" in over ? {} : { maxMarks: 100 }), ...over }] });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body.data.items[0] as { id: string };
  };
  const save = async (paperId: string, marks: object[], token = s.tokens.dev, over: object = {}) => {
    const res = await request(app).put(`${api}/papers/${paperId}/marks`).set(auth(token)).send({ classId: s.a.classId, sectionId: s.a.sectionId, marks, ...over });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res;
  };
  const change = (examId: string, body: object) => request(app).patch(`${api}/${examId}`).set(auth(s.token)).send(body);
  const sheets = async () => {
    const res = await request(app).get(`${api}/marksheets?classId=${s.a.classId}&sectionId=${s.a.sectionId}`).set(auth(s.token));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data;
  };
  const childOf = async (id: string) => (await sheets()).students.find((c: { id: string }) => c.id === id).sheet;
  const rowsOf = async (id: string) => {
    const sheet = await childOf(id);
    return [...sheet.lines, ...sheet.graded].map((l: { label: string; cells: string[] }) => [l.label, ...l.cells]);
  };
  return { s, exam, makeExam, addPaper, save, change, sheets, childOf, rowsOf };
}

const linesOf = (studentId: string, first = "Written", a = 60, second = "Oral", b = 15) => ({ studentId, marks: null, parts: [{ name: first, marks: a, grade: null }, { name: second, marks: b, grade: null }] });

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("the marksheet follows the exam timetable", () => {
  it("a class has the subjects of its own papers, whatever an old template of the school says", async () => {
    const { s, addPaper, rowsOf } = await setUp();
    await MarksheetTemplate.create({ tenantId: s.tenantId, name: "Mark Sheet", nameKey: "mark sheet", classIds: [], columns: [{ label: "TERM - I", counts: 20 }], subjects: [{ name: "EVS", parts: [{ name: "Oral", cells: [50] }] }] });
    await addPaper(s.english, { maxMarks: 50 });
    await addPaper(s.maths, { startTime: "11:00", maxMarks: 50 });
    expect(await rowsOf(s.asha.id)).toEqual([["English", ""], ["Mathematics", ""]]);
    const page = (await request(app).get(docs).set(auth(s.token))).body.data;
    expect(page.classes).toEqual([
      { id: s.class5.id, name: "Class 5", columns: [{ label: EXAM.name, counts: 100 }], subjects: [{ name: "English", parts: [{ name: "", cells: [50] }] }, { name: "Mathematics", parts: [{ name: "", cells: [50] }] }] },
    ]);
  });

  it("a later exam is a column by itself, and one that counts 0% is left off", async () => {
    const { s, exam, makeExam, addPaper, save, change, sheets, rowsOf, childOf } = await setUp();
    await save((await addPaper(s.english)).id, [{ studentId: s.asha.id, marks: 70 }]);
    const test = await makeExam({ name: "Surprise Test", type: "unit_test", startDate: "2026-10-01", endDate: "2026-10-31" });
    await save((await addPaper(s.english, { date: "2026-10-15", maxMarks: 50 }, test.id)).id, [{ studentId: s.asha.id, marks: 10 }]);
    expect(await rowsOf(s.asha.id)).toEqual([["English", "70", "10"]]);
    expect((await sheets()).unplaced).toEqual([]);

    // Both exams are over: how much they count is still the school's to say, nothing else of them is.
    process.env.PAST_EXAM_DAYS = "refuse";
    const [weight, more] = [await change(exam.id, { counts: 20 }), await change(exam.id, { counts: 20, name: "Other" })];
    process.env.PAST_EXAM_DAYS = "allow";
    expect(weight.status, JSON.stringify(weight.body)).toBe(200);
    expect(more.body.code).toBe("EXAM_OVER");
    expect((await change(exam.id, { counts: 101 })).status).toBe(400);
    expect((await change(test.id, { counts: 80 })).status).toBe(200);
    // 20% of 70/100 and 80% of 10/50.
    expect(await childOf(s.asha.id)).toMatchObject({ total: "22", outOf: 60 });
    expect((await change(test.id, { counts: 0 })).status).toBe(200);
    expect(await rowsOf(s.asha.id)).toEqual([["English", "70"]]);
    expect((await sheets()).unplaced).toEqual([]);
  });

  it("is out of what the teacher gave the marks out of, when the timetable does not say", async () => {
    const { s, addPaper, save, childOf } = await setUp();
    await save((await addPaper(s.english, { maxMarks: null })).id, [{ studentId: s.asha.id, marks: 30 }], s.tokens.dev, { maxMarks: 40 });
    expect(await childOf(s.asha.id)).toMatchObject({ columns: [{ max: 40 }], lines: [{ cells: ["30"] }], total: "30", outOf: 40 });
  });

  it("keeps the lines marks were given on before, when the paper itself has none", async () => {
    const { s, addPaper, save, rowsOf } = await setUp();
    const paper = await addPaper(s.english);
    await save(paper.id, [{ studentId: s.asha.id, marks: 75 }]);
    await ExamMark.updateMany({ tenantId: s.tenantId, paperId: paper.id }, { $set: { outOf: 100, parts: [{ name: "Written", max: 80, marks: 60, grade: null }, { name: "Oral", max: 20, marks: 15, grade: null }] } });
    expect(await rowsOf(s.asha.id)).toEqual([["English Written", "60/80"], ["English Oral", "15/20"]]);
  });
});

describe("renaming after the marks are in", () => {
  it("an exam: its column follows", async () => {
    const { s, makeExam, addPaper, save, change, rowsOf, sheets } = await setUp();
    const open = await makeExam({ name: "Annual", type: "annual", startDate: "2026-10-01", endDate: "2027-03-20" });
    await save((await addPaper(s.english, { date: "2026-10-15" }, open.id)).id, [{ studentId: s.asha.id, marks: 70 }]);
    expect((await change(open.id, { name: "Annual Examination 2027 of the whole school" })).status).toBe(200);
    expect(await rowsOf(s.asha.id)).toEqual([["English", "70"]]);
    expect((await sheets()).template.columns[0].label).toBe("Annual Examination 2027 of the whole school");
  });

  it("a subject: its line follows", async () => {
    const { s, addPaper, save, rowsOf } = await setUp();
    await save((await addPaper(s.english)).id, [{ studentId: s.asha.id, marks: 70 }]);
    const res = await request(app).patch(`/api/v1/subjects/${s.english}`).set(auth(s.token)).send({ name: "English Language" });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await rowsOf(s.asha.id)).toEqual([["English Language", "70"]]);
  });
});

describe("two schools with different patterns under the same names", () => {
  async function both() {
    const one = await setUp();
    const two = await setUp("Sunrise Senior Academy", "sen.");
    const onePaper = await one.addPaper(one.s.english, { parts: PARTS });
    const twoPaper = await two.addPaper(two.s.english, { parts: [{ name: "Theory", max: 70 }, { name: "Practical", max: 30 }] });
    await one.save(onePaper.id, [linesOf(one.s.asha.id)]);
    await two.save(twoPaper.id, [linesOf(two.s.asha.id, "Theory", 50, "Practical", 25)]);
    return { one, two, onePaper };
  }

  it("each prints its own lines and marks", async () => {
    const { one, two } = await both();
    expect(await one.rowsOf(one.s.asha.id)).toEqual([["English Written", "60/80"], ["English Oral", "15/20"]]);
    expect(await two.rowsOf(two.s.asha.id)).toEqual([["English Theory", "50/70"], ["English Practical", "25/30"]]);
  });

  it("neither can read or change what is the other's", async () => {
    const { one, two, onePaper } = await both();
    const as = auth(two.s.token);
    const unit = `classId=${one.s.a.classId}&sectionId=${one.s.a.sectionId}`;
    expect((await request(app).get(`${api}/marksheets?${unit}`).set(as)).status).toBe(404);
    expect((await request(app).get(`${api}/papers/${onePaper.id}/marks?${unit}`).set(as)).status).toBe(404);
    expect((await request(app).put(`${api}/papers/${onePaper.id}/marks`).set(as).send({ classId: one.s.a.classId, sectionId: one.s.a.sectionId, marks: [] })).status).toBe(404);
    expect((await request(app).patch(`${api}/${one.exam.id}`).set(as).send({ counts: 1 })).status).toBe(404);
    const page = (await request(app).get(docs).set(as)).body.data;
    expect(page.classes.map((c: { id: string }) => c.id)).toEqual([two.s.class5.id]);
  });
});

describe("Save pressed with no child changed", () => {
  it("writes nothing: the sheet does not say marks were entered", async () => {
    const { s, addPaper, save } = await setUp();
    const paper = await addPaper(s.english, { parts: PARTS });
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
    const { s, addPaper, save, childOf } = await setUp();
    await save((await addPaper(s.english)).id, [{ studentId: s.asha.id, marks: 50 }, { studentId: s.kabir.id, marks: null, absent: true }]);
    expect((await childOf(s.asha.id)).outOf).toBe(100);
    expect(await childOf(s.kabir.id)).toMatchObject({ outOf: 100, total: "0", percent: "0%" });
  });

  it("an absent child of a subject with lines shows AB on each line and counts the paper once", async () => {
    const { s, addPaper, save, childOf, rowsOf } = await setUp();
    await save((await addPaper(s.english, { parts: PARTS })).id, [linesOf(s.asha.id), { studentId: s.kabir.id, marks: null, absent: true }]);
    expect(await rowsOf(s.kabir.id)).toEqual([["English Written", "AB"], ["English Oral", "AB"]]);
    expect(await childOf(s.kabir.id)).toMatchObject({ outOf: 100, total: "0" });
  });
});
