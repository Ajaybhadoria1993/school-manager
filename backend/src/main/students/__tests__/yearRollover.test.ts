import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { addColleague, createSchool } from "../../../test/schools";
import { addSubject } from "../../../test/timetable";
import { clock } from "../../../utils/clock";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { Section } from "../../academics/models/Section";
import { Allotment } from "../../subjects/models/Allotment";
import { Enrolment } from "../models/Enrolment";
import { PromotionBatch } from "../models/PromotionBatch";
import { YearRolloverService } from "../services/yearRollover.service";

/**
 * The academic year runs by itself (2026-12-04, user: "admin end se academic year mat banwao manually, automatic rahe, jese hi academic
 * year khatam ho next chalu ho jaye, jese hi admin promote karta hai wese hi bacche aage wali class mein"): nobody makes the next year or
 * switches it on. When the running year's last day is over the next one starts; a promotion the admin made takes effect then, one made
 * after it takes effect at once, and a student nobody has promoted stays in the same class, waiting.
 */

const api = "/api/v1/students";
const academics = "/api/v1/academics";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const get = (token: string, path: string) => request(app).get(`${api}${path}`).set(auth(token));
const post = (token: string, path: string, body: object = {}) => request(app).post(`${api}${path}`).set(auth(token)).send(body);
const patch = (token: string, path: string, body: object) => request(app).patch(`${api}${path}`).set(auth(token)).send(body);
const acad = (token: string, path: string, body: object = {}) => request(app).post(`${academics}${path}`).set(auth(token)).send(body);

const YEAR = { name: "2026-2027", startDate: "2026-04-01", endDate: "2027-03-31" };

type Waiting = { year: { name: string } | null; items: { batchId: string; studentId: string; name: string; classId: string; className: string; sectionName: string | null; nextClassName: string | null }[] };

beforeEach(async () => {
  await seedSuperAdmin();
});
afterEach(() => {
  vi.restoreAllMocks();
});

/** It is noon in India on this day. */
const today = (day: string) => vi.spyOn(clock, "now").mockReturnValue(new Date(`${day}T06:30:00.000Z`));

/** Class 5 (A, B), Class 6 (A) and Class 7 (A, the last class); Asha and Bina in 5-A, Chitra in 5-B, Divya in 6-A, Esha in 7-A. */
async function ready(name = "Sunrise Public School", sixSeats = 40) {
  const s = await createSchool(name);
  await acad(s.token, "/academic-years/initial", YEAR);
  const klass = async (className: string) => (await acad(s.token, "/classes", { name: className, capacity: 2000, sectionCount: 0 })).body.data.id as string;
  const section = async (classId: string, sectionName: string, capacity: number) =>
    (await acad(s.token, `/classes/${classId}/sections`, { name: sectionName, capacity, room: `Room ${sectionName}` })).body.data.id as string;
  const c5 = await klass("Class 5");
  const c6 = await klass("Class 6");
  const c7 = await klass("Class 7");
  const a5 = await section(c5, "A", 40);
  const b5 = await section(c5, "B", 40);
  const a6 = await section(c6, "A", sixSeats);
  const a7 = await section(c7, "A", 40);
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
  const bina = await admit("Bina", c5, a5, 2);
  const chitra = await admit("Chitra", c5, b5, 1);
  const divya = await admit("Divya", c6, a6, 1);
  const esha = await admit("Esha", c7, a7, 1);
  return { ...s, c5, c6, c7, a5, b5, a6, a7, admit, asha, bina, chitra, divya, esha };
}
type School = Awaited<ReturnType<typeof ready>>;

const years = async (s: School) =>
  ((await request(app).get(`${academics}/academic-years`).set(auth(s.token))).body.data as { id: string; name: string; status: string; startDate: string; endDate: string }[]).map((y) => [y.name, y.status, y.startDate, y.endDate]);
const placeNow = async (s: School, studentId: string) => {
  const place = (await get(s.token, `/${studentId}`)).body.data.place;
  return `${place.className} ${place.sectionName ?? "-"}`;
};
const waiting = async (s: School) => (await get(s.token, "/promotions/pending")).body.data as Waiting;
const waitingNames = async (s: School) => (await waiting(s)).items.map((i) => i.name).sort();
const resolve = (s: School, batchId: string, studentId: string, body: object) => post(s.token, `/promotions/${batchId}/pending/${studentId}`, body);
const startList = (s: School, token = s.token) => post(token, "/promotions", {});

