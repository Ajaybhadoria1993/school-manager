import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { Types } from "mongoose";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { admit, classroomSchool } from "../../../test/classroom";
import { schoolDayAfter } from "../../../test/schoolDay";
import { addClass, addSubject, auth, saveAllotments } from "../../../test/timetable";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { examVerdicts } from "../services/verdicts";

/**
 * Which child takes which subject (2026-12-22, docs/exams.md > Who takes which subject): everything that lists children against subjects must
 * ask it, and nothing already written may be lost by changing it.
 */

const api = "/api/v1/exams";
const subjects = "/api/v1/subjects";
const PAST = "2026-09-15";

type Choice = { studentId: string; takes?: string[]; notTaking?: string[] };

/** Class 5 - A studies Mathematics and English (everyone), Sanskrit or French (the "Third language" choice) and Computer (some do not take it). */
async function setUp(name?: string, prefix?: string) {
  const s = await classroomSchool(name, prefix);
  const [sanskrit, french, computer] = await Promise.all(["Sanskrit", "French", "Computer"].map((n) => addSubject(s.token, n)));
  const rows = [
    { subjectId: s.maths, periodsPerWeek: 6, teacherId: s.meena },
    { subjectId: s.english, periodsPerWeek: 5, teacherId: s.dev },
    { subjectId: sanskrit, periodsPerWeek: 3, group: "Third language" },
    { subjectId: french, periodsPerWeek: 3, group: "Third language" },
    { subjectId: computer, periodsPerWeek: 2 },
  ];
  const saved = await saveAllotments(s.token, s.a, rows);
  expect(saved.status, JSON.stringify(saved.body)).toBe(200);
  const exam = (await request(app).post(api).set(auth(s.token)).send({ name: "Half-Yearly Exam", type: "half_yearly", startDate: "2026-09-01", endDate: "2026-09-30" })).body.data as { id: string };

  const choose = (students: Choice[], token = s.token, unit: object = s.a) => request(app).put(`${subjects}/choices`).set(auth(token)).send({ ...unit, students });
  const choices = (token = s.token) => request(app).get(`${subjects}/choices`).query(s.a).set(auth(token));
  /** Asha takes French and Computer; Kabir takes Sanskrit and no Computer. */
  const usual = async () => {
    const res = await choose([
      { studentId: s.asha.id, takes: [french], notTaking: [sanskrit] },
      { studentId: s.kabir.id, takes: [sanskrit], notTaking: [french, computer] },
    ]);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  };
  let hour = 7;
  const paper = async (subjectId: string, over: object = {}, examId = exam.id, classIds = [s.class5.id]) => {
    hour += 1;
    const res = await request(app)
      .post(`${api}/${examId}/papers`)
      .set(auth(s.token))
      .send({ classIds, papers: [{ subjectId, date: PAST, startTime: `${String(hour).padStart(2, "0")}:00`, durationMinutes: 45, maxMarks: 100, ...over }] });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body.data.items[0] as { id: string };
  };
  const sheet = async (paperId: string, unit: object = s.a) => (await request(app).get(`${api}/papers/${paperId}/marks`).query(unit).set(auth(s.token))).body.data;
  const save = (paperId: string, marks: object[], token = s.token, unit: object = s.a) => request(app).put(`${api}/papers/${paperId}/marks`).set(auth(token)).send({ ...unit, marks });
  const give = async (paperId: string, marks: [string, number | "absent"][], unit: object = s.a) => {
    const res = await save(paperId, marks.map(([studentId, m]) => (m === "absent" ? { studentId, marks: null, absent: true } : { studentId, marks: m })), s.token, unit);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  };
  const result = async (unit: object = s.a) => (await request(app).get(`${api}/${exam.id}/results/class`).query(unit).set(auth(s.token))).body.data;
  const publish = (unit: object = s.a) => request(app).post(`${api}/${exam.id}/publish`).set(auth(s.token)).send(unit);
  const card = async (studentId: string) => (await request(app).get(`/api/v1/documents/students/${studentId}/report-card?examId=${exam.id}`).set(auth(s.token))).body.data;
  const names = (list: { subject: string }[]) => list.map((r) => r.subject).sort();
  return { s, exam, sanskrit, french, computer, choose, choices, usual, paper, sheet, save, give, result, publish, card, names };
}

