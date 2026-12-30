import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { addColleague, createSchool } from "../../../test/schools";
import { addSubject } from "../../../test/timetable";
import { Enrolment } from "../models/Enrolment";

/**
 * Results in the promotion (2026-12-04, user: "naya academic year chalu ho to sab student ka result dalo, kitne number % aaye ... fir wo next
 * class mein transfer ho, agar fail ho raha h to usi class mein hold karo, option do transfer karne ka"; board results come in May):
 * the school picks an exam and a pass percent, every student of the list shows their percent, one who is under it in ANY subject is
 * suggested to stay (the school may still promote them), a percent can be written by hand, and one whose result has not come waits in the
 * same class and is moved with one click when it does.
 */

const api = "/api/v1/students";
const academics = "/api/v1/academics";
const exams = "/api/v1/exams";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const get = (token: string, path: string) => request(app).get(`${api}${path}`).set(auth(token));
const post = (token: string, path: string, body: object = {}) => request(app).post(`${api}${path}`).set(auth(token)).send(body);
const patch = (token: string, path: string, body: object) => request(app).patch(`${api}${path}`).set(auth(token)).send(body);
const acad = (token: string, path: string, body: object = {}) => request(app).post(`${academics}${path}`).set(auth(token)).send(body);

const YEAR = { name: "2026-2027", startDate: "2026-04-01", endDate: "2027-03-31" };
const NEXT = { name: "2027-2028", startDate: "2027-04-01", endDate: "2028-03-31" };
const DAY = "2026-09-15";

type Entry = {
  studentId: string;
  outcome: string;
  from: { className: string };
  to: { className: string; sectionName: string | null } | null;
  result: { percent: number | null; failed: string[]; incomplete: boolean; from: string } | null;
};
type Promotion = { id: string; status: string; summary: Record<string, number>; entries: Entry[]; exams: { id: string; name: string }[]; resultExam: { id: string; name: string } | null; passPercent: number };
type Pending = { year: { name: string } | null; items: { batchId: string; studentId: string; name: string; className: string; sectionName: string | null; nextClassName: string | null; percent: number | null }[] };

beforeEach(async () => {
  await seedSuperAdmin();
});

/**
 * Class 5 (A, B) and Class 6 (A, the last class) with their next year made, and a Half-Yearly of Mathematics and English (50 each):
 * Asha (5-A) 40 and 45; Bina (5-B) 10 and 48; Chitra (6-A) 30 and 30; Divya (5-A) only Mathematics; Esha (5-A) nothing.
 */
