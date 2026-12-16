import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { addColleague, createSchool } from "../../../test/schools";
import { featuresNeeded } from "../catalog";

/** The super admin's feature switches of a school (docs/feature-switches.md). */
beforeEach(async () => {
  await seedSuperAdmin();
});

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
async function superToken() {
  const res = await request(app)
    .post("/api/v1/auth/login")
    .send({ email: process.env.SUPER_ADMIN_EMAIL, password: process.env.SUPER_ADMIN_PASSWORD });
  return res.body.data.accessToken as string;
}
const set = async (tenantId: string, disabled: string[]) => request(app).put(`/api/v1/tenants/${tenantId}/features`).set(auth(await superToken())).send({ disabled });

describe("which request needs which feature", () => {
  it("reads the address whatever its case or last slash", () => {
    expect(featuresNeeded("GET", "/Fees/structure/")).toEqual(["fees"]);
    expect(featuresNeeded("PUT", "/staff/teachers/1/PHOTO/")).toEqual(["photoUpload"]);
    expect(featuresNeeded("GET", "/staff/teachers/1/photo")).toEqual([]);
    expect(featuresNeeded("GET", "/transport/my-bus")).toEqual([]);
    expect(featuresNeeded("POST", "/transport/my-trip/start")).toEqual(["transport", "busTracking"]);
    expect(featuresNeeded("POST", "/transport/my-trip/end")).toEqual([]);
    expect(featuresNeeded("GET", "/attendance/teachers/me")).toEqual([]);
    expect(featuresNeeded("POST", "/attendance/teachers/me/present")).toEqual(["teacherAttendance"]);
  });
});

describe("the super admin's switches", () => {
  it("has everything on until switched off, then refuses that feature alone", async () => {
    const s = await createSchool("Switch School");
    expect((await request(app).get("/api/v1/fees/structure").set(auth(s.token))).status).not.toBe(403);

    const saved = await set(s.tenantId, ["fees", "chat"]);
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body.data.disabled).toEqual(["chat", "fees"]);

    const refused = await request(app).get("/api/v1/fees/structure").set(auth(s.token));
    expect(refused.status).toBe(403);
    expect(refused.body.code).toBe("FEATURE_DISABLED");
    expect((await request(app).get("/api/v1/students").set(auth(s.token))).status).toBe(200);

    const me = await request(app).get("/api/v1/auth/me").set(auth(s.token));
    expect(me.body.data.tenant.disabledFeatures).toEqual(["chat", "fees"]);

    await set(s.tenantId, []);
    expect((await request(app).get("/api/v1/fees/structure").set(auth(s.token))).status).not.toBe(403);
  });

  it("leaves parents as they were", async () => {
    const s = await createSchool("Parent School");
    await set(s.tenantId, ["chat"]);
    const parent = await addColleague(s.tenantId, "parent");
    const res = await request(app).get("/api/v1/chat/unread").set(auth(parent));
    expect(res.body.code).not.toBe("FEATURE_DISABLED");
  });

  it("is the super admin's alone, and knows its own keys", async () => {
    const s = await createSchool("Own School");
    const own = await request(app).put(`/api/v1/tenants/${s.tenantId}/features`).set(auth(s.token)).send({ disabled: [] });
    expect(own.status).toBe(403);
    expect((await set(s.tenantId, ["teleport"])).status).toBe(400);
  });
});