const listed = (sheet: { students: { name: string }[] }) => sheet.students.map((c) => c.name);

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("saying who takes which subject", () => {
  it("starts with everyone taking everything, and the choice still to be made", async () => {
    const { s, choices, sanskrit, french, computer } = await setUp();
    const res = await choices();
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.canWrite).toBe(true);
    expect(res.body.data.subjects.map((x: { name: string; group: string | null }) => [x.name, x.group])).toEqual([
      ["Mathematics", null],
      ["English", null],
      ["Sanskrit", "Third language"],
      ["French", "Third language"],
      ["Computer", null],
    ]);
    const asha = res.body.data.students.find((c: { id: string }) => c.id === s.asha.id);
    expect(asha.takes).toEqual([s.maths, s.english, sanskrit, french, computer]);
    expect(asha.pending).toEqual(["Third language"]);
  });

  it("is saved child by child; a child not sent keeps what was said", async () => {
    const { s, choose, choices, usual, sanskrit, french, computer } = await setUp();
    await usual();
    const res = await choose([{ studentId: s.asha.id, takes: [french], notTaking: [sanskrit, computer] }]);
    expect(res.status).toBe(200);
    const after = (await choices()).body.data.students as { id: string; takes: string[]; pending: string[] }[];
    expect(after.find((c) => c.id === s.asha.id)).toMatchObject({ takes: [s.maths, s.english, french], pending: [] });
    expect(after.find((c) => c.id === s.kabir.id)).toMatchObject({ takes: [s.maths, s.english, sanskrit], pending: [] });
  });

  it("can be taken back: nothing said is everything again", async () => {
    const { s, choose, choices, usual } = await setUp();
    await usual();
    await choose([{ studentId: s.kabir.id }]);
    const kabir = (await choices()).body.data.students.find((c: { id: string }) => c.id === s.kabir.id);
    expect(kabir.takes).toHaveLength(5);
    expect(kabir.pending).toEqual(["Third language"]);
  });

  it("is the school's and the class teacher's, not a subject teacher's, a parent's or a stranger's", async () => {
    const { s, choose, choices, french, sanskrit } = await setUp();
    const one: Choice[] = [{ studentId: s.asha.id, takes: [french], notTaking: [sanskrit] }];
    expect((await choose(one, s.tokens.meena)).status).toBe(200);
    expect((await choices(s.tokens.meena)).body.data.canWrite).toBe(true);
    for (const token of [s.tokens.dev, s.tokens.kiran]) {
      expect((await choose(one, token)).body.code).toBe("NOT_CLASS_TEACHER");
      expect((await choices(token)).body.code).toBe("NOT_CLASS_TEACHER");
    }
    expect((await choose(one, s.tokens.ravi)).status).toBe(403);
    expect((await request(app).put(`${subjects}/choices`).send({ ...s.a, students: one })).status).toBe(401);
    // The class teacher of 5 - A is nobody to Class 1.
    expect((await choose([{ studentId: s.mira.id }], s.tokens.meena, s.one)).body.code).toBe("NOT_CLASS_TEACHER");
  });

  it("refuses a child of another class, a subject the class does not study, both at once, and no subject at all", async () => {
    const { s, choose, french, sanskrit, computer } = await setUp();
    const other = await addSubject(s.token, "Accounts");
    expect((await choose([{ studentId: s.mira.id }])).body.code).toBe("NOT_IN_CLASS");
    expect((await choose([{ studentId: s.asha.id, takes: [other] }])).body.code).toBe("VALIDATION_ERROR");
    expect((await choose([{ studentId: s.asha.id, takes: [french], notTaking: [french] }])).body.code).toBe("VALIDATION_ERROR");
    expect((await choose([{ studentId: s.asha.id, notTaking: [s.maths, s.english, sanskrit, french, computer] }])).body.details[0].message).toBe("Asha Verma must take at least one subject");
    expect((await choose([{ studentId: "nonsense" }])).status).toBe(400);
  });
});