describe("the next academic year is made by itself", () => {
  it("when the promotion is started: the same days a year on, with the sections of the running year", async () => {
    const s = await ready();
    const res = await startList(s);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data.toYear.name).toBe("2027-2028");
    expect(await years(s)).toEqual([
      ["2027-2028", "pending", "2027-04-01", "2028-03-31"],
      ["2026-2027", "active", "2026-04-01", "2027-03-31"],
    ]);
    const next = await AcademicYear.findOne({ tenantId: s.tenantId, status: "pending" }).lean();
    expect(await Section.countDocuments({ tenantId: s.tenantId, academicYearId: next!._id })).toBe(4);
    expect(res.body.data.entries.find((e: { name: string }) => e.name === "Asha Verma").to).toMatchObject({ className: "Class 6", sectionName: "A" });
  });

  it("a section added after it was made is in the next year too when the list is made again", async () => {
    const s = await ready();
    const first = (await startList(s)).body.data;
    await post(s.token, `/promotions/${first.id}/cancel`);
    await acad(s.token, `/classes/${s.c6}/sections`, { name: "B", capacity: 40, room: "Room B" });
    const again = (await startList(s)).body.data;
    expect(again.targets.find((t: { className: string }) => t.className === "Class 6").sections.map((x: { name: string }) => x.name)).toEqual(["A", "B"]);
    expect(await AcademicYear.countDocuments({ tenantId: s.tenantId })).toBe(2);
  });
});

describe("the year ends", () => {
  it("nothing happens on its last day", async () => {
    const s = await ready();
    today("2027-03-31");
    await YearRolloverService.runDue();
    expect(await years(s)).toEqual([["2026-2027", "active", "2026-04-01", "2027-03-31"]]);
  });

  it("the day after, the next year starts by itself; nobody was promoted, so everyone stays in the same class and waits", async () => {
    const s = await ready();
    today("2027-04-01");
    await YearRolloverService.runDue();
    expect(await years(s)).toEqual([
      ["2027-2028", "active", "2027-04-01", "2028-03-31"],
      ["2026-2027", "closed", "2026-04-01", "2027-03-31"],
    ]);
    expect(await placeNow(s, s.asha)).toBe("Class 5 A");
    expect(await placeNow(s, s.chitra)).toBe("Class 5 B");
    expect(await placeNow(s, s.esha)).toBe("Class 7 A");
    expect(await waitingNames(s)).toEqual(["Asha Verma", "Bina Verma", "Chitra Verma", "Divya Verma", "Esha Verma"]);
    // Run again: nothing more changes.
    await YearRolloverService.runDue();
    expect(await AcademicYear.countDocuments({ tenantId: s.tenantId })).toBe(2);
    expect(await Enrolment.countDocuments({ tenantId: s.tenantId })).toBe(10);
    expect((await waiting(s)).items).toHaveLength(5);
  });

  it("a promotion approved before it takes effect then; who was added to the school after the approval waits", async () => {
    const s = await ready();
    const list = (await startList(s)).body.data;
    await patch(s.token, `/promotions/${list.id}`, { entries: [{ studentId: s.bina, outcome: "retain" }] });
    const approved = await post(s.token, `/promotions/${list.id}/approve`);
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    // Not before the year ends.
    expect(await placeNow(s, s.asha)).toBe("Class 5 A");
    const farah = await s.admit("Farah", s.c5, s.a5, 9);

    today("2027-04-01");
    await YearRolloverService.runDue();
    expect(await placeNow(s, s.asha)).toBe("Class 6 A");
    expect(await placeNow(s, s.bina)).toBe("Class 5 A");
    expect(await placeNow(s, s.divya)).toBe("Class 7 A");
    expect(await placeNow(s, farah)).toBe("Class 5 A");
    expect(await waitingNames(s)).toEqual(["Farah Verma"]);
    // Esha passed the last class: they left with the list.
    expect((await get(s.token, `/${s.esha}`)).body.data.status).toBe("inactive");
    expect((await PromotionBatch.findOne({ tenantId: s.tenantId }).lean())!.status).toBe("applied");
  });

  it("a list that was never approved is not applied: its students stay and wait", async () => {
    const s = await ready();
    const list = (await startList(s)).body.data;
    await post(s.token, `/promotions/${list.id}/submit`);
    today("2027-04-02");
    await YearRolloverService.runDue();
    expect(await placeNow(s, s.asha)).toBe("Class 5 A");
    expect((await get(s.token, `/${s.esha}`)).body.data.status).toBe("active");
    expect((await waiting(s)).items).toHaveLength(5);
  });

  it("what each class studies goes into the new year", async () => {
    const s = await ready();
    const maths = await addSubject(s.token, "Mathematics");
    const running = await AcademicYear.findOne({ tenantId: s.tenantId, status: "active" }).lean();
    await Allotment.create({ tenantId: s.tenantId, academicYearId: running!._id, classId: s.c5, sectionId: s.a5, subjectId: maths, periodsPerWeek: 6, blockSize: 1, position: 0 });
    today("2027-04-01");
    await YearRolloverService.runDue();
    const now = await AcademicYear.findOne({ tenantId: s.tenantId, status: "active" }).lean();
    const copied = await Allotment.find({ tenantId: s.tenantId, academicYearId: now!._id }).lean();
    expect(copied).toHaveLength(1);
    expect(copied[0].sectionId!.toString()).not.toBe(s.a5);
  });

  it("each school rolls on its own days", async () => {
    const a = await ready();
    const b = await createSchool("Moonrise Public School");
    await acad(b.token, "/academic-years/initial", { name: "2026-2027", startDate: "2026-06-01", endDate: "2027-05-31" });
    today("2027-04-01");
    await YearRolloverService.runDue();
    expect(await AcademicYear.countDocuments({ tenantId: a.tenantId, status: "closed" })).toBe(1);
    expect(await AcademicYear.countDocuments({ tenantId: b.tenantId })).toBe(1);
  });
});

