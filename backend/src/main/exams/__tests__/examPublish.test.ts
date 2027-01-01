import { describe, it, expect, beforeEach, vi } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { NotificationService } from "../../notifications/services/notification.service";
import { classroomSchool } from "../../../test/classroom";
import { auth } from "../../../test/timetable";
import { ClassTeacher } from "../../staff/models/ClassTeacher";
import { addColleague } from "../../../test/schools";
import { publishAllClasses } from "../../../test/publish";
import { ExamMark } from "../models/ExamMark";
import { ExamPublish } from "../models/ExamPublish";

/**
 * Publishing the report cards (2026-12-17, the owner: "class ke saare teachers ne marks daal diye to class teacher ke paas Preview ka button aaye, school
 * ke format mein; class teacher publish kare tabhi parent ko apne bache ke marks dikhe, seedhe nahi"). A class (section) and an exam are published
 * together: until then a parent sees no mark of their child, no report card and no marks bell. Never deleted: taking it back only hides it again.
 */

const api = "/api/v1/exams";
const PAST = "2026-09-15";
const EXAM = { name: "Half-Yearly Exam", type: "half_yearly", startDate: "2026-04-10", endDate: "2027-03-20" };

async function setUp() {
  const s = await classroomSchool();
  const exam = (await request(app).post(api).set(auth(s.token)).send(EXAM)).body.data as { id: string };
  const addPaper = async (classIds: string[], subjectId: string, date: string, over: object = {}) => {
    const res = await request(app)
      .post(`${api}/${exam.id}/papers`)
      .set(auth(s.token))
      .send({ classIds, papers: [{ subjectId, date, startTime: "09:00", durationMinutes: 60, maxMarks: 50, ...over }] });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body.data.items[0] as { id: string };
  };
  const save = (paperId: string, token: string, marks: { studentId: string; marks: number | null; absent?: boolean }[]) =>
    request(app)
      .put(`${api}/papers/${paperId}/marks`)
      .set(auth(token))
      .send({ classId: s.a.classId, sectionId: s.a.sectionId, marks: marks.map((m) => ({ absent: false, ...m })) });
  const classes = (token: string) => request(app).get(`${api}/teacher/class-results?examId=${exam.id}`).set(auth(token));
  const state = async (token = s.tokens.meena) => (await classes(token)).body.data.classes[0].report as { ready: boolean; waiting: { subject: string; left: number }[]; canPublish: boolean; canTakeBack: boolean; published: { at: string; by: string } | null };
  const publish = (token: string, over: object = {}, id = exam.id) => request(app).post(`${api}/${id}/publish`).set(auth(token)).send({ classId: s.a.classId, sectionId: s.a.sectionId, ...over });
  const unpublish = (token: string, over: object = {}) => request(app).post(`${api}/${exam.id}/unpublish`).set(auth(token)).send({ classId: s.a.classId, sectionId: s.a.sectionId, ...over });
  const preview = (token: string, u: { classId: string; sectionId: string | null } = s.a) => request(app).get(`${api}/${exam.id}/class-report-cards?classId=${u.classId}&sectionId=${u.sectionId ?? "none"}`).set(auth(token));
  const remark = (token: string, words: string, over: object = {}, id = exam.id) =>
    request(app).put(`${api}/${id}/remarks`).set(auth(token)).send({ classId: s.a.classId, sectionId: s.a.sectionId, studentId: s.asha.id, remark: words, ...over });
  /** The school sends these children (both of 5 - A unless said) to the parents' app, as its "Send to parent app" does. */
  const sendAll = async (ids: string[] = [s.asha.id, s.kabir.id], token = s.token, over: object = {}) => {
    const res = await request(app).post(`${api}/${exam.id}/release`).set(auth(token)).send({ classId: s.a.classId, sectionId: s.a.sectionId, studentIds: ids, allowDues: false, ...over });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res;
  };
  const parentExam = async (token: string, childId: string) => (await request(app).get(`/api/v1/parent/children/${childId}/exams`).set(auth(token))).body.data.items[0];
  const parentCard = (token: string, childId: string) => request(app).get(`/api/v1/parent/children/${childId}/report-card?examId=${exam.id}`).set(auth(token));
  const bell = async (token: string) => {
    await NotificationService.idle();
    return ((await request(app).get("/api/v1/notifications").set(auth(token))).body.data.items as { kind: string; title: string; body: string | null }[]).filter((i) => i.kind === "exam.marks");
  };
  /** Both papers of Class 5 - A are held and every child has a result in each: Maths by the class teacher, English by Dev. */
  const everyMarkIn = async () => {
    const maths = await addPaper([s.class5.id], s.maths, PAST);
    const english = await addPaper([s.class5.id], s.english, PAST, { startTime: "11:00" });
    expect((await save(maths.id, s.tokens.meena, [{ studentId: s.asha.id, marks: 45 }, { studentId: s.kabir.id, marks: null, absent: true }])).status).toBe(200);
    expect((await save(english.id, s.tokens.dev, [{ studentId: s.asha.id, marks: 40 }, { studentId: s.kabir.id, marks: 30 }])).status).toBe(200);
    return { maths, english };
  };
  /** Kiran is the helper teacher of Class 5 - A (a helper is made through Pre-Primary classes only, so the record is written here). */
  const makeKiranHelper = async () => {
    await ClassTeacher.updateOne({ tenantId: s.tenantId, classId: s.a.classId, sectionId: s.a.sectionId }, { $set: { helperTeacherId: s.kiran } });
  };
  return { s, exam, addPaper, save, classes, state, makeKiranHelper, sendAll, publish, unpublish, preview, remark, parentExam, parentCard, bell, everyMarkIn };
}

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("what the class teacher sees of the report cards", () => {
  it("says which subjects still wait for marks, and is ready only when every child has a result in every paper", async () => {
    const { s, addPaper, save, state } = await setUp();
    const maths = await addPaper([s.class5.id], s.maths, PAST);
    const english = await addPaper([s.class5.id], s.english, PAST, { startTime: "11:00" });

    expect(await state()).toEqual({
      canTakeBack: false,
      sent: null,
      ready: false,
      waiting: [
        { subject: "Mathematics", left: 2 },
        { subject: "English", left: 2 },
      ],
      canPublish: true,
      published: null,
    });
    await save(maths.id, s.tokens.meena, [{ studentId: s.asha.id, marks: 45 }]);
    expect((await state()).waiting).toEqual([
      { subject: "Mathematics", left: 1 },
      { subject: "English", left: 2 },
    ]);
    await save(maths.id, s.tokens.meena, [{ studentId: s.kabir.id, marks: null, absent: true }]);
    await save(english.id, s.tokens.dev, [{ studentId: s.asha.id, marks: 40 }, { studentId: s.kabir.id, marks: 30 }]);
    expect(await state()).toMatchObject({ ready: true, waiting: [] });
  });

  it("leaves out a class that has no paper in the exam: there is nothing to publish", async () => {
    const { s, addPaper, classes } = await setUp();
    await addPaper([s.class1.id], s.maths, PAST);
    expect((await classes(s.tokens.meena)).body.data.classes).toEqual([]);
  });

  it("is not offered to a teacher who only teaches there, and a helper teacher reads without being able to publish", async () => {
    const { s, everyMarkIn, classes, makeKiranHelper } = await setUp();
    await everyMarkIn();
    // Dev teaches English there and holds no post: the class sheet is not his.
    expect((await classes(s.tokens.dev)).body.data.classes).toEqual([]);
    // Kiran becomes the helper teacher of the class: the sheet is there, publishing is not his.
    await makeKiranHelper();
    const mine = (await classes(s.tokens.kiran)).body.data.classes[0];
    expect(mine.report).toMatchObject({ ready: true, canPublish: false });
  });
});

