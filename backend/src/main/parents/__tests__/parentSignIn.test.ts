import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { addClass, auth, timetableSchool } from "../../../test/timetable";
import { parentOf } from "../../../test/parents";
import { TokenService } from "../../auth/services/token.service";
import { User } from "../../users/models/User";
import { hashPassword } from "../../../utils/authUtils";

/**
 * Parents do not sign in on the website (2026-12-01, the owner: "parent ko web par login nahi karna"; they will use a mobile app of their
 * own, with an OTP on the mobile number the school registered). So the school makes no username or password for a parent, a username and
 * password made before open nothing, and the API a parent reads stays for the app.
 */

const PASSWORD = "Sch00l@Parent1";
const ANY_ID = "64b000000000000000000001";
const signIn = (identifier: string) => request(app).post("/api/v1/auth/login").send({ identifier, password: PASSWORD });

async function family() {
  const s = await timetableSchool("Sunrise Public School");
  const class1 = await addClass(s.token, "Class 1");
  const admitted = await request(app)
    .post("/api/v1/students")
    .set(auth(s.token))
    .send({
      firstName: "Asha",
      lastName: "Verma",
      gender: "Female",
      dateOfBirth: "2018-05-14",
      address: { line1: "12 MG Road", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
      previousSchool: { name: "Little Flower School" },
      classId: class1.id,
      sectionId: null,
      guardians: [{ name: "Ravi Verma", relation: "Father", isPrimary: true, mobile: "9000000001" }],
    });
  expect(admitted.status, JSON.stringify(admitted.body)).toBe(201);
  return { ...s, asha: admitted.body.data, fatherId: admitted.body.data.guardians[0].id as string };
}

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("a parent does not sign in on the website", () => {
  it("a parent's username and password made before open nothing, said like any wrong sign-in", async () => {
    const s = await family();
    await User.create({ name: "Ravi Verma", username: "ravi.verma_12", email: "ravi@family.example", passwordHash: await hashPassword(PASSWORD), role: "parent", tenantId: s.tenantId });
    for (const identifier of ["ravi.verma_12", "ravi@family.example"]) {
      const res = await signIn(identifier);
      expect(res.status, identifier).toBe(401);
      expect(res.body.message).toBe("Invalid email/username or password");
      expect(res.body.data?.accessToken).toBeUndefined();
    }
    // An older teacher's username still signs in: only parents are refused.
    await User.create({ name: "Dev Patel", username: "dev.patel", passwordHash: await hashPassword(PASSWORD), role: "teacher", tenantId: s.tenantId });
    expect((await signIn("dev.patel")).status).toBe(200);
  });

  it("a website session a parent still had gets no new tokens", async () => {
    const s = await family();
    const { userId } = await parentOf(s.fatherId);
    const user = await User.findById(userId).orFail();
    const { refreshToken } = await TokenService.issueTokenPair(user, { platform: "web" });
    const res = await request(app).post("/api/v1/auth/refresh").send({ refreshToken });
    expect(res.status).toBe(401);
    expect(res.body.code).toBe("SESSION_EXPIRED");
  });

  it("the school has no way to make, rename or reset a parent's login, and none is asked about", async () => {
    const s = await family();
    const guardian = `/api/v1/students/guardians/${s.fatherId}`;
    const gone = [
      ["post", `${guardian}/login`],
      ["patch", `${guardian}/login`],
      ["post", `${guardian}/reset-password`],
      ["post", "/api/v1/students/guardians/logins"],
      ["post", "/api/v1/students/guardians/logins/sheet"],
      ["get", "/api/v1/staff/usernames/check?username=ravi.verma_12"],
    ] as const;
    for (const [method, path] of gone) {
      const res = await request(app)[method](path).set(auth(s.token)).send({ username: "ravi.verma_12", password: PASSWORD, all: true, logins: [] });
      expect(res.status, `${method} ${path}`).toBe(404);
    }
    expect(await User.countDocuments({ role: "parent" })).toBe(0);
  });

  it("the student's page, the parent lookup and the profile card say nothing about a login", async () => {
    const s = await family();
    await parentOf(s.fatherId);
    expect(s.asha.guardians[0]).not.toHaveProperty("login");
    const page = await request(app).get(`/api/v1/students/${s.asha.id}`).set(auth(s.token));
    expect(page.body.data.guardians[0]).not.toHaveProperty("login");
    const found = await request(app).post("/api/v1/students/guardians/lookup").set(auth(s.token)).send({ mobile: "9000000001" });
    expect(found.body.data.guardian).not.toHaveProperty("login");
    const profile = await request(app).get(`/api/v1/students/${s.asha.id}/profile`).set(auth(s.token));
    expect(profile.body.data.details.map((d: { key: string }) => d.key)).not.toContain("parentLogin");
  });

  it("the API a parent reads stays, for the parent app", async () => {
    const s = await family();
    const { token } = await parentOf(s.fatherId);
    const res = await request(app).get("/api/v1/parent/children").set(auth(token));
    expect(res.status).toBe(200);
    expect(res.body.data.items.map((c: { name: string }) => c.name)).toEqual(["Asha Verma"]);
  });
});
