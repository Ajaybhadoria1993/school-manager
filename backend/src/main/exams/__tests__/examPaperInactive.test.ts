import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { addSubject, auth } from "../../../test/timetable";
import { ExamChapterFile } from "../models/ExamChapterFile";
import { ExamChapters } from "../models/ExamChapters";
import { ExamMark } from "../models/ExamMark";
import { ExamMarkSheet } from "../models/ExamMarkSheet";
import { ExamPaper } from "../models/ExamPaper";

/**
 * A paper is never deleted (2026-12-17, the owner: "exam delete nahi, inactive karo, galti se ho to active kar sakun; marks aur date bachne chahiye"):
 * it is made inactive, and brought back. Inactive, it is in no list, result or card; its marks, chapters, photos and sheet all stay, and come back with it.
 */

const api = "/api/v1/exams";
const parentApi = "/api/v1/parent";
const docs = "/api/v1/documents";
const photo = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("a page of the syllabus")]);

/** Class 5 - A with a Half-Yearly exam: Maths (out of 100, 15 Sep) and English (out of 50, 16 Sep); Asha 90 and 40, Kabir 20 and absent; Maths has chapters and a photo. */
async function setUp() {
  const s = await classroomSchool();
  const exam = (await request(app).post(api).set(auth(s.token)).send({ name: "Half-Yearly Exam", type: "half_yearly", startDate: "2026-04-10", endDate: "2027-03-20" })).body.data as { id: string };
  const paper = async (subjectId: string, maxMarks: number, date: string, startTime: string, durationMinutes: number) => {
    const res = await request(app).post(`${api}/${exam.id}/papers`).set(auth(s.token)).send({ classIds: [s.class5.id], papers: [{ subjectId, date, startTime, durationMinutes, maxMarks }] });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body.data.items[0].id as string;
  };
  const maths = await paper(s.maths, 100, "2026-09-15", "09:00", 60);
  const english = await paper(s.english, 50, "2026-09-16", "11:00", 90);
  const unit = `classId=${s.a.classId}&sectionId=${s.a.sectionId}`;
  const mark = (paperId: string, marks: object[], token = s.token) => request(app).put(`${api}/papers/${paperId}/marks`).set(auth(token)).send({ classId: s.a.classId, sectionId: s.a.sectionId, marks });
  await mark(maths, [{ studentId: s.asha.id, marks: 90 }, { studentId: s.kabir.id, marks: 20 }]);
  await mark(english, [{ studentId: s.asha.id, marks: 40 }, { studentId: s.kabir.id, marks: null, absent: true }]);
  const written = await request(app).put(`${api}/papers/${maths}/chapters`).set(auth(s.token)).field("data", JSON.stringify({ classId: s.class5.id, text: "Ch 1 to 4", keep: [] })).attach("files", photo, "syllabus.jpg");
  expect(written.status, JSON.stringify(written.body)).toBe(200);
  const file = written.body.data.approvedFiles[0].id as string;

  const off = (paperId: string, token = s.token) => request(app).post(`${api}/${exam.id}/papers/${paperId}/deactivate`).set(auth(token));
  const on = (paperId: string, token = s.token) => request(app).post(`${api}/${exam.id}/papers/${paperId}/reactivate`).set(auth(token));
  /** Everything a person or a document reads of the exam, for Asha's class. */
  const seen = async () => {
    const view = (await request(app).get(`${api}/class?${unit}&date=2026-09-15`).set(auth(s.token))).body.data as { items: { papers: { subject: { name: string } }[] }[]; week: { days: { date: string }[] } };
    const klass = view.items[0].papers;
    const listed = (await request(app).get(api).set(auth(s.token))).body.data.items as { paperCount: number }[];
    const parent = (await request(app).get(`${parentApi}/children/${s.asha.id}/exams`).set(auth(s.tokens.ravi))).body.data.items[0] as { papers: { subject: { name: string } }[]; summary: object };
    const report = (await request(app).get(`${docs}/students/${s.asha.id}/report-card?examId=${exam.id}`).set(auth(s.token))).body.data as { totals: { marks: number; outOf: number } };
    const admit = (await request(app).get(`${docs}/students/${s.asha.id}/admit-card?examId=${exam.id}`).set(auth(s.token))).body.data as { papers: { subject: string }[] };
    const detail = (await request(app).get(`${api}/${exam.id}`).set(auth(s.token))).body.data as { paperCount: number; papers: { subject: { name: string } }[]; inactivePapers: { id: string; marked: number; subject: { name: string } }[] };
    const mine = (await request(app).get(`${api}/teacher`).set(auth(s.tokens.meena))).body.data.exam.papers as { id: string }[];
    // The school's Result page: the class's papers, and each child's total of them.
    const result = (await request(app).get(`${api}/${exam.id}/results/class?${unit}`).set(auth(s.token))).body.data as { papers: { subject: { name: string } }[]; students: { name: string; total: number; outOf: number }[] };
    return {
      result: { papers: result.papers.map((p) => p.subject.name), asha: result.students.filter((c) => c.name === "Asha Verma").map((c) => [c.total, c.outOf])[0] },
      klass: klass.map((p) => p.subject.name),
      week: view.week.days.map((d) => d.date),
      counted: listed[0].paperCount,
      parent: parent.papers.map((p) => p.subject.name),
      summary: parent.summary,
      report: { marks: report.totals.marks, outOf: report.totals.outOf },
      admit: admit.papers.map((p) => p.subject),
      listed: detail.papers.map((p) => p.subject.name),
      inactive: detail.inactivePapers.map((p) => [p.subject.name, p.marked]),
      paperCount: detail.paperCount,
      mine: mine.map((p) => p.id).sort(),
    };
  };
  const count = async () => ({
    chapters: await ExamChapters.countDocuments({ tenantId: s.tenantId }),
    files: await ExamChapterFile.countDocuments({ tenantId: s.tenantId }),
    sheets: await ExamMarkSheet.countDocuments({ tenantId: s.tenantId }),
    marks: await ExamMark.countDocuments({ tenantId: s.tenantId }),
  });
  const open = (fileId: string) => request(app).get(`${api}/chapter-files/${fileId}`).set(auth(s.token));
  return { s, exam, maths, english, file, unit, mark, off, on, seen, count, open };
}

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("a paper made inactive", () => {
  it("with marks goes from every list, result and card, loses nothing, and comes back exactly as it was", async () => {
    const { s, maths, off, on, seen, count, open, file } = await setUp();
    const before = await seen();
    expect(before).toMatchObject({ klass: ["Mathematics", "English"], week: ["2026-09-15", "2026-09-16"], counted: 2, parent: ["Mathematics", "English"], report: { marks: 130, outOf: 150 }, admit: ["Mathematics", "English"], listed: ["Mathematics", "English"], inactive: [], paperCount: 2, result: { papers: ["Mathematics", "English"], asha: [130, 150] } });
    expect(before.mine).toContain(maths);
    const held = await count();
    expect(held).toEqual({ chapters: 1, files: 1, sheets: 2, marks: 4 });

    const made = await off(maths);
    expect(made.status, JSON.stringify(made.body)).toBe(200);
    const during = await seen();
    expect(during).toMatchObject({ klass: ["English"], week: ["2026-09-16"], counted: 1, parent: ["English"], report: { marks: 40, outOf: 50 }, admit: ["English"], listed: ["English"], inactive: [["Mathematics", 2]], paperCount: 1, result: { papers: ["English"], asha: [40, 50] } });
    expect(during.mine).not.toContain(maths);
    // The school's marks, sheets and syllabus are all still there.
    expect(await count()).toEqual(held);
    expect((await open(file)).status).toBe(404);

    expect((await on(maths)).status).toBe(200);
    expect(await seen()).toEqual(before);
    expect(await count()).toEqual(held);
    expect((await open(file)).status).toBe(200);
    expect((await ExamPaper.findOne({ tenantId: s.tenantId, _id: maths }).lean())?.inactiveAt ?? null).toBeNull();
  });

  it("is not read, changed, marked or written chapters for, until it is brought back", async () => {
    const { s, exam, maths, unit, mark, off, on } = await setUp();
    await off(maths);
    const sheet = await request(app).get(`${api}/papers/${maths}/marks?${unit}`).set(auth(s.token));
    expect([sheet.status, sheet.body.code]).toEqual([404, "PAPER_NOT_FOUND"]);
    const saved = await mark(maths, [{ studentId: s.asha.id, marks: 95 }]);
    expect([saved.status, saved.body.code]).toEqual([404, "PAPER_NOT_FOUND"]);
    const chapters = await request(app).put(`${api}/papers/${maths}/chapters`).set(auth(s.token)).send({ classId: s.class5.id, text: "New words" });
    expect([chapters.status, chapters.body.code]).toEqual([404, "PAPER_NOT_FOUND"]);
    const changed = await request(app).patch(`${api}/${exam.id}/papers/${maths}`).set(auth(s.token)).send({ topic: "Algebra" });
    expect([changed.status, changed.body.code]).toEqual([409, "PAPER_INACTIVE"]);
    // The marks that were there are as they were.
    expect((await ExamMark.findOne({ tenantId: s.tenantId, paperId: maths, studentId: s.asha.id }).lean())?.marks).toBe(90);
    await on(maths);
    expect((await mark(maths, [{ studentId: s.asha.id, marks: 95 }])).status).toBe(200);
  });

  it("saying it twice is the same as once, for taking it off and for bringing it back", async () => {
    const { maths, off, on, seen } = await setUp();
    expect((await off(maths)).status).toBe(200);
    expect((await off(maths)).status).toBe(200);
    expect((await seen()).listed).toEqual(["English"]);
    expect((await on(maths)).status).toBe(200);
    expect((await on(maths)).status).toBe(200);
    expect((await seen()).listed).toEqual(["Mathematics", "English"]);
  });

  it("is the school's to do: a teacher, a parent and a paper that is not there are refused", async () => {
    const { s, exam, maths, off, on } = await setUp();
    for (const token of [s.tokens.meena, s.tokens.ravi]) {
      expect((await off(maths, token)).status).toBe(403);
      expect((await on(maths, token)).status).toBe(403);
    }
    const missing = await request(app).post(`${api}/${exam.id}/papers/64b64b64b64b64b64b64b64b/deactivate`).set(auth(s.token));
    expect([missing.status, missing.body.code]).toEqual([404, "PAPER_NOT_FOUND"]);
  });

  it("does not keep its day or its subject: another paper may take them, and then it cannot come back", async () => {
    const { s, exam, maths, off, on } = await setUp();
    await off(maths);
    const again = await request(app).post(`${api}/${exam.id}/papers`).set(auth(s.token)).send({ classIds: [s.class5.id], papers: [{ subjectId: s.maths, date: "2026-09-15", startTime: "09:00", durationMinutes: 60, maxMarks: 100 }] });
    expect(again.status, JSON.stringify(again.body)).toBe(201);
    const refused = await on(maths);
    expect([refused.status, refused.body.code]).toEqual([409, "PAPER_CLASH"]);
    expect(refused.body.message).toContain("Class 5");
    expect((await ExamPaper.findOne({ tenantId: s.tenantId, _id: maths }).lean())?.inactiveAt).toBeTruthy();
  });

  it("comes back only while it still fits the exam: the days were cut short, so it says why", async () => {
    const { s, exam, maths, off, on, seen } = await setUp();
    await off(maths);
    // Only English (16 Sep) is in the exam now; Maths was on the 15th, which is out of it.
    const cut = await request(app).patch(`${api}/${exam.id}`).set(auth(s.token)).send({ startDate: "2026-09-16" });
    expect(cut.status, JSON.stringify(cut.body)).toBe(200);
    const refused = await on(maths);
    expect([refused.status, refused.body.code]).toEqual([409, "PAPER_CANNOT_RESTORE"]);
    expect(refused.body.message).toContain("Mathematics cannot be brought back");
    expect((await seen()).inactive).toEqual([["Mathematics", 2]]);
  });

  it("is not in the way of its subject being taken out of the school, and then cannot come back with it", async () => {
    const { s, exam, off, on } = await setUp();
    const drawing = await addSubject(s.token, "Drawing");
    const future = await request(app).post(`${api}/${exam.id}/papers`).set(auth(s.token)).send({ classIds: [s.class1.id], papers: [{ subjectId: drawing, date: "2027-03-15", startTime: "09:00", durationMinutes: 60 }] });
    expect(future.status, JSON.stringify(future.body)).toBe(201);
    const id = future.body.data.items[0].id as string;
    const stays = await request(app).patch(`/api/v1/subjects/${drawing}`).set(auth(s.token)).send({ isActive: false });
    expect([stays.status, stays.body.code]).toEqual([409, "SUBJECT_IN_USE"]);
    await off(id);
    const out = await request(app).patch(`/api/v1/subjects/${drawing}`).set(auth(s.token)).send({ isActive: false });
    expect(out.status, JSON.stringify(out.body)).toBe(200);
    const refused = await on(id);
    expect([refused.status, refused.body.code]).toEqual([409, "PAPER_CANNOT_RESTORE"]);
  });
});
