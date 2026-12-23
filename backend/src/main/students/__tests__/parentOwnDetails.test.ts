import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { createSchool } from "../../../test/schools";
import { Guardian } from "../models/Guardian";

/**
 * 2026-12-22, the owner: one mobile number is one parent record (it is the parent app login), but two children on it may have different
 * parents (a brother's child and one's own). Each child keeps the father's and mother's name they were admitted with.
 */

const api = "/api/v1/students";
const academics = "/api/v1/academics";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const get = (token: string, path: string) => request(app).get(`${api}${path}`).set(auth(token));
const post = (token: string, path: string, body: object = {}) => request(app).post(`${api}${path}`).set(auth(token)).send(body);
const patch = (token: string, path: string, body: object = {}) => request(app).patch(`${api}${path}`).set(auth(token)).send(body);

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

async function admit(s: School, firstName: string, guardians: object[], extra: object = {}) {
  const res = await post(s.token, "", {
    firstName,
    lastName: "Rawat",
    gender: "Male",
    dateOfBirth: "2016-05-14",
    address: { line1: "12 MG Road", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
    previousSchool: { name: "Little Flower School" },
    classId: s.classId,
    guardians,
    ...extra,
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.data as { id: string; guardians: { id: string }[] };
}
const father = (name: string, extra: object = {}) => ({ name, relation: "Father", isPrimary: true, mobile: "9876543210", ...extra });
const parentsOf = async (s: School, id: string) => (await get(s.token, `/${id}`)).body.data.guardians as { id: string; name: string; occupation: string | null; own: boolean; relation: string }[];

describe("two children on one number with different parents", () => {
  it("each keeps the father's name and details it was admitted with; the number stays one parent", async () => {
    const s = await ready();
    const first = await admit(s, "Aman", [father("Ravi Rawat", { occupation: "Farmer" })]);
    const second = await admit(s, "Kabir", [father("Suresh Rawat", { guardianId: first.guardians[0].id, occupation: "Teacher" })], { familyRelation: "Cousin brother" });

    expect(await parentsOf(s, first.id)).toMatchObject([{ name: "Ravi Rawat", occupation: "Farmer", own: false }]);
    expect(await parentsOf(s, second.id)).toMatchObject([{ id: first.guardians[0].id, name: "Suresh Rawat", occupation: "Teacher", own: true }]);
    // One parent record, never changed by the second admission.
    expect(await Guardian.countDocuments({ tenantId: s.tenantId, mobile: "9876543210" })).toBe(1);
    expect((await Guardian.findOne({ tenantId: s.tenantId, mobile: "9876543210" }).lean())!.name).toBe("Ravi Rawat");
  });

  it("keeps nothing of its own when the details are the parent's (the same couple, another child)", async () => {
    const s = await ready();
    const first = await admit(s, "Aman", [father("Ravi Rawat", { occupation: "Farmer" })]);
    const second = await admit(s, "Kabir", [father("ravi  rawat", { guardianId: first.guardians[0].id, occupation: "Farmer" })], { familyRelation: "Brother" });
    expect(await parentsOf(s, second.id)).toMatchObject([{ name: "Ravi Rawat", own: false }]);
  });

  it("is what the student list and the lists of parents show for each child", async () => {
    const s = await ready();
    const first = await admit(s, "Aman", [father("Ravi Rawat")]);
    await admit(s, "Kabir", [father("Suresh Rawat", { guardianId: first.guardians[0].id })], { familyRelation: "Cousin brother" });
    const list = (await get(s.token, "?limit=50")).body.data.items as { name: string; primaryGuardian: { name: string } }[];
    expect(Object.fromEntries(list.map((r) => [r.name, r.primaryGuardian.name]))).toEqual({ "Aman Rawat": "Ravi Rawat", "Kabir Rawat": "Suresh Rawat" });
  });

  it("is told apart by the father's name when the same child is admitted again", async () => {
    const s = await ready();
    const first = await admit(s, "Aman", [father("Ravi Rawat")]);
    await admit(s, "Kabir", [father("Suresh Rawat", { guardianId: first.guardians[0].id })], { familyRelation: "Cousin brother" });
    // Kabir Rawat with Suresh Rawat as the father, on another number: the same child, as the owner's rule says.
    const again = await post(s.token, "", {
      firstName: "Kabir",
      lastName: "Rawat",
      gender: "Male",
      dateOfBirth: "2016-05-14",
      address: { line1: "12 MG Road", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
      previousSchool: { name: "Little Flower School" },
      classId: s.classId,
      guardians: [{ name: "Suresh Rawat", relation: "Father", isPrimary: true, mobile: "9876500001" }],
    });
    expect(again.status).toBe(409);
  });
});

describe("a parent added later to a child", () => {
  it("is linked to the number's parent, and the child keeps the father's name typed for it", async () => {
    const s = await ready();
    const first = await admit(s, "Aman", [father("Ravi Rawat", { occupation: "Farmer" })]);
    const second = await admit(s, "Kabir", [{ name: "Anita Rawat", relation: "Mother", isPrimary: true, mobile: "9811122233" }]);
    const res = await post(s.token, `/${second.id}/guardians`, { name: "Suresh Rawat", relation: "Father", mobile: "9876543210", familyRelation: "Cousin brother" });
    expect(res.status).toBeLessThan(300);
    expect(await Guardian.countDocuments({ tenantId: s.tenantId, mobile: "9876543210" })).toBe(1);
    expect((await parentsOf(s, second.id)).find((p) => p.relation === "Father")).toMatchObject({ id: first.guardians[0].id, name: "Suresh Rawat", own: true });
    expect(await parentsOf(s, first.id)).toMatchObject([{ name: "Ravi Rawat", own: false }]);
  });
});

describe("changing a parent's details from a child's page", () => {
  it("changes this child's parent only when the number has other children; the number is always the parent's", async () => {
    const s = await ready();
    const first = await admit(s, "Aman", [father("Ravi Rawat")]);
    const second = await admit(s, "Kabir", [father("Suresh Rawat", { guardianId: first.guardians[0].id })], { familyRelation: "Cousin brother" });
    const id = first.guardians[0].id;

    // Kabir's father gets a longer name: only Kabir's page changes.
    expect((await patch(s.token, `/guardians/${id}`, { studentId: second.id, name: "Suresh Kumar Rawat" })).status).toBe(200);
    expect(await parentsOf(s, second.id)).toMatchObject([{ name: "Suresh Kumar Rawat", own: true }]);
    expect(await parentsOf(s, first.id)).toMatchObject([{ name: "Ravi Rawat", own: false }]);

    // Aman's father too: it is a change for Aman alone, as the number is shared.
    expect((await patch(s.token, `/guardians/${id}`, { studentId: first.id, occupation: "Doctor" })).status).toBe(200);
    expect(await parentsOf(s, first.id)).toMatchObject([{ name: "Ravi Rawat", occupation: "Doctor", own: true }]);
    expect(await parentsOf(s, second.id)).toMatchObject([{ occupation: null }]);

    // The number is the parent's own: it changes for both children.
    expect((await patch(s.token, `/guardians/${id}`, { studentId: second.id, mobile: "9876500002" })).status).toBe(200);
    const mobiles = await Promise.all([first.id, second.id].map(async (c) => (await get(s.token, `/${c}`)).body.data.guardians[0].mobile));
    expect(mobiles).toEqual(["9876500002", "9876500002"]);
  });

  it("changes the parent itself when the child is the only one on the number (as before)", async () => {
    const s = await ready();
    const only = await admit(s, "Aman", [father("Ravi Rawat")]);
    expect((await patch(s.token, `/guardians/${only.guardians[0].id}`, { studentId: only.id, name: "Ravi Kumar Rawat" })).status).toBe(200);
    expect((await Guardian.findOne({ tenantId: s.tenantId, mobile: "9876543210" }).lean())!.name).toBe("Ravi Kumar Rawat");
    expect(await parentsOf(s, only.id)).toMatchObject([{ name: "Ravi Kumar Rawat", own: false }]);
  });
});