async function ready(name = "Sunrise Public School", sixSeats = 40) {
  const s = await createSchool(name);
  await acad(s.token, "/academic-years/initial", YEAR);
  const klass = async (className: string) => (await acad(s.token, "/classes", { name: className, capacity: 2000, sectionCount: 0 })).body.data.id as string;
  const section = async (classId: string, sectionName: string, capacity: number) =>
    (await acad(s.token, `/classes/${classId}/sections`, { name: sectionName, capacity, room: `Room ${sectionName}` })).body.data.id as string;
  const c5 = await klass("Class 5");
  const c6 = await klass("Class 6");
  const a5 = await section(c5, "A", 40);
  const b5 = await section(c5, "B", 40);
  const a6 = await section(c6, "A", sixSeats);
  // A child is active in one school only, so another school's children have other parents' numbers.
  let mobile = name === "Sunrise Public School" ? 9000000000 : 8000000000;
  const admit = async (firstName: string, classId: string, sectionId: string, rollNumber: number) => {
    mobile += 1;
    const res = await post(s.token, "", {
      firstName,
      lastName: "Verma",
      gender: "Female",
      dateOfBirth: "2012-05-14",
      address: { line1: "12 MG Road", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
      previousSchool: { name: "Little Flower School" },
      classId,
      sectionId,
      rollNumber,
      guardians: [{ name: `Father of ${firstName}`, relation: "Father", isPrimary: true, mobile: String(mobile) }],
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body.data.id as string;
  };
  const asha = await admit("Asha", c5, a5, 1);
  const bina = await admit("Bina", c5, b5, 1);
  const chitra = await admit("Chitra", c6, a6, 1);
  const divya = await admit("Divya", c5, a5, 2);
  const esha = await admit("Esha", c5, a5, 3);

  const maths = await addSubject(s.token, "Mathematics");
  const english = await addSubject(s.token, "English");
  const exam = (await request(app).post(exams).set(auth(s.token)).send({ name: "Half-Yearly Exam", type: "half_yearly", startDate: "2026-04-10", endDate: "2027-03-20" })).body.data as { id: string };
  const papers = await request(app)
    .post(`${exams}/${exam.id}/papers`)
    .set(auth(s.token))
    .send({
      classIds: [c5, c6],
      papers: [
        { subjectId: maths, date: DAY, startTime: "09:00", durationMinutes: 60, maxMarks: 50 },
        { subjectId: english, date: DAY, startTime: "11:00", durationMinutes: 60, maxMarks: 50 },
      ],
    });
  expect(papers.status, JSON.stringify(papers.body)).toBe(201);
  const paperOf = (subjectId: string) => (papers.body.data.items as { id: string; subject: { id: string } }[]).find((p) => p.subject.id === subjectId)!.id;
  const marks = async (subjectId: string, classId: string, sectionId: string, rows: [string, number][]) => {
    const res = await request(app)
      .put(`${exams}/papers/${paperOf(subjectId)}/marks`)
      .set(auth(s.token))
      .send({ classId, sectionId, marks: rows.map(([studentId, got]) => ({ studentId, marks: got, absent: false })) });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  };
  await marks(maths, c5, a5, [[asha, 40], [divya, 30]]);
  await marks(english, c5, a5, [[asha, 45]]);
  await marks(maths, c5, b5, [[bina, 10]]);
  await marks(english, c5, b5, [[bina, 48]]);
  await marks(maths, c6, a6, [[chitra, 30]]);
  await marks(english, c6, a6, [[chitra, 30]]);

  const next = (await acad(s.token, "/academic-years", NEXT)).body.data as { id: string };
  return { ...s, c5, c6, a5, b5, a6, asha, bina, chitra, divya, esha, examId: exam.id, nextId: next.id };
}
type School = Awaited<ReturnType<typeof ready>>;

const start = async (s: School) => (await post(s.token, "/promotions", { toAcademicYearId: s.nextId })).body.data as Promotion;
const check = (s: School, id: string, body: object = {}, token = s.token) => post(token, `/promotions/${id}/results`, { examId: s.examId, ...body });
const entryOf = (p: Promotion, studentId: string) => p.entries.find((e) => e.studentId === studentId)!;
const toPlace = (p: Promotion, studentId: string) => {
  const t = entryOf(p, studentId).to;
  return t ? `${t.className} ${t.sectionName ?? "-"}` : null;
};
const pending = async (s: School, token = s.token) => (await get(token, "/promotions/pending")).body.data as Pending;
const resolve = (s: School, batchId: string, studentId: string, body: object, token = s.token) => post(token, `/promotions/${batchId}/pending/${studentId}`, body);
const placeNow = async (s: School, studentId: string) => {
  const place = (await get(s.token, `/${studentId}`)).body.data.place;
  return `${place.className} ${place.sectionName ?? "-"}`;
};

/** The list with `ids` marked "result pending", approved, and the next year switched on. */
async function waiting(s: School, ids: string[]) {
  const p = await start(s);
  const marked = await patch(s.token, `/promotions/${p.id}`, { entries: ids.map((studentId) => ({ studentId, outcome: "pending" })) });
  expect(marked.status, JSON.stringify(marked.body)).toBe(200);
  await post(s.token, `/promotions/${p.id}/submit`);
  const approved = await post(s.token, `/promotions/${p.id}/approve`);
  expect(approved.status, JSON.stringify(approved.body)).toBe(200);
  const on = await acad(s.token, `/academic-years/${s.nextId}/activate`);
  expect(on.status, JSON.stringify(on.body)).toBe(200);
  return p.id;
}

describe("results in the promotion list", () => {
  it("a new list offers the year's exams, 33 percent to pass, and says no result yet", async () => {
    const s = await ready();
    const p = await start(s);
    expect(p).toMatchObject({ passPercent: 33, resultExam: null, exams: [{ id: s.examId, name: "Half-Yearly Exam" }] });
    expect(p.entries.map((e) => e.result)).toEqual([null, null, null, null, null]);
  });

  it("shows each student's percent; under the pass mark in any subject stays, a pass goes on, the last class passes out", async () => {
    const s = await ready();
    const p = await start(s);
    const res = await check(s, p.id);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const q = res.body.data as Promotion;
    expect(q).toMatchObject({ resultExam: { id: s.examId, name: "Half-Yearly Exam" }, passPercent: 33 });
    expect(entryOf(q, s.asha)).toMatchObject({ outcome: "promote", result: { percent: 85, failed: [], incomplete: false, from: "exam" } });
    // 58 percent in all, but 20 in Mathematics: stays in Class 5, in her own section.
    expect(entryOf(q, s.bina)).toMatchObject({ outcome: "retain", result: { percent: 58, failed: ["Mathematics"], from: "exam" } });
    expect(toPlace(q, s.bina)).toBe("Class 5 B");
    expect(entryOf(q, s.chitra)).toMatchObject({ outcome: "leave", result: { percent: 60, failed: [] } });
    // A subject with no marks, and no marks at all: nothing is decided for them.
    expect(entryOf(q, s.divya)).toMatchObject({ outcome: "promote", result: { percent: 60, failed: [], incomplete: true } });
    expect(entryOf(q, s.esha)).toMatchObject({ outcome: "promote", result: null });
    expect(q.summary).toMatchObject({ total: 5, promote: 3, retain: 1, pending: 0, leave: 1 });
  });

  it("follows the pass percent of the school, and the school may still promote one who failed", async () => {
    const s = await ready();
    const p = await start(s);
    const q = (await check(s, p.id, { passPercent: 65 })).body.data as Promotion;
    expect(q.passPercent).toBe(65);
    expect(entryOf(q, s.chitra)).toMatchObject({ outcome: "retain", result: { failed: ["English", "Mathematics"] } });
    expect(toPlace(q, s.chitra)).toBe("Class 6 A");
    const up = await patch(s.token, `/promotions/${p.id}`, { entries: [{ studentId: s.bina, outcome: "promote" }] });
    expect(up.status, JSON.stringify(up.body)).toBe(200);
    expect(toPlace(up.body.data as Promotion, s.bina)).toBe("Class 6 A");
    expect(entryOf(up.body.data as Promotion, s.bina).result).toMatchObject({ percent: 58, failed: ["Mathematics"] });
  });

  it("a percent written by hand is kept, and stays when the exam has nothing for that student", async () => {
    const s = await ready();
    const p = await start(s);
    const res = await patch(s.token, `/promotions/${p.id}`, { entries: [{ studentId: s.esha, outcome: "retain", percent: 25 }] });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(entryOf(res.body.data as Promotion, s.esha)).toMatchObject({ outcome: "retain", result: { percent: 25, failed: [], incomplete: false, from: "manual" } });
    const q = (await check(s, p.id)).body.data as Promotion;
    expect(entryOf(q, s.esha)).toMatchObject({ outcome: "retain", result: { percent: 25, from: "manual" } });
    const cleared = await patch(s.token, `/promotions/${p.id}`, { entries: [{ studentId: s.esha, outcome: "promote", percent: null }] });
    expect(entryOf(cleared.body.data as Promotion, s.esha).result).toBeNull();
    expect((await patch(s.token, `/promotions/${p.id}`, { entries: [{ studentId: s.esha, outcome: "retain", percent: 101 }] })).status).toBe(400);
  });

  it("is checked: the school's own exam, a sensible pass mark, a draft list, the people who promote", async () => {
    const s = await ready();
    const other = await ready("Moonrise Public School");
    const p = await start(s);
    expect((await post(s.token, `/promotions/${p.id}/results`, { examId: other.examId })).status).toBe(404);
    expect((await check(s, p.id, { passPercent: 0 })).status).toBe(400);
    expect((await check(s, p.id, { passPercent: 101 })).status).toBe(400);
    expect((await post(s.token, `/promotions/${p.id}/results`, {})).status).toBe(400);
    expect((await check(s, p.id, {}, other.token)).status).toBe(404);
    expect((await check(s, p.id, {}, await addColleague(s.tenantId, "accountant"))).status).toBe(403);
    await post(s.token, `/promotions/${p.id}/submit`);
    expect((await check(s, p.id)).status).toBe(409);
  });
});

describe("a result that has not come yet", () => {
  it("keeps the student in the same class in the next year, and lists them until it is entered", async () => {
    const s = await ready();
    const p = await start(s);
    const q = (await patch(s.token, `/promotions/${p.id}`, { entries: [{ studentId: s.asha, outcome: "pending" }] })).body.data as Promotion;
    expect(toPlace(q, s.asha)).toBe("Class 5 A");
    expect(q.summary).toMatchObject({ promote: 3, pending: 1 });
    await post(s.token, `/promotions/${p.id}/submit`);
    await post(s.token, `/promotions/${p.id}/approve`);
    // Not before the new year is on.
    expect((await pending(s)).items).toEqual([]);
    const early = await resolve(s, p.id, s.asha, { passed: true });
    expect(early.status).toBe(409);
    expect(early.body.code).toBe("PROMOTION_NOT_APPLIED");
    await acad(s.token, `/academic-years/${s.nextId}/activate`);
    expect(await placeNow(s, s.asha)).toBe("Class 5 A");
    const list = await pending(s);
    expect(list.year?.name).toBe("2027-2028");
    expect(list.items).toEqual([{ batchId: p.id, studentId: s.asha, name: "Asha Verma", admissionNumber: expect.any(String), classId: s.c5, className: "Class 5", sectionName: "A", sectionCount: 2, nextClassName: "Class 6", nextClassId: s.c6, planned: false, choices: [], blocked: null, percent: null, failed: [], incomplete: false, held: null }]);
  });

  it("passed: moves to the next class (the same section when it has one), with the history kept, once", async () => {
    const s = await ready();
    const batch = await waiting(s, [s.asha]);
    const res = await resolve(s, batch, s.asha, { passed: true, percent: 72 });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.message).toBe("Asha Verma moved to Class 6");
    expect(res.body.data.items).toEqual([]);
    expect(await placeNow(s, s.asha)).toBe("Class 6 A");
    const page = (await get(s.token, `/${s.asha}`)).body.data;
    expect(page.moves[0]).toMatchObject({ reason: "Promoted" });
    const again = await resolve(s, batch, s.asha, { passed: true });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("RESULT_ALREADY_IN");
    expect(await placeNow(s, s.asha)).toBe("Class 6 A");
  });

  it("failed: stays in the class", async () => {
    const s = await ready();
    const batch = await waiting(s, [s.asha]);
    const res = await resolve(s, batch, s.asha, { passed: false, percent: 21 });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.message).toBe("Asha Verma stays in Class 5");
    expect(await placeNow(s, s.asha)).toBe("Class 5 A");
    expect((await pending(s)).items).toEqual([]);
  });

  it("a section that is full gets a seat for the student (2026-12-29)", async () => {
    const s = await ready("Sunrise Public School", 1);
    // Bina goes on to 6-A and takes its only seat.
    const batch = await waiting(s, [s.asha, s.divya, s.esha]);
    const res = await resolve(s, batch, s.asha, { passed: true });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.message).toBe("Asha Verma moved to Class 6. Class 6 now has 2 seats");
    expect(await placeNow(s, s.asha)).toBe("Class 6 A");
  });

  it("passed in the last class: they leave the school, only when that is what was asked (2026-12-29)", async () => {
    const s = await ready();
    const batch = await waiting(s, [s.chitra]);
    expect((await pending(s)).items[0]).toMatchObject({ studentId: s.chitra, className: "Class 6", nextClassName: null });
    expect((await resolve(s, batch, s.chitra, { passed: true })).body.code).toBe("LAST_CLASS");
    expect(await placeNow(s, s.chitra)).toBe("Class 6 A");
    const res = await resolve(s, batch, s.chitra, { passed: true, passedOut: true });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.message).toBe("Chitra Verma passed out and left the school");
    expect((await get(s.token, `/${s.chitra}`)).body.data.status).toBe("inactive");
    expect((await pending(s)).items).toEqual([]);
  });

  it("passed in Class 10 with streams above: the school chooses the stream, none is picked for them", async () => {
    const s = await createSchool("Stream Public School");
    await acad(s.token, "/academic-years/initial", YEAR);
    const klass = async (className: string) => (await acad(s.token, "/classes", { name: className, capacity: 2000, sectionCount: 0 })).body.data.id as string;
    const ten = await klass("Class 10");
    const science = await klass("Class 11 Science");
    const commerce = await klass("Class 11 Commerce");
    const admitted = await post(s.token, "", {
      firstName: "Asha",
      lastName: "Verma",
      gender: "Female",
      dateOfBirth: "2010-05-14",
      address: { line1: "12 MG Road", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
      previousSchool: { name: "Little Flower School" },
      classId: ten,
      sectionId: null,
      guardians: [{ name: "Father of Asha", relation: "Father", isPrimary: true, mobile: "9000000009" }],
    });
    expect(admitted.status, JSON.stringify(admitted.body)).toBe(201);
    const asha = admitted.body.data.id as string;
    const nextId = (await acad(s.token, "/academic-years", NEXT)).body.data.id as string;
    const school = { ...s, nextId } as unknown as School;
    const batch = await waiting(school, [asha]);
    expect((await pending(school)).items[0]).toMatchObject({ choices: [{ classId: science, className: "Class 11 Science" }, { classId: commerce, className: "Class 11 Commerce" }] });
    const none = await resolve(school, batch, asha, { passed: true });
    expect(none.status).toBe(400);
    expect(none.body.message).toBe("Choose which class Asha Verma moves to.");
    expect((await resolve(school, batch, asha, { passed: true, classId: ten })).status).toBe(400);
    expect((await pending(school)).items).toHaveLength(1);
    const res = await resolve(school, batch, asha, { passed: true, classId: commerce });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.message).toBe("Asha Verma moved to Class 11 Commerce");
    expect(await placeNow(school, asha)).toBe("Class 11 Commerce -");
  });

  it("one already moved by hand is not moved a second class up", async () => {
    const s = await ready();
    const batch = await waiting(s, [s.asha]);
    const next = (await request(app).get(`${academics}/structure`).set(auth(s.token))).body.data;
    const six = next.classes.find((c: { id: string }) => c.id === s.c6).sections[0].id as string;
    expect((await patch(s.token, `/${s.asha}/enrolment`, { classId: s.c6, sectionId: six })).status).toBe(200);
    const res = await resolve(s, batch, s.asha, { passed: true });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.message).toBe("Asha Verma is already in Class 6");
    expect(await Enrolment.countDocuments({ tenantId: s.tenantId, studentId: s.asha, academicYearId: s.nextId, classId: s.c6 })).toBe(1);
  });

  it("is entered only by the school admin of that school, or staff given the approve permission; others may see the list only if they promote", async () => {
    const s = await ready();
    const other = await ready("Moonrise Public School");
    const batch = await waiting(s, [s.asha]);
    const principal = await addColleague(s.tenantId, "principal");
    expect((await pending(s, principal)).items).toHaveLength(1);
    expect((await resolve(s, batch, s.asha, { passed: true }, principal)).status).toBe(403);
    const accountant = await addColleague(s.tenantId, "accountant");
    expect((await resolve(s, batch, s.asha, { passed: true }, accountant)).status).toBe(403);
    expect((await get(accountant, "/promotions/pending")).status).toBe(403);
    expect((await pending(other)).items).toEqual([]);
    expect((await resolve(s, batch, s.asha, { passed: true }, other.token)).status).toBe(404);
    expect((await resolve(s, batch, s.bina, { passed: true })).status).toBe(404);
  });
});
