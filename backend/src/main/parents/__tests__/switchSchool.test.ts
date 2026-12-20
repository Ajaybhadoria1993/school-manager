import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { parentOf } from "../../../test/parents";
import { addClass, auth, timetableSchool } from "../../../test/timetable";

/**
 * A parent whose children study in different schools moves between them inside the app (2026-12-20, the owner: "school switch karne ka
 * option nhi dikh rha, y glt h"): no new code on WhatsApp, only the schools their own number opens.
 */

const MOBILE = "9000000001";

async function schoolWithChild(name: string, firstName: string, mobile = MOBILE) {
  const s = await timetableSchool(name);
  const klass = await addClass(s.token, "Class 1");
  const admitted = await request(app)
    .post("/api/v1/students")
    .set(auth(s.token))
    .send({
      firstName,
      lastName: "Verma",
      gender: "Female",
      dateOfBirth: "2018-05-14",
      address: { line1: "12 MG Road", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
      previousSchool: { name: "Little Flower School" },
      classId: klass.id,
      sectionId: null,
      guardians: [{ name: "Ravi Verma", relation: "Father", isPrimary: true, mobile }],
    });
  expect(admitted.status, JSON.stringify(admitted.body)).toBe(201);
  return { ...s, guardianId: admitted.body.data.guardians[0].id as string };
}

const schools = (token: string) => request(app).get("/api/v1/parent/schools").set(auth(token));
const switchTo = (token: string, tenantId: string) => request(app).post("/api/v1/parent-auth/switch-school").set(auth(token)).send({ tenantId, device: "android" });
const childrenOf = async (token: string) => (await request(app).get("/api/v1/parent/children").set(auth(token))).body.data;

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("a parent with children in two schools", () => {
  it("is told the schools of their number, and which one is open", async () => {
    const a = await schoolWithChild("Alpha School", "Asha");
    const b = await schoolWithChild("Beta School", "Bina");
    const { token } = await parentOf(a.guardianId);

    const res = await schools(token);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toMatchObject([
      { tenantId: a.tenantId, name: "Alpha School", children: ["Asha Verma"], current: true },
      { tenantId: b.tenantId, name: "Beta School", children: ["Bina Verma"], current: false },
    ]);
  });

  it("opens the other school without a new code, and sees that school's child", async () => {
    const a = await schoolWithChild("Alpha School", "Asha");
    const b = await schoolWithChild("Beta School", "Bina");
    const { token } = await parentOf(a.guardianId);

    const res = await switchTo(token, b.tenantId);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.tenant.id).toBe(b.tenantId);
    expect(res.body.data.refreshToken).toEqual(expect.any(String));
    const there = await childrenOf(res.body.data.accessToken);
    expect(JSON.stringify(there)).toContain("Bina Verma");
    expect(JSON.stringify(there)).not.toContain("Asha Verma");
    // And back again.
    const back = await switchTo(res.body.data.accessToken, a.tenantId);
    expect(back.status, JSON.stringify(back.body)).toBe(200);
    expect(JSON.stringify(await childrenOf(back.body.data.accessToken))).toContain("Asha Verma");
  });

  it("cannot open a school their number is no parent's in", async () => {
    const a = await schoolWithChild("Alpha School", "Asha");
    const other = await schoolWithChild("Gamma School", "Gauri", "9000000002");
    const { token } = await parentOf(a.guardianId);

    expect((await schools(token)).body.data).toHaveLength(1);
    const res = await switchTo(token, other.tenantId);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("SCHOOL_NOT_AVAILABLE");
  });

  it("loses the way across when a school changes their number", async () => {
    const a = await schoolWithChild("Alpha School", "Asha");
    const b = await schoolWithChild("Beta School", "Bina");
    const { token } = await parentOf(a.guardianId);

    expect((await request(app).patch(`/api/v1/students/guardians/${a.guardianId}`).set(auth(a.token)).send({ mobile: "9000000009" })).status).toBe(200);
    expect((await switchTo(token, b.tenantId)).status).toBe(401);
  });

  it("is for a signed-in parent only", async () => {
    const a = await schoolWithChild("Alpha School", "Asha");
    expect((await schools(a.token)).status).toBe(403);
    expect((await switchTo(a.token, a.tenantId)).status).toBe(403);
    expect((await request(app).post("/api/v1/parent-auth/switch-school").send({ tenantId: a.tenantId, device: "android" })).status).toBe(401);
  });
});
