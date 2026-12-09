import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { auth } from "../../../test/timetable";

/**
 * The teacher's own papers and the chapters of a paper (2026-12-09, the owner; docs/exams.md > Chapters of a paper): the teacher's Exams page
 * lists each paper of a class where they teach the subject (date, time, room); they write its chapters, which wait for the school admin
 * (Requests) and, accepted, show in the timetable; a change goes the same way and, declined, the old chapters stay.
 */

const api = "/api/v1/exams";
const EXAM = { name: "Half-Yearly Exam", type: "half_yearly", startDate: "2027-02-15", endDate: "2027-02-26" };

interface MyPaper {
  paperId: string;
  classId: string;
  className: string;
  subject: { name: string };
  date: string;
  startTime: string;
  endTime: string;
  rooms: string[];
  chapters: { approved: string | null; waiting: string | null; declined: { text: string; note: string | null } | null };
}

async function setUp() {
  const s = await classroomSchool();
  const exam = (await request(app).post(api).set(auth(s.token)).send(EXAM)).body.data as { id: string };
  const add = (classIds: string[], subjectId: string, date: string) =>
    request(app).post(`${api}/${exam.id}/papers`).set(auth(s.token)).send({ classIds, papers: [{ subjectId, date, startTime: "09:00", durationMinutes: 90 }] });
  await add([s.class5.id], s.maths, "2027-02-15");
  // English is one paper for Class 1 and Class 5; Dev teaches it in Class 5 only.
  await add([s.class1.id, s.class5.id], s.english, "2027-02-16");
  await request(app).post(`${api}/${exam.id}/rooms`).set(auth(s.token)).send({ room: "Room 12", ...s.a, fromRoll: 1, toRoll: 30 });
  const mine = async (token: string) => {
    const res = await request(app).get(`${api}/teacher`).set(auth(token));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data.exam.myPapers as MyPaper[];
  };
  const write = (token: string, paperId: string, classId: string, text: string) => request(app).put(`${api}/papers/${paperId}/chapters`).set(auth(token)).send({ classId, text });
  const decide = (requestId: string, approve: boolean, note?: string) => request(app).post(`/api/v1/requests/${requestId}/decide`).set(auth(s.token)).send({ approve, ...(note ? { note } : {}) });
  const waiting = async () => (await request(app).get("/api/v1/requests?status=pending").set(auth(s.token))).body.data.items as { id: string; kind: string; title: string; detail: string }[];
  return { s, exam, mine, write, decide, waiting };
}

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("a teacher's own papers", () => {
  it("lists only the papers of the classes where they teach the subject: date, time and the class's room", async () => {
    const { s, mine } = await setUp();
    const dev = await mine(s.tokens.dev);
    expect(dev.map((p) => [p.subject.name, p.className, p.date, p.startTime, p.endTime, p.rooms])).toEqual([["English", "Class 5", "2027-02-16", "09:00", "10:30", ["Room 12"]]]);
    expect(dev[0].chapters).toEqual({ approved: null, waiting: null, declined: null });
    expect((await mine(s.tokens.meena)).map((p) => p.subject.name)).toEqual(["Mathematics"]);
    expect(await mine(s.tokens.kiran)).toEqual([]);
  });
});