describe("publishing", () => {
  it("is refused while a child has no result in a paper, and says what is still to come", async () => {
    const { s, addPaper, save, publish, state } = await setUp();
    const maths = await addPaper([s.class5.id], s.maths, PAST);
    await addPaper([s.class5.id], s.english, PAST, { startTime: "11:00" });
    await save(maths.id, s.tokens.meena, [{ studentId: s.asha.id, marks: 45 }, { studentId: s.kabir.id, marks: 20 }]);

    const res = await publish(s.tokens.meena);
    expect(res.status, JSON.stringify(res.body)).toBe(409);
    expect(res.body.code).toBe("MARKS_NOT_IN");
    expect(res.body.message).toBe("These marks are still to come: English (2 children).");
    expect((await state()).published).toBeNull();
  });

  it("is refused for a class that has no paper in the exam", async () => {
    const { s, publish } = await setUp();
    const res = await publish(s.token, s.one);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("NO_PAPERS");
  });

  it("is done by the class teacher once every mark is in, and says who and when", async () => {
    const { s, everyMarkIn, publish, state } = await setUp();
    await everyMarkIn();
    const res = await publish(s.tokens.meena);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toMatchObject({ ready: true, canPublish: true, published: { by: "Meena Singh" } });
    expect((await state()).published).toMatchObject({ by: "Meena Singh" });
  });

  it("is done again with no change, and tells the parents once", async () => {
    const { s, everyMarkIn, publish, sendAll, state, bell } = await setUp();
    await everyMarkIn();
    const first = await publish(s.tokens.meena);
    // Publishing tells no parent: the school sends each child (2026-12-22).
    expect(await bell(s.tokens.ravi)).toEqual([]);
    await sendAll();
    await bell(s.tokens.ravi);
    const again = await publish(s.tokens.meena);
    await sendAll();
    expect(again.status).toBe(200);
    expect(again.body.data.published.at).toBe(first.body.data.published.at);
    expect((await state()).published?.at).toBe(first.body.data.published.at);
    expect((await bell(s.tokens.ravi)).filter((b) => b.title.includes("results are out"))).toHaveLength(1);
  });

  it("tells a child's parents once: sending again after a take back, or after the class was taken back and published again, rings nobody twice", async () => {
    const { s, exam, everyMarkIn, publish, unpublish, sendAll, bell } = await setUp();
    await everyMarkIn();
    await publish(s.tokens.meena);
    await sendAll();
    const outs = async () => (await bell(s.tokens.ravi)).filter((b) => b.title.includes("results are out")).length;
    expect(await outs()).toBe(1);
    // One child taken back and sent again (a mark mended): no second bell.
    const back = await request(app).post(`${api}/${exam.id}/release/withdraw`).set(auth(s.token)).send({ ...s.a, studentIds: [s.asha.id] });
    expect(back.status, JSON.stringify(back.body)).toBe(200);
    await sendAll([s.asha.id]);
    expect(await outs()).toBe(1);
    // The whole class taken back and published again.
    await unpublish(s.token);
    await publish(s.tokens.meena);
    await sendAll();
    expect(await outs()).toBe(1);
  });

  it("is for the class teacher of that class, or the school: not a subject teacher, a helper, another class's teacher or a parent", async () => {
    const { s, everyMarkIn, publish, unpublish, preview, makeKiranHelper } = await setUp();
    await everyMarkIn();
    for (const [who, token] of [["dev", s.tokens.dev], ["kiran", s.tokens.kiran]] as const) {
      const res = await publish(token);
      expect(res.status, who).toBe(403);
      expect(res.body.code, who).toBe("NOT_CLASS_TEACHER");
      expect((await unpublish(token)).status, who).toBe(403);
      expect((await preview(token)).status, who).toBe(403);
    }
    // A parent has no teacher's login.
    expect((await publish(s.tokens.ravi)).status).toBe(403);
    // Meena is not the class teacher of Class 1.
    expect((await publish(s.tokens.meena, s.one)).body.code).toBe("NOT_CLASS_TEACHER");
    // The school admin may (a class with no class teacher is not stuck).
    expect((await publish(s.token)).status).toBe(200);
    // A helper teacher may not.
    await makeKiranHelper();
    expect((await publish(s.tokens.kiran)).body.code).toBe("NOT_CLASS_TEACHER");
  });

  it("answers 404 for an exam or a class that is not the school's, before looking at the body", async () => {
    const { s, publish } = await setUp();
    const exam = await publish(s.tokens.meena, {}, "64b64b64b64b64b64b64b64b");
    expect(exam.status).toBe(404);
    expect(exam.body.code).toBe("EXAM_NOT_FOUND");
    expect((await publish(s.token, { classId: "64b64b64b64b64b64b64b64b", sectionId: null })).status).toBe(404);
  });

  it("is refused for an inactive exam", async () => {
    const { s, exam, everyMarkIn, publish } = await setUp();
    await everyMarkIn();
    await request(app).post(`${api}/${exam.id}/deactivate`).set(auth(s.token));
    const res = await publish(s.tokens.meena);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("EXAM_INACTIVE");
  });
});