describe("promoting after the new year has started", () => {
  const rolled = async (name?: string, sixSeats?: number) => {
    const s = await ready(name, sixSeats);
    today("2027-04-01");
    await YearRolloverService.runDue();
    return s;
  };
  const itemOf = async (s: School, studentId: string) => (await waiting(s)).items.find((i) => i.studentId === studentId)!;
  const promoteClass = (s: School, body: object, token = s.token) => post(token, "/promotions/pending/promote", body);

  it("moves one student to the next class at once", async () => {
    const s = await rolled();
    const item = await itemOf(s, s.asha);
    expect(item).toMatchObject({ classId: s.c5, className: "Class 5", sectionName: "A", nextClassName: "Class 6" });
    const res = await resolve(s, item.batchId, s.asha, { passed: true });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await placeNow(s, s.asha)).toBe("Class 6 A");
    expect(await waitingNames(s)).not.toContain("Asha Verma");
  });

  it("moves a whole class at once; only the school admin, or staff given the approve permission, may", async () => {
    const s = await rolled();
    expect((await promoteClass(s, { classId: s.c5 }, await addColleague(s.tenantId, "principal"))).status).toBe(403);
    const res = await promoteClass(s, { classId: s.c5 });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.message).toBe("3 students moved to Class 6");
    expect(await placeNow(s, s.asha)).toBe("Class 6 A");
    // There is no 6-B: Chitra goes to the section there is.
    expect(await placeNow(s, s.chitra)).toBe("Class 6 A");
    expect(res.body.data.items.map((i: { name: string }) => i.name).sort()).toEqual(["Divya Verma", "Esha Verma"]);
    expect((await promoteClass(s, { classId: s.c5 })).status).toBe(404);
  });

  it("a whole class moves even when the section above has fewer seats: it gets the seats (2026-12-29)", async () => {
    const s = await rolled("Sunrise Public School", 2);
    const res = await promoteClass(s, { classId: s.c5 });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    // Divya is still in 6-A.
    expect(res.body.message).toBe("3 students moved to Class 6. Class 6 now has 4 seats");
    expect(await placeNow(s, s.asha)).toBe("Class 6 A");
    expect((await waiting(s)).items).toHaveLength(2);
  });

  it("does not move the last class up: they leave the school when they are said to have passed out", async () => {
    const s = await rolled();
    const res = await promoteClass(s, { classId: s.c7 });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("LAST_CLASS");
    expect((await promoteClass(s, { classId: s.c5, passedOut: true })).body.code).toBe("NOT_LAST_CLASS");
    const out = await promoteClass(s, { classId: s.c7, passedOut: true });
    expect(out.status, JSON.stringify(out.body)).toBe(200);
    expect((await get(s.token, `/${s.esha}`)).body.data.status).toBe("inactive");
  });
});

describe("one school never moves another's students", () => {
  it("a class of another school is not found", async () => {
    const a = await ready();
    const b = await ready("Moonrise Public School");
    today("2027-04-01");
    await YearRolloverService.runDue();
    const res = await post(b.token, "/promotions/pending/promote", { classId: a.c5 });
    expect(res.status).toBe(404);
    expect(await placeNow(a, a.asha)).toBe("Class 5 A");
  });
});
