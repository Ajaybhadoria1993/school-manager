import { describe, it, expect, beforeEach, vi } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { NotificationService } from "../../notifications/services/notification.service";
import { classroomSchool } from "../../../test/classroom";
import { addColleague } from "../../../test/schools";
import { auth } from "../../../test/timetable";
import { Exam } from "../models/Exam";
import { ExamPublish } from "../models/ExamPublish";
import { ExamRelease } from "../models/ExamRelease";

/**
 * Sending a child's result to the parents' app (2026-12-22, the owner: "by default parent nahi dekh sakta; school dekhe ki fees submit hai, ya kisi bhi condition mein
 * bhej de"). The fees come from the fees module (`standing.test.ts` checks them against the account); here a child "owes" when the test says so.
 */

const owing = new Map<string, number>();
vi.mock("../../fees/services/standing", () => ({
  feeStandingOf: async (_school: unknown, _year: unknown, ids: { toString(): string }[]) =>
    new Map(ids.map((id) => [id.toString(), { dueNow: owing.get(id.toString()) ?? 0, due: (owing.get(id.toString()) ?? 0) * 2, hasAccount: true }])),
}));

const api = "/api/v1/exams";
const PAST = "2026-09-15";
const EXAM = { name: "Half-Yearly Exam", type: "half_yearly", startDate: "2026-04-10", endDate: "2027-03-20" };

beforeEach(async () => {
  owing.clear();
  await seedSuperAdmin();
});

async function setUp() {
  const s = await classroomSchool();
  const exam = (await request(app).post(api).set(auth(s.token)).send(EXAM)).body.data as { id: string };
  const paper = async (subjectId: string, hour: number) => {
    const res = await request(app).post(`${api}/${exam.id}/papers`).set(auth(s.token)).send({ classIds: [s.class5.id], papers: [{ subjectId, date: PAST, startTime: `${String(hour).padStart(2, "0")}:00`, durationMinutes: 60, maxMarks: 50 }] });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body.data.items[0].id as string;
  };
  const maths = await paper(s.maths, 9);
  const marks = (paperId: string, token: string) =>
    request(app).put(`${api}/papers/${paperId}/marks`).set(auth(token)).send({ ...s.a, marks: [{ studentId: s.asha.id, marks: 40, absent: false }, { studentId: s.kabir.id, marks: 30, absent: false }] });
  const filled = async () => expect((await marks(maths, s.tokens.meena)).status).toBe(200);
  const publish = (token = s.tokens.meena) => request(app).post(`${api}/${exam.id}/publish`).set(auth(token)).send(s.a);
  const get = (token = s.token) => request(app).get(`${api}/${exam.id}/release`).query(s.a).set(auth(token));
  const send = (ids: string[], token = s.token, over: object = {}) => request(app).post(`${api}/${exam.id}/release`).set(auth(token)).send({ ...s.a, studentIds: ids, ...over });
  const takeBack = (ids: string[], token = s.token) => request(app).post(`${api}/${exam.id}/release/withdraw`).set(auth(token)).send({ ...s.a, studentIds: ids });
  const card = (token: string, childId: string) => request(app).get(`/api/v1/parent/children/${childId}/report-card?examId=${exam.id}`).set(auth(token));
  const exams = async (token: string, childId: string) => (await request(app).get(`/api/v1/parent/children/${childId}/exams`).set(auth(token))).body.data.items[0] as { published: boolean; summary: { marks: number } | null };
  return { s, exam, paper, maths, marks, filled, publish, get, send, takeBack, card, exams };
}

describe("by default the parents see nothing", () => {
  it("not after the marks are in, and not after the class teacher publishes: a child is seen only once the school sends it", async () => {
    const { s, filled, publish, card, exams } = await setUp();
    await filled();
    expect((await exams(s.tokens.ravi, s.asha.id)).published).toBe(false);
    expect((await publish()).status).toBe(200);
    expect((await exams(s.tokens.ravi, s.asha.id)).published).toBe(false);
    expect((await exams(s.tokens.ravi, s.asha.id)).summary).toBeNull();
    expect((await card(s.tokens.ravi, s.asha.id)).body.code).toBe("REPORT_NOT_PUBLISHED");
    expect((await card(s.tokens.sita, s.kabir.id)).body.code).toBe("REPORT_NOT_PUBLISHED");
  });

  it("the class's row says how many children are sent, for the class teacher and the school", async () => {
    const { s, exam, filled, publish, send } = await setUp();
    await filled();
    await publish();
    await send([s.kabir.id]);
    const row = async (token: string) => (await request(app).get(`${api}/teacher/class-results?examId=${exam.id}`).set(auth(token))).body.data.classes[0].report;
    expect(await row(s.tokens.meena)).toMatchObject({ published: { by: "Meena Singh" }, sent: { count: 1, of: 2 } });
    const school = (await request(app).get(`${api}/${exam.id}/results`).set(auth(s.token))).body.data.classes[0].report;
    expect(school.sent).toEqual({ count: 1, of: 2 });
  });
});

