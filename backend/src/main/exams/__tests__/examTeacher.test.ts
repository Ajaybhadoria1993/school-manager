import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { auth } from "../../../test/timetable";

/**
 * The teacher's Exams page (2026-12-03, user: "teacher, class teacher, mother teacher, helper sab login par exam ka tab, jisse har teacher time
 * table dekh paye; aur ek tab room ka, jis room mein jisko assign kiya hai wo bhi teacher ko dikhe"): the year's exams, one exam's timetable and
 * its rooms with who is on duty in each. 2026-12-04 ("jo subject padhate hain wahi dikhe; class teacher ko ek aur tab, apni class ke saare exam"):
 * a class they hold comes with all its papers. Later the same day ("school ka time table poora, aur jo subject wo padhata hai uss class ka highlight"):
 * the timetable is every paper of the exam, each saying in which of its classes the teacher teaches that subject.
 */

const api = "/api/v1/exams";
const EXAM = { name: "Half-Yearly Exam", type: "half_yearly", startDate: "2027-02-15", endDate: "2027-02-26", reportBefore: 30 };

async function setUp() {
  const s = await classroomSchool();
  const exam = (await request(app).post(api).set(auth(s.token)).send(EXAM)).body.data as { id: string };
  const add = (classIds: string[], subjectId: string, date: string) =>
    request(app).post(`${api}/${exam.id}/papers`).set(auth(s.token)).send({ classIds, papers: [{ subjectId, date, startTime: "09:00", durationMinutes: 180, maxMarks: 50, topic: "All of it" }] });
  await add([s.class5.id], s.maths, "2027-02-15");
  await add([s.class1.id, s.class5.id], s.english, "2027-02-16");
  await request(app)
    .put(`${api}/${exam.id}/roll-numbers`)
    .set(auth(s.token))
    .send({ rows: [{ studentId: s.asha.id, rollNumber: 1 }, { studentId: s.kabir.id, rollNumber: 2 }, { studentId: s.mira.id, rollNumber: 1 }] });
  const room = (name: string, over: object) => request(app).post(`${api}/${exam.id}/rooms`).set(auth(s.token)).send({ room: name, ...over });
  await room("Room 101", { ...s.a, fromRoll: 1, toRoll: 30 });
  await room("Room 101", { classId: s.class1.id, sectionId: null, fromRoll: 1, toRoll: 10 });
  await room("Room 102", { ...s.a, fromRoll: 31, toRoll: 60 });
  await request(app).put(`${api}/${exam.id}/duties`).set(auth(s.token)).send({ room: "Room 101", teacherIds: [s.kiran] });
  await request(app).put(`${api}/${exam.id}/duties`).set(auth(s.token)).send({ room: "Room 102", teacherIds: [s.meena] });
  const read = (token: string, query = "") => request(app).get(`${api}/teacher${query}`).set(auth(token));
  return { s, exam, read };
}

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("a teacher's Exams page", () => {
  type Row = { date: string; subject: { name: string }; classes: { id: string; name: string }[]; myClassIds: string[] };
  /** [day, subject, the paper's classes, those of them where the reader teaches the subject] */
  const rows = (papers: Row[]) =>
    papers.map((p) => [p.date, p.subject.name, p.classes.map((c) => c.name).join(", "), p.classes.filter((c) => p.myClassIds.includes(c.id)).map((c) => c.name).join(", ")]);

  it("gives a subject teacher the whole timetable, marking the classes where they teach the paper's subject", async () => {
    const { s, exam, read } = await setUp();
    const res = await read(s.tokens.dev);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const { items, exam: open } = res.body.data;
    expect(items.map((e: { name: string }) => e.name)).toEqual(["Half-Yearly Exam"]);
    expect(open).toMatchObject({ id: exam.id, name: "Half-Yearly Exam", reportBefore: 30 });
    // Dev teaches English in Class 5, not in Class 1, and no Mathematics.
    expect(rows(open.papers)).toEqual([
      ["2027-02-15", "Mathematics", "Class 5", ""],
      ["2027-02-16", "English", "Class 1, Class 5", "Class 5"],
    ]);
    expect(open.papers[1]).toMatchObject({ startTime: "09:00", endTime: "12:00", reportTime: "08:30", topic: "All of it" });
    // Dev holds no class: there is no class of theirs to see whole.
    expect(open.myClasses).toEqual([]);
  });

  it("gives a class teacher every paper of the class they hold too", async () => {
    const { s, read } = await setUp();
    const open = (await read(s.tokens.meena)).body.data.exam;
    expect(rows(open.papers)).toEqual([
      ["2027-02-15", "Mathematics", "Class 5", "Class 5"],
      ["2027-02-16", "English", "Class 1, Class 5", ""],
    ]);
    expect(open.myClasses.map((c: { id: string; name: string }) => [c.id, c.name])).toEqual([[s.class5.id, "Class 5"]]);
    expect(rows(open.myClasses[0].papers)).toEqual([
      ["2027-02-15", "Mathematics", "Class 5", "Class 5"],
      ["2027-02-16", "English", "Class 5", ""],
    ]);
  });

  it("gives every room of the exam with who is on duty and who sits there, marking the teacher's own", async () => {
    const { s, read } = await setUp();
    const rooms = (await read(s.tokens.kiran)).body.data.exam.rooms;
    expect(rooms).toEqual([
      {
        room: "Room 101",
        mine: true,
        teachers: [{ id: s.kiran, name: "Kiran Rao" }],
        seats: [
          { place: "Class 1", fromRoll: 1, toRoll: 10, students: 1 },
          { place: "Class 5", fromRoll: 1, toRoll: 30, students: 2 },
        ],
        students: 3,
      },
      { room: "Room 102", mine: false, teachers: [{ id: s.meena, name: "Meena Singh" }], seats: [{ place: "Class 5", fromRoll: 31, toRoll: 60, students: 0 }], students: 0 },
    ]);
    // A teacher with no class of their own reads the timetable and the rooms too: nothing of it is theirs.
    const kiran = (await read(s.tokens.kiran)).body.data.exam;
    expect(kiran.papers.map((p: Row) => p.myClassIds)).toEqual([[], []]);
    expect(kiran.myClasses).toEqual([]);
  });

  it("opens the exam asked for; one of another school is not found", async () => {
    const { s, read } = await setUp();
    const annual = (await request(app).post(api).set(auth(s.token)).send({ ...EXAM, name: "Annual Exam", type: "annual", startDate: "2027-03-01", endDate: "2027-03-10" })).body.data;
    const res = await read(s.tokens.dev, `?examId=${annual.id}`);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.items).toHaveLength(2);
    expect(res.body.data.exam).toMatchObject({ id: annual.id, name: "Annual Exam", papers: [], rooms: [] });

    const other = await classroomSchool("Other School", "oth.");
    const theirs = (await request(app).post(api).set(auth(other.token)).send(EXAM)).body.data;
    expect((await read(s.tokens.dev, `?examId=${theirs.id}`)).status).toBe(404);
    expect((await read(s.tokens.dev, "?examId=abc")).status).toBe(400);
  }, 60_000);

  it("is a teacher's, and follows the Permissions page", async () => {
    const { s, read } = await setUp();
    expect((await read(s.token)).status).toBe(403);
    expect((await read(s.tokens.ravi)).status).toBe(403);
    await request(app).put("/api/v1/permissions/teacher").set(auth(s.token)).send({ permissions: [] });
    expect((await read(s.tokens.dev)).status).toBe(403);
  });

  it("says there is nothing before the school has scheduled an exam", async () => {
    const s = await classroomSchool();
    const res = await request(app).get(`${api}/teacher`).set(auth(s.tokens.dev));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toEqual({ items: [], exam: null });
  });
});
