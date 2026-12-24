import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { addSubject, auth } from "../../../test/timetable";

/**
 * A paper that is no subject of the class (2026-12-24, the owner: "Maths oral, practical ... teacher ko assign kar sakun, wahi teacher app se marks daale"):
 * the school types the name in the exam timetable (a subject is made), picks the teacher who enters its marks, and that teacher, who teaches the class
 * nothing, sees the paper in My papers and writes its marks. A class has up to 15 papers in one exam.
 */

const api = "/api/v1/exams";
const PAST = "2026-09-15";
const EXAM = { name: "Half-Yearly Exam", type: "half_yearly", startDate: "2026-04-10", endDate: "2027-03-20" };

async function setUp() {
  const s = await classroomSchool();
  const exam = (await request(app).post(api).set(auth(s.token)).send(EXAM)).body.data as { id: string };
  const oral = await addSubject(s.token, "Maths Oral");
  const add = (over: object = {}, subjectId = oral, date = PAST) =>
    request(app).post(`${api}/${exam.id}/papers`).set(auth(s.token)).send({ classIds: [s.class5.id], papers: [{ subjectId, date, startTime: "09:00", durationMinutes: 60, maxMarks: 20, ...over }] });
  return { s, exam, oral, add };
}

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("a paper with its own teacher", () => {
  it("is saved with the teacher and says who it is", async () => {
    const { s, add } = await setUp();
    const res = await add({ teacherId: s.kiran });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data.items[0].teacher).toMatchObject({ id: s.kiran, name: "Kiran Rao" });
    const none = await add({}, s.maths, "2026-09-16");
    expect(none.body.data.items[0].teacher).toBeNull();
  });

  it("refuses a teacher who is not the school's", async () => {
    const { add } = await setUp();
    const res = await add({ teacherId: "64b7f0c2a1b2c3d4e5f60718" });
    expect(res.status).toBe(400);
    expect(res.body.details).toEqual([{ path: "papers.0.teacherId", message: "Choose a teacher of this school who is still teaching" }]);
  });

  it("can be given a teacher, or lose them, when it is changed", async () => {
    const { s, exam, add } = await setUp();
    const paper = (await add()).body.data.items[0] as { id: string };
    const set = await request(app).patch(`${api}/${exam.id}/papers/${paper.id}`).set(auth(s.token)).send({ teacherId: s.kiran });
    expect(set.status, JSON.stringify(set.body)).toBe(200);
    expect(set.body.data.teacher).toMatchObject({ name: "Kiran Rao" });
    const gone = await request(app).patch(`${api}/${exam.id}/papers/${paper.id}`).set(auth(s.token)).send({ teacherId: null });
    expect(gone.body.data.teacher).toBeNull();
  });

  it("is the teacher's to mark: they write its sheet, and nobody else who teaches nothing in the class", async () => {
    const { s, add } = await setUp();
    const paper = (await add({ teacherId: s.kiran })).body.data.items[0] as { id: string };
    const url = `${api}/papers/${paper.id}/marks?classId=${s.a.classId}&sectionId=${s.a.sectionId ?? "none"}`;
    const mine = await request(app).get(url).set(auth(s.tokens.kiran));
    expect(mine.status, JSON.stringify(mine.body)).toBe(200);
    expect(mine.body.data).toMatchObject({ canWrite: true, subject: { name: "Maths Oral" } });
    const child = mine.body.data.students[0] as { id: string };
    const saved = await request(app).put(`${api}/papers/${paper.id}/marks`).set(auth(s.tokens.kiran)).send({ classId: s.a.classId, sectionId: s.a.sectionId, marks: [{ studentId: child.id, marks: 17 }] });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    // Dev teaches English in Class 5: a paper with another teacher's name on it is not theirs.
    const other = await request(app).put(`${api}/papers/${paper.id}/marks`).set(auth(s.tokens.dev)).send({ classId: s.a.classId, sectionId: s.a.sectionId, marks: [{ studentId: child.id, marks: 3 }] });
    expect(other.status).toBe(403);
  });

  it("without a teacher of its own, a paper of a subject the class does not study is nobody's but the school's", async () => {
    const { s, add } = await setUp();
    const paper = (await add()).body.data.items[0] as { id: string };
    const url = `${api}/papers/${paper.id}/marks?classId=${s.a.classId}&sectionId=${s.a.sectionId ?? "none"}`;
    expect((await request(app).get(url).set(auth(s.tokens.kiran))).status).toBe(403);
  });

  it("is in the teacher's Exams page and My results, for the classes it is for", async () => {
    const { s, exam, add } = await setUp();
    const paper = (await add({ teacherId: s.kiran })).body.data.items[0] as { id: string };
    const page = await request(app).get(`${api}/teacher`).set(auth(s.tokens.kiran));
    expect(page.status, JSON.stringify(page.body)).toBe(200);
    expect(page.body.data.exam.myPapers.map((p: { paperId: string; className: string; subject: { name: string } }) => [p.paperId, p.className, p.subject.name])).toEqual([[paper.id, "Class 5", "Maths Oral"]]);
    const results = await request(app).get(`${api}/teacher/results?examId=${exam.id}`).set(auth(s.tokens.kiran));
    expect(results.status, JSON.stringify(results.body)).toBe(200);
    expect(results.body.data.sheets.map((x: { paperId: string }) => x.paperId)).toEqual([paper.id]);
    // Someone it names no teacher of sees nothing of it.
    const dev = await request(app).get(`${api}/teacher`).set(auth(s.tokens.dev));
    expect(dev.body.data.exam.myPapers.map((p: { subject: { name: string } }) => p.subject.name)).not.toContain("Maths Oral");
  });
});

describe("how many papers a class has in an exam", () => {
  it("is up to 15; the 16th is refused with the class named", async () => {
    const { s, exam } = await setUp();
    // Fifteen papers on fifteen days (the test school's year is wide), one subject each.
    // (no Sunday: it is a weekly off)
    const days: string[] = [];
    for (let d = new Date("2027-02-01T00:00:00Z"); days.length < 16; d = new Date(d.getTime() + 86400000)) if (d.getUTCDay() !== 0) days.push(d.toISOString().slice(0, 10));
    const subjects = await Promise.all(days.map((_, i) => addSubject(s.token, `Paper ${i + 1}`)));
    const put = (i: number) =>
      request(app).post(`${api}/${exam.id}/papers`).set(auth(s.token)).send({ classIds: [s.class5.id], papers: [{ subjectId: subjects[i], date: days[i], startTime: "09:00", durationMinutes: 60 }] });
    for (let i = 0; i < 15; i++) expect((await put(i)).status, `paper ${i + 1}`).toBe(201);
    const sixteenth = await put(15);
    expect(sixteenth.status).toBe(400);
    expect(sixteenth.body.details).toEqual([{ path: "papers", message: "Class 5 can have up to 15 papers in an exam" }]);
  });
});
