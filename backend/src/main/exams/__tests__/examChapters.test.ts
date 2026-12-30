import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { addColleague, createSchool } from "../../../test/schools";
import { graceOver } from "../../../test/grace";
import { auth } from "../../../test/timetable";

/**
 * The teacher's own papers and the chapters of a paper (2026-12-09, the owner; docs/exams.md > Chapters of a paper): the teacher's Exams page
 * lists each paper of a class where they teach the subject (date, time, room); they write its chapters, which show in the timetable as soon
 * as they are saved, change them for 15 minutes, and then with a request the school admin accepted (2026-12-29).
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
  chapters: {
    approved: string | null;
    approvedFiles: { id: string; name: string }[];
    id: string | null;
    changeableUntil?: string;
  };
}

const photo = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("a page of the syllabus")]);
const bytes = (res: request.Test) => res.buffer(true).parse((r, done) => {
  const parts: Buffer[] = [];
  r.on("data", (c: Buffer) => parts.push(c));
  r.on("end", () => done(null, Buffer.concat(parts)));
});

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
  /** Sent with photos, as the screens send it: the words as JSON in "data", the new photos in "files"; `keep` the saved ones that stay. */
  const send = (token: string, paperId: string, classId: string, text: string, photos: { bytes: Buffer; name: string }[], keep: string[] = []) => {
    const call = request(app).put(`${api}/papers/${paperId}/chapters`).set(auth(token)).field("data", JSON.stringify({ classId, text, keep }));
    for (const p of photos) call.attach("files", p.bytes, p.name);
    return call;
  };
  const open = (token: string, fileId: string) => bytes(request(app).get(`${api}/chapter-files/${fileId}`).set(auth(token)));
  const waiting = async () => (await request(app).get("/api/v1/requests?status=pending").set(auth(s.token))).body.data.items as { id: string; kind: string; title: string; detail: string }[];
  return { s, exam, mine, write, send, open, waiting };
}

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("a teacher's own papers", () => {
  it("lists only the papers of the classes where they teach the subject: date, time and the class's room", async () => {
    const { s, mine } = await setUp();
    const dev = await mine(s.tokens.dev);
    expect(dev.map((p) => [p.subject.name, p.className, p.date, p.startTime, p.endTime, p.rooms])).toEqual([["English", "Class 5", "2027-02-16", "09:00", "10:30", ["Room 12"]]]);
    expect(dev[0].chapters).toMatchObject({ id: null, approved: null, approvedFiles: [] });
    expect((await mine(s.tokens.meena)).map((p) => p.subject.name)).toEqual(["Mathematics"]);
    expect(await mine(s.tokens.kiran)).toEqual([]);
  });
});

