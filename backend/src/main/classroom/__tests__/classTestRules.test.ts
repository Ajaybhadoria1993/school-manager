import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { schoolDayAfter, schoolDayOnOrBefore } from "../../../test/schoolDay";
import { auth } from "../../../test/timetable";
import { graceOver } from "../../../test/grace";
import { NotificationService } from "../../notifications/services/notification.service";
import { Enrolment } from "../../students/models/Enrolment";
import { todayInIndia } from "../../students/schemas/students.schemas";

/**
 * What a class test cannot be (2026-12-13, the owner after the list of what could go wrong): taken away once marks are in, made twice, set
 * outside the school year; and it can be changed. A paper put on its day is told of, and a child who moves section keeps their marks.
 * Fixed days: 17 Sep 2026 is a Thursday, 18 a Friday, 19 a Saturday, 20 a Sunday.
 */
const api = "/api/v1/classroom";
const ahead = schoolDayAfter(todayInIndia(), 3);

type School = Awaited<ReturnType<typeof classroomSchool>>;
const addTest = (s: School, date: string, over: object = {}, token = s.tokens.dev) =>
  request(app).post(`${api}/tests`).set(auth(token)).send({ ...s.a, subjectId: s.english, date, topic: "Poems", maxMarks: 20, ...over });
const change = (token: string, id: string, body: object) => request(app).patch(`${api}/tests/${id}`).set(auth(token)).send(body);
const takeAway = (token: string, id: string) => request(app).delete(`${api}/tests/${id}`).set(auth(token));
const mark = (s: School, id: string, marks: number | null, absent = false) =>
  request(app).put(`${api}/tests/${id}/marks`).set(auth(s.tokens.dev)).send({ marks: [{ studentId: s.asha.id, marks, absent }] });
const bell = async (token: string) => {
  await NotificationService.idle();
  return (await request(app).get("/api/v1/notifications").set(auth(token))).body.data.items as { kind: string; title: string; body: string }[];
};
const res409Words = (res: request.Response) => res.body.message as string;
const childTests = async (s: School) => (await request(app).get(`/api/v1/parent/children/${s.asha.id}/tests`).set(auth(s.tokens.ravi))).body.data;

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("a class test with marks", () => {
  it("is not taken away; with the marks cleared again it can be", async () => {
    const s = await classroomSchool();
    const id = (await addTest(s, "2026-09-17")).body.data.id;
    await mark(s, id, 15);
    const refused = await takeAway(s.tokens.dev, id);
    expect([refused.status, refused.body.code, refused.body.message]).toEqual([409, "TEST_HAS_MARKS", "Marks are entered for this test, so it cannot be taken away."]);
    await mark(s, id, null);
    expect((await takeAway(s.tokens.dev, id)).status).toBe(200);
  });

  it("is not taken away when the only entry is an absent child", async () => {
    const s = await classroomSchool();
    const id = (await addTest(s, "2026-09-17")).body.data.id;
    await mark(s, id, null, true);
    expect((await takeAway(s.tokens.dev, id)).body.code).toBe("TEST_HAS_MARKS");
  });
});

