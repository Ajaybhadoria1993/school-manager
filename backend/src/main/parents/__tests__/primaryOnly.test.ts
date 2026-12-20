import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { createSchool } from "../../../test/schools";
import { Tenant } from "../../tenants/models/Tenant";
import { ParentAccess } from "../services/parentAccess.service";
import { Audience } from "../../notifications/services/audience";
import { Guardian } from "../../students/models/Guardian";
import { parentOf } from "../../../test/parents";

/** The owner's rule (2026-12-20): only the primary contact's mobile number signs in to the parent app. */

const api = "/api/v1/students";
const academics = "/api/v1/academics";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const FATHER = "9876543210";
const MOTHER = "9876543211";

beforeEach(async () => {
  await seedSuperAdmin();
});

async function ready() {
  const s = await createSchool("Sunrise Public School");
  await Tenant.updateOne({ _id: s.tenantId }, { $set: { isActive: true, approvalStatus: "approved" } });
  await request(app).post(`${academics}/academic-years/initial`).set(auth(s.token)).send({ name: "2026-2027", startDate: "2026-04-01", endDate: "2027-03-31" });
  const klass = (await request(app).post(`${academics}/classes`).set(auth(s.token)).send({ name: "Class 5", capacity: 40, sectionCount: 0 })).body.data;
  const res = await request(app)
    .post(api)
    .set(auth(s.token))
    .send({
      firstName: "Aman",
      lastName: "Verma",
      gender: "Male",
      dateOfBirth: "2016-05-14",
      address: { line1: "12 MG Road", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
      previousSchool: { name: "Little Flower School" },
      classId: klass.id,
      guardians: [
        { name: "Ravi Verma", relation: "Father", isPrimary: true, mobile: FATHER },
        { name: "Sita Verma", relation: "Mother", mobile: MOTHER },
      ],
    });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const student = res.body.data as { id: string; guardians: { id: string; isPrimary: boolean; mobile: string }[] };
  const [father, mother] = [student.guardians.find((g) => g.mobile === FATHER)!, student.guardians.find((g) => g.mobile === MOTHER)!];
  return { ...s, studentId: student.id, father, mother };
}

const childrenOf = async (token: string) => (await request(app).get("/api/v1/parent/children").set(auth(token))).body.data?.items ?? [];

describe("the parent app is the primary contact's", () => {
  it("only the primary contact's number opens the school", async () => {
    await ready();
    expect((await ParentAccess.placesOf(FATHER)).map((p) => p.school.children)).toEqual([["Aman Verma"]]);
    expect(await ParentAccess.placesOf(MOTHER)).toEqual([]);
  });

  it("another guardian who has an account sees no child and is told nothing", async () => {
    const s = await ready();
    const [father, mother] = [await parentOf(s.father.id), await parentOf(s.mother.id)];
    expect(await childrenOf(father.token)).toHaveLength(1);
    expect(await childrenOf(mother.token)).toEqual([]);
    expect((await Audience.parentsOf(s.tenantId, [s.studentId])).get(s.studentId)).toEqual([father.userId]);
  });

  it("the school can make another parent the primary contact: the login moves with it", async () => {
    const s = await ready();
    const res = await request(app).patch(`${api}/${s.studentId}/primary-guardian`).set(auth(s.token)).send({ guardianId: s.mother.id });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.guardians.map((g: { name: string; isPrimary: boolean }) => [g.name, g.isPrimary])).toEqual([["Sita Verma", true], ["Ravi Verma", false]]);
    expect(await ParentAccess.placesOf(FATHER)).toEqual([]);
    expect(await ParentAccess.placesOf(MOTHER)).toHaveLength(1);
  });

  it("a parent with no mobile number, or one who is not this child's, cannot be the primary contact", async () => {
    const s = await ready();
    const make = (guardianId: string) => request(app).patch(`${api}/${s.studentId}/primary-guardian`).set(auth(s.token)).send({ guardianId });
    expect((await make("64b000000000000000000001")).status).toBe(404);
    await Guardian.updateOne({ _id: s.mother.id, tenantId: s.tenantId }, { $set: { mobile: null } });
    expect((await make(s.mother.id)).status).toBe(400);
  });
});
