import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { auth } from "../../../test/timetable";
import { ExamChapterFile } from "../models/ExamChapterFile";
import { ExamChapters } from "../models/ExamChapters";
import { ExamMark } from "../models/ExamMark";
import { ExamMarkSheet } from "../models/ExamMarkSheet";

/**
 * What hangs on a paper goes with it (code review, 2026-12-17): a paper's chapters, their photos and the marks sheets belong to the paper (and
 * the class and the subject). A paper whose subject changed, or a class taken off it, leaves none of these behind for another subject. A paper taken off
 * (inactive, 2026-12-17) drops none of them: it is never deleted.
 */

const api = "/api/v1/exams";
/** A day that has passed (its papers are held, so marks can be entered) inside the exam's days. */
const PAST = "2026-09-15";
const EXAM = { name: "Half-Yearly Exam", type: "half_yearly", startDate: "2026-04-10", endDate: "2027-03-20" };
const photo = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("a page of the syllabus")]);

async function setUp() {
  const s = await classroomSchool();
  const exam = (await request(app).post(api).set(auth(s.token)).send(EXAM)).body.data as { id: string };
  const addPaper = async (classIds: string[], subjectId: string, date: string) => {
    const res = await request(app)
      .post(`${api}/${exam.id}/papers`)
      .set(auth(s.token))
      .send({ classIds, papers: [{ subjectId, date, startTime: "09:00", durationMinutes: 60, maxMarks: 50 }] });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body.data.items[0] as { id: string };
  };
  /** The school writes one class's chapters of a paper, with a photo; returns the photo's id. */
  const write = async (paperId: string, classId: string, text: string) => {
    const res = await request(app).put(`${api}/papers/${paperId}/chapters`).set(auth(s.token)).field("data", JSON.stringify({ classId, text, keep: [] })).attach("files", photo, "syllabus.jpg");
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data.approvedFiles[0].id as string;
  };
  const open = (fileId: string) => request(app).get(`${api}/chapter-files/${fileId}`).set(auth(s.token));
  const change = (paperId: string, body: object) => request(app).patch(`${api}/${exam.id}/papers/${paperId}`).set(auth(s.token)).send(body);
  const count = async () => ({
    chapters: await ExamChapters.countDocuments({ tenantId: s.tenantId }),
    files: await ExamChapterFile.countDocuments({ tenantId: s.tenantId }),
    sheets: await ExamMarkSheet.countDocuments({ tenantId: s.tenantId }),
    marks: await ExamMark.countDocuments({ tenantId: s.tenantId }),
  });
  return { s, exam, addPaper, write, open, change, count };
}

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("a paper taken off (inactive; a paper is never deleted)", () => {
  const marks = (s: Awaited<ReturnType<typeof setUp>>["s"], paperId: string, value: number | null) =>
    request(app)
      .put(`${api}/papers/${paperId}/marks`)
      .set(auth(s.token))
      .send({ classId: s.a.classId, sectionId: s.a.sectionId, marks: [{ studentId: s.asha.id, marks: value, absent: false }] });

  it("drops nothing: marks, sheet, chapters and photos all stay, the photo opens again once it is brought back", async () => {
    const { s, exam, addPaper, write, open, count } = await setUp();
    const paper = await addPaper([s.class5.id], s.maths, PAST);
    const file = await write(paper.id, s.class5.id, "Ch 1 to 4");
    expect((await marks(s, paper.id, 42)).status).toBe(200);
    expect(await count()).toEqual({ chapters: 1, files: 1, sheets: 1, marks: 1 });

    expect((await request(app).post(`${api}/${exam.id}/papers/${paper.id}/deactivate`).set(auth(s.token))).status).toBe(200);
    expect(await count()).toEqual({ chapters: 1, files: 1, sheets: 1, marks: 1 });
    // The photo belongs to a paper that is off: it is not shown.
    expect((await open(file)).status).toBe(404);
    expect((await request(app).post(`${api}/${exam.id}/papers/${paper.id}/reactivate`).set(auth(s.token))).status).toBe(200);
    expect((await open(file)).status).toBe(200);
  });

  it("leaves the chapters of the school's other papers alone", async () => {
    const { s, exam, addPaper, write, open, count } = await setUp();
    const maths = await addPaper([s.class5.id], s.maths, PAST);
    const english = await addPaper([s.class5.id], s.english, "2026-09-16");
    await write(maths.id, s.class5.id, "Maths chapters");
    const kept = await write(english.id, s.class5.id, "English chapters");
    await request(app).post(`${api}/${exam.id}/papers/${maths.id}/deactivate`).set(auth(s.token));
    expect(await count()).toMatchObject({ chapters: 2, files: 2 });
    expect((await open(kept)).status).toBe(200);
  });
});

describe("a paper changed", () => {
  it("keeps its chapters through a new time, topic or marks, and drops them when its subject changes", async () => {
    const { s, addPaper, write, open, change, count } = await setUp();
    const paper = await addPaper([s.class5.id], s.maths, PAST);
    const file = await write(paper.id, s.class5.id, "Maths chapters");

    expect((await change(paper.id, { startTime: "10:00", topic: "Algebra", maxMarks: 60 })).status).toBe(200);
    expect(await count()).toMatchObject({ chapters: 1, files: 1 });
    expect((await open(file)).status).toBe(200);

    const science = await change(paper.id, { subjectId: s.english });
    expect(science.status, JSON.stringify(science.body)).toBe(200);
    expect(await count()).toMatchObject({ chapters: 0, files: 0 });
    expect((await open(file)).status).toBe(404);
    // The new subject starts clean: a teacher has the whole of their changes, and no one else's words show.
    const klass = (await request(app).get(`${api}/class?classId=${s.a.classId}&sectionId=${s.a.sectionId}`).set(auth(s.token))).body.data.items[0].papers as { id: string; chapters: string | null; chapterFiles: unknown[] }[];
    expect(klass.find((p) => p.id === paper.id)).toMatchObject({ chapters: null, chapterFiles: [] });
  });

  it("drops the chapters of a class taken off a shared paper, and only that class's", async () => {
    const { s, addPaper, write, open, change, count } = await setUp();
    const paper = await addPaper([s.class1.id, s.class5.id], s.english, PAST);
    const five = await write(paper.id, s.class5.id, "Class 5 chapters");
    const one = await write(paper.id, s.class1.id, "Class 1 chapters");
    expect(await count()).toMatchObject({ chapters: 2, files: 2 });

    expect((await change(paper.id, { classIds: [s.class5.id] })).status).toBe(200);
    expect(await count()).toMatchObject({ chapters: 1, files: 1 });
    expect((await open(five)).status).toBe(200);
    expect((await open(one)).status).toBe(404);
  });

  it("a class that has marks still cannot be taken off, and nothing of it is dropped", async () => {
    const { s, addPaper, write, change, count } = await setUp();
    const paper = await addPaper([s.class1.id, s.class5.id], s.english, PAST);
    await write(paper.id, s.class5.id, "Class 5 chapters");
    await request(app)
      .put(`${api}/papers/${paper.id}/marks`)
      .set(auth(s.token))
      .send({ classId: s.a.classId, sectionId: s.a.sectionId, marks: [{ studentId: s.asha.id, marks: 40, absent: false }] });
    const refused = await change(paper.id, { classIds: [s.class1.id] });
    expect(refused.body.code).toBe("PAPER_HAS_MARKS");
    expect(await count()).toMatchObject({ chapters: 1, files: 1, marks: 1 });
  });
});
