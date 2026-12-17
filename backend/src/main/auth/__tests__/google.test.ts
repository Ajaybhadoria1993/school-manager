import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateKeyPairSync } from "crypto";
import request from "supertest";
import jwt from "jsonwebtoken";

vi.mock("../../../utils/email", () => ({ sendEmail: vi.fn(async () => ({ delivered: true })), verifySmtp: vi.fn() }));

import app from "../../../app";
import { env } from "../../../config/env";
import { hashPassword } from "../../../utils/authUtils";
import { Tenant } from "../../tenants/models/Tenant";
import { createTenant } from "../../tenants/services/tenantFactory";
import { User } from "../../users/models/User";
import { forgetGoogleKeys } from "../services/googleIdentity";

const CLIENT_ID = "test-client.apps.googleusercontent.com";
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const other = generateKeyPairSync("rsa", { modulusLength: 2048 });

function credential(claims: Record<string, unknown> = {}, options: jwt.SignOptions = {}, key = privateKey) {
  return jwt.sign({ email: "principal@gmail.com", email_verified: true, name: "Meena Rao", ...claims }, key, {
    algorithm: "RS256",
    keyid: "k1",
    audience: CLIENT_ID,
    issuer: "https://accounts.google.com",
    expiresIn: "5m",
    ...options,
  });
}

const signIn = (token: string) => request(app).post("/api/v1/auth/google").send({ credential: token });
const signUp = (token: string, schoolName = "Sunrise Public School") =>
  request(app).post("/api/v1/auth/google/signup").send({ credential: token, schoolName });

/** Google's certificates and Cloudflare's answer, without the network. */
let captchaPasses = true;
beforeEach(() => {
  env.googleClientId = CLIENT_ID;
  captchaPasses = true;
  forgetGoogleKeys();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) =>
      String(url).includes("siteverify")
        ? Response.json({ success: captchaPasses })
        : Response.json({ keys: [{ ...publicKey.export({ format: "jwk" }), kid: "k1" }] })
    )
  );
});

afterEach(() => {
  env.googleClientId = "";
  env.turnstileSecretKey = "";
  vi.unstubAllGlobals();
});

async function createPerson(overrides: Record<string, unknown> = {}) {
  const school = await createTenant({ name: "Old School", contactEmail: "office@old.in", approvalStatus: "approved", source: "signup" });
  return User.create({
    name: "Person",
    email: "principal@gmail.com",
    passwordHash: await hashPassword("Passw0rd@1"),
    role: "school_admin",
    tenantId: school._id,
    ...overrides,
  });
}

describe("POST /auth/google", () => {
  it("signs in the account that has the Google email", async () => {
    await createPerson();
    const res = await signIn(credential({ email: "Principal@Gmail.com" }));
    expect(res.status).toBe(200);
    expect(res.body.data.user.email).toBe("principal@gmail.com");
    expect(res.body.data.accessToken).toBeTruthy();
    expect(res.body.data.refreshToken).toBeTruthy();
  });

  it("finishes a pending invitation", async () => {
    const teacher = await createPerson({ role: "teacher", invitePending: true });
    const res = await signIn(credential());
    expect(res.status).toBe(200);
    const saved = await User.findById(teacher._id).lean();
    expect(saved?.invitePending).toBeUndefined();
    expect(saved?.emailVerifiedAt).toBeTruthy();
  });

  it("creates nothing for an email with no account", async () => {
    const res = await signIn(credential());
    expect(res.status).toBe(401);
    expect(res.body.code).toBe("GOOGLE_NO_ACCOUNT");
    expect(await User.countDocuments()).toBe(0);
  });

  it("refuses a parent, a disabled account and a suspended school", async () => {
    const person = await createPerson({ role: "parent" });
    expect((await signIn(credential())).body.code).toBe("GOOGLE_NO_ACCOUNT");

    await User.updateOne({ _id: person._id }, { role: "teacher", isActive: false });
    expect((await signIn(credential())).body.code).toBe("ACCOUNT_DISABLED");

    await User.updateOne({ _id: person._id }, { isActive: true });
    await Tenant.updateOne({ _id: person.tenantId }, { isActive: false });
    expect((await signIn(credential())).body.code).toBe("TENANT_INACTIVE");
  });

  it.each([
    ["another app's token", () => credential({}, { audience: "someone-else" })],
    ["another issuer", () => credential({}, { issuer: "https://evil.example" })],
    ["an expired token", () => credential({}, { expiresIn: -10 })],
    ["a forged signature", () => credential({}, {}, other.privateKey)],
    ["an unverified email", () => credential({ email_verified: false })],
    ["not a token", () => "hello"],
  ])("refuses %s", async (_what, make) => {
    await createPerson();
    const res = await signIn(make());
    expect(res.status).toBe(401);
    expect(res.body.code).toBe("GOOGLE_TOKEN_INVALID");
  });

  it("trusts a non-Gmail address only from Google Workspace", async () => {
    await createPerson({ email: "head@school.in" });
    expect((await signIn(credential({ email: "head@school.in" }))).body.code).toBe("GOOGLE_EMAIL_NOT_AUTHORITATIVE");
    expect((await signIn(credential({ email: "head@school.in", hd: "school.in" }))).status).toBe(200);
  });

  it("is off without a client ID", async () => {
    env.googleClientId = "";
    expect((await signIn(credential())).body.code).toBe("GOOGLE_NOT_CONFIGURED");
  });
});