describe("changing a class test", () => {
  it("is its subject teacher's: the day, the topic and what it is out of; the class and the parents hear of it", async () => {
    const s = await classroomSchool();
    const id = (await addTest(s, "2026-09-17")).body.data.id;
    for (const token of [s.tokens.admin, s.tokens.meena]) expect((await change(token, id, { topic: "Prose" })).status).toBe(403);

    const res = await change(s.tokens.dev, id, { date: "2026-09-18", topic: "Prose", maxMarks: 25 });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toMatchObject({ id, date: "2026-09-18", topic: "Prose", maxMarks: 25, canWrite: true });
    expect((await bell(s.tokens.meena))[0]).toMatchObject({ kind: "test.changed", title: "English test for Class 5 is changed" });
    expect((await bell(s.tokens.ravi))[0]).toMatchObject({ kind: "test.changed", title: "English test is now on 18 Sep" });
    // Saved again with the same words: nobody is told twice.
    await change(s.tokens.dev, id, { date: "2026-09-18", topic: "Prose", maxMarks: 25 });
    expect((await bell(s.tokens.meena)).filter((n) => n.kind === "test.changed")).toHaveLength(1);
  });

  it("keeps the rules of a new test for its day, and a holiday declared since does not stop the other changes", async () => {
    const s = await classroomSchool();
    const id = (await addTest(s, "2026-09-17")).body.data.id;
    await addTest(s, "2026-09-18");
    expect((await change(s.tokens.dev, id, { date: "2026-09-20" })).body.code).toBe("NOT_A_SCHOOL_DAY");
    expect((await change(s.tokens.dev, id, { date: "2026-09-18" })).body.code).toBe("TEST_EXISTS");
    expect((await change(s.tokens.dev, id, { date: "2035-01-08" })).status).toBe(400);
    expect((await change(s.tokens.dev, id, {})).status).toBe(400);
    await request(app).post(`${api}/calendar`).set(auth(s.token)).send({ title: "Heavy rain", kind: "holiday", startDate: "2026-09-17" });
    expect((await change(s.tokens.dev, id, { date: "2026-09-17", topic: "Prose" })).status).toBe(200);
  });

  it("with marks in, nothing about it changes any more: not its day, its topic or what it is out of (2026-12-18)", async () => {
    const s = await classroomSchool();
    const id = (await addTest(s, "2026-09-17")).body.data.id;
    await mark(s, id, 18);
    for (const body of [{ date: ahead }, { maxMarks: 15 }, { topic: "Prose" }, { topic: "Prose", maxMarks: 18, date: "2026-09-18" }]) {
      const res = await change(s.tokens.dev, id, body);
      expect([res.status, res.body.code], JSON.stringify(body)).toEqual([409, "TEST_LOCKED"]);
    }
    expect(res409Words(await change(s.tokens.dev, id, { topic: "Prose" }))).toBe("This test has been held, so its day, topic and what it is out of cannot be changed any more. Take it away and set a new one if it did not happen.");
  });
});

describe("a class test is set once", () => {
  it("one test of a subject for a class on a day, even when two saves arrive together; another subject may share the day", async () => {
    const s = await classroomSchool();
    const both = await Promise.all([addTest(s, "2026-09-17"), addTest(s, "2026-09-17", { topic: "Prose" })]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    const again = await addTest(s, "2026-09-17");
    expect([again.body.code, again.body.message]).toEqual(["TEST_EXISTS", "English already has a test on 17 Sep: change that one instead."]);
    expect((await addTest(s, "2026-09-17", { subjectId: s.maths }, s.tokens.meena)).status).toBe(201);
    expect((await addTest(s, "2026-09-18")).status).toBe(201);
  });
});

describe("the day of a class test", () => {
  it("is a day of the running school year", async () => {
    const s = await classroomSchool();
    for (const date of ["2020-01-06", "2035-01-08"]) {
      const res = await addTest(s, date);
      expect(res.status, date).toBe(400);
      expect(res.body.details, date).toEqual([{ path: "date", message: "That day is not in the school year" }]);
    }
  });
});

describe("an exam paper on the day of a class test", () => {
  const schedule = async (s: School, type = "half_yearly") =>
    (await request(app).post("/api/v1/exams").set(auth(s.token)).send({ name: "Half-Yearly Exam", type, startDate: "2026-09-15", endDate: "2026-09-26" })).body.data.id as string;
  const paper = (s: School, examId: string, date: string) =>
    request(app).post(`/api/v1/exams/${examId}/papers`).set(auth(s.token)).send({ classIds: [s.a.classId], papers: [{ subjectId: s.maths, date, startTime: "09:00", durationMinutes: 180 }] });

  it("is saved, says which test is there, and tells its teacher to move it; moving a paper on to one does the same", async () => {
    const s = await classroomSchool();
    await addTest(s, "2026-09-17");
    const exam = await schedule(s);
    const res = await paper(s, exam, "2026-09-17");
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data.testsThatDay).toEqual([{ label: "Class 5", subjectName: "English", date: "2026-09-17" }]);
    expect((await bell(s.tokens.dev)).find((n) => n.kind === "test.clash")).toMatchObject({ kind: "test.clash", title: "Change the day of your English test for Class 5", body: "17 Sep has the Half-Yearly Exam" });

    await addTest(s, "2026-09-18");
    const moved = await request(app).patch(`/api/v1/exams/${exam}/papers/${res.body.data.items[0].id}`).set(auth(s.token)).send({ date: "2026-09-18" });
    expect(moved.body.data.testsThatDay).toEqual([{ label: "Class 5", subjectName: "English", date: "2026-09-18" }]);
  });

  it("says nothing on a free day, or for a unit test, which goes on top of a school day", async () => {
    const s = await classroomSchool();
    await addTest(s, "2026-09-17");
    expect((await paper(s, await schedule(s), "2026-09-18")).body.data.testsThatDay).toEqual([]);
    const other = await classroomSchool("Hill View School", "hill.");
    await addTest(other, "2026-09-17");
    expect((await paper(other, await schedule(other, "unit_test"), "2026-09-17")).body.data.testsThatDay).toEqual([]);
  });
});