describe("what a parent sees before and after", () => {
  it("is nothing of their child's marks, no report card and no marks bell, until the class is published", async () => {
    const { s, everyMarkIn, parentExam, parentCard, bell } = await setUp();
    await everyMarkIn();

    const asha = await parentExam(s.tokens.ravi, s.asha.id);
    expect(asha.published).toBe(false);
    expect(asha.summary).toBeNull();
    expect(asha.papers.map((p: { result: unknown }) => p.result)).toEqual([null, null]);
    // The papers themselves (day, time, subject) are still there.
    expect(asha.papers.map((p: { subject: { name: string } }) => p.subject.name)).toEqual(["Mathematics", "English"]);
    const card = await parentCard(s.tokens.ravi, s.asha.id);
    expect(card.status).toBe(409);
    expect(card.body.code).toBe("REPORT_NOT_PUBLISHED");
    expect(await bell(s.tokens.ravi)).toEqual([]);
    expect(await bell(s.tokens.sita)).toEqual([]);
    // The school and the class teacher still hear every mark as it is entered.
    expect((await bell(s.token)).length).toBeGreaterThan(0);
  });

  it("is each child's marks, total and report card once the class is published, and a bell that says so", async () => {
    const { s, everyMarkIn, publish, sendAll, parentExam, parentCard, bell } = await setUp();
    await everyMarkIn();
    expect((await publish(s.tokens.meena)).status).toBe(200);
    // Published is not sent: the parents see nothing until the school sends the child (2026-12-22).
    expect((await parentExam(s.tokens.ravi, s.asha.id)).published).toBe(false);
    expect((await parentCard(s.tokens.ravi, s.asha.id)).body.code).toBe("REPORT_NOT_PUBLISHED");
    await sendAll();

    const asha = await parentExam(s.tokens.ravi, s.asha.id);
    expect(asha.published).toBe(true);
    expect(asha.summary).toEqual({ marks: 85, outOf: 100, percent: 85, papers: 2 });
    const kabir = await parentExam(s.tokens.sita, s.kabir.id);
    expect(kabir.papers[0].result).toEqual({ marks: null, absent: true, percent: null });
    const card = await parentCard(s.tokens.ravi, s.asha.id);
    expect(card.status, JSON.stringify(card.body)).toBe(200);
    expect(card.body.data.totals).toMatchObject({ marks: 85, outOf: 100, result: "pass" });

    const heard = await bell(s.tokens.ravi);
    expect(heard).toEqual([expect.objectContaining({ title: "Asha Verma: Half-Yearly Exam results are out", body: "Open the report card" })]);
    expect(await bell(s.tokens.sita)).toEqual([expect.objectContaining({ title: "Kabir Rao: Half-Yearly Exam results are out" })]);
    // Class 1 was not published: Mira's family hears nothing.
    expect(await bell(s.tokens.anil)).toEqual([]);
  });

  it("sees only their own class published: another class's exam stays hidden", async () => {
    const { s, addPaper, save, publish, sendAll, parentExam } = await setUp();
    const maths5 = await addPaper([s.class5.id, s.class1.id], s.maths, PAST);
    await save(maths5.id, s.tokens.meena, [{ studentId: s.asha.id, marks: 45 }, { studentId: s.kabir.id, marks: 30 }]);
    await request(app).put(`${api}/papers/${maths5.id}/marks`).set(auth(s.token)).send({ ...s.one, marks: [{ studentId: s.mira.id, marks: 33, absent: false }] });
    expect((await publish(s.token)).status).toBe(200);
    await sendAll();
    expect((await parentExam(s.tokens.ravi, s.asha.id)).published).toBe(true);
    const mira = await parentExam(s.tokens.anil, s.mira.id);
    expect(mira.published).toBe(false);
    expect(mira.summary).toBeNull();
  });

  it("hears a marks change after the class is published, as before the rule", async () => {
    const { s, everyMarkIn, publish, sendAll, bell } = await setUp();
    const { maths } = await everyMarkIn();
    await publish(s.tokens.meena);
    await sendAll();
    await bell(s.tokens.ravi);
    // The school admin corrects Asha's Maths (a teacher's marks are locked once entered).
    const fixed = await request(app).put(`${api}/papers/${maths.id}/marks`).set(auth(s.token)).send({ ...s.a, marks: [{ studentId: s.asha.id, marks: 47, absent: false }] });
    expect(fixed.status, JSON.stringify(fixed.body)).toBe(200);
    expect((await bell(s.tokens.ravi)).map((b) => b.title)).toContain("Asha Verma: 47 / 50 in Mathematics");
  });
});