describe("marks sheets", () => {
  it("list only the children who take the subject, and say how many are left out", async () => {
    const { usual, paper, sheet, french, sanskrit, s } = await setUp();
    const f = await paper(french);
    const k = await paper(sanskrit);
    const m = await paper(s.maths);
    expect(listed(await sheet(f.id))).toEqual(["Asha Verma", "Kabir Rao"].sort());
    expect((await sheet(f.id)).students.every((c: { choose?: boolean }) => c.choose)).toBe(true);
    await usual();
    expect([listed(await sheet(f.id)), (await sheet(f.id)).skipped]).toEqual([["Asha Verma"], 1]);
    expect([listed(await sheet(k.id)), (await sheet(k.id)).skipped]).toEqual([["Kabir Rao"], 1]);
    expect([listed(await sheet(m.id)), (await sheet(m.id)).skipped]).toEqual([["Asha Verma", "Kabir Rao"], 0]);
    expect((await sheet(m.id)).students.some((c: { choose?: boolean }) => c.choose)).toBe(false);
  });

  it("take no mark and no absence for a child who does not take it", async () => {
    const { usual, paper, save, french, s } = await setUp();
    const f = await paper(french);
    await usual();
    for (const mark of [{ studentId: s.kabir.id, marks: 50 }, { studentId: s.kabir.id, marks: null, absent: true }]) {
      const res = await save(f.id, [{ studentId: s.asha.id, marks: 70 }, mark]);
      expect([res.status, res.body.code, res.body.message]).toEqual([400, "SUBJECT_NOT_TAKEN", "Kabir Rao does not take French."]);
    }
    // Nothing of the refused save was written, and an empty box for him is no trouble.
    expect((await save(f.id, [{ studentId: s.asha.id, marks: 70 }, { studentId: s.kabir.id, marks: null }])).status).toBe(200);
  });

  it("keep marks given before the choice changed, until they are cleared", async () => {
    const { s, choose, paper, give, sheet, card, french, sanskrit, names } = await setUp();
    const f = await paper(french);
    await give(f.id, [[s.kabir.id, 61]]);
    await choose([{ studentId: s.kabir.id, takes: [sanskrit], notTaking: [french] }]);
    expect(listed(await sheet(f.id))).toContain("Kabir Rao");
    expect(names((await card(s.kabir.id)).subjects)).toContain("French");
    await give(f.id, [[s.kabir.id, null as unknown as number]]);
    expect(listed(await sheet(f.id))).not.toContain("Kabir Rao");
    expect(names((await card(s.kabir.id)).subjects)).not.toContain("French");
  });

  it("count the teacher's children the same way", async () => {
    const { s, exam, choose, paper, give } = await setUp();
    const m = await paper(s.maths);
    await choose([{ studentId: s.kabir.id, notTaking: [s.maths] }]);
    await give(m.id, [[s.asha.id, 80]]);
    const sheets = (await request(app).get(`${api}/teacher/results?examId=${exam.id}`).set(auth(s.tokens.meena))).body.data.sheets;
    expect(sheets.map((x: { children: number; marked: number }) => [x.children, x.marked])).toEqual([[1, 1]]);
  });
});

