import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { createSchool } from "../../../test/schools";

/**
 * One student, one school at a time (2026-12-13, the owner: a child cannot be active in two schools; the old school makes them inactive
 * first). Parents are under no such rule: their children may be in different schools. The child is known by Aadhaar, APAAR ID or PEN, or by
 * name, date of birth and a parent's mobile number.
 */
const api = "/api/v1/students";
const academics = "/api/v1/academics";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const post = (token: string, path: string, body: object = {}) => request(app).post(`${api}${path}`).set(auth(token)).send(body);
const patch = (token: string, path: string, body: object) => request(app).patch(`${api}${path}`).set(auth(token)).send(body);

const AADHAAR = "234567890124";
const FATHER = "9876543210";

async function ready(name: string) {
  const s = await createSchool(name);
  await request(app).post(`${academics}/academic-years/initial`).set(auth(s.token)).send({ name: "2026-2027", startDate: "2026-04-01", endDate: "2027-03-31" });
  const klass = (await request(app).post(`${academics}/classes`).set(auth(s.token)).send({ name: "Class 5", capacity: 2000, sectionCount: 0 })).body.data;
  const section = (await request(app).post(`${academics}/classes/${klass.id}/sections`).set(auth(s.token)).send({ name: "A", capacity: 40, room: "5A" })).body.data;
  return { ...s, classId: klass.id as string, sectionId: section.id as string };
}
type School = Awaited<ReturnType<typeof ready>>;

const child = (s: School, firstName: string, over: Record<string, unknown> = {}, mobile = FATHER) => ({
  firstName,
  lastName: "Verma",
  gender: "Male",
  dateOfBirth: "2016-05-14",
  address: { line1: "12 MG Road", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
  previousSchool: { name: "Little Flower School" },
  classId: s.classId,
  sectionId: s.sectionId,
  guardians: [{ name: "Ramesh Verma", relation: "Father", isPrimary: true, mobile }],
  ...over,
});

const admit = (s: School, firstName: string, over: Record<string, unknown> = {}, mobile = FATHER) => post(s.token, "", child(s, firstName, over, mobile));

async function admitted(s: School, firstName: string, over: Record<string, unknown> = {}, mobile = FATHER) {
  const res = await admit(s, firstName, over, mobile);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.data as { id: string };
}

async function twoSchools() {
  return { a: await ready("Alpha School"), b: await ready("Beta School") };
}

function refused(res: request.Response, path: string) {
  expect(res.status, JSON.stringify(res.body)).toBe(409);
  expect(res.body.code).toBe("PERSON_IN_OTHER_SCHOOL");
  expect(res.body.details).toEqual([{ path, message: "This student is already active in another school" }]);
  expect(JSON.stringify(res.body)).not.toContain("Alpha");
}

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("a student active in one school", () => {
  it("cannot be admitted to another: the same name, birth date and parent's mobile, even when told it is not a duplicate", async () => {
    const { a, b } = await twoSchools();
    await admitted(a, "Amil");
    refused(await admit(b, "Amil", { confirmNotDuplicate: true }), "firstName");
  });

  it("nor with the same Aadhaar number under another name", async () => {
    const { a, b } = await twoSchools();
    await admitted(a, "Amil", { aadhaarNumber: AADHAAR });
    refused(await admit(b, "Ameel", { aadhaarNumber: AADHAAR }, "9111111111"), "aadhaarNumber");
  });

  it("parents are free: a brother or sister goes to another school, and a namesake of another family too", async () => {
    const { a, b } = await twoSchools();
    await admitted(a, "Amil");
    await admitted(b, "Asha", { gender: "Female" });
    await admitted(b, "Amil", {}, "9111111111");
  });

  it("nor by editing a student into them", async () => {
    const { a, b } = await twoSchools();
    await admitted(a, "Amil", { aadhaarNumber: AADHAAR });
    const other = await admitted(b, "Kabir", {}, "9111111111");
    refused(await patch(b.token, `/${other.id}`, { aadhaarNumber: AADHAAR }), "aadhaarNumber");
    // An edit that does not touch who they are is never stopped.
    expect((await patch(b.token, `/${other.id}`, { bloodGroup: "O+" })).status).toBe(200);
  });

  it("a row of a bulk upload is refused the same way", async () => {
    const { a, b } = await twoSchools();
    await admitted(a, "Amil", { aadhaarNumber: AADHAAR });
    const res = await post(b.token, "/import", { dryRun: true, rows: [{ row: 2, student: child(b, "Amil", { aadhaarNumber: AADHAAR }) }] });
    expect(res.body.data?.results?.[0], JSON.stringify(res.body)).toMatchObject({ ok: false, code: "PERSON_IN_OTHER_SCHOOL" });
  });
});

describe("once the old school makes them inactive", () => {
  it("the new school admits them, and the old one cannot make them active while they are there", async () => {
    const { a, b } = await twoSchools();
    const amil = await admitted(a, "Amil");
    await post(a.token, "/deactivate", { ids: [amil.id], reason: "Moved to another school" });
    const there = await admitted(b, "Amil");

    refused(await post(a.token, "/reactivate", { ids: [amil.id] }), "firstName");

    await post(b.token, "/deactivate", { ids: [there.id] });
    const back = await post(a.token, "/reactivate", { ids: [amil.id] });
    expect(back.body.data, JSON.stringify(back.body)).toMatchObject({ reactivated: 1 });
  });
});