describe("a child who moves to another class or section", () => {
  it("keeps the marks of the tests written before", async () => {
    const s = await classroomSchool();
    const held = (await addTest(s, "2026-09-17")).body.data.id;
    await addTest(s, ahead);
    await mark(s, held, 15);
    await Enrolment.updateOne({ studentId: s.asha.id }, { $set: { classId: s.one.classId, sectionId: null } }).setOptions({ allTenants: true });

    const tests = await childTests(s);
    expect(tests.results.map((t: { id: string; marks: number }) => [t.id, t.marks])).toEqual([[held, 15]]);
    // The old class's coming test is not the child's any more.
    expect(tests.upcoming).toEqual([]);
    expect(tests.average).toBe(75);
  });
});

/**
 * Class tests, the second round (2026-12-18, the owner: "holidays, event mein koi test nahi, bade exam ho to bhi nahi, message mein bata dena ki exam ya holiday
 * hai, choose another date"; "marks 2 baar edit ho sakte hain fir lock, request ki zarurat nahi").
 */
const soon = (n: number) => schoolDayAfter(todayInIndia(), n);
const calendar = (s: School, body: object) => request(app).post(`${api}/calendar`).set(auth(s.token)).send(body);
const func = (s: School, body: object) => request(app).post("/api/v1/school-events").set(auth(s.token)).send({ classIds: [], note: null, charge: null, participation: "compulsory", ...body });
const daysOff = async (s: School, classId: string, forTest = true) =>
  ((await request(app).get(`${api}/days-off?classId=${classId}${forTest ? "&for=test" : ""}`).set(auth(s.tokens.dev))).body.data.items as { date: string; reason: string; message: string }[]);

