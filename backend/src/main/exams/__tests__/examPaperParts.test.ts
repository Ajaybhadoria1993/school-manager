import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { auth } from "../../../test/timetable";

/**
 * The owner's picture (2026-12-23): nothing is fixed. The school splits a paper into lines of its own in the exam timetable (LKG: English = Written 40 + Oral 10 +
 * Rhymes as a grade), and the marks entry and the marksheet follow them. Each test here is one sentence of that.
 */

const api = "/api/v1/exams";
const EXAM = { name: "TERM - I", type: "half_yearly", startDate: "2026-09-01", endDate: "2027-03-31" };
const HELD = "2026-09-15";
const LINES = [
  { name: "Written", max: 40 },
  { name: "Oral", max: 10 },
];

beforeEach(async () => {
  await seedSuperAdmin();
});

async function setUp() {
  const s = await classroomSchool();
  const exam = (await request(app).post(api).set(auth(s.token)).send(EXAM)).body.data as { id: string };
  const paperBody = (subjectId: string, extra: object = {}) => ({ classIds: [s.class5.id], papers: [{ subjectId, date: HELD, startTime: "09:00", durationMinutes: 45, ...extra }] });
  const addPaper = (subjectId: string, extra: object = {}, examId = exam.id) => request(app).post(`${api}/${examId}/papers`).set(auth(s.token)).send({ ...paperBody(subjectId, extra) });
  const change = (paperId: string, body: object, examId = exam.id) => request(app).patch(`${api}/${examId}/papers/${paperId}`).set(auth(s.token)).send(body);
  const sheet = (token: string, paperId: string) => request(app).get(`${api}/papers/${paperId}/marks`).query(s.a).set(auth(token));
  const fill = (token: string, paperId: string, marks: object[]) => request(app).put(`${api}/papers/${paperId}/marks`).set(auth(token)).send({ ...s.a, marks });
  const marksheets = () => request(app).get(`${api}/marksheets`).query(s.a).set(auth(s.token));
  return { s, exam, addPaper, change, sheet, fill, marksheets };
}

describe("a paper split into lines in the exam timetable", () => {
  it("is out of what its lines add up to, and the lines come back with it", async () => {
    const { s, addPaper } = await setUp();
    const res = await addPaper(s.english, { parts: [...LINES, { name: "Rhymes", max: null }] });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const paper = res.body.data.items[0];
    expect(paper.maxMarks).toBe(50);
    expect(paper.parts).toEqual([...LINES, { name: "Rhymes", max: null }]);
  });

  it("is out of what the admin wrote when it has no lines, and its lines are empty", async () => {
    const { s, addPaper } = await setUp();
    const res = await addPaper(s.english, { maxMarks: 80 });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data.items[0]).toMatchObject({ maxMarks: 80, parts: [] });
  });

  it("is refused with one line, a line named twice, a line with no name, or more marks than a paper can have", async () => {
    const { s, addPaper } = await setUp();
    for (const parts of [[{ name: "Written", max: 50 }], [{ name: "Oral", max: 10 }, { name: " oral ", max: 10 }], [{ name: "", max: 10 }, { name: "Oral", max: 10 }], [{ name: "A", max: 600 }, { name: "B", max: 600 }]]) {
      const res = await addPaper(s.english, { parts });
      expect(res.status, JSON.stringify(parts)).toBe(400);
      expect(res.body.code).toBe("VALIDATION_ERROR");
    }
  });

  it("can be given its lines, changed and taken off later while no marks are entered", async () => {
    const { s, addPaper, change } = await setUp();
    const paper = (await addPaper(s.english, { maxMarks: 80 })).body.data.items[0] as { id: string };
    const split = await change(paper.id, { parts: LINES });
    expect(split.status, JSON.stringify(split.body)).toBe(200);
    expect(split.body.data).toMatchObject({ maxMarks: 50, parts: LINES });
    const again = await change(paper.id, { parts: [{ name: "Theory", max: 60 }, { name: "Practical", max: 20 }, { name: "Viva", max: null }] });
    expect(again.body.data).toMatchObject({ maxMarks: 80 });
    // An empty list takes the lines off; the paper keeps being out of what they added up to.
    const off = await change(paper.id, { parts: [] });
    expect(off.status, JSON.stringify(off.body)).toBe(200);
    expect(off.body.data).toMatchObject({ maxMarks: 80, parts: [] });
  });

  it("is not made out of other marks than its lines add up to", async () => {
    const { s, addPaper, change } = await setUp();
    const paper = (await addPaper(s.english, { parts: LINES })).body.data.items[0] as { id: string };
    const res = await change(paper.id, { maxMarks: 99 });
    expect(res.status, JSON.stringify(res.body)).toBe(400);
    expect(res.body.details[0]).toMatchObject({ path: "maxMarks" });
    // The number it already is stays welcome (a form that sends everything back).
    expect((await change(paper.id, { maxMarks: 50 })).status).toBe(200);
  });
});