describe("POST /auth/google/signup", () => {
  it("creates the school and its administrator and signs them in", async () => {
    const res = await signUp(credential());
    expect(res.status).toBe(201);
    expect(res.body.data.user).toMatchObject({ name: "Meena Rao", email: "principal@gmail.com", role: "school_admin" });
    expect(res.body.data.tenant.approvalStatus).toBe("onboarding");
    expect(await Tenant.countDocuments()).toBe(1);
  });

  it("refuses an email that already has an account, and makes no second school", async () => {
    await createPerson();
    const res = await signUp(credential());
    expect(res.body.code).toBe("ALREADY_REGISTERED");
    expect(await Tenant.countDocuments()).toBe(1);
  });

  it("refuses a school name that is taken", async () => {
    await createTenant({ name: "Sunrise Public School", contactEmail: "a@b.in", approvalStatus: "approved", source: "signup" });
    expect((await signUp(credential())).body.code).toBe("SCHOOL_EXISTS");
    expect(await User.countDocuments()).toBe(0);
  });
});

describe("captcha", () => {
  const WEB = "http://localhost:3000";
  const signup = () => request(app).post("/api/v1/auth/signup").send({ schoolName: "Sunrise School", email: "a@b.in" });
  const login = () => request(app).post("/api/v1/auth/login").send({ identifier: "principal@gmail.com", password: "Passw0rd@1" });

  beforeEach(async () => {
    env.turnstileSecretKey = "secret";
    await createPerson();
  });

  it("is asked for on sign-up, with or without an Origin", async () => {
    expect((await signup()).body.code).toBe("CAPTCHA_REQUIRED");
    expect((await signup().set("Origin", WEB)).body.code).toBe("CAPTCHA_REQUIRED");
    expect((await signup().set("x-captcha-token", "ok")).status).toBe(200);
  });

  it("is asked for when a browser signs in, and a wrong answer is refused", async () => {
    expect((await login().set("Origin", WEB)).body.code).toBe("CAPTCHA_REQUIRED");
    expect((await login().set("Origin", WEB).set("x-captcha-token", "ok")).status).toBe(200);
    captchaPasses = false;
    expect((await login().set("Origin", WEB).set("x-captcha-token", "bad")).body.code).toBe("CAPTCHA_FAILED");
  });

  it("lets the mobile app (no Origin) sign in and ask for a reset without it", async () => {
    expect((await login()).status).toBe(200);
    expect((await request(app).post("/api/v1/auth/forgot-password").send({ email: "a@b.in" })).status).toBe(200);
  });

  describe("with APP_CLIENT_KEY set", () => {
    beforeEach(() => {
      env.appClientKey = "app-key-1234567890";
    });
    afterEach(() => {
      env.appClientKey = "";
    });

    it("lets the app in only with its key: a script that just leaves the Origin out is asked for the captcha", async () => {
      expect((await login()).body.code).toBe("CAPTCHA_REQUIRED");
      expect((await login().set("x-app-key", "wrong-key-0987654321")).body.code).toBe("CAPTCHA_REQUIRED");
      expect((await login().set("x-app-key", "short")).body.code).toBe("CAPTCHA_REQUIRED");
      expect((await request(app).post("/api/v1/auth/forgot-password").send({ email: "a@b.in" })).body.code).toBe("CAPTCHA_REQUIRED");

      expect((await login().set("x-app-key", "app-key-1234567890")).status).toBe(200);
      expect((await request(app).post("/api/v1/auth/forgot-password").set("x-app-key", "app-key-1234567890").send({ email: "a@b.in" })).status).toBe(200);
    });

    it("does not change what a browser does, and the key is no way past the sign-up captcha", async () => {
      expect((await login().set("Origin", WEB).set("x-app-key", "app-key-1234567890")).body.code).toBe("CAPTCHA_REQUIRED");
      expect((await signup().set("x-app-key", "app-key-1234567890")).body.code).toBe("CAPTCHA_REQUIRED");
      expect((await login().set("Origin", WEB).set("x-captcha-token", "ok")).status).toBe(200);
    });
  });
});