describe("no class test on an event", () => {
  it("a calendar event refuses a test, and says why and to choose another day", async () => {
    const s = await classroomSchool();
    const day = soon(3);
    expect((await calendar(s, { title: "Sports Day", kind: "event", startDate: day })).status).toBe(201);
    const res = await addTest(s, day);
    expect([res.status, res.body.code]).toEqual([409, "EVENT_DAY"]);
    expect(res.body.message).toMatch(/has Sports Day: choose another day for the test\.$/);
    expect((await addTest(s, soon(4))).status).toBe(201);
  });

  it("a function of the school (Events and functions) refuses it for the classes it is for, and for every class when it is for all", async () => {
    const s = await classroomSchool();
    const [mine, other, everyone] = [soon(3), soon(4), soon(5)];
    expect((await func(s, { title: "Class 5 picnic", startDate: mine, classIds: [s.a.classId] })).status).toBe(201);
    expect((await func(s, { title: "Class 1 picnic", startDate: other, classIds: [s.one.classId] })).status).toBe(201);
    expect((await func(s, { title: "Annual Function", startDate: everyone })).status).toBe(201);

    const picnic = await addTest(s, mine);
    expect([picnic.status, picnic.body.code]).toEqual([409, "EVENT_DAY"]);
    expect(picnic.body.message).toContain("Class 5 picnic");
    // Another class's function is no reason for Class 5 to lose its day.
    expect((await addTest(s, other)).status).toBe(201);
    expect((await addTest(s, everyone)).body.code).toBe("EVENT_DAY");
  });

  it("a function that lasts some days refuses every day of it", async () => {
    const s = await classroomSchool();
    expect((await func(s, { title: "Sports week", startDate: soon(3), endDate: soon(5) })).status).toBe(201);
    for (const n of [3, 4, 5]) expect((await addTest(s, soon(n))).body.code, String(n)).toBe("EVENT_DAY");
    expect((await addTest(s, soon(6))).status).toBe(201);
  });

  it("moving a test on to such a day is refused too", async () => {
    const s = await classroomSchool();
    const id = (await addTest(s, soon(2))).body.data.id;
    await calendar(s, { title: "Sports Day", kind: "event", startDate: soon(3) });
    expect((await change(s.tokens.dev, id, { date: soon(3) })).body.code).toBe("EVENT_DAY");
  });

  it("a holiday and a day the class writes a big exam say so in words, and ask for another day", async () => {
    const s = await classroomSchool();
    await calendar(s, { title: "Heavy rain", kind: "holiday", startDate: soon(3) });
    const off = await addTest(s, soon(3));
    expect([off.body.code, off.body.message]).toEqual(["NOT_A_SCHOOL_DAY", expect.stringMatching(/is a holiday \(Heavy rain\): choose another day for the test\.$/)]);

    const exam = (await request(app).post("/api/v1/exams").set(auth(s.token)).send({ name: "Half-Yearly Exam", type: "half_yearly", startDate: soon(5), endDate: soon(9) })).body.data.id as string;
    const paper = await request(app).post(`/api/v1/exams/${exam}/papers`).set(auth(s.token)).send({ classIds: [s.a.classId], papers: [{ subjectId: s.maths, date: soon(6), startTime: "09:00", durationMinutes: 120 }] });
    expect(paper.status, JSON.stringify(paper.body)).toBe(201);
    const busy = await addTest(s, soon(6));
    expect([busy.body.code, busy.body.message]).toEqual(["EXAM_DAY", "Class 5 writes Half-Yearly Exam that day. Choose another day for the test."]);
  });
});

describe("the days a class test form does not offer", () => {
  it("lists, for the test form only, the event days and the days the class writes a big exam, each with the words to show", async () => {
    const s = await classroomSchool();
    await calendar(s, { title: "Sports Day", kind: "event", startDate: soon(3) });
    await func(s, { title: "Class 5 picnic", startDate: soon(4), classIds: [s.a.classId] });
    await func(s, { title: "Class 1 picnic", startDate: soon(5), classIds: [s.one.classId] });
    const exam = (await request(app).post("/api/v1/exams").set(auth(s.token)).send({ name: "Half-Yearly Exam", type: "half_yearly", startDate: soon(7), endDate: soon(9) })).body.data.id as string;
    await request(app).post(`/api/v1/exams/${exam}/papers`).set(auth(s.token)).send({ classIds: [s.a.classId], papers: [{ subjectId: s.maths, date: soon(8), startTime: "09:00", durationMinutes: 120 }] });

    const mine = await daysOff(s, s.a.classId);
    const byDay = new Map(mine.map((d) => [d.date, d]));
    expect(byDay.get(soon(3))).toMatchObject({ reason: "Sports Day", message: expect.stringContaining("Sports Day") });
    expect(byDay.get(soon(4))).toMatchObject({ reason: "Class 5 picnic" });
    expect(byDay.has(soon(5))).toBe(false);
    expect(byDay.get(soon(8))).toMatchObject({ reason: "Half-Yearly Exam", message: expect.stringContaining("Class 5 writes Half-Yearly Exam") });
    // Class 1 has no paper that day, and has its own picnic.
    const one = new Map((await daysOff(s, s.one.classId)).map((d) => [d.date, d]));
    expect(one.has(soon(8))).toBe(false);
    expect(one.get(soon(5))).toMatchObject({ reason: "Class 1 picnic" });
    // The exam form asks for the days without school only: no event, no exam.
    const plain = (await daysOff(s, s.a.classId, false)).map((d) => d.date);
    expect([soon(3), soon(4), soon(8)].some((d) => plain.includes(d))).toBe(false);
  });

  it("still gives a Sunday its words, so the form can say why", async () => {
    const s = await classroomSchool();
    const sunday = (await daysOff(s, s.a.classId)).find((d) => d.reason === "Sunday");
    expect(sunday?.message).toMatch(/is a Sunday$/);
  });
});