describe("results, publishing and report cards", () => {
  it("wait only for the subjects each child takes", async () => {
    const { s, usual, paper, give, result, publish, card, french, sanskrit, computer, names } = await setUp();
    const [m, f, k, c] = [await paper(s.maths), await paper(french), await paper(sanskrit), await paper(computer)];
    await usual();
    await give(m.id, [[s.asha.id, 90], [s.kabir.id, 80]]);
    await give(f.id, [[s.asha.id, 70]]);
    await give(k.id, [[s.kabir.id, 60]]);
    expect((await publish()).body.message).toBe("These marks are still to come: Computer (1 child).");
    await give(c.id, [[s.asha.id, 50]]);

    const r = await result();
    expect(r.papers.map((p: { subject: { name: string }; takers: number; marked: number }) => [p.subject.name, p.takers, p.marked])).toEqual([
      ["Mathematics", 2, 2],
      ["French", 1, 1],
      ["Sanskrit", 1, 1],
      ["Computer", 1, 1],
    ]);
    const kabir = r.students.find((x: { id: string }) => x.id === s.kabir.id);
    expect(kabir).toMatchObject({ total: 140, outOf: 200, percent: 70, notTaking: [f.id, c.id] });
    const done = await publish();
    expect(done.status, JSON.stringify(done.body)).toBe(200);

    expect(names((await card(s.asha.id)).subjects)).toEqual(["Computer", "French", "Mathematics"]);
    const mine = await card(s.kabir.id);
    expect(names(mine.subjects)).toEqual(["Mathematics", "Sanskrit"]);
    expect(mine.totals).toMatchObject({ marks: 140, outOf: 200, percent: 70, result: "pass" });
  });

  it("count an absence of a subject the child does not take for nothing: not in the total, the rank or the pass list", async () => {
    const { s, exam, usual, paper, give, result, card, french, names } = await setUp();
    const m = await paper(s.maths);
    const f = await paper(french);
    // Before the choice was recorded the teacher had marked Kabir absent in French, as the only way to finish the sheet.
    await give(m.id, [[s.asha.id, 60], [s.kabir.id, 70]]);
    await give(f.id, [[s.asha.id, 90], [s.kabir.id, "absent"]]);
    expect((await card(s.kabir.id)).totals).toMatchObject({ percent: 35 });
    await usual();
    expect((await card(s.kabir.id)).totals).toMatchObject({ marks: 70, outOf: 100, percent: 70, result: "pass" });
    expect((await card(s.kabir.id)).rank).toEqual({ position: 2, of: 2 });
    expect(names((await card(s.kabir.id)).subjects)).not.toContain("French");
    expect((await result()).students.find((x: { id: string }) => x.id === s.kabir.id)).toMatchObject({ total: 70, outOf: 100 });

    const school = new Types.ObjectId(s.tenantId);
    const verdicts = await examVerdicts(school, new Types.ObjectId(exam.id), [{ studentId: new Types.ObjectId(s.kabir.id), classId: new Types.ObjectId(s.class5.id) }], 33);
    expect(verdicts.get(s.kabir.id)).toEqual({ percent: 70, failed: [], incomplete: false });
  });

  it("show a parent only their child's papers, and an admit card with only them", async () => {
    const { s, exam, usual, paper, french, sanskrit, computer, names } = await setUp();
    for (const id of [s.maths, french, sanskrit, computer]) await paper(id);
    await usual();
    const items = (await request(app).get(`/api/v1/parent/children/${s.kabir.id}/exams`).set(auth(s.tokens.sita))).body.data.items;
    expect(items.find((e: { id: string }) => e.id === exam.id).papers.map((p: { subject: { name: string } }) => p.subject.name)).toEqual(["Mathematics", "Sanskrit"]);
    const admit = (await request(app).get(`/api/v1/documents/students/${s.kabir.id}/admit-card?examId=${exam.id}`).set(auth(s.token))).body.data;
    expect(names(admit.papers)).toEqual(["Mathematics", "Sanskrit"]);
    const own = (await request(app).get(`/api/v1/parent/children/${s.kabir.id}/admit-card?examId=${exam.id}`).set(auth(s.tokens.sita))).body.data;
    expect(names(own.papers)).toEqual(["Mathematics", "Sanskrit"]);
  });

  it("leave the lines of other children's subjects off a child's marksheet", async () => {
    const { s, usual, paper, give, french, sanskrit, computer } = await setUp();
    const line = (name: string) => ({ name, parts: [{ name: "", cells: [100] }] });
    const made = await request(app)
      .post("/api/v1/documents/marksheet/templates")
      .set(auth(s.token))
      .send({
        name: "Term wise",
        classIds: [],
        studentFields: [],
        columns: [{ label: "TERM - I", counts: 100, exam: "Half-Yearly Exam" }],
        subjects: [line("Mathematics"), line("Sanskrit"), line("French"), line("Computer"), line("Discipline")],
        summary: [{ key: "percentage", label: "Percentage" }],
        tableTitle: null,
        totalColumn: null,
        totalRow: "Total",
        percentageRow: null,
        summaryPairs: false,
      });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const [m, f, k, c] = [await paper(s.maths), await paper(french), await paper(sanskrit), await paper(computer)];
    await usual();
    await give(m.id, [[s.asha.id, 90], [s.kabir.id, 80]]);
    await give(f.id, [[s.asha.id, 70]]);
    await give(k.id, [[s.kabir.id, 60]]);
    await give(c.id, [[s.asha.id, 50]]);
    const data = (await request(app).get(`${api}/marksheets?classId=${s.a.classId}&sectionId=${s.a.sectionId}`).set(auth(s.token))).body.data;
    const of = (id: string) => data.students.find((x: { id: string }) => x.id === id);
    expect(of(s.asha.id).sheet.lines.map((l: { label: string }) => l.label)).toEqual(["Mathematics", "French", "Computer", "Discipline"]);
    expect(of(s.kabir.id).sheet.lines.map((l: { label: string }) => l.label)).toEqual(["Mathematics", "Sanskrit", "Discipline"]);
    expect(of(s.kabir.id).sheet).toMatchObject({ total: "140", outOf: 200, percent: "70%" });
    expect(of(s.asha.id).sheet).toMatchObject({ total: "210", outOf: 300, percent: "70%" });
  });
});