describe("the school sends a child", () => {
  it("sees every child of the class with what is due on their fees, and who was sent", async () => {
    const { s, filled, get } = await setUp();
    await filled();
    owing.set(s.asha.id, 1200);
    const res = await get();
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toMatchObject({ ready: true, published: null, everyoneSees: false, label: "Class 5" });
    const byName = Object.fromEntries(res.body.data.children.map((c: { name: string }) => [c.name, c]));
    expect(byName["Asha Verma"]).toMatchObject({ fees: { dueNow: 1200, hasAccount: true }, sent: null });
    expect(byName["Kabir Rao"]).toMatchObject({ fees: { dueNow: 0 }, sent: null });
  });

  it("sends a child with no due: the parent then sees the marks and the report card, and is told; the other family still sees nothing", async () => {
    const { s, filled, send, card, exams } = await setUp();
    await filled();
    const res = await send([s.kabir.id]);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    // Sending also makes the class published: nothing more to press.
    expect(res.body.data.published).not.toBeNull();
    expect(res.body.data.children.find((c: { id: string }) => c.id === s.kabir.id).sent).toMatchObject({ by: expect.any(String), withDues: 0 });
    expect((await exams(s.tokens.sita, s.kabir.id)).summary).toMatchObject({ marks: 30 });
    expect((await card(s.tokens.sita, s.kabir.id)).status).toBe(200);
    expect((await exams(s.tokens.ravi, s.asha.id)).published).toBe(false);
    expect((await card(s.tokens.ravi, s.asha.id)).body.code).toBe("REPORT_NOT_PUBLISHED");
  });

  it("refuses a child whose fees are due until the school says to send anyway, and sends nobody of that list meanwhile", async () => {
    const { s, filled, send, exams } = await setUp();
    await filled();
    owing.set(s.asha.id, 1200);
    const refused = await send([s.asha.id, s.kabir.id]);
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe("FEES_DUE");
    expect(refused.body.message).toContain("Asha Verma");
    expect(refused.body.message).toContain("1,200");
    expect(refused.body.message).not.toContain("Kabir");
    // Nobody was sent, not even the child with nothing due.
    expect((await exams(s.tokens.sita, s.kabir.id)).published).toBe(false);
    expect(await ExamRelease.countDocuments({ tenantId: s.tenantId })).toBe(0);

    // The school decides: whatever the fees say, send.
    const allowed = await send([s.asha.id, s.kabir.id], s.token, { allowDues: true });
    expect(allowed.status, JSON.stringify(allowed.body)).toBe(200);
    expect(allowed.body.data.children.find((c: { id: string }) => c.id === s.asha.id).sent.withDues).toBe(1200);
    expect((await exams(s.tokens.ravi, s.asha.id)).summary).toMatchObject({ marks: 40 });
  });

  it("takes a child back from the parents, and sends again later", async () => {
    const { s, filled, send, takeBack, exams, card } = await setUp();
    await filled();
    await send([s.asha.id, s.kabir.id]);
    const back = await takeBack([s.asha.id]);
    expect(back.status, JSON.stringify(back.body)).toBe(200);
    expect(back.body.data.children.find((c: { id: string }) => c.id === s.asha.id).sent).toBeNull();
    expect((await exams(s.tokens.ravi, s.asha.id)).published).toBe(false);
    expect((await card(s.tokens.ravi, s.asha.id)).status).toBe(409);
    expect((await exams(s.tokens.sita, s.kabir.id)).published).toBe(true);
    expect((await send([s.asha.id])).status).toBe(200);
    expect((await exams(s.tokens.ravi, s.asha.id)).summary).toMatchObject({ marks: 40 });
    // Nothing is deleted: one record per child.
    expect(await ExamRelease.countDocuments({ tenantId: s.tenantId })).toBe(2);
  });

  it("is refused while a mark is still to come, whatever the fees say", async () => {
    const { s, filled, paper, send } = await setUp();
    await filled();
    await paper(s.english, 11);
    const res = await send([s.kabir.id], s.token, { allowDues: true });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("MARKS_NOT_IN");
  });

  it("is for children of this class only, and needs a child", async () => {
    const { s, filled, send } = await setUp();
    await filled();
    const other = await send([s.mira.id]);
    expect(other.status).toBe(400);
    expect(other.body.code).toBe("NOT_IN_CLASS");
    expect((await send([])).status).toBe(400);
    expect((await send(["nope"])).status).toBe(400);
  });

  it("sending a child again changes nothing", async () => {
    const { s, filled, send } = await setUp();
    await filled();
    await send([s.kabir.id]);
    const first = (await ExamRelease.findOne({ tenantId: s.tenantId, studentId: s.kabir.id }).lean())!;
    owing.set(s.kabir.id, 500);
    // Already sent: not refused for a due that came after, and the record is as it was.
    expect((await send([s.kabir.id])).status).toBe(200);
    const again = (await ExamRelease.findOne({ tenantId: s.tenantId, studentId: s.kabir.id }).lean())!;
    expect(again.releasedAt.getTime()).toBe(first.releasedAt.getTime());
    expect(again.withDues).toBe(0);
  });
});

