import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import app from "../../../app";
import { env } from "../../../config/env";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { addColleague, createSchool, PASSWORD } from "../../../test/schools";
import { User } from "../../users/models/User";

/**
 * An attacker's view of the API (security review, 2026-12-02). Each case is something a hostile caller would try; the expectation is the
 * SAFE answer. A case that fails is a finding.
 */

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const api = "/api/v1";
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("forged and misused tokens", () => {
  it("refuses an unsigned (alg: none) token claiming to be the super admin", async () => {
    const admin = await User.findOne({ role: "super_admin" }).lean();
    const forged = `${b64({ alg: "none", typ: "JWT" })}.${b64({ userId: String(admin!._id), role: "super_admin", tenantId: null, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 600 })}.`;
    expect((await request(app).get(`${api}/auth/me`).set(bearer(forged))).status).toBe(401);
  });

  it("refuses a token signed with a guessed secret", async () => {
    const admin = await User.findOne({ role: "super_admin" }).lean();
    for (const secret of ["secret", "jwt_secret", env.refreshTokenSecret, "dev-only-insecure-access-secret-change-me"]) {
      const forged = jwt.sign({ userId: String(admin!._id), role: "super_admin", tenantId: null }, secret, { expiresIn: "10m" });
      expect((await request(app).get(`${api}/auth/me`).set(bearer(forged))).status).toBe(401);
    }
  });

  it("refuses a token signed with another algorithm (HS512 with the right secret is fine, RS256 / none never)", async () => {
    const admin = await User.findOne({ role: "super_admin" }).lean();
    const rs = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ userId: String(admin!._id), role: "super_admin" })}.AAAA`;
    expect((await request(app).get(`${api}/auth/me`).set(bearer(rs))).status).toBe(401);
  });

  it("refuses a refresh token used as an access token", async () => {
    const login = await request(app).post(`${api}/auth/login`).send({ email: "superadmin@example.com", password: "Admin@123" });
    expect((await request(app).get(`${api}/auth/me`).set(bearer(login.body.data.refreshToken))).status).toBe(401);
  });

  it("refuses an access token sent as a refresh token", async () => {
    const login = await request(app).post(`${api}/auth/login`).send({ email: "superadmin@example.com", password: "Admin@123" });
    expect((await request(app).post(`${api}/auth/refresh`).send({ refreshToken: login.body.data.accessToken })).status).toBe(401);
  });

  it("does not trust a role or school written into the token: they come from the database", async () => {
    const school = await createSchool("Trust Issues School");
    const teacher = await addColleague(school.tenantId, "teacher");
    const payload = jwt.decode(teacher) as { userId: string };
    // Same user, same real secret (the best an insider could ever do), but a token that CLAIMS super_admin.
    const lying = jwt.sign({ userId: payload.userId, role: "super_admin", tenantId: null }, env.jwtSecret, { expiresIn: "10m" });
    const res = await request(app).get(`${api}/tenants`).set(bearer(lying));
    expect(res.status).toBe(403);
  });

  it("refuses an expired token", async () => {
    const admin = await User.findOne({ role: "super_admin" }).lean();
    const old = jwt.sign({ userId: String(admin!._id), role: "super_admin", tenantId: null }, env.jwtSecret, { expiresIn: -10 });
    expect((await request(app).get(`${api}/auth/me`).set(bearer(old))).status).toBe(401);
  });

  it("ends an access token when the account is switched off, without waiting for it to expire", async () => {
    const school = await createSchool("Switch Off School");
    const teacher = await addColleague(school.tenantId, "teacher");
    await User.updateOne({ _id: (jwt.decode(teacher) as { userId: string }).userId }, { $set: { isActive: false } });
    expect((await request(app).get(`${api}/auth/me`).set(bearer(teacher))).status).toBe(403);
  });

  it("an access token stops working when the user signs out", async () => {
    const login = await request(app).post(`${api}/auth/login`).send({ email: "superadmin@example.com", password: "Admin@123" });
    const { accessToken, refreshToken } = login.body.data;
    await request(app).post(`${api}/auth/logout`).send({ refreshToken });
    expect((await request(app).get(`${api}/auth/me`).set(bearer(accessToken))).status).toBe(401);
  });
});

describe("operator and prototype injection", () => {
  it("login: an object instead of a string is a 400, never a query", async () => {
    const bodies = [
      { identifier: { $ne: null }, password: { $ne: null } },
      { email: { $gt: "" }, password: "x" },
      { identifier: ["a@b.co"], password: "x" },
      { identifier: "a@b.co", password: { $regex: ".*" } },
    ];
    for (const body of bodies) expect((await request(app).post(`${api}/auth/login`).send(body)).status).toBe(400);
  });

  it("reset-password / invite / otp endpoints refuse operator objects for the token", async () => {
    for (const path of ["auth/reset-password", "auth/accept-invite", "auth/invite/check", "auth/login-invite/check", "parent-auth/verify-otp", "parent-auth/select-school"]) {
      const res = await request(app).post(`${api}/${path}`).send({ token: { $ne: "" }, mobile: { $ne: "" }, otp: { $ne: "" }, selectionToken: { $ne: "" }, newPassword: "Abcdef1!x" });
      expect(res.status, path).toBe(400);
    }
  });

  it("__proto__ in a body does not change how the server behaves afterwards", async () => {
    await request(app).post(`${api}/auth/login`).set("Content-Type", "application/json").send('{"__proto__":{"isAdmin":true,"role":"super_admin"},"email":"a@b.co","password":"x"}');
    expect(({} as Record<string, unknown>).isAdmin).toBeUndefined();
    const school = await createSchool("Proto School");
    const teacher = await addColleague(school.tenantId, "teacher");
    expect((await request(app).get(`${api}/tenants`).set(bearer(teacher))).status).toBe(403);
  });

  it("sign-up ignores fields the form does not have (role, tenant, approval)", async () => {
    const res = await request(app).post(`${api}/auth/signup`).send({ schoolName: "Sneaky School", email: "sneaky@sneaky.example", role: "super_admin", approvalStatus: "approved", isActive: true, tenantId: "507f1f77bcf86cd799439011" });
    expect([200, 201, 202]).toContain(res.status);
    const user = await User.findOne({ email: "sneaky@sneaky.example" }).lean();
    expect(user?.role ?? "school_admin").not.toBe("super_admin");
  });

  it("sign-up cannot make the platform's mail say something of the sender's choosing: no web address, markup or new line in the school's name", async () => {
    for (const schoolName of ["Pay now at http://evil.example/pay", "Visit www.evil.example today", "Win a prize <b>now</b>", "Real School\r\nBcc: victim@example.com"]) {
      const res = await request(app).post(`${api}/auth/signup`).send({ schoolName, email: "victim@example.com" });
      expect(res.status, schoolName).toBe(400);
    }
    expect((await request(app).post(`${api}/auth/signup`).send({ schoolName: "St. Mary's Convent School (CBSE)", email: "real@school.example" })).status).toBeLessThan(300);
  });
});

describe("one school against another, by the headers a client may send", () => {
  it("a school admin cannot move to another school's medium with X-School-Medium", async () => {
    const a = await createSchool("Alpha Attack School");
    const b = await createSchool("Bravo Victim School");
    const res = await request(app).get(`${api}/academics/classes`).set({ ...bearer(a.token), "X-School-Medium": b.tenantId });
    expect(res.status).toBe(403);
  });

  it("a teacher cannot move to a school they do not teach in", async () => {
    const a = await createSchool("Alpha Teach School");
    const b = await createSchool("Bravo Teach School");
    const teacher = await addColleague(a.tenantId, "teacher");
    const res = await request(app).get(`${api}/academics/classes`).set({ ...bearer(teacher), "X-School-Medium": b.tenantId });
    expect(res.status).toBe(403);
  });

  it("a teacher cannot use the school admin's routes", async () => {
    const a = await createSchool("Role School");
    const teacher = await addColleague(a.tenantId, "teacher");
    const res = await request(app).post(`${api}/academics/classes`).set(bearer(teacher)).send({ name: "Class 9" });
    expect(res.status).toBe(403);
  });

  it("another school's id in the path is a 404, not that school's record", async () => {
    const a = await createSchool("Alpha Path School");
    const b = await createSchool("Bravo Path School");
    const made = await request(app).post(`${api}/subjects`).set(bearer(b.token)).send({ name: "Secret Subject", code: "SEC" });
    expect(made.status).toBeLessThan(300);
    const id = made.body.data?.id ?? made.body.data?._id;
    expect(id).toBeTruthy();
    const res = await request(app).get(`${api}/subjects/${id}`).set(bearer(a.token));
    expect([403, 404]).toContain(res.status);
  });
});

describe("hardening of the server itself", () => {
  it("does not announce what it runs on, and sends the usual protective headers", async () => {
    const res = await request(app).get("/health");
    expect(res.headers["x-powered-by"]).toBeUndefined();
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["strict-transport-security"]).toBeDefined();
    expect(res.headers["x-frame-options"]).toBeDefined();
  });

  it("answers a stranger's origin without allowing it (CORS)", async () => {
    const res = await request(app).get("/health").set("Origin", "https://evil.example");
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
    const pre = await request(app).options(`${api}/auth/login`).set({ Origin: "https://evil.example", "Access-Control-Request-Method": "POST" });
    expect(pre.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("a malformed or oversized body is a clean 4xx with no stack or internals", async () => {
    const bad = await request(app).post(`${api}/auth/login`).set("Content-Type", "application/json").send("{not json");
    expect(bad.status).toBe(400);
    expect(JSON.stringify(bad.body)).not.toMatch(/at .*\.ts|node_modules|SyntaxError/);
    const big = await request(app).post(`${api}/auth/login`).send({ email: "a@b.co", password: "x".repeat(2 * 1024 * 1024) });
    expect(big.status).toBe(413);
  });

  it("does not say which environment it is running in on the public health check", async () => {
    const res = await request(app).get("/health");
    expect(res.body.env).toBeUndefined();
  });

  it("login answers the same for an unknown account and a wrong password", async () => {
    const school = await createSchool("Enum School");
    const unknown = await request(app).post(`${api}/auth/login`).send({ email: "nobody@nowhere.example", password: PASSWORD });
    const wrong = await request(app).post(`${api}/auth/login`).send({ email: `school_admin@enumschool.example`, password: "Wrong@pass1" });
    expect(unknown.status).toBe(wrong.status);
    expect(unknown.body).toEqual(wrong.body);
    expect(school.tenantId).toBeTruthy();
  });

  it("forgot-password answers the same for a known and an unknown email", async () => {
    await createSchool("Forgot School");
    const known = await request(app).post(`${api}/auth/forgot-password`).send({ email: "school_admin@forgotschool.example" });
    const unknown = await request(app).post(`${api}/auth/forgot-password`).send({ email: "ghost@nowhere.example" });
    expect(known.status).toBe(unknown.status);
    expect(known.body).toEqual(unknown.body);
  });

  it("the tracking link answers the same for every kind of wrong link", async () => {
    const links = ["", "garbage", "507f1f77bcf86cd799439011.secret", "507f1f77bcf86cd799439011.", ".secret", "a.b.c", "x".repeat(3000)];
    const answers = new Set<string>();
    for (const link of links) {
      const res = await request(app).post(`${api}/transport/tracking/session`).set("X-Tracking-Link", link);
      answers.add(`${res.status}:${res.body.code}`);
    }
    expect([...answers]).toEqual(["401:TRACKING_KEY_INVALID"]);
  });
});

describe("guessing passwords (rate limits switched on)", () => {
  beforeEach(() => {
    process.env.DISABLE_RATE_LIMIT = "0";
  });
  afterEach(() => {
    process.env.DISABLE_RATE_LIMIT = "1";
  });

  it("locks one account's guesses, however the address is spelled", async () => {
    await createSchool("Guess School");
    const spellings = ["school_admin@guessschool.example", " SCHOOL_ADMIN@guessschool.example ", "School_Admin@GuessSchool.example"];
    let blockedAt = 0;
    for (let i = 1; i <= 12; i += 1) {
      const res = await request(app).post(`${api}/auth/login`).send({ email: spellings[i % 3], password: `Wrong@pass${i}` });
      if (res.status === 429) {
        blockedAt = i;
        break;
      }
    }
    expect(blockedAt).toBeGreaterThan(0);
    expect(blockedAt).toBeLessThanOrEqual(env.loginRateLimitMax + 1);
  });

  it("a spoofed X-Forwarded-For does not give a fresh allowance", async () => {
    await createSchool("Spoof School");
    let blocked = false;
    for (let i = 1; i <= 12; i += 1) {
      const res = await request(app).post(`${api}/auth/login`).set("X-Forwarded-For", `10.0.0.${i}`).send({ email: "school_admin@spoofschool.example", password: `Wrong@pass${i}` });
      if (res.status === 429) blocked = true;
    }
    expect(blocked).toBe(true);
  });

  it("guessing many different accounts from one place is stopped too (password spraying)", async () => {
    let blocked = false;
    for (let i = 1; i <= env.loginRateLimitMax * 3 + 3; i += 1) {
      const res = await request(app).post(`${api}/auth/login`).send({ email: `victim${i}@spray.example`, password: "Spring@2026" });
      if (res.status === 429) blocked = true;
    }
    expect(blocked).toBe(true);
  });
});