describe("the chapters of a paper", () => {
  it("wait for the school admin; accepted, they are the paper's and show in every timetable", async () => {
    const { s, exam, mine, write, decide, waiting } = await setUp();
    const [paper] = await mine(s.tokens.dev);
    const sent = await write(s.tokens.dev, paper.paperId, paper.classId, "Ch 1 to 4: Poems, Letters");
    expect(sent.status, JSON.stringify(sent.body)).toBe(200);
    expect(sent.body.data).toEqual({ approved: null, waiting: "Ch 1 to 4: Poems, Letters", declined: null });
    // Sent once: no second one while it waits.
    expect((await write(s.tokens.dev, paper.paperId, paper.classId, "Ch 1 to 5")).body.code).toBe("CHAPTERS_WAITING");

    const [asked] = await waiting();
    expect(asked).toMatchObject({ kind: "exam_chapters", title: "Exam chapters: English, Class 5" });
    expect(asked.detail).toContain("New: Ch 1 to 4: Poems, Letters");
    // Not in the timetable before the admin says yes.
    const before = (await request(app).get(`${api}/${exam.id}`).set(auth(s.token))).body.data.papers.find((p: { id: string }) => p.id === paper.paperId);
    expect(before.chapters).toEqual([]);

    expect((await decide(asked.id, true)).body.data).toMatchObject({ status: "used" });
    expect((await mine(s.tokens.dev))[0].chapters).toEqual({ approved: "Ch 1 to 4: Poems, Letters", waiting: null, declined: null });
    const after = (await request(app).get(`${api}/${exam.id}`).set(auth(s.token))).body.data.papers.find((p: { id: string }) => p.id === paper.paperId);
    expect(after.chapters).toEqual([{ classId: s.class5.id, text: "Ch 1 to 4: Poems, Letters" }]);
    // The class teacher of Class 5 sees them in her timetable too.
    const meena = (await request(app).get(`${api}/teacher`).set(auth(s.tokens.meena))).body.data.exam.papers.find((p: { id: string }) => p.id === paper.paperId);
    expect(meena.chapters).toHaveLength(1);
    // The class's own exams (the class page, the parent's list read the same papers) carry them as text.
    const klass = (await request(app).get(`${api}/class?classId=${s.a.classId}&sectionId=${s.a.sectionId ?? "none"}`).set(auth(s.token))).body.data.items[0].papers as { subject: { name: string }; chapters: string | null }[];
    expect(klass.map((p) => [p.subject.name, p.chapters])).toEqual([
      ["Mathematics", null],
      ["English", "Ch 1 to 4: Poems, Letters"],
    ]);
  });

  it("a change waits too: declined, the old chapters stay; accepted, the new ones replace them", async () => {
    const { s, mine, write, decide, waiting } = await setUp();
    const [paper] = await mine(s.tokens.dev);
    await write(s.tokens.dev, paper.paperId, paper.classId, "Ch 1 to 4");
    await decide((await waiting())[0].id, true);
    expect((await write(s.tokens.dev, paper.paperId, paper.classId, "Ch 1 to 4")).body.code).toBe("NOTHING_CHANGED");

    await write(s.tokens.dev, paper.paperId, paper.classId, "Ch 1 to 6");
    expect((await mine(s.tokens.dev))[0].chapters).toEqual({ approved: "Ch 1 to 4", waiting: "Ch 1 to 6", declined: null });
    expect((await waiting())[0].detail).toContain("Now: Ch 1 to 4 · New: Ch 1 to 6");
    await decide((await waiting())[0].id, false, "Ch 6 is after the exam");
    expect((await mine(s.tokens.dev))[0].chapters).toEqual({ approved: "Ch 1 to 4", waiting: null, declined: { text: "Ch 1 to 6", note: "Ch 6 is after the exam" } });

    await write(s.tokens.dev, paper.paperId, paper.classId, "Ch 1 to 5");
    await decide((await waiting())[0].id, true);
    expect((await mine(s.tokens.dev))[0].chapters).toEqual({ approved: "Ch 1 to 5", waiting: null, declined: null });
  });

  it("only the subject's teacher in that class sends them; the admin writes them at once; a request cannot be made by hand", async () => {
    const { s, mine, write, waiting } = await setUp();
    const [paper] = await mine(s.tokens.dev);
    // Meena is Class 5's class teacher but teaches Mathematics; Dev does not teach English in Class 1.
    expect((await write(s.tokens.meena, paper.paperId, paper.classId, "Ch 1")).body.code).toBe("NOT_THEIR_SUBJECT");
    expect((await write(s.tokens.dev, paper.paperId, s.class1.id, "Ch 1")).body.code).toBe("NOT_THEIR_SUBJECT");
    expect((await write(s.tokens.dev, paper.paperId, s.kiran, "Ch 1")).body.code).toBe("CLASS_NOT_IN_PAPER");
    expect((await write(s.tokens.dev, paper.paperId, paper.classId, "  ")).status).toBe(400);

    const admin = await write(s.token, paper.paperId, paper.classId, "Ch 1 to 3");
    expect(admin.body.data).toEqual({ approved: "Ch 1 to 3", waiting: null, declined: null });
    expect(await waiting()).toEqual([]);
    const byHand = await request(app).post("/api/v1/requests").set(auth(s.tokens.dev)).send({ kind: "exam_chapters", targetId: paper.paperId, part: paper.classId, reason: "Please change it" });
    expect(byHand.body.code).toBe("SEND_FROM_EXAMS");
  });
});