describe("taking the publishing back", () => {
  it("hides the marks and the report card again, keeps the record, and publishing again brings them back", async () => {
    const { s, everyMarkIn, publish, unpublish, sendAll, state, parentExam, parentCard, bell } = await setUp();
    await everyMarkIn();
    await publish(s.tokens.meena);
    await sendAll();
    await bell(s.tokens.ravi);

    // The parents see it now: only the school takes it from them (2027-01-01).
    const refused = await unpublish(s.tokens.meena);
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe("SENT_TO_PARENTS");
    expect(await state()).toMatchObject({ canPublish: true, canTakeBack: false });
    expect((await parentExam(s.tokens.ravi, s.asha.id)).published).toBe(true);

    const back = await unpublish(s.token);
    expect(back.status, JSON.stringify(back.body)).toBe(200);
    expect(back.body.data).toMatchObject({ published: null, ready: true });
    expect((await state()).published).toBeNull();
    expect((await parentExam(s.tokens.ravi, s.asha.id)).published).toBe(false);
    expect((await parentCard(s.tokens.ravi, s.asha.id)).body.code).toBe("REPORT_NOT_PUBLISHED");

    // Nothing was lost: published again, the marks are still there, but nobody is sent any more: the school sends the children again (2026-12-22).
    expect((await publish(s.tokens.meena)).status).toBe(200);
    // Not sent yet: the class teacher may take it back.
    expect(await state()).toMatchObject({ canTakeBack: true });
    expect((await unpublish(s.tokens.meena)).status).toBe(200);
    expect((await publish(s.tokens.meena)).status).toBe(200);
    expect((await parentExam(s.tokens.ravi, s.asha.id)).published).toBe(false);
    await sendAll();
    expect((await parentExam(s.tokens.ravi, s.asha.id)).summary).toEqual({ marks: 85, outOf: 100, percent: 85, papers: 2 });
  });

  it("is a no-op when nothing is published", async () => {
    const { s, everyMarkIn, unpublish } = await setUp();
    await everyMarkIn();
    expect((await unpublish(s.tokens.meena)).status).toBe(200);
  });
});

describe("the preview", () => {
  it("is every child's report card in the school's format, with the state, for the class teacher and the school", async () => {
    const { s, everyMarkIn, preview } = await setUp();
    await everyMarkIn();
    const res = await preview(s.tokens.meena);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.report).toMatchObject({ ready: true, canPublish: true, published: null });
    expect(res.body.data.items.map((c: { student: { name: string } }) => c.student.name)).toEqual(["Asha Verma", "Kabir Rao"]);
    const asha = res.body.data.items[0];
    expect(asha.exam.name).toBe("Half-Yearly Exam");
    expect(asha.totals).toMatchObject({ marks: 85, outOf: 100, result: "pass" });
    expect(asha.classTeacher).toBe("Meena Singh");
    expect((await preview(s.token)).status).toBe(200);
  });

  it("works before every mark is in, and says Awaited where one is missing", async () => {
    const { s, addPaper, save, preview } = await setUp();
    const maths = await addPaper([s.class5.id], s.maths, PAST);
    await addPaper([s.class5.id], s.english, PAST, { startTime: "11:00" });
    await save(maths.id, s.tokens.meena, [{ studentId: s.asha.id, marks: 45 }, { studentId: s.kabir.id, marks: 20 }]);
    const res = await preview(s.tokens.meena);
    expect(res.status).toBe(200);
    expect(res.body.data.report.ready).toBe(false);
    expect(res.body.data.items[0].totals.result).toBe("awaited");
  });

  it("is refused for a parent and for a class that is not the teacher's", async () => {
    const { s, everyMarkIn, preview } = await setUp();
    await everyMarkIn();
    expect((await preview(s.tokens.ravi)).status).toBe(403);
    expect((await preview(s.tokens.meena, s.one)).body.code).toBe("NOT_CLASS_TEACHER");
  });
});

describe("the helper teacher's preview", () => {
  it("reads every child's card but is told she cannot publish", async () => {
    const { s, everyMarkIn, preview, makeKiranHelper } = await setUp();
    await everyMarkIn();
    await makeKiranHelper();
    const res = await preview(s.tokens.kiran);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.report).toMatchObject({ ready: true, canPublish: false });
    expect(res.body.data.items).toHaveLength(2);
    // The class teacher and the school are told they can.
    expect((await preview(s.tokens.meena)).body.data.report.canPublish).toBe(true);
    expect((await preview(s.token)).body.data.report.canPublish).toBe(true);
  });
});

