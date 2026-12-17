import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { auth } from "../../../test/timetable";
import { ExamMark } from "../models/ExamMark";
import { ExamPaper } from "../models/ExamPaper";
import { ALL_TENANTS } from "../../tenants/plugins/tenantScope";

/**
 * An exam is never deleted (2026-12-04, user: "delete ki jagah inactive kar do, jab active karna ho kar sakein; delete karna sahi nahi, kyunki exam hua aur
 * bachchon ko number diye, to number nahi hatne chahiye"): it is made inactive, keeps everything, is read by nobody but the school's Exam page, and can
 * be made active again.
 */

const api = "/api/v1/exams";
const PAST = "2026-09-15";
const EXAM = { name: "Half-Yearly Exam", type: "half_yearly", startDate: "2026-09-14", endDate: "2026-09-18" };

async function setUp() {
  const s = await classroomSchool();
  const schedule = (body: object = EXAM) => request(app).post(api).set(auth(s.token)).send(body);
  const exam = (await schedule()).body.data as { id: string };
  const paper = (
    await request(app)
      .post(`${api}/${exam.id}/papers`)
      .set(auth(s.token))
      .send({ classIds: [s.class5.id], papers: [{ subjectId: s.english, date: PAST, startTime: "09:00", durationMinutes: 60, maxMarks: 50 }] })
  ).body.data.items[0] as { id: string };
  const marks = (token: string = s.token) =>
    request(app)
      .put(`${api}/papers/${paper.id}/marks`)
      .set(auth(token))
      .send({ classId: s.a.classId, sectionId: s.a.sectionId, marks: [{ studentId: s.asha.id, marks: 40, absent: false }, { studentId: s.kabir.id, marks: null, absent: true }] });
  expect((await marks()).status).toBe(200);
  const deactivate = (id = exam.id, token: string = s.token) => request(app).post(`${api}/${id}/deactivate`).set(auth(token));
  const reactivate = (id = exam.id, token: string = s.token) => request(app).post(`${api}/${id}/reactivate`).set(auth(token));
  const list = (query = "") => request(app).get(`${api}${query}`).set(auth(s.token));
  const unit = `classId=${s.a.classId}&sectionId=${s.a.sectionId}`;
  const classExams = () => request(app).get(`${api}/class?${unit}&date=${PAST}`).set(auth(s.tokens.meena));
  const childExams = () => request(app).get(`/api/v1/parent/children/${s.asha.id}/exams?date=${PAST}`).set(auth(s.tokens.ravi));
  const result = () => request(app).get(`${api}/${exam.id}/results/class?${unit}`).set(auth(s.token));
  const kept = async () => [await ExamPaper.countDocuments({}).setOptions(ALL_TENANTS), await ExamMark.countDocuments({}).setOptions(ALL_TENANTS)];
  return { s, exam, paper, schedule, marks, deactivate, reactivate, list, unit, classExams, childExams, result, kept };
}

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("an exam made inactive", () => {
  it("keeps its papers and marks, leaves the school's list, and is listed with the inactive ones", async () => {
    const { exam, deactivate, list, kept, s } = await setUp();
    const before = await request(app).get(`${api}/${exam.id}`).set(auth(s.token));
    expect(before.body.data).toMatchObject({ active: true, markedStudents: 2 });

    const res = await deactivate();
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toMatchObject({ id: exam.id, active: false });
    expect(await kept()).toEqual([1, 2]);

    expect((await list()).body.data).toMatchObject({ items: [], inactive: 1 });
    expect((await list("?status=inactive")).body.data.items).toEqual([expect.objectContaining({ id: exam.id, active: false, paperCount: 1 })]);
    // Its own page is still read, to make it active again.
    expect((await request(app).get(`${api}/${exam.id}`).set(auth(s.token))).body.data).toMatchObject({ active: false, markedStudents: 2 });
  });

  it("is gone for the teachers, the parents, Result and the class's week", async () => {
    const { s, exam, deactivate, classExams, childExams, result, unit } = await setUp();
    expect((await classExams()).body.data.week.days).toHaveLength(1);
    await deactivate();

    const klass = (await classExams()).body.data;
    expect(klass.items).toEqual([]);
    expect(klass.week.days).toEqual([]);
    const child = (await childExams()).body.data;
    expect(child.items).toEqual([]);
    expect(child.week.days).toEqual([]);
    expect((await request(app).get(`${api}/teacher`).set(auth(s.tokens.dev))).body.data.items).toEqual([]);
    expect((await request(app).get(`${api}/teacher/results?examId=${exam.id}`).set(auth(s.tokens.dev))).status).toBe(404);
    expect((await result()).status).toBe(404);
    expect((await request(app).get(`${api}/${exam.id}/results`).set(auth(s.token))).status).toBe(404);
    expect((await request(app).get(`${api}/${exam.id}/results/students?q=asha`).set(auth(s.token))).status).toBe(404);
    expect((await request(app).get(`/api/v1/documents/students/${s.asha.id}/report-card?examId=${exam.id}`).set(auth(s.token))).status).toBe(404);
    expect((await request(app).get(`${api}/papers/${(await ExamPaper.findOne({}).setOptions(ALL_TENANTS).lean())!._id.toString()}/marks?${unit}`).set(auth(s.tokens.dev))).body.code).toBe("EXAM_INACTIVE");
  });

  it("is not changed until it is active again: no marks, papers, name or rooms", async () => {
    const { s, exam, paper, deactivate, marks } = await setUp();
    await deactivate();
    const refused = [
      await marks(),
      await request(app).patch(`${api}/${exam.id}`).set(auth(s.token)).send({ name: "Another name" }),
      await request(app).post(`${api}/${exam.id}/papers`).set(auth(s.token)).send({ classIds: [s.class5.id], papers: [{ subjectId: s.maths, date: PAST, startTime: "11:00", durationMinutes: 60 }] }),
      await request(app).post(`${api}/${exam.id}/papers/${paper.id}/deactivate`).set(auth(s.token)),
      await request(app).post(`${api}/${exam.id}/papers/${paper.id}/reactivate`).set(auth(s.token)),
      await request(app).post(`${api}/${exam.id}/rooms`).set(auth(s.token)).send({ room: "Room 1", classId: s.a.classId, sectionId: s.a.sectionId, from: 1, to: 2 }),
    ];
    for (const res of refused) expect([res.status, res.body.code], JSON.stringify(res.body)).toEqual([409, "EXAM_INACTIVE"]);
  });

  it("comes back with its marks when made active", async () => {
    const { deactivate, reactivate, list, result, classExams } = await setUp();
    await deactivate();
    const res = await reactivate();
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.active).toBe(true);
    expect((await list()).body.data).toMatchObject({ inactive: 0, items: [expect.objectContaining({ active: true })] });
    const students = (await result()).body.data.students;
    expect(students.map((c: { name: string; total: number }) => [c.name, c.total])).toEqual([["Asha Verma", 40], ["Kabir Rao", 0]]);
    expect((await classExams()).body.data.items).toHaveLength(1);
  });

  it("frees its days for another exam, and cannot come back onto them while that one has the class", async () => {
    const { exam, schedule, deactivate, reactivate } = await setUp();
    await deactivate();
    const other = await schedule({ ...EXAM, name: "Unit test again", type: "unit_test" });
    expect(other.status, JSON.stringify(other.body)).toBe(201);

    const clash = await reactivate();
    expect([clash.status, clash.body.code]).toEqual([409, "EXAM_CLASH"]);
    expect(clash.body.message).toContain("Unit test again");
    expect(clash.body.message).toContain("Make that one inactive first");

    await deactivate(other.body.data.id);
    expect((await reactivate(exam.id)).status).toBe(200);
  });

  it("holds on to its name", async () => {
    const { schedule, deactivate } = await setUp();
    await deactivate();
    const res = await schedule();
    expect([res.status, res.body.code]).toEqual([409, "EXAM_EXISTS"]);
    expect(res.body.message).toBe("There is an inactive exam called Half-Yearly Exam. Make it active, or give another name");
  });

  it("is only for the people who run the school, and no exam can be deleted", async () => {
    const { s, exam, deactivate, reactivate, kept } = await setUp();
    expect((await deactivate(exam.id, s.tokens.meena)).status).toBe(403);
    expect((await reactivate(exam.id, s.tokens.ravi)).status).toBe(403);
    expect((await deactivate("64b64b64b64b64b64b64b64b")).status).toBe(404);
    expect((await request(app).delete(`${api}/${exam.id}`).set(auth(s.token))).status).toBe(404);
    expect(await kept()).toEqual([1, 2]);
  });
});
