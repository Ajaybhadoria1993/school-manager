import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { createSchool } from "../../../test/schools";

const api = "/api/v1/students";
const academics = "/api/v1/academics";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const YEAR = { name: "2026-2027", startDate: "2026-04-01", endDate: "2027-03-31" };

async function school() {
  const s = await createSchool("Sunrise Public School");
  await request(app).post(`${academics}/academic-years/initial`).set(auth(s.token)).send(YEAR);
  const make = async (name: string) => (await request(app).post(`${academics}/classes`).set(auth(s.token)).send({ name, capacity: 2000, sectionCount: 0 })).body.data.id as string;
  const class5 = await make("Class 5");
  const a = (await request(app).post(`${academics}/classes/${class5}/sections`).set(auth(s.token)).send({ name: "A", capacity: 40, room: "5A" })).body.data.id as string;
  const b = (await request(app).post(`${academics}/classes/${class5}/sections`).set(auth(s.token)).send({ name: "B", capacity: 40, room: "5B" })).body.data.id as string;
  return { ...s, class5, a, b, class1: await make("Class 1"), class2: await make("Class 2") };
}

const body = (classId: string, sectionId: string | null, over: Record<string, unknown> = {}) => ({
  firstName: "Asha",
  lastName: "Verma",
  gender: "Female",
  dateOfBirth: "2016-05-14",
  admissionDate: "2026-06-01",
  address: { line1: "12 MG Road", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
  previousSchool: { name: "Little Flower School" },
  classId,
  sectionId,
  guardians: [{ name: "Ravi Verma", relation: "Father", isPrimary: true, mobile: "9876543210" }],
  ...over,
});
const admit = (token: string, student: object) => request(app).post(api).set(auth(token)).send(student);
const detail = (token: string, id: string) => request(app).get(`${api}/${id}`).set(auth(token));
const check = (token: string, query: Record<string, string>) => request(app).get(`${api}/roll-check`).set(auth(token)).query(query);

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("a roll number is needed on every student (2026-12-17)", () => {
  it("a student without one lists Roll number as still to fill in, on the page and in the list; one with a roll number does not", async () => {
    const s = await school();
    const without = (await admit(s.token, body(s.class1, null, { firstName: "Mira" }))).body.data;
    const withOne = (await admit(s.token, body(s.class1, null, { firstName: "Rohan", rollNumber: 7, guardians: [{ name: "Anil Verma", relation: "Father", isPrimary: true, mobile: "9222222222" }] }))).body.data;
    expect((await detail(s.token, without.id)).body.data.missing).toContain("Roll number");
    expect((await detail(s.token, withOne.id)).body.data.missing).not.toContain("Roll number");
    const list = (await request(app).get(api).set(auth(s.token)).query({ sort: "name" })).body.data.items as { name: string; missingCount: number }[];
    const count = (name: string) => list.find((i) => i.name.startsWith(name))!.missingCount;
    expect(count("Mira")).toBe(count("Rohan") + 1);
  });

  it("an upload row without one says so, and giving one on the student removes it", async () => {
    const s = await school();
    const res = await request(app).post(`${api}/import`).set(auth(s.token)).send({ dryRun: false, rows: [{ row: 3, student: { firstName: "Asha", classId: s.class1 } }] });
    expect(res.body.data.results[0].missing).toContain("Roll number");
    const id = res.body.data.results[0].student.id as string;
    expect((await detail(s.token, id)).body.data.missing).toContain("Roll number");
    expect((await request(app).patch(`${api}/${id}/enrolment`).set(auth(s.token)).send({ rollNumber: 3 })).status).toBe(200);
    expect((await detail(s.token, id)).body.data.missing).not.toContain("Roll number");
  });
});

describe("checking a roll number while it is typed", () => {
  it("says who has it in the same section, and who has it in other classes or sections", async () => {
    const s = await school();
    const dad = (n: string, m: string) => [{ name: n, relation: "Father", isPrimary: true, mobile: m }];
    const mine = (await admit(s.token, body(s.class5, s.a, { firstName: "Asha", rollNumber: 5, guardians: dad("Ravi Verma", "9876543210") }))).body.data;
    await admit(s.token, body(s.class5, s.b, { firstName: "Bela", rollNumber: 5, guardians: dad("Sunil Verma", "9333333333") }));
    await admit(s.token, body(s.class1, null, { firstName: "Chitra", rollNumber: 5, guardians: dad("Anil Verma", "9444444444") }));
    await admit(s.token, body(s.class2, null, { firstName: "Dev", rollNumber: 6, guardians: dad("Mohan Verma", "9555555555") }));

    // Someone else typing 5 for Class 5 A: taken by Asha; Bela (5 B) and Chitra (Class 1) have it too.
    const res = await check(s.token, { rollNumber: "5", classId: s.class5, sectionId: s.a });
    expect(res.status).toBe(200);
    expect(res.body.data.sameSection).toMatchObject({ id: mine.id, name: "Asha Verma" });
    expect(res.body.data.others.map((o: { name: string; className: string; sectionName: string | null }) => [o.name, o.className, o.sectionName])).toEqual([
      ["Chitra Verma", "Class 1", null],
      ["Bela Verma", "Class 5", "B"],
    ]);

    // The student's own box on their own page: they do not clash with themselves.
    const own = await check(s.token, { rollNumber: "5", classId: s.class5, sectionId: s.a, studentId: mine.id });
    expect(own.body.data.sameSection).toBeNull();
    // A free number says nothing; Class 2's 6 is only in another class.
    expect((await check(s.token, { rollNumber: "9", classId: s.class5, sectionId: s.a })).body.data).toEqual({ sameSection: null, others: [] });
    const six = await check(s.token, { rollNumber: "6", classId: s.class1 });
    expect(six.body.data.sameSection).toBeNull();
    expect(six.body.data.others.map((o: { name: string }) => o.name)).toEqual(["Dev Verma"]);
  });

  it("refuses what is not a roll number, and a class of another school is not found", async () => {
    const s = await school();
    const other = await school2();
    expect((await check(s.token, { rollNumber: "0", classId: s.class1 })).status).toBe(400);
    expect((await check(s.token, { rollNumber: "abc", classId: s.class1 })).status).toBe(400);
    expect((await check(s.token, { rollNumber: "5", classId: other.class1 })).status).toBe(404);
  });
});

async function school2() {
  const s = await createSchool("Moonrise Public School");
  await request(app).post(`${academics}/academic-years/initial`).set(auth(s.token)).send(YEAR);
  const class1 = (await request(app).post(`${academics}/classes`).set(auth(s.token)).send({ name: "Class 1", capacity: 2000, sectionCount: 0 })).body.data.id as string;
  return { ...s, class1 };
}