describe("the class teacher's remark", () => {
  const WORDS = "Asha worked hard this term. Keep it up.";

  it("is written from the class teacher's own login, shows in the preview and on the parent's report card, and is the same one the school's Documents page edits", async () => {
    const { s, exam, everyMarkIn, remark, preview, publish, sendAll, parentCard } = await setUp();
    await everyMarkIn();
    const saved = await remark(s.tokens.meena, WORDS);
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body.data.remark).toBe(WORDS);
    const cards = (await preview(s.tokens.meena)).body.data.items as { student: { name: string }; remark: string | null }[];
    expect(cards.map((c) => [c.student.name, c.remark])).toEqual([["Asha Verma", WORDS], ["Kabir Rao", null]]);
    // The school prints the same line from its Documents page.
    const printed = await request(app).get(`/api/v1/documents/students/${s.asha.id}/report-card?examId=${exam.id}`).set(auth(s.token));
    expect(printed.body.data.remark).toBe(WORDS);
    // And the parent has it once the class is published and the child sent.
    expect((await publish(s.tokens.meena)).status).toBe(200);
    await sendAll();
    expect((await parentCard(s.tokens.ravi, s.asha.id)).body.data.remark).toBe(WORDS);
    // A school edit in Documents is what the class teacher sees next.
    const edited = await request(app).put("/api/v1/documents/remarks").set(auth(s.token)).send({ studentId: s.asha.id, examId: exam.id, remark: "Edited by the school" });
    expect(edited.status).toBe(200);
    expect(((await preview(s.tokens.meena)).body.data.items as { remark: string | null }[])[0].remark).toBe("Edited by the school");
  });

  it("is changed, and taken away when written empty", async () => {
    const { s, everyMarkIn, remark, preview } = await setUp();
    await everyMarkIn();
    await remark(s.tokens.meena, WORDS);
    expect((await remark(s.tokens.meena, "Much better now")).body.data.remark).toBe("Much better now");
    expect((await remark(s.tokens.meena, "   ")).body.data.remark).toBeNull();
    expect(((await preview(s.tokens.meena)).body.data.items as { remark: string | null }[])[0].remark).toBeNull();
  });

  it("is locked for the class teacher once the class is published, until it is taken back; the school is never held", async () => {
    const { s, everyMarkIn, remark, preview, publish, unpublish, sendAll, parentCard } = await setUp();
    await everyMarkIn();
    await remark(s.tokens.meena, WORDS);
    expect((await preview(s.tokens.meena)).body.data.canRemark).toBe(true);
    await publish(s.tokens.meena);
    await sendAll();
    for (const words of ["Changed behind the school", ""]) {
      const res = await remark(s.tokens.meena, words);
      expect(res.status).toBe(409);
      expect(res.body.code).toBe("REMARK_LOCKED");
    }
    expect((await preview(s.tokens.meena)).body.data.canRemark).toBe(false);
    expect((await parentCard(s.tokens.ravi, s.asha.id)).body.data.remark).toBe(WORDS);
    expect((await preview(s.token)).body.data.canRemark).toBe(true);
    expect((await remark(s.token, "From the school")).status).toBe(200);
    expect((await parentCard(s.tokens.ravi, s.asha.id)).body.data.remark).toBe("From the school");
    await unpublish(s.token);
    expect((await preview(s.tokens.meena)).body.data.canRemark).toBe(true);
    expect((await remark(s.tokens.meena, "After take back")).status).toBe(200);
  });

  it("works before every mark is in (the teacher may write it while she waits)", async () => {
    const { s, addPaper, remark } = await setUp();
    await addPaper([s.class5.id], s.maths, PAST);
    expect((await remark(s.tokens.meena, WORDS)).status).toBe(200);
  });

  it("is the class teacher's (or the school's) to write: not a subject teacher's, a helper's, another class's teacher's or a parent's", async () => {
    const { s, everyMarkIn, remark, makeKiranHelper } = await setUp();
    await everyMarkIn();
    for (const [who, token] of [["dev", s.tokens.dev], ["kiran", s.tokens.kiran], ["ravi", s.tokens.ravi]] as const) {
      const res = await remark(token, WORDS);
      expect(res.status, who).toBe(403);
    }
    expect((await remark(s.tokens.dev, WORDS)).body.code).toBe("NOT_CLASS_TEACHER");
    // Meena is not the class teacher of Class 1.
    expect((await remark(s.tokens.meena, WORDS, { ...s.one, studentId: s.mira.id })).body.code).toBe("NOT_CLASS_TEACHER");
    // A helper teacher reads and does not write.
    await makeKiranHelper();
    expect((await remark(s.tokens.kiran, WORDS)).body.code).toBe("NOT_CLASS_TEACHER");
    // The school may.
    expect((await remark(s.token, WORDS)).status).toBe(200);
  });

  it("is for a child of that class only", async () => {
    const { s, everyMarkIn, remark } = await setUp();
    await everyMarkIn();
    // Mira sits in Class 1, not in Class 5 - A.
    const res = await remark(s.tokens.meena, WORDS, { studentId: s.mira.id });
    expect(res.status).toBe(404);
    expect(res.body.code).toBe("STUDENT_NOT_FOUND");
    expect((await remark(s.tokens.meena, WORDS, { studentId: "64b64b64b64b64b64b64b64b" })).status).toBe(404);
  });

  it("answers 404 for an exam or a class that is not the school's, before looking at the words", async () => {
    const { s, remark } = await setUp();
    const exam = await remark(s.tokens.meena, WORDS, {}, "64b64b64b64b64b64b64b64b");
    expect(exam.status).toBe(404);
    expect(exam.body.code).toBe("EXAM_NOT_FOUND");
    expect((await remark(s.token, WORDS, { classId: "64b64b64b64b64b64b64b64b", sectionId: null })).status).toBe(404);
  });

  it("is refused when it is too long or holds < or >", async () => {
    const { s, everyMarkIn, remark } = await setUp();
    await everyMarkIn();
    expect((await remark(s.tokens.meena, "a".repeat(301))).status).toBe(400);
    expect((await remark(s.tokens.meena, "<b>good</b>")).status).toBe(400);
    expect((await remark(s.tokens.meena, "a".repeat(300))).status).toBe(200);
  });
});