describe("the marks of a class test: changed for 15 minutes by who gave them, then with an accepted request (2026-12-29)", () => {
  const put = (token: string, id: string, marks: { studentId: string; marks: number | null; absent: boolean }[]) => request(app).put(`${api}/tests/${id}/marks`).set(auth(token)).send({ marks });
  const both = (s: School, id: string, asha: number | null, kabir: number | null) =>
    put(s.tokens.dev, id, [{ studentId: s.asha.id, marks: asha, absent: false }, { studentId: s.kabir.id, marks: kabir, absent: false }]);
  const one = (s: School, id: string, studentId: string, marks: number | null, token = s.tokens.dev) => put(token, id, [{ studentId, marks, absent: false }]);
  type Child = { id: string; marks: number | null; locked: boolean; changeableUntil?: string; history: { from: string | null; to: string | null; at: string; by: string }[] };
  const read = async (s: School, id: string, token = s.tokens.dev) => (await request(app).get(`${api}/tests/${id}`).set(auth(token))).body.data as { canMark: boolean; students: Child[] };
  const child = async (s: School, id: string, studentId = s.asha.id, token = s.tokens.dev) => (await read(s, id, token)).students.find((c) => c.id === studentId)!;

  it("are changed as often as needed for 15 minutes, then locked", async () => {
    const s = await classroomSchool();
    const id = (await addTest(s, "2026-09-17")).body.data.id;
    expect((await both(s, id, 15, 12)).status).toBe(200);
    for (const marks of [16, 17, 18]) expect((await one(s, id, s.asha.id, marks)).status).toBe(200);
    expect(await child(s, id)).toMatchObject({ marks: 18, locked: false, changeableUntil: expect.any(String) });
    await graceOver();
    const late = await one(s, id, s.asha.id, 19);
    expect([late.status, late.body.code]).toEqual([409, "CHANGE_NEEDS_REQUEST"]);
    expect(late.body.message).toContain("Asha Verma");
    expect(await child(s, id)).toMatchObject({ marks: 18, locked: true });
  });

  it("each change is on the record with what it was, what it became, who and when; the same marks again are no change", async () => {
    const s = await classroomSchool();
    const id = (await addTest(s, "2026-09-17")).body.data.id;
    await both(s, id, 15, 12);
    await both(s, id, 15, 12);
    await both(s, id, 16, 12);
    await one(s, id, s.asha.id, null);
    const { history } = await child(s, id);
    expect(history.map((h) => [h.from, h.to, h.by])).toEqual([[null, "15 / 20", "Dev Patel"], ["15 / 20", "16 / 20", "Dev Patel"], ["16 / 20", null, "Dev Patel"]]);
    expect(history.every((h) => !Number.isNaN(Date.parse(h.at)))).toBe(true);
    expect((await child(s, id, s.kabir.id)).history).toHaveLength(1);
  });

  it("a child with no mark yet is filled in at any time, beside a locked one", async () => {
    const s = await classroomSchool();
    const id = (await addTest(s, "2026-09-17")).body.data.id;
    await one(s, id, s.asha.id, 15);
    await graceOver();
    const filled = await both(s, id, 15, 11);
    expect(filled.status, JSON.stringify(filled.body)).toBe(200);
    // Kabir's own 15 minutes begin now; Asha's stay over.
    expect((await one(s, id, s.kabir.id, 12)).status).toBe(200);
    expect((await one(s, id, s.asha.id, 16)).body.code).toBe("CHANGE_NEEDS_REQUEST");
  });

  it("a request the admin accepts allows one change of that child", async () => {
    const s = await classroomSchool();
    const id = (await addTest(s, "2026-09-17")).body.data.id;
    await both(s, id, 15, 12);
    await graceOver();
    const asked = await request(app).post("/api/v1/requests").set(auth(s.tokens.dev)).send({ kind: "test_marks", targetId: id, part: s.asha.id, reason: "Added wrongly" });
    expect(asked.status, JSON.stringify(asked.body)).toBe(201);
    expect((await request(app).post(`/api/v1/requests/${asked.body.data.id}/decide`).set(auth(s.token)).send({ approve: true })).status).toBe(200);
    expect((await one(s, id, s.kabir.id, 13)).body.code).toBe("CHANGE_NEEDS_REQUEST");
    expect((await one(s, id, s.asha.id, 16)).status).toBe(200);
    expect((await one(s, id, s.asha.id, 17)).body.code).toBe("CHANGE_NEEDS_REQUEST");
  });

  it("the parents hear a changed mark, and a refused save tells nobody", async () => {
    const s = await classroomSchool();
    const id = (await addTest(s, "2026-09-17")).body.data.id;
    await both(s, id, 15, 12);
    await one(s, id, s.asha.id, 16);
    await graceOver();
    const before = (await bell(s.tokens.ravi)).filter((n) => n.kind === "marks.saved").length;
    expect((await one(s, id, s.asha.id, 18)).status).toBe(409);
    expect((await bell(s.tokens.ravi)).filter((n) => n.kind === "marks.saved")).toHaveLength(before);
  });

  it("the school admin changes marks that are in at any time, on the record; the class teacher only reads", async () => {
    const s = await classroomSchool();
    const id = (await addTest(s, "2026-09-17")).body.data.id;
    // Before any mark is in, giving them is the subject teacher's.
    expect((await read(s, id, s.token)).canMark).toBe(false);
    await both(s, id, 15, 12);
    await graceOver();
    expect((await read(s, id, s.token)).canMark).toBe(true);
    expect((await one(s, id, s.asha.id, 16, s.token)).status).toBe(200);
    expect((await child(s, id)).history.map((h) => [h.from, h.to])).toEqual([[null, "15 / 20"], ["15 / 20", "16 / 20"]]);
    expect((await read(s, id, s.tokens.meena)).canMark).toBe(false);
    expect((await one(s, id, s.asha.id, 17, s.tokens.meena)).status).toBe(403);
  });
});