describe("the exam timetable", () => {
  const soon = () => schoolDayAfter(todayInIndia(), 10);
  const exam = async (token: string) => (await request(app).post(api).set(auth(token)).send({ name: "Unit Test 2", type: "unit_test", startDate: schoolDayAfter(todayInIndia(), 1), endDate: schoolDayAfter(todayInIndia(), 30) })).body.data as { id: string };
  const put = (token: string, examId: string, classId: string, subjectId: string, startTime = "09:00") =>
    request(app)
      .post(`${api}/${examId}/papers`)
      .set(auth(token))
      .send({ classIds: [classId], papers: [{ subjectId, date: soon(), startTime, durationMinutes: 60 }] });

  it("writes the two languages of a choice at one time only once every child has chosen", async () => {
    const { s, usual, french, sanskrit } = await setUp();
    const { id } = await exam(s.token);
    expect((await put(s.token, id, s.class5.id, french)).status).toBe(201);
    const early = await put(s.token, id, s.class5.id, sanskrit);
    expect([early.status, early.body.code]).toEqual([409, "PAPER_CLASH"]);
    expect(early.body.message).toContain("Say who takes which in Student subjects first");
    await usual();
    expect((await put(s.token, id, s.class5.id, sanskrit)).status).toBe(201);
    // Subjects some child takes together still clash.
    expect((await put(s.token, id, s.class5.id, s.maths)).body.code).toBe("PAPER_CLASH");
  });

  it("refuses a choice that would give a child two papers at one time", async () => {
    const { s, usual, choose, french, sanskrit } = await setUp();
    const { id } = await exam(s.token);
    await usual();
    await put(s.token, id, s.class5.id, french);
    await put(s.token, id, s.class5.id, sanskrit);
    const res = await choose([{ studentId: s.asha.id, takes: [french, sanskrit] }]);
    expect([res.status, res.body.code]).toEqual([409, "CHOICE_CLASH"]);
    expect(res.body.message).toMatch(/^Asha Verma would have (French and Sanskrit|Sanskrit and French) at the same time on /);
    // Taking the choice back would seat her twice as well.
    expect((await choose([{ studentId: s.asha.id }])).body.code).toBe("CHOICE_CLASH");
  });
});

