import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { createSchool } from "../../../test/schools";
import { Guardian } from "../models/Guardian";

/** The owner's rule (2026-12-20): two students are under one parent's number only when they are related; otherwise another number is taken. */

const api = "/api/v1/students";
const academics = "/api/v1/academics";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const get = (token: string, path: string) => request(app).get(`${api}${path}`).set(auth(token));
const post = (token: string, path: string, body: object = {}) => request(app).post(`${api}${path}`).set(auth(token)).send(body);

beforeEach(async () => {
  await seedSuperAdmin();
});

async function ready() {
  const s = await createSchool("Sunrise Public School");
  await request(app).post(`${academics}/academic-years/initial`).set(auth(s.token)).send({ name: "2026-2027", startDate: "2026-04-01", endDate: "2027-03-31" });
  const klass = (await request(app).post(`${academics}/classes`).set(auth(s.token)).send({ name: "Class 5", capacity: 40, sectionCount: 0 })).body.data;
  return { ...s, classId: klass.id as string };
}
type School = Awaited<ReturnType<typeof ready>>;
type Admitted = { id: string; guardians: { id: string }[] };

async function admit(s: School, firstName: string, gender: string, guardian: object = {}): Promise<Admitted> {
  const res = await post(s.token, "", {
    firstName,
    lastName: "Verma",
    gender,
    dateOfBirth: "2016-05-14",
    address: { line1: "12 MG Road", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
    previousSchool: { name: "Little Flower School" },
    classId: s.classId,
    guardians: [{ name: "Ravi Verma", relation: "Father", isPrimary: true, mobile: "9876543210", ...guardian }],
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.data;
}

/** Aman leaves, then Kabir is admitted on the same number, and nobody said they are related. */
async function twoOnOneNumber() {
  const s = await ready();
  const aman = await admit(s, "Aman", "Male");
  await post(s.token, "/deactivate", { ids: [aman.id], reason: "Left" });
  const kabir = await admit(s, "Kabir", "Male", { guardianId: aman.guardians[0].id });
  return { s, aman, kabir };
}
const statusOf = async (s: School, id: string) => (await get(s.token, `/${id}`)).body.data.status as string;

describe("a number whose only child has left", () => {
  it("still names that child, as inactive, so the relation can be asked at admission", async () => {
    const s = await ready();
    const aman = await admit(s, "Aman", "Male");
    await post(s.token, "/deactivate", { ids: [aman.id], reason: "Left" });
    const guardian = (await post(s.token, "/guardians/lookup", { mobile: "9876543210" })).body.data.guardian;
    expect(guardian.children).toMatchObject([{ name: "Aman Verma", inactive: true }]);
  });
});

describe("making active keeps each child's own parent name (2026-12-22)", () => {
  it("Aman has Ravi, Kabir was added on the number as Suresh: coming back with the relation, each keeps his own father", async () => {
    const s = await ready();
    const aman = await admit(s, "Aman", "Male");
    await post(s.token, "/deactivate", { ids: [aman.id], reason: "Left" });
    const kabir = await admit(s, "Kabir", "Male", { name: "Suresh Verma", guardianId: aman.guardians[0].id });
    const res = await post(s.token, "/reactivate", { ids: [aman.id], relations: [{ studentId: aman.id, familyRelation: "Cousin brother" }] });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((await get(s.token, `/${aman.id}`)).body.data.guardians).toMatchObject([{ name: "Ravi Verma" }]);
    expect((await get(s.token, `/${kabir.id}`)).body.data.guardians).toMatchObject([{ name: "Suresh Verma", own: true }]);
  });

  it("the one who comes back on a number of his own takes his own father with him, not the other child's", async () => {
    const s = await ready();
    const aman = await admit(s, "Aman", "Male");
    const kabir = await admit(s, "Kabir", "Male", { name: "Suresh Verma", guardianId: aman.guardians[0].id });
    // (Kabir needs his relation to Aman at admission: the same-number rule asks it, so say it here too.)
    await post(s.token, "/deactivate", { ids: [kabir.id], reason: "Left" });
    const res = await post(s.token, "/reactivate", { ids: [kabir.id], relations: [{ studentId: kabir.id, mobile: "9811122233" }] });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((await get(s.token, `/${kabir.id}`)).body.data.guardians).toMatchObject([{ name: "Suresh Verma", mobile: "9811122233" }]);
    expect((await Guardian.findOne({ tenantId: s.tenantId, mobile: "9811122233" }).lean())!.name).toBe("Suresh Verma");
    expect((await get(s.token, `/${aman.id}`)).body.data.guardians).toMatchObject([{ name: "Ravi Verma", mobile: "9876543210" }]);
  });
});

describe("making active a student whose parent's number another student now has", () => {
  it("is refused until the relation or another number is given; nothing changes", async () => {
    const { s, aman } = await twoOnOneNumber();
    const res = await post(s.token, "/reactivate", { ids: [aman.id] });
    expect(res.status, JSON.stringify(res.body)).toBe(409);
    expect(res.body.code).toBe("RELATION_NEEDED");
    expect(res.body.details).toMatchObject([{ studentId: aman.id, name: "Aman Verma", parent: "Ravi Verma", others: ["Kabir Verma"] }]);
    expect(res.body.message).toContain("enter another number for the parent login");
    expect(await statusOf(s, aman.id)).toBe("inactive");
  });

  it("with the relation: active again under the same number, and each page names the other", async () => {
    const { s, aman, kabir } = await twoOnOneNumber();
    const res = await post(s.token, "/reactivate", { ids: [aman.id], relations: [{ studentId: aman.id, familyRelation: "Brother" }] });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((await get(s.token, `/${kabir.id}`)).body.data.siblings).toMatchObject([{ name: "Aman Verma", familyRelation: "Brother" }]);
    expect((await get(s.token, `/${aman.id}`)).body.data.siblings).toMatchObject([{ name: "Kabir Verma", familyRelation: "Brother" }]);
  });

  it("with another number: a parent record of their own, and the other child keeps the old number", async () => {
    const { s, aman, kabir } = await twoOnOneNumber();
    const res = await post(s.token, "/reactivate", { ids: [aman.id], relations: [{ studentId: aman.id, mobile: "9811122233" }] });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const [back, stays] = [(await get(s.token, `/${aman.id}`)).body.data, (await get(s.token, `/${kabir.id}`)).body.data];
    expect(back.guardians).toMatchObject([{ name: "Ravi Verma", relation: "Father", isPrimary: true, mobile: "9811122233" }]);
    expect(back.siblings).toEqual([]);
    expect(stays.guardians).toMatchObject([{ mobile: "9876543210" }]);
    expect(await Guardian.countDocuments({ tenantId: s.tenantId })).toBe(2);
  });

  it("another number that a parent already has is refused", async () => {
    const { s, aman } = await twoOnOneNumber();
    await admit(s, "Zoya", "Female", { name: "Imran Ali", mobile: "9222222222" });
    const res = await post(s.token, "/reactivate", { ids: [aman.id], relations: [{ studentId: aman.id, mobile: "9222222222" }] });
    expect(res.status).toBe(409);
    expect(res.body.details).toMatchObject([{ path: `relations.${aman.id}.mobile` }]);
    expect(await statusOf(s, aman.id)).toBe("inactive");
  });

  it("with the relation already said: says who is on the number first, and goes ahead once that is seen", async () => {
    const s = await ready();
    const aman = await admit(s, "Aman", "Male");
    const sana = await post(s.token, "", {
      firstName: "Sana",
      lastName: "Verma",
      gender: "Female",
      dateOfBirth: "2018-01-10",
      address: { line1: "12 MG Road", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
      previousSchool: { name: "Little Flower School" },
      classId: s.classId,
      familyRelation: "Sister",
      guardians: [{ guardianId: aman.guardians[0].id, name: "Ravi Verma", relation: "Father", isPrimary: true, mobile: "9876543210" }],
    });
    expect(sana.status, JSON.stringify(sana.body)).toBe(201);
    await post(s.token, "/deactivate", { ids: [aman.id], reason: "Left" });
    const told = await post(s.token, "/reactivate", { ids: [aman.id] });
    expect(told.status).toBe(409);
    expect(told.body.details).toMatchObject([{ known: true, name: "Aman Verma", parent: "Ravi Verma", others: ["Sana Verma (Sister)"] }]);
    expect((await post(s.token, "/reactivate", { ids: [aman.id], relations: [{ studentId: aman.id, seen: true }] })).status).toBe(200);
  });
});
