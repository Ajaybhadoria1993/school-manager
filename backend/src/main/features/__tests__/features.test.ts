import http from "http";
import type { AddressInfo } from "net";
import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { createSchool } from "../../../test/schools";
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

  it("leaves a student's photo to the photo switch when Documents is off", () => {
    expect(featuresNeeded("PUT", "/documents/students/1/photo")).toEqual(["photoUpload"]);
    expect(featuresNeeded("DELETE", "/documents/students/1/photo")).toEqual(["photoUpload"]);
    expect(featuresNeeded("GET", "/documents/students/1/photo")).toEqual([]);
    expect(featuresNeeded("GET", "/documents/status")).toEqual(["documents"]);
  });

  it("refuses removing an upload as it refuses adding one, and still lets it be read", () => {
    for (const path of ["/staff/teachers/1/photo", "/profile/photo", "/staff/teachers/1/documents/2", "/students/1/files/2", "/profile/resume"]) {
      const feature = /photo/.test(path) ? "photoUpload" : "documentUpload";
      expect(featuresNeeded("DELETE", path), path).toEqual([feature]);
      expect(featuresNeeded("PUT", path), path).toEqual([feature]);
      expect(featuresNeeded("GET", path), path).toEqual([]);
    }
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

  it("refuses a request whose line names the whole address", async () => {
    const s = await createSchool("Long Line School");
    await set(s.tenantId, ["fees"]);
    const server = app.listen(0);
    try {
      const { port } = server.address() as AddressInfo;
      const status = await new Promise<number>((resolve, reject) => {
        http
          .get({ port, path: `http://127.0.0.1:${port}/api/v1/fees/structure`, headers: auth(s.token) }, (res) => {
            res.resume();
            resolve(res.statusCode ?? 0);
          })
          .on("error", reject);
      });
      expect(status).toBe(403);
    } finally {
      server.close();
    }
  });

  it("leaves parents as they were, but for Chat", async () => {
    const s = await classroomSchool("Parent School", "parents.");
    await set(s.tenantId, ["chat", "fees"]);
    expect((await request(app).get("/api/v1/parent/children").set(auth(s.tokens.ravi))).status).toBe(200);
    expect((await request(app).get("/api/v1/chat/unread").set(auth(s.tokens.ravi))).body.code).toBe("FEATURE_DISABLED");
  });

  it("is the super admin's alone, and knows its own keys", async () => {
    const s = await createSchool("Own School");
    const own = await request(app).put(`/api/v1/tenants/${s.tenantId}/features`).set(auth(s.token)).send({ disabled: [] });
    expect(own.status).toBe(403);
    expect((await set(s.tenantId, ["teleport"])).status).toBe(400);
  });
});