describe("sections of one class that study different subjects", () => {
  async function streams() {
    const t = await setUp();
    const { s } = t;
    const eleven = await addClass(s.token, "Class 9", ["A", "B"]);
    const [german, urdu] = [await addSubject(s.token, "German"), await addSubject(s.token, "Urdu")];
    const a9 = { classId: eleven.id, sectionId: eleven.sections[0].id };
    const b9 = { classId: eleven.id, sectionId: eleven.sections[1].id };
    await saveAllotments(s.token, a9, [{ subjectId: s.english, periodsPerWeek: 5 }, { subjectId: german, periodsPerWeek: 6 }]);
    await saveAllotments(s.token, b9, [{ subjectId: s.english, periodsPerWeek: 5 }, { subjectId: urdu, periodsPerWeek: 6 }]);
    const guardian = (n: number) => ({ name: n === 1 ? "Anil Das" : "Imran Ali", relation: "Father", isPrimary: true, mobile: `98000000${n}0` });
    const joined = async (unit: typeof a9, first: string, last: string, n: number) => {
      const res = await admit(s.token, unit.classId, unit.sectionId, first, last, guardian(n));
      expect(res.status, JSON.stringify(res.body)).toBe(201);
      return res.body.data;
    };
    const rohan = await joined(a9, "Rohan", "Das", 1);
    const sara = await joined(b9, "Sara", "Ali", 2);
    return { ...t, eleven, german, urdu, a9, b9, rohan, sara };
  }

  it("give each section its own subjects, with nothing to record child by child", async () => {
    const t = await streams();
    const p = await t.paper(t.german, {}, t.exam.id, [t.eleven.id]);
    const a = await t.paper(t.urdu, {}, t.exam.id, [t.eleven.id]);
    const e = await t.paper(t.s.english, {}, t.exam.id, [t.eleven.id]);
    expect([listed(await t.sheet(p.id, t.b9)), (await t.sheet(p.id, t.b9)).skipped]).toEqual([[], 1]);
    expect(listed(await t.sheet(p.id, t.a9))).toEqual(["Rohan Das"]);
    expect(listed(await t.sheet(a.id, t.b9))).toEqual(["Sara Ali"]);
    await t.give(a.id, [[t.sara.id, 70]], t.b9);
    await t.give(e.id, [[t.sara.id, 80]], t.b9);
    const r = await t.result(t.b9);
    // In the order the papers are written; German is not this section's.
    expect(r.papers.map((x: { subject: { name: string } }) => x.subject.name)).toEqual(["Urdu", "English"]);
    const done = await t.publish(t.b9);
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect(t.names((await t.card(t.sara.id)).subjects)).toEqual(["English", "Urdu"]);
  });

  it("write their two subjects at the same time", async () => {
    const t = await streams();
    await t.paper(t.german, { startTime: "14:00" }, t.exam.id, [t.eleven.id]);
    await t.paper(t.urdu, { startTime: "14:00" }, t.exam.id, [t.eleven.id]);
  });
});

describe("class tests", () => {
  it("list and take marks for only the children who take the subject", async () => {
    const { s, choose, french, sanskrit } = await setUp();
    await saveAllotments(s.token, s.a, [
      { subjectId: s.english, periodsPerWeek: 5, teacherId: s.dev },
      { subjectId: sanskrit, periodsPerWeek: 3, group: "Third language" },
      { subjectId: french, periodsPerWeek: 3, group: "Third language" },
    ]);
    await choose([{ studentId: s.kabir.id, notTaking: [s.english] }]);
    const today = todayInIndia();
    const day = new Date(`${today}T00:00:00Z`).getUTCDay() === 0 ? schoolDayAfter(today, 1) : today;
    const made = await request(app).post("/api/v1/classroom/tests").set(auth(s.tokens.dev)).send({ ...s.a, subjectId: s.english, date: day, topic: "Poems", maxMarks: 20 });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const url = `/api/v1/classroom/tests/${made.body.data.id}`;
    expect(listed((await request(app).get(url).set(auth(s.tokens.dev))).body.data)).toEqual(["Asha Verma"]);
    if (day === today) {
      const res = await request(app).put(`${url}/marks`).set(auth(s.tokens.dev)).send({ marks: [{ studentId: s.kabir.id, marks: 10, absent: false }] });
      expect(res.body.code).toBe("SUBJECT_NOT_TAKEN");
    }
    const mine = (await request(app).get(`/api/v1/parent/children/${s.kabir.id}/tests`).set(auth(s.tokens.sita))).body.data;
    expect([...mine.upcoming, ...mine.results]).toEqual([]);
  });
});