describe("the marks of a paper split into lines", () => {
  it("are entered line by line, out of what the lines add up to, and printed on the marksheet under those lines", async () => {
    const { s, addPaper, sheet, fill, marksheets } = await setUp();
    const paper = (await addPaper(s.english, { parts: LINES })).body.data.items[0] as { id: string };

    const open = await sheet(s.tokens.dev, paper.id);
    expect(open.status, JSON.stringify(open.body)).toBe(200);
    expect(open.body.data.lines).toEqual(LINES);
    expect(open.body.data.maxMarks).toBe(50);

    const saved = await fill(s.tokens.dev, paper.id, [{ studentId: s.asha.id, marks: null, parts: [{ name: "Written", marks: 30 }, { name: "Oral", marks: 8 }] }]);
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body.data.students.find((c: { id: string }) => c.id === s.asha.id)).toMatchObject({ marks: 38 });

    // A line over its own marks is refused.
    const over = await fill(s.tokens.dev, paper.id, [{ studentId: s.asha.id, marks: null, parts: [{ name: "Written", marks: 45 }, { name: "Oral", marks: 8 }] }]);
    expect(over.status, JSON.stringify(over.body)).toBe(400);

    // The marksheet, on no saved template, has English's lines of the same names, with their boxes.
    const res = await marksheets();
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const english = res.body.data.template.subjects.find((x: { name: string }) => x.name === "English");
    expect(english.parts).toEqual([
      { name: "Written", cells: [40] },
      { name: "Oral", cells: [10] },
    ]);
    const lines = res.body.data.students.find((c: { id: string }) => c.id === s.asha.id).sheet.lines as { label: string; cells: string[] }[];
    expect(lines.find((l) => l.label === "English Written")?.cells[0]).toBe("30/40");
    expect(lines.find((l) => l.label === "English Oral")?.cells[0]).toBe("8/10");
    expect(res.body.data.missing).toEqual([]);
  });

  it("hold the lines still: once marks are entered the lines cannot change, but the day and the topic can", async () => {
    const { s, addPaper, fill, change } = await setUp();
    const paper = (await addPaper(s.english, { parts: LINES })).body.data.items[0] as { id: string };
    await fill(s.tokens.dev, paper.id, [{ studentId: s.asha.id, marks: null, parts: [{ name: "Written", marks: 30 }, { name: "Oral", marks: 8 }] }]);
    const res = await change(paper.id, { parts: [{ name: "Written", max: 30 }, { name: "Oral", max: 20 }] });
    expect(res.status, JSON.stringify(res.body)).toBe(409);
    expect(res.body.code).toBe("PAPER_HAS_MARKS");
    // The same lines sent back again are no change.
    expect((await change(paper.id, { parts: LINES, topic: "Unit 1" })).status).toBe(200);
  });

  it("have a grade-only line as a grade box on the marksheet template (Rhymes)", async () => {
    const { s, addPaper, marksheets } = await setUp();
    await addPaper(s.english, { parts: [...LINES, { name: "Rhymes", max: null }] });
    const res = await marksheets();
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const english = res.body.data.template.subjects.find((x: { name: string }) => x.name === "English");
    expect(english.parts).toEqual([
      { name: "Written", cells: [40] },
      { name: "Oral", cells: [10] },
      { name: "Rhymes", cells: ["grade"] },
    ]);
  });
});