describe("the school's list of classes", () => {
  const list = (token: string, id: string) => request(app).get(`${api}/${id}/results`).set(auth(token));
  type Row = { label: string; report: { ready: boolean; waiting: { subject: string; left: number }[]; canPublish: boolean; published: { at: string; by: string } | null; sent: { count: number; of: number } | null } };

  it("says for each class what its report cards wait for, then who published them: the school publishes any class", async () => {
    const { s, exam, addPaper, save } = await setUp();
    const maths = await addPaper([s.class5.id], s.maths, PAST);
    await addPaper([s.class5.id], s.english, PAST, { startTime: "11:00" });
    await save(maths.id, s.tokens.meena, [{ studentId: s.asha.id, marks: 45 }, { studentId: s.kabir.id, marks: 20 }]);
    const before = (await list(s.token, exam.id)).body.data.classes as Row[];
    // Class 1 has no paper in this exam, so it is not listed.
    expect(before.map((c) => c.label)).toEqual(["Class 5"]);
    expect(before[0].report).toEqual({ canTakeBack: false, ready: false, waiting: [{ subject: "English", left: 2 }], canPublish: true, published: null, sent: null });
  });

  it("is ready once every mark is in, and published after the class teacher (or the school) publishes", async () => {
    const { s, exam, everyMarkIn, publish } = await setUp();
    await everyMarkIn();
    expect(((await list(s.token, exam.id)).body.data.classes as Row[])[0].report).toMatchObject({ ready: true, waiting: [], published: null });
    expect((await publish(s.token)).status).toBe(200);
    const after = ((await list(s.token, exam.id)).body.data.classes as Row[])[0].report;
    expect(after.published?.by).toBeTruthy();
    expect(after.canPublish).toBe(true);
  });

  it("answers the principal the same, and a taken-back class is not published any more", async () => {
    const { s, exam, everyMarkIn, publish, unpublish } = await setUp();
    await everyMarkIn();
    await publish(s.tokens.meena);
    const principal = await addColleague(s.tenantId, "principal");
    expect(((await list(principal, exam.id)).body.data.classes as Row[])[0].report).toMatchObject({ published: { by: "Meena Singh" }, canPublish: true });
    await unpublish(s.tokens.meena);
    expect(((await list(principal, exam.id)).body.data.classes as Row[])[0].report.published).toBeNull();
  });
});

/**
 * The whole journey in the order the owner asked to see it (2026-12-17, "kya main teacher ho kar marks daal sakta hu, class teacher ko sab teachers ke marks aane par
 * marksheet / Preview aur Publish milta hai, publish ke baad parent ko dikhta hai, admin bhi publish kar sakta hai"): every call here is one the teacher app, the
 * school's app or the parent app makes.
 */
