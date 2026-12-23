import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { auth } from "../../../test/timetable";
import { Exam } from "../models/Exam";
import { ExamPublish } from "../models/ExamPublish";
import { backfillPublishedExams } from "../services/backfillPublish";

/**
 * Exams marked before the publishing rule (2026-12-18, the owner chose: "purane exams ko backfill karke published maan lein, parents ko kuch badla nahi dikhega").
 * Until the rule, a parent saw every mark as soon as it was entered. Without a record such an exam would read "not published" and every mark would vanish from the
 * parents' app on the day of the update. The one-off `npm run migrate:exam-publish` gives every class that already has marks a published record, once.
 */

const api = "/api/v1/exams";
const PAST = "2026-09-15";
const EXAM = { name: "Half-Yearly Exam", type: "half_yearly", startDate: "2026-04-10", endDate: "2027-03-20" };

beforeEach(async () => {
  await seedSuperAdmin();
});

/** Class 5 - A is fully marked (as it was before the rule: no publishing was ever done); Class 1 has a paper and no mark. */
async function markedBeforeTheRule() {
  const s = await classroomSchool();
  const exam = (await request(app).post(api).set(auth(s.token)).send(EXAM)).body.data as { id: string };
  const paper = async (classId: string, subjectId: string, startTime: string) =>
    (await request(app).post(`${api}/${exam.id}/papers`).set(auth(s.token)).send({ classIds: [classId], papers: [{ subjectId, date: PAST, startTime, durationMinutes: 60, maxMarks: 50 }] })).body.data.items[0] as { id: string };
  const maths = await paper(s.class5.id, s.maths, "09:00");
  await paper(s.class1.id, s.english, "13:00");
  const saved = await request(app)
    .put(`${api}/papers/${maths.id}/marks`)
    .set(auth(s.tokens.meena))
    .send({ ...s.a, marks: [{ studentId: s.asha.id, marks: 45, absent: false }, { studentId: s.kabir.id, marks: 30, absent: false }] });
  expect(saved.status, JSON.stringify(saved.body)).toBe(200);
  const parentSees = async (token: string, childId: string) => (await request(app).get(`/api/v1/parent/children/${childId}/exams`).set(auth(token))).body.data.items[0] as { published: boolean; summary: { marks: number } | null };
  return { s, exam, parentSees };
}

describe("the one-off backfill of exams marked before the publishing rule", () => {
  it("is where the trouble starts: with no record the marks the parents saw yesterday are hidden", async () => {
    const { s, parentSees } = await markedBeforeTheRule();
    expect((await parentSees(s.tokens.ravi, s.asha.id)).published).toBe(false);
  });

  it("gives a class that has marks a published record, so its parents see what they saw before", async () => {
    const { s, parentSees } = await markedBeforeTheRule();
    const done = await backfillPublishedExams();
    expect(done.created).toBe(1);
    const asha = await parentSees(s.tokens.ravi, s.asha.id);
    expect(asha.published).toBe(true);
    expect(asha.summary).toMatchObject({ marks: 45 });
    expect((await parentSees(s.tokens.sita, s.kabir.id)).summary).toMatchObject({ marks: 30 });
  });

  it("leaves a class with no mark alone: its first marks follow the new rule and wait for the class teacher", async () => {
    const { s, parentSees } = await markedBeforeTheRule();
    await backfillPublishedExams();
    expect((await parentSees(s.tokens.anil, s.mira.id)).published).toBe(false);
    expect(await ExamPublish.countDocuments({ tenantId: s.tenantId })).toBe(1);
  });

  it("is not run on a school that already sends results child by child: a class with marks and no record stays hidden (2026-12-22)", async () => {
    const { s, exam, parentSees } = await markedBeforeTheRule();
    // Class 1 was published by the new rule; Class 5 - A has marks and no record, as if it was never published.
    const row = await Exam.findOne({ _id: exam.id, tenantId: s.tenantId }).lean();
    await ExamPublish.create({ tenantId: s.tenantId, academicYearId: row!.academicYearId, examId: row!._id, classId: s.class1.id, sectionId: null, publishedAt: new Date(), publishedBy: { userId: s.tenantId, name: "Meena", role: "teacher" }, byChild: true });
    expect((await backfillPublishedExams()).created).toBe(0);
    expect((await parentSees(s.tokens.ravi, s.asha.id)).published).toBe(false);
    expect(await ExamPublish.countDocuments({ tenantId: s.tenantId })).toBe(1);
  });

  it("says who published: the school, not a person, and when the marks were last entered", async () => {
    const { s, exam } = await markedBeforeTheRule();
    await backfillPublishedExams();
    const record = await ExamPublish.findOne({ tenantId: s.tenantId, examId: exam.id }).lean();
    expect(record?.publishedBy).toMatchObject({ name: "School", role: "system" });
    expect(record?.withdrawnAt).toBeNull();
    // The class teacher sees "Published ... by School" on the Result page, and may take it back.
    const list = await request(app).get(`${api}/teacher/class-results?examId=${exam.id}`).set(auth(s.tokens.meena));
    expect(list.body.data.classes[0].report.published).toMatchObject({ by: "School" });
  });

  it("tells nobody: no bell goes to the parents for results they could already see", async () => {
    const { s } = await markedBeforeTheRule();
    await backfillPublishedExams();
    const bells = ((await request(app).get("/api/v1/notifications").set(auth(s.tokens.ravi))).body.data.items as { kind: string; title: string }[]).filter((i) => i.title.includes("results are out"));
    expect(bells).toEqual([]);
  });

  it("is safe to run again: nothing is made twice, and a class the teacher took back stays taken back", async () => {
    const { s, exam, parentSees } = await markedBeforeTheRule();
    expect((await backfillPublishedExams()).created).toBe(1);
    expect((await backfillPublishedExams()).created).toBe(0);

    const taken = await request(app).post(`${api}/${exam.id}/unpublish`).set(auth(s.tokens.meena)).send(s.a);
    expect(taken.status, JSON.stringify(taken.body)).toBe(200);
    expect((await backfillPublishedExams()).created).toBe(0);
    expect((await parentSees(s.tokens.ravi, s.asha.id)).published).toBe(false);
    expect(await ExamPublish.countDocuments({ tenantId: s.tenantId })).toBe(1);
  });
});