describe("the day, topic and size of a class test close once it is held", () => {
  const rule = (on: boolean) => {
    process.env.PAST_EXAM_DAYS = on ? "refuse" : "allow";
  };

  it("are open before the test, and say so", async () => {
    const s = await classroomSchool();
    const made = (await addTest(s, soon(3))).body.data;
    expect(made.detailsOpen).toBe(true);
    expect((await change(s.tokens.dev, made.id, { topic: "Prose" })).body.data.detailsOpen).toBe(true);
  });

  it("are closed for a test whose day has passed, even with no marks: take it away and set a new one", async () => {
    const s = await classroomSchool();
    const id = (await addTest(s, "2026-09-17")).body.data.id;
    rule(true);
    try {
      const res = await change(s.tokens.dev, id, { topic: "Prose" });
      expect([res.status, res.body.code]).toEqual([409, "TEST_LOCKED"]);
      expect((await request(app).get(`${api}/tests/${id}`).set(auth(s.tokens.dev))).body.data.detailsOpen).toBe(false);
      expect((await takeAway(s.tokens.dev, id)).status).toBe(200);
    } finally {
      rule(false);
    }
  });

  // A Sunday has no school day that is today: the test then has nothing to say.
  it.skipIf(schoolDayOnOrBefore(todayInIndia()) !== todayInIndia())("are still open on the day itself, until marks are in", async () => {
    const s = await classroomSchool();
    const day = todayInIndia();
    const id = (await addTest(s, day)).body.data.id;
    rule(true);
    try {
      expect((await change(s.tokens.dev, id, { topic: "Prose" })).status).toBe(200);
    } finally {
      rule(false);
    }
  });
});