describe("the whole journey, as the apps walk it", () => {
  type Own = { heldClasses: number; sheets: { subject: { name: string }; marked: number }[] };
  type Paper = { subject: { name: string }; result: { marks: number | null; absent: boolean } | null };
  type ParentExam = { published: boolean; papers: Paper[]; summary: { marks: number; outOf: number } | null };

  it("teachers enter their own marks, the class teacher is offered Publish once every subject is in, the parent then sees the marks, and the school publishes another class the same way", async () => {
    const { s, exam, addPaper, save, classes, state, preview, publish, sendAll, remark, parentExam, parentCard, bell } = await setUp();
    const maths = await addPaper([s.class5.id], s.maths, PAST);
    const english = await addPaper([s.class5.id], s.english, PAST, { startTime: "11:00" });
    const own = async (token: string) => (await request(app).get(`${api}/teacher/results?examId=${exam.id}`).set(auth(token))).body.data as Own;
    const school = async (token: string) => (await request(app).get(`${api}/${exam.id}/results`).set(auth(token))).body.data.classes as { label: string; report: { ready: boolean; waiting: { subject: string; left: number }[]; published: { by: string } | null } }[];

    // 1. A teacher's Result page: only her own subject's marksheet. Meena (class teacher, teaches Maths) also holds a class; Dev (teaches English) holds none.
    expect((await own(s.tokens.meena)).sheets.map((x) => x.subject.name)).toEqual(["Mathematics"]);
    expect((await own(s.tokens.meena)).heldClasses).toBe(1);
    expect((await own(s.tokens.dev)).sheets.map((x) => x.subject.name)).toEqual(["English"]);
    expect((await own(s.tokens.dev)).heldClasses).toBe(0);
    expect((await classes(s.tokens.dev)).body.data.classes).toEqual([]);

    // 2. Each enters her own subject's marks, and cannot enter another's.
    expect((await save(english.id, s.tokens.meena, [{ studentId: s.asha.id, marks: 40 }])).status).toBeGreaterThanOrEqual(400);
    expect((await save(maths.id, s.tokens.dev, [{ studentId: s.asha.id, marks: 40 }])).status).toBeGreaterThanOrEqual(400);
    expect((await save(maths.id, s.tokens.meena, [{ studentId: s.asha.id, marks: 45 }, { studentId: s.kabir.id, marks: null, absent: true }])).status).toBe(200);

    // 3. Only Maths is in: the class teacher's Report cards row says English is still to come, Publish is refused, and the parent sees nothing.
    expect(await state()).toMatchObject({ ready: false, waiting: [{ subject: "English", left: 2 }], canPublish: true, published: null });
    expect((await publish(s.tokens.meena)).body.code).toBe("MARKS_NOT_IN");
    const before = (await parentExam(s.tokens.ravi, s.asha.id)) as ParentExam;
    expect(before.published).toBe(false);
    expect(before.papers.map((p) => p.result)).toEqual([null, null]);
    expect(before.summary).toBeNull();
    expect((await parentCard(s.tokens.ravi, s.asha.id)).status).toBe(409);

    // 4. The English teacher enters hers: now every subject is in, and the class teacher is offered Preview and Publish.
    expect((await save(english.id, s.tokens.dev, [{ studentId: s.asha.id, marks: 40 }, { studentId: s.kabir.id, marks: 30 }])).status).toBe(200);
    expect(await state()).toMatchObject({ ready: true, waiting: [], canPublish: true, published: null });
    expect(((await school(s.token)).find((c) => c.label === "Class 5"))?.report).toMatchObject({ ready: true, published: null });
    // The subject teacher is not offered the class at all, and cannot publish it.
    expect((await publish(s.tokens.dev)).status).toBe(403);

    // 5. Preview: every child's report card in the school's format, then the class teacher's own remark, then Publish.
    const cards = (await preview(s.tokens.meena)).body.data.items as { student: { name: string }; totals: { marks: number; outOf: number } }[];
    expect(cards.map((c) => [c.student.name, c.totals.marks, c.totals.outOf])).toEqual([["Asha Verma", 85, 100], ["Kabir Rao", 30, 100]]);
    expect((await remark(s.tokens.meena, "A hard-working child")).status).toBe(200);
    expect((await publish(s.tokens.meena)).status).toBe(200);
    // The parent still sees nothing: the school sends each child (the school's "Send to parent app", with the fees in front of it).
    expect(((await parentExam(s.tokens.ravi, s.asha.id)) as ParentExam).published).toBe(false);
    await sendAll();

    // 6. The parent app: the child's marks, the total, the report card with the remark, and a bell.
    const after = (await parentExam(s.tokens.ravi, s.asha.id)) as ParentExam;
    expect(after.published).toBe(true);
    expect(after.papers.map((p) => [p.subject.name, p.result?.marks])).toEqual([["Mathematics", 45], ["English", 40]]);
    expect(after.summary).toMatchObject({ marks: 85, outOf: 100 });
    const card = await parentCard(s.tokens.ravi, s.asha.id);
    expect(card.status).toBe(200);
    expect(card.body.data.remark).toBe("A hard-working child");
    expect((await bell(s.tokens.ravi)).map((b) => b.title)).toContain("Asha Verma: Half-Yearly Exam results are out");
    // The other family sees only its own child (Kabir was absent in Maths).
    expect(((await parentExam(s.tokens.sita, s.kabir.id)) as ParentExam).summary).toMatchObject({ marks: 30, outOf: 100 });
    expect((await parentCard(s.tokens.ravi, s.kabir.id)).status).toBe(404);

    // 7. The school's app: Class 5 reads Published by Meena; Class 1 (no class teacher in this school) is published by the school itself once its marks are in.
    expect(((await school(s.token)).find((c) => c.label === "Class 5"))?.report.published?.by).toBe("Meena Singh");
    const one = await addPaper([s.class1.id], s.english, PAST, { startTime: "13:00" });
    expect(((await school(s.token)).find((c) => c.label === "Class 1"))?.report).toMatchObject({ ready: false, waiting: [{ subject: "English", left: 1 }] });
    expect((await publish(s.token, s.one)).body.code).toBe("MARKS_NOT_IN");
    const marked = await request(app).put(`${api}/papers/${one.id}/marks`).set(auth(s.token)).send({ ...s.one, marks: [{ studentId: s.mira.id, marks: 30, absent: false }] });
    expect(marked.status, JSON.stringify(marked.body)).toBe(200);
    expect(((await parentExam(s.tokens.anil, s.mira.id)) as ParentExam).published).toBe(false);
    expect((await publish(s.token, s.one)).status).toBe(200);
    await sendAll([s.mira.id], s.token, s.one);
    expect(((await parentExam(s.tokens.anil, s.mira.id)) as ParentExam).summary).toMatchObject({ marks: 30 });
    expect(((await school(s.token)).find((c) => c.label === "Class 1"))?.report.published).not.toBeNull();
  });
});

describe("the school's staff reading the report cards (2026-12-18, the owner: staff may see which class's children got which marks)", () => {
  const tell = (token: string, kind: string, permissions: string[]) => request(app).put(`/api/v1/permissions/${kind}`).set(auth(token)).send({ permissions });

  it("a staff member with exams.manage previews any class, like the school does, but cannot publish, take back or write a remark", async () => {
    const { s, exam, everyMarkIn, preview, publish, unpublish, remark } = await setUp();
    await everyMarkIn();
    const staff = await addColleague(s.tenantId, "management");
    // Their role may not see exams yet: nothing opens.
    expect((await preview(staff)).status).toBe(403);

    expect((await tell(s.token, "management", ["exams.manage"])).status).toBe(200);
    const res = await preview(staff);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.report).toMatchObject({ ready: true, canPublish: false, published: null });
    expect((res.body.data.items as { student: { name: string } }[]).map((c) => c.student.name)).toEqual(["Asha Verma", "Kabir Rao"]);
    // Any class, not only one they hold: Class 1 has no paper, and the answer is still a read.
    expect((await preview(staff, s.one)).status).toBe(200);

    // Reading only: publishing, taking back and the remark stay the class teacher's and the school's.
    expect((await publish(staff)).status).toBe(403);
    expect((await unpublish(staff)).status).toBe(403);
    expect((await remark(staff, "Well done")).status).toBe(403);
    // And the school's Result page tells them so: they read, they do not publish.
    const list = await request(app).get(`${api}/${exam.id}/results`).set(auth(staff));
    expect(list.status).toBe(200);
    expect(list.body.data.classes[0].report).toMatchObject({ ready: true, canPublish: false });
  });

  it("a parent, and a teacher with no post in the class, still cannot open them", async () => {
    const { s, everyMarkIn, preview } = await setUp();
    await everyMarkIn();
    await tell(s.token, "management", ["exams.manage"]);
    expect((await preview(s.tokens.ravi)).status).toBe(403);
    expect((await preview(s.tokens.dev)).status).toBe(403);
  });
});