describe("the default marksheet when exams split a subject differently", () => {
  it("has the lines of every exam, a box only where that exam has the line, and a whole paper on the first line", async () => {
    const { s, addPaper } = await setUp();
    await addPaper(s.english, { parts: LINES });
    // An exam before it leaves English whole (out of 100).
    const made = await request(app).post(api).set(auth(s.token)).send({ name: "Unit Test Exam", type: "half_yearly", startDate: "2026-04-10", endDate: "2026-04-30" });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const second = await addPaper(s.english, { maxMarks: 100, date: "2026-04-15" }, made.body.data.id);
    expect(second.status, JSON.stringify(second.body)).toBe(201);
    const res = await request(app).get(`${api}/marksheets`).query(s.a).set(auth(s.token));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.template.columns.map((c: { label: string }) => c.label)).toEqual(["Unit Test Exam", "TERM - I"]);
    const english = res.body.data.template.subjects.find((x: { name: string }) => x.name === "English");
    expect(english.parts).toEqual([
      { name: "Written", cells: [100, 40] },
      { name: "Oral", cells: [null, 10] },
    ]);
  });
});

describe("the parents' app", () => {
  it("sees the lines of a result once the school sends the child: the marks of each line, and a grade for a grade-only line", async () => {
    const { s, exam, addPaper, sheet, fill } = await setUp();
    const paper = (await addPaper(s.english, { parts: [...LINES, { name: "Rhymes", max: null }] })).body.data.items[0] as { id: string };
    const grade = (await sheet(s.tokens.dev, paper.id)).body.data.scale[0].name as string;
    const saved = await fill(s.tokens.dev, paper.id, [{ studentId: s.asha.id, marks: null, parts: [{ name: "Written", marks: 30 }, { name: "Oral", marks: 8 }, { name: "Rhymes", marks: null, grade }] }, { studentId: s.kabir.id, marks: null, parts: [{ name: "Written", marks: 20 }, { name: "Oral", marks: 5 }, { name: "Rhymes", marks: null, grade }] }]);
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect((await request(app).post(`${api}/${exam.id}/publish`).set(auth(s.tokens.meena)).send(s.a)).status).toBe(200);
    const sent = await request(app).post(`${api}/${exam.id}/release`).set(auth(s.token)).send({ ...s.a, studentIds: [s.asha.id] });
    expect(sent.status, JSON.stringify(sent.body)).toBe(200);

    const mine = (await request(app).get(`/api/v1/parent/children/${s.asha.id}/exams`).set(auth(s.tokens.ravi))).body.data.items[0] as {
      papers: { result: { marks: number; parts?: { name: string; max: number | null; marks: number | null; grade: string | null }[] } | null }[];
    };
    const result = mine.papers.find((p) => p.result)!.result!;
    expect(result.marks).toBe(38);
    expect(result.parts).toEqual([
      { name: "Written", max: 40, marks: 30, grade: null },
      { name: "Oral", max: 10, marks: 8, grade: null },
      { name: "Rhymes", max: null, marks: null, grade },
    ]);
  });

  it("sees no lines on a paper that is one box", async () => {
    const { s, exam, addPaper, fill } = await setUp();
    const paper = (await addPaper(s.english, { maxMarks: 50 })).body.data.items[0] as { id: string };
    expect((await fill(s.tokens.dev, paper.id, [{ studentId: s.asha.id, marks: 41, absent: false }, { studentId: s.kabir.id, marks: 30, absent: false }])).status).toBe(200);
    const published = await request(app).post(`${api}/${exam.id}/publish`).set(auth(s.tokens.meena)).send(s.a);
    expect(published.status, JSON.stringify(published.body)).toBe(200);
    const sent = await request(app).post(`${api}/${exam.id}/release`).set(auth(s.token)).send({ ...s.a, studentIds: [s.asha.id] });
    expect(sent.status, JSON.stringify(sent.body)).toBe(200);
    const mine = (await request(app).get(`/api/v1/parent/children/${s.asha.id}/exams`).set(auth(s.tokens.ravi))).body.data.items[0] as { papers: { result: { marks: number; parts?: unknown } | null }[] };
    const result = mine.papers.find((p) => p.result)!.result!;
    expect(result.marks).toBe(41);
    expect(result.parts).toBeUndefined();
  });
});