describe("the chapters of a paper", () => {
  it("are the paper's as soon as they are saved, with no request, and show in every timetable", async () => {
    const { s, exam, mine, write, waiting } = await setUp();
    const [paper] = await mine(s.tokens.dev);
    const sent = await write(s.tokens.dev, paper.paperId, paper.classId, "Ch 1 to 4: Poems, Letters");
    expect(sent.status, JSON.stringify(sent.body)).toBe(200);
    expect(sent.body.data).toMatchObject({ id: expect.any(String), approved: "Ch 1 to 4: Poems, Letters", changeableUntil: expect.any(String) });
    expect(await waiting()).toEqual([]);
    expect((await mine(s.tokens.dev))[0].chapters).toMatchObject({ approved: "Ch 1 to 4: Poems, Letters" });

    const school = (await request(app).get(`${api}/${exam.id}`).set(auth(s.token))).body.data.papers.find((p: { id: string }) => p.id === paper.paperId);
    expect(school.chapters).toEqual([{ classId: s.class5.id, text: "Ch 1 to 4: Poems, Letters", files: [] }]);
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

  it("who wrote them changes them for 15 minutes, then once with an accepted request; the same words change nothing; the admin changes them any time", async () => {
    const { s, mine, write, waiting } = await setUp();
    const [paper] = await mine(s.tokens.dev);
    const to = (text: string, token = s.tokens.dev) => write(token, paper.paperId, paper.classId, text);
    const first = (await to("Ch 1")).body.data;
    expect((await to("Ch 1")).body.code).toBe("NOTHING_CHANGED");
    for (const text of ["Ch 1 to 2", "Ch 1 to 3", "Ch 1 to 4"]) expect((await to(text)).body.data).toMatchObject({ approved: text, changeableUntil: first.changeableUntil });

    await graceOver();
    const late = await to("Ch 1 to 5");
    expect([late.status, late.body.code]).toEqual([409, "CHANGE_NEEDS_REQUEST"]);
    const state = (await mine(s.tokens.dev))[0].chapters;
    expect(state).toMatchObject({ id: first.id, approved: "Ch 1 to 4" });
    expect(state).not.toHaveProperty("changeableUntil");

    const asked = await request(app).post("/api/v1/requests").set(auth(s.tokens.dev)).send({ kind: "exam_chapters", targetId: state.id, part: "chapters", reason: "Chapter 5 was left out" });
    expect(asked.status, JSON.stringify(asked.body)).toBe(201);
    expect(await waiting()).toMatchObject([{ kind: "exam_chapters", title: "Syllabus of English in Half-Yearly Exam", detail: "Class 5 · Ch 1 to 4" }]);
    expect((await to("Ch 1 to 5")).body.code).toBe("CHANGE_NEEDS_REQUEST");
    await request(app).post(`/api/v1/requests/${asked.body.data.id}/decide`).set(auth(s.token)).send({ approve: true });
    expect((await to("Ch 1 to 5")).body.data).toMatchObject({ approved: "Ch 1 to 5" });
    expect((await to("Ch 1 to 6")).body.code).toBe("CHANGE_NEEDS_REQUEST");
    expect((await to("Ch 1 to 7", s.token)).body.data).toMatchObject({ approved: "Ch 1 to 7" });
  });

  it("say who wrote them and when, and when they were last changed, for the teacher's card", async () => {
    const { s, mine, write } = await setUp();
    const [paper] = await mine(s.tokens.dev);
    expect(paper.chapters).toMatchObject({ writtenAt: null, writtenBy: null, changedAt: null });

    const first = (await write(s.tokens.dev, paper.paperId, paper.classId, "Ch 1")).body.data;
    expect(first).toMatchObject({ writtenBy: expect.any(String), changedAt: null });
    expect(Date.parse(first.writtenAt)).toBeGreaterThan(0);

    const changed = (await write(s.token, paper.paperId, paper.classId, "Ch 1 to 2")).body.data;
    expect(changed.writtenAt).toBe(first.writtenAt);
    expect(Date.parse(changed.changedAt)).toBeGreaterThanOrEqual(Date.parse(first.writtenAt));
    expect(changed.writtenBy).not.toBe(first.writtenBy);
    expect((await mine(s.tokens.dev))[0].chapters).toMatchObject({ writtenAt: first.writtenAt, changedAt: changed.changedAt, writtenBy: changed.writtenBy });
  });

  it("only the subject's teacher in that class (and the school) writes them; nothing can be asked before they are written", async () => {
    const { s, mine, write } = await setUp();
    const [paper] = await mine(s.tokens.dev);
    // Meena is Class 5's class teacher but teaches Mathematics; Dev does not teach English in Class 1.
    expect((await write(s.tokens.meena, paper.paperId, paper.classId, "Ch 1")).body.code).toBe("NOT_THEIR_SUBJECT");
    expect((await write(s.tokens.dev, paper.paperId, s.class1.id, "Ch 1")).body.code).toBe("NOT_THEIR_SUBJECT");
    expect((await write(s.tokens.dev, paper.paperId, s.kiran, "Ch 1")).body.code).toBe("CLASS_NOT_IN_PAPER");
    expect((await write(s.tokens.dev, paper.paperId, paper.classId, "  ")).status).toBe(400);
    expect((await write(s.token, paper.paperId, paper.classId, "Ch 1 to 3")).body.data).toMatchObject({ approved: "Ch 1 to 3" });
    const byHand = await request(app).post("/api/v1/requests").set(auth(s.tokens.dev)).send({ kind: "exam_chapters", targetId: paper.paperId, part: paper.classId, reason: "Please change it" });
    expect(byHand.body.code).toBe("REQUEST_TARGET_NOT_FOUND");
  });
});

describe("photos of the syllabus", () => {
  it("go with the chapters or alone, and the school's teachers open them", async () => {
    const { s, exam, mine, write, send, open } = await setUp();
    const [paper] = await mine(s.tokens.dev);
    const sent = await send(s.tokens.dev, paper.paperId, paper.classId, "", [{ bytes: photo, name: "syllabus.jpg" }]);
    expect(sent.status, JSON.stringify(sent.body)).toBe(200);
    expect(sent.body.data).toMatchObject({ approved: "", approvedFiles: [{ name: "syllabus.jpg" }] });
    const file = sent.body.data.approvedFiles[0].id as string;

    expect((await open(s.token, file)).body).toEqual(photo);
    expect((await open(s.tokens.meena, file)).status).toBe(200);
    // Another school finds nothing.
    const other = await createSchool("Moonrise Public School");
    expect((await open(other.token, file)).status).toBe(404);

    const school = (await request(app).get(`${api}/${exam.id}`).set(auth(s.token))).body.data.papers.find((p: { id: string }) => p.id === paper.paperId);
    expect(school.chapters).toMatchObject([{ text: "", files: [{ id: file, name: "syllabus.jpg" }] }]);
    const klass = (await request(app).get(`${api}/class?classId=${s.a.classId}&sectionId=${s.a.sectionId ?? "none"}`).set(auth(s.token))).body.data.items[0].papers as { id: string; chapterFiles: { id: string }[] }[];
    expect(klass.find((p) => p.id === paper.paperId)!.chapterFiles.map((f) => f.id)).toEqual([file]);

    // A plain save (an older app) changes the words and keeps the photo.
    expect((await write(s.tokens.dev, paper.paperId, paper.classId, "Ch 1 to 4")).body.data).toMatchObject({ approved: "Ch 1 to 4", approvedFiles: [{ id: file }] });
  });

  it("are taken off by not keeping them, three at most, and only pictures or PDFs", async () => {
    const { s, mine, send, open } = await setUp();
    const [paper] = await mine(s.tokens.dev);
    const to = (text: string, photos: { bytes: Buffer; name: string }[], keep: string[] = []) => send(s.tokens.dev, paper.paperId, paper.classId, text, photos, keep);
    const page = (n: number) => ({ bytes: photo, name: `page${n}.jpg` });
    expect((await to("Ch 1", [page(1), page(2), page(3), page(4)])).body.code).toBe("CHAPTER_FILE_LIMIT");
    expect((await to("Ch 1", [{ bytes: Buffer.from("just words"), name: "a.jpg" }])).body.code).toBe("DIARY_FILE_TYPE");
    expect((await to("", [])).status).toBe(400);

    const two = (await to("Ch 1", [page(1), page(2)])).body.data.approvedFiles as { id: string }[];
    expect((await to("Ch 1", [page(3), page(4)], two.map((f) => f.id))).body.code).toBe("CHAPTER_FILE_LIMIT");
    const left = (await to("Ch 1", [], [two[1].id])).body.data.approvedFiles as { id: string }[];
    expect(left.map((f) => f.id)).toEqual([two[1].id]);
    // The one taken off is gone for good.
    expect((await open(s.token, two[0].id)).status).toBe(404);
  });

  it("open for whoever the exam timetable shows them to (exams.view, timetable.edit), not for everyone with a login (code review, 2026-12-17)", async () => {
    const { s, mine, send, open } = await setUp();
    const [paper] = await mine(s.tokens.dev);
    const file = (await send(s.tokens.dev, paper.paperId, paper.classId, "", [{ bytes: photo, name: "syllabus.jpg" }])).body.data.approvedFiles[0].id as string;

    const staff = await addColleague(s.tenantId, "management");
    const tell = (permissions: string[]) => request(app).put("/api/v1/permissions/management").set(auth(s.token)).send({ permissions });
    await tell(["calendar.view"]);
    expect((await open(staff, file)).status).toBe(403);
    // The Exam timetable page of a class lists the Topic button and its photos for whoever makes the timetable: they open too.
    await tell(["timetable.edit"]);
    expect((await open(staff, file)).status).toBe(200);
    // A teacher the school took the exam view from does not see the timetable, nor its photos.
    await request(app).put("/api/v1/permissions/teacher").set(auth(s.token)).send({ permissions: ["classwork.view"] });
    expect((await open(s.tokens.meena, file)).status).toBe(403);
    expect((await open(s.token, file)).status).toBe(200);
  });

  it("a photo is opened only by a real id, and only while its exam is on", async () => {
    const { s, exam, mine, send, open } = await setUp();
    const [paper] = await mine(s.tokens.dev);
    const file = (await send(s.tokens.dev, paper.paperId, paper.classId, "", [{ bytes: photo, name: "syllabus.jpg" }])).body.data.approvedFiles[0].id as string;
    const bad = await open(s.token, "not-an-id");
    expect(bad.status).toBe(400);
    expect((await open(s.token, "a".repeat(24))).status).toBe(404);

    expect((await request(app).post(`${api}/${exam.id}/deactivate`).set(auth(s.token))).status).toBe(200);
    expect((await open(s.token, file)).status).toBe(404);
    expect((await request(app).post(`${api}/${exam.id}/reactivate`).set(auth(s.token))).status).toBe(200);
    expect((await open(s.token, file)).status).toBe(200);
  });
});