describe("taking the class back", () => {
  it("hides every child again, and publishing again starts from nobody sent", async () => {
    const { s, filled, publish, send, exams } = await setUp();
    await filled();
    await send([s.asha.id, s.kabir.id]);
    expect((await exams(s.tokens.ravi, s.asha.id)).published).toBe(true);
    const back = await request(app).post(`${api}/${(await ExamPublish.findOne({ tenantId: s.tenantId }).lean())!.examId}/unpublish`).set(auth(s.tokens.meena)).send(s.a);
    expect(back.status, JSON.stringify(back.body)).toBe(200);
    expect(back.body.data.sent).toBeNull();
    expect((await exams(s.tokens.ravi, s.asha.id)).published).toBe(false);
    expect((await publish()).status).toBe(200);
    expect((await exams(s.tokens.ravi, s.asha.id)).published).toBe(false);
    expect((await exams(s.tokens.sita, s.kabir.id)).published).toBe(false);
  });
});

describe("a class published before this rule", () => {
  it("keeps showing to every parent, and is sent child by child only after it is taken back", async () => {
    const { s, exam, filled, send, exams } = await setUp();
    await filled();
    await ExamPublish.create({
      tenantId: s.tenantId,
      academicYearId: (await Exam.findOne({ _id: exam.id, tenantId: s.tenantId }).select("academicYearId").lean())!.academicYearId,
      examId: exam.id,
      classId: s.a.classId,
      sectionId: s.a.sectionId,
      publishedAt: new Date(),
      publishedBy: { userId: s.meena, name: "Meena Singh", role: "teacher" },
    });
    expect((await exams(s.tokens.ravi, s.asha.id)).published).toBe(true);
    const res = await send([s.asha.id]);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("OPEN_TO_ALL");
  });
});

describe("who may send", () => {
  it("the school and the principal: not the class teacher, a subject teacher, staff, a parent, or another school", async () => {
    const { s, filled, get, send } = await setUp();
    await filled();
    const principal = await addColleague(s.tenantId, "principal");
    expect((await get(principal)).status).toBe(200);
    expect((await send([s.kabir.id], principal)).status).toBe(200);
    for (const token of [s.tokens.meena, s.tokens.dev, s.tokens.ravi, await addColleague(s.tenantId, "receptionist"), await addColleague(s.tenantId, "accountant")]) {
      expect((await get(token)).status).toBe(403);
      expect((await send([s.asha.id], token)).status).toBe(403);
    }
    const other = await classroomSchool("Moonrise Public School", "moon.");
    expect((await get(other.token)).status).toBe(404);
    expect((await send([s.asha.id], other.token)).status).toBe(404);
  });

  it("answers 404 for an exam or a class that is not the school's, before the body", async () => {
    const { s, exam } = await setUp();
    const ghost = "64b000000000000000000001";
    expect((await request(app).post(`${api}/${ghost}/release`).set(auth(s.token)).send({ ...s.a, studentIds: [s.asha.id] })).status).toBe(404);
    expect((await request(app).post(`${api}/${exam.id}/release`).set(auth(s.token)).send({ classId: ghost, sectionId: null, studentIds: [s.asha.id] })).status).toBe(404);
  });
});

describe("the marks bell", () => {
  it("reaches only the families of the children sent", async () => {
    const { s, maths, filled, send, marks } = await setUp();
    await filled();
    await send([s.kabir.id]);
    await NotificationService.idle();
    const heard = async (token: string) => ((await request(app).get("/api/v1/notifications").set(auth(token))).body.data.items as { title: string }[]).map((i) => i.title);
    const before = (await heard(s.tokens.sita)).length;
    // The school admin corrects both children's marks (a teacher's marks are locked once entered).
    const fixed = await request(app).put(`${api}/papers/${maths}/marks`).set(auth(s.token)).send({ ...s.a, marks: [{ studentId: s.asha.id, marks: 41, absent: false }, { studentId: s.kabir.id, marks: 31, absent: false }] });
    expect(fixed.status, JSON.stringify(fixed.body)).toBe(200);
    await NotificationService.idle();
    expect((await heard(s.tokens.sita)).length).toBeGreaterThan(before);
    expect((await heard(s.tokens.sita)).join("|")).toContain("31 / 50");
    expect((await heard(s.tokens.ravi)).join("|")).not.toContain("41 / 50");
    void marks;
  });
});