describe("after the code review (2026-12-18)", () => {
  it("a child who moved shows only the marks of a class that is published, not those written in a class that is not", async () => {
    const { s, exam, addPaper, save, parentExam, parentCard } = await setUp();
    const maths = await addPaper([s.class5.id], s.maths, PAST);
    expect((await save(maths.id, s.tokens.meena, [{ studentId: s.asha.id, marks: 45 }, { studentId: s.kabir.id, marks: 30 }])).status).toBe(200);
    // Asha's mark was written in Class 1, where she was then, and Class 1 is not published; she sits in Class 5 - A now, and that is.
    await ExamMark.updateOne({ tenantId: s.tenantId, paperId: maths.id, studentId: s.asha.id }, { $set: { classId: s.class1.id, sectionId: null } });
    await publishAllClasses(s.tenantId, exam.id, s.a);

    const hidden = await parentExam(s.tokens.ravi, s.asha.id);
    expect(hidden.published).toBe(true);
    expect(hidden.summary).toBeNull();
    expect(hidden.papers[0].result).toBeNull();
    const card = await parentCard(s.tokens.ravi, s.asha.id);
    expect(card.status).toBe(200);
    expect(card.body.data.totals).toBeNull();
    expect(card.body.data.rank).toBeNull();
    // A child marked in the published class is not touched.
    expect((await parentExam(s.tokens.sita, s.kabir.id)).summary).toMatchObject({ marks: 30 });

    // Once Class 1 is published too, what was written there is hers to see.
    await publishAllClasses(s.tenantId, exam.id, s.one);
    expect((await parentExam(s.tokens.ravi, s.asha.id)).summary).toMatchObject({ marks: 45 });
    expect((await parentCard(s.tokens.ravi, s.asha.id)).body.data.totals).toMatchObject({ marks: 45 });
  });

  it("reads only the marks of the children of the class asked for, not the whole school's", async () => {
    const { s, exam, everyMarkIn } = await setUp();
    await everyMarkIn();
    const find = vi.spyOn(ExamMark, "find");
    try {
      const res = await request(app).get(`${api}/${exam.id}/results/class?classId=${s.a.classId}&sectionId=${s.a.sectionId}`).set(auth(s.token));
      expect(res.status).toBe(200);
      expect(res.body.data.students).toHaveLength(2);
      const asked = find.mock.calls.map((call) => ((call as unknown[])[0] as { studentId?: { $in: unknown[] } }).studentId?.$in?.length);
      expect(asked.length).toBeGreaterThan(0);
      expect(asked.every((n) => n === 2)).toBe(true);
    } finally {
      find.mockRestore();
    }
  });

  it("rings a family when its child is sent, once: sending the same child again rings nothing", async () => {
    const { s, everyMarkIn, publish, unpublish, sendAll, bell } = await setUp();
    await everyMarkIn();
    expect((await publish(s.tokens.meena)).status).toBe(200);
    expect(await bell(s.tokens.ravi)).toEqual([]);
    await sendAll();
    await sendAll();
    expect((await bell(s.tokens.ravi)).filter((b) => b.title.includes("results are out"))).toHaveLength(1);
    // Taken back and published again, the school sends the child again: the family sees it again.
    expect((await unpublish(s.token)).status).toBe(200);
    expect((await publish(s.tokens.meena)).status).toBe(200);
    await sendAll();
    expect(((await request(app).get(`/api/v1/parent/children/${s.asha.id}/exams`).set(auth(s.tokens.ravi))).body.data.items[0] as { published: boolean }).published).toBe(true);
  });

  it("makes one record and one bell when two publishes arrive together (the unique index settles it)", async () => {
    const { s, exam, everyMarkIn, publish, sendAll, bell } = await setUp();
    await everyMarkIn();
    const [a, b] = await Promise.all([publish(s.tokens.meena), publish(s.token)]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(await ExamPublish.countDocuments({ tenantId: s.tenantId, examId: exam.id })).toBe(1);
    await sendAll();
    expect((await bell(s.tokens.ravi)).filter((x) => x.title.includes("results are out"))).toHaveLength(1);
  });

  it("follows the school's Permissions: with 'See their classes' exams' taken away from teachers, the class teacher cannot preview or publish, and the school still can", async () => {
    const { s, everyMarkIn, preview, publish } = await setUp();
    await everyMarkIn();
    await request(app).put("/api/v1/permissions/teacher").set(auth(s.token)).send({ permissions: [] });
    await request(app).put("/api/v1/permissions/class_teacher").set(auth(s.token)).send({ permissions: [] });
    const refused = await preview(s.tokens.meena);
    expect(refused.status).toBe(403);
    expect(refused.body.code).toBe("FORBIDDEN");
    expect((await publish(s.tokens.meena)).status).toBe(403);
    expect((await preview(s.token)).status).toBe(200);
    expect((await publish(s.token)).status).toBe(200);
  });
});
