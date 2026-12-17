import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import request from "supertest";
import app from "../../../app";
import { env } from "../../../config/env";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { addClass, auth, timetableSchool } from "../../../test/timetable";
import { hashPassword } from "../../../utils/authUtils";
import { Guardian } from "../../students/models/Guardian";
import { Tenant } from "../../tenants/models/Tenant";
import { ALL_TENANTS } from "../../tenants/plugins/tenantScope";
import { User } from "../../users/models/User";
import { ParentOtp } from "../models/ParentOtp";
import { ParentAuthService } from "../services/parentAuth.service";

/**
 * The parent app's sign-in (2026-12-01, the owner): the parent types the mobile number the school registered (father's, mother's or
 * guardian's), gets a code on WhatsApp (as in Medi Arogya) and is signed in. Only a school where a child of theirs studies now can be
 * opened; a number in several such schools chooses one.
 */

const api = "/api/v1/parent-auth";
const FATHER = "9000000001";
const MOTHER = "9000000002";
const UNCLE = "9000000003";

const send = (mobile: string) => request(app).post(`${api}/send-otp`).send({ mobile });
const resend = (mobile: string) => request(app).post(`${api}/resend-otp`).send({ mobile });
const verify = (mobile: string, otp: string, device = "android") => request(app).post(`${api}/verify-otp`).send({ mobile, otp, device });
const choose = (selectionToken: string, tenantId: string, device = "android") => request(app).post(`${api}/select-school`).send({ selectionToken, tenantId, device });
const children = (token: string) => request(app).get("/api/v1/parent/children").set(auth(token));
const refresh = (refreshToken: string) => request(app).post("/api/v1/auth/refresh").send({ refreshToken });
const names = (res: request.Response) => (res.body.data.items as { name: string }[]).map((c) => c.name);

/** Lets the wait between two codes pass. */
const waitedOut = (mobile: string) => ParentOtp.updateOne({ mobile }, { $set: { sentAt: new Date(Date.now() - 61_000) } });
/** A code that is not this one. */
const otherThan = (otp: string) => String((Number(otp) + 1) % 1_000_000).padStart(6, "0");

async function school(name = "Sunrise Public School") {
  const s = await timetableSchool(name);
  const klass = await addClass(s.token, "Class 1");
  return { ...s, classId: klass.id as string };
}
type School = Awaited<ReturnType<typeof school>>;

const parent = (name: string, relation: string, mobile: string, isPrimary = false) => ({ name, relation, mobile, isPrimary });
const RAVI = parent("Ravi Verma", "Father", FATHER, true);

async function admit(s: School, firstName: string, guardians: object[] = [RAVI]) {
  const res = await request(app)
    .post("/api/v1/students")
    .set(auth(s.token))
    .send({
      firstName,
      lastName: "Verma",
      gender: "Female",
      dateOfBirth: "2018-05-14",
      address: { line1: "12 MG Road", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
      previousSchool: { name: "Little Flower School" },
      classId: s.classId,
      sectionId: null,
      guardians,
    });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.data as { id: string; guardians: { id: string }[] };
}
const leaves = (s: School, id: string) => request(app).post("/api/v1/students/deactivate").set(auth(s.token)).send({ ids: [id], reason: "Left the school" });
const comesBack = (s: School, id: string) => request(app).post("/api/v1/students/reactivate").set(auth(s.token)).send({ ids: [id] });

async function codeFor(mobile: string): Promise<string> {
  const res = await send(mobile);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body.data.devOtp as string;
}
const signIn = async (mobile: string) => verify(mobile, await codeFor(mobile));

beforeEach(async () => {
  // Whatever this computer's .env says, a test starts with no fixed code.
  env.parentTestOtp = "";
  env.parentReview.mobile = "";
  env.parentReview.otp = "";
  await seedSuperAdmin();
});
afterEach(() => {
  vi.unstubAllGlobals();
  env.whatsapp.accessToken = "";
  env.whatsapp.phoneNumberId = "";
  (env as { isProduction: boolean }).isProduction = false;
  env.parentTestOtp = "";
  env.parentReview.mobile = "";
  env.parentReview.otp = "";
});

describe("a parent asks for a code", () => {
  it("a father's, a mother's or a guardian's number gets a 6 digit code, however the number is written", async () => {
    const s = await school();
    await admit(s, "Asha", [RAVI, parent("Sita Verma", "Mother", MOTHER), parent("Mohan Verma", "Guardian", UNCLE)]);
    for (const mobile of [FATHER, MOTHER, UNCLE]) {
      const res = await send(mobile);
      expect(res.status, mobile).toBe(200);
      expect(res.body.data).toEqual({ expiresInSeconds: 600, resendAfterSeconds: 60, devOtp: expect.stringMatching(/^\d{6}$/) });
    }
    await waitedOut(MOTHER);
    expect((await send("+91 90000 00002")).status).toBe(200);
    // Only a hash of the code is kept.
    const kept = await ParentOtp.findOne({ mobile: MOTHER }).lean();
    expect(JSON.stringify(kept)).not.toMatch(/"codeHash":"\d{6}"/);
  });

  /**
   * 2026-12-02 (the owner: "ek jaisa message"): the answer never says whether a number is a parent's, or anybody could list the parents of every
   * school. A number nobody registered, one whose children have all left and one of a suspended school are answered like a registered one;
   * only no code reaches them, and no code they were shown (a test server) works.
   */
  it("a number no school has, one whose children have all left, and one of a suspended school are answered like a registered one, and no code works", async () => {
    const s = await school();
    const asha = await admit(s, "Asha");
    const registered = await send(FATHER);
    expect(registered.status).toBe(200);
    await ParentOtp.deleteMany({});

    const unknown = async (mobile: string) => {
      const res = await send(mobile);
      expect(res.status, mobile).toBe(200);
      expect(res.body.code, mobile).toBeUndefined();
      expect(res.body.message, mobile).toBe(registered.body.message);
      expect(Object.keys(res.body.data).sort(), mobile).toEqual(Object.keys(registered.body.data).sort());
      expect(res.body.data).toMatchObject({ expiresInSeconds: 600, resendAfterSeconds: 60 });
      const typed = await verify(mobile, res.body.data.devOtp ?? "123456");
      expect([typed.status, typed.body.code], mobile).toEqual([400, "OTP_INVALID"]);
    };
    await unknown("9888888888");
    await leaves(s, asha.id);
    await unknown(FATHER);
    await comesBack(s, asha.id);
    await Tenant.updateOne({ _id: s.tenantId }, { $set: { isActive: false } });
    await ParentOtp.deleteMany({});
    await unknown(FATHER);
    expect(await User.countDocuments({ role: "parent" })).toBe(0);
  });

  it("a number nobody registered meets the same limits: not again within a minute, resend after a code, no resend before one", async () => {
    const s = await school();
    await admit(s, "Asha");
    const nobody = "9888888888";
    expect((await resend(nobody)).body.code).toBe("OTP_NOT_ASKED");
    expect((await send(nobody)).status).toBe(200);
    for (const ask of [send, resend]) {
      const res = await ask(nobody);
      expect(res.status).toBe(429);
      expect(res.body.code).toBe("OTP_TOO_SOON");
    }
    await waitedOut(nobody);
    expect((await resend(nobody)).status).toBe(200);
    // Five wrong tries lock it, as they lock a registered number's code.
    for (let i = 0; i < 5; i += 1) expect((await verify(nobody, "000000")).body.code).toBe("OTP_INVALID");
    expect((await verify(nobody, "000000")).body.code).toBe("OTP_LOCKED");
  });

  it("a number that is not a mobile number is refused", async () => {
    for (const mobile of ["", "12345", "5000000001", "ravi"]) expect((await send(mobile)).status, mobile).toBe(400);
  });
});

describe("the code signs the parent in", () => {
  it("opens a session; the parent's account is made the first time and used again afterwards, and the number is verified", async () => {
    const s = await school();
    await admit(s, "Asha");
    const res = await signIn(FATHER);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toMatchObject({ chooseSchool: false, user: { name: "Ravi Verma", role: "parent", tenantId: s.tenantId }, tenant: { id: s.tenantId, name: "Sunrise Public School" } });
    expect(names(await children(res.body.data.accessToken))).toEqual(["Asha Verma"]);
    expect((await Guardian.findOne({ tenantId: s.tenantId }).lean())?.mobileVerifiedAt).toBeTruthy();

    const again = await signIn(FATHER);
    expect(again.body.data.user.id).toBe(res.body.data.user.id);
    expect(await User.countDocuments({ role: "parent" })).toBe(1);
  });

  it("uses an account made before (a username and password the school once gave), switching it on", async () => {
    const s = await school();
    const asha = await admit(s, "Asha");
    const old = await User.create({ name: "Ravi", username: "ravi.verma_12", passwordHash: await hashPassword("Sch00l@Parent1"), role: "parent", tenantId: s.tenantId, isActive: false });
    await Guardian.updateOne({ _id: asha.guardians[0].id, tenantId: s.tenantId }, { $set: { userId: old._id } });
    const res = await signIn(FATHER);
    expect(res.status).toBe(200);
    expect(res.body.data.user.id).toBe(old._id.toString());
    expect(await User.countDocuments({ role: "parent" })).toBe(1);
  });

  it("the app's session lasts: it refreshes, says who is signed in, and logout ends it", async () => {
    const s = await school();
    await admit(s, "Asha");
    const session = (await signIn(FATHER)).body.data;
    const me = await request(app).get("/api/v1/auth/me").set(auth(session.accessToken));
    expect(me.body.data.user).toMatchObject({ role: "parent" });
    expect(me.body.data.user.permissions).toContain("child.attendance");
    const next = await refresh(session.refreshToken);
    expect(next.status).toBe(200);
    expect((await children(next.body.data.accessToken)).status).toBe(200);
    await request(app).post("/api/v1/auth/logout").send({ refreshToken: next.body.data.refreshToken });
    expect((await refresh(next.body.data.refreshToken)).status).toBe(401);
  });

  it("is only for the app: a website cannot sign a parent in, and the code is still good for the phone", async () => {
    const s = await school();
    await admit(s, "Asha");
    const otp = await codeFor(FATHER);
    expect((await verify(FATHER, otp, "web")).status).toBe(400);
    expect((await request(app).post(`${api}/verify-otp`).send({ mobile: FATHER, otp })).status).toBe(400);
    expect((await verify(FATHER, otp, "ios")).status).toBe(200);
  });

  it("a wrong code says so; after five wrong ones the code is dead, even typed right", async () => {
    const s = await school();
    await admit(s, "Asha");
    const otp = await codeFor(FATHER);
    for (let i = 0; i < 5; i += 1) {
      const res = await verify(FATHER, otherThan(otp));
      expect(res.status, `try ${i + 1}`).toBe(400);
      expect(res.body.code).toBe("OTP_INVALID");
    }
    const dead = await verify(FATHER, otp);
    expect(dead.status).toBe(429);
    expect(dead.body.code).toBe("OTP_LOCKED");
  });

  it("a code works once, for ten minutes, and a new code kills the one before", async () => {
    const s = await school();
    await admit(s, "Asha");
    const first = await codeFor(FATHER);
    await waitedOut(FATHER);
    const second = (await resend(FATHER)).body.data.devOtp as string;
    if (first !== second) expect((await verify(FATHER, first)).body.code).toBe("OTP_INVALID");
    expect((await verify(FATHER, second)).status).toBe(200);
    expect((await verify(FATHER, second)).body.code).toBe("OTP_EXPIRED");

    const late = await codeFor(FATHER);
    await ParentOtp.updateOne({ mobile: FATHER }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    const res = await verify(FATHER, late);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("OTP_EXPIRED");
  });
});

describe("how often a code can be asked", () => {
  it("not again within a minute", async () => {
    const s = await school();
    await admit(s, "Asha");
    await codeFor(FATHER);
    for (const ask of [send, resend]) {
      const res = await ask(FATHER);
      expect(res.status).toBe(429);
      expect(res.body.code).toBe("OTP_TOO_SOON");
      expect(res.body.message).toMatch(/^Please wait \d+ seconds before asking for another code\.$/);
    }
  });

  it("five times in ten minutes; after that, once the ten minutes are over", async () => {
    const s = await school();
    await admit(s, "Asha");
    for (let i = 0; i < 5; i += 1) {
      await waitedOut(FATHER);
      expect((await send(FATHER)).status, `code ${i + 1}`).toBe(200);
    }
    await waitedOut(FATHER);
    const res = await send(FATHER);
    expect(res.status).toBe(429);
    expect(res.body.code).toBe("OTP_LIMIT");
    await ParentOtp.updateOne({ mobile: FATHER }, { $set: { windowStartedAt: new Date(Date.now() - 11 * 60_000) } });
    expect((await send(FATHER)).status).toBe(200);
  });

  it("resend needs a code asked for first, and two taps at once send one code", async () => {
    const s = await school();
    await admit(s, "Asha");
    const early = await resend(FATHER);
    expect(early.status).toBe(400);
    expect(early.body.code).toBe("OTP_NOT_ASKED");
    const both = await Promise.all([send(FATHER), send(FATHER)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 429]);
  });
});

describe("a number in more than one school", () => {
  async function two() {
    const sunrise = await school();
    const moonrise = await school("Moonrise Public School");
    const asha = await admit(sunrise, "Asha");
    const dev = await admit(moonrise, "Dev", [parent("Ravi Verma", "Father", FATHER, true)]);
    return { sunrise, moonrise, asha, dev };
  }

  it("asks which school, each with its name and the children there; the one chosen signs in, and the choice works once", async () => {
    const s = await two();
    const res = await signIn(FATHER);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.chooseSchool).toBe(true);
    expect(res.body.data).not.toHaveProperty("accessToken");
    expect(res.body.data.schools).toEqual([
      expect.objectContaining({ tenantId: s.moonrise.tenantId, name: "Moonrise Public School", children: ["Dev Verma"] }),
      expect.objectContaining({ tenantId: s.sunrise.tenantId, name: "Sunrise Public School", children: ["Asha Verma"] }),
    ]);
    expect(await User.countDocuments({ role: "parent" })).toBe(0);

    const session = await choose(res.body.data.selectionToken, s.moonrise.tenantId);
    expect(session.status, JSON.stringify(session.body)).toBe(200);
    expect(session.body.data).toMatchObject({ chooseSchool: false, user: { role: "parent", tenantId: s.moonrise.tenantId } });
    expect(names(await children(session.body.data.accessToken))).toEqual(["Dev Verma"]);
    expect((await choose(res.body.data.selectionToken, s.sunrise.tenantId)).body.code).toBe("SELECTION_EXPIRED");
  });

  it("refuses a school that is not on the list, and the choice stays open", async () => {
    const s = await two();
    const other = await school("Starlight Public School");
    const { selectionToken } = (await signIn(FATHER)).body.data;
    const refused = await choose(selectionToken, other.tenantId);
    expect(refused.status).toBe(403);
    expect(refused.body.code).toBe("SCHOOL_NOT_AVAILABLE");
    expect((await choose(selectionToken, "not-an-id")).status).toBe(400);
    expect((await choose(selectionToken, s.sunrise.tenantId, "web")).status).toBe(400);
    expect((await choose(selectionToken, s.sunrise.tenantId)).status).toBe(200);
  });

  it("a school where the child has left is not offered: the other one signs in at once", async () => {
    const s = await two();
    await leaves(s.sunrise, s.asha.id);
    const res = await signIn(FATHER);
    expect(res.body.data).toMatchObject({ chooseSchool: false, user: { tenantId: s.moonrise.tenantId } });
  });

  it("the choice is over after ten minutes, and a school closed meanwhile cannot be chosen", async () => {
    const s = await two();
    const first = (await signIn(FATHER)).body.data.selectionToken as string;
    await leaves(s.sunrise, s.asha.id);
    expect((await choose(first, s.sunrise.tenantId)).body.code).toBe("SCHOOL_NOT_AVAILABLE");
    await ParentOtp.updateOne({ mobile: FATHER }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await choose(first, s.moonrise.tenantId)).body.code).toBe("SELECTION_EXPIRED");
  });
});

describe("a session lasts only while a child studies there", () => {
  it("when the last child leaves, the parent's API and refresh are refused; when a child is back, a new sign-in works", async () => {
    const s = await school();
    const asha = await admit(s, "Asha");
    const session = (await signIn(FATHER)).body.data;
    await leaves(s, asha.id);
    const shut = await children(session.accessToken);
    expect(shut.status).toBe(403);
    expect(shut.body.code).toBe("NO_ACTIVE_CHILD");
    expect((await refresh(session.refreshToken)).status).toBe(401);
    await comesBack(s, asha.id);
    expect((await signIn(FATHER)).status).toBe(200);
  });

  it("a number the school changes signs the old number's phone out", async () => {
    const s = await school();
    const asha = await admit(s, "Asha");
    const session = (await signIn(FATHER)).body.data;
    // A session is over when it began in an earlier second than the change (a token's issue time is in whole seconds).
    await new Promise((r) => setTimeout(r, 1100));
    const changed = await request(app).patch(`/api/v1/students/guardians/${asha.guardians[0].id}`).set(auth(s.token)).send({ mobile: "9000000009" });
    expect(changed.status, JSON.stringify(changed.body)).toBe(200);
    expect((await children(session.accessToken)).status).toBe(401);
    expect((await refresh(session.refreshToken)).status).toBe(401);
    // The old number is no longer a parent's: it is answered as before, but its code opens nothing.
    const old = await send(FATHER);
    expect(old.status).toBe(200);
    expect((await verify(FATHER, old.body.data.devOtp)).status).toBe(400);
    expect((await signIn("9000000009")).status).toBe(200);
    expect(await Guardian.countDocuments({ mobile: "9000000009" }).setOptions(ALL_TENANTS)).toBe(1);
  });
});

describe("the WhatsApp message", () => {
  const configured = () => {
    env.whatsapp.accessToken = "test-token";
    env.whatsapp.phoneNumberId = "1234567890";
  };

  it("goes out on the approved template, and the code is not in the answer", async () => {
    const s = await school();
    await admit(s, "Asha");
    configured();
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ messages: [{ id: "wamid.1" }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await send(FATHER);
    await ParentAuthService.idle();
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ expiresInSeconds: 600, resendAfterSeconds: 60 });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`https://graph.facebook.com/${env.whatsapp.apiVersion}/1234567890/messages`);
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer test-token");
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({ messaging_product: "whatsapp", to: "919000000001", type: "template", template: { name: "otp_verification", language: { code: "en" } } });
    const [inBody, inButton] = body.template.components;
    const code = inBody.parameters[0].text as string;
    expect(code).toMatch(/^\d{6}$/);
    expect(inButton).toEqual({ type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] });
    expect((await verify(FATHER, code)).status).toBe(200);
  });

  it("is not sent to a number nobody registered, yet the answer is the same", async () => {
    const s = await school();
    await admit(s, "Asha");
    configured();
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ messages: [{ id: "wamid.1" }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await send("9888888888");
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ expiresInSeconds: 600, resendAfterSeconds: 60 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  // 2026-12-17 (code review): the answer must not wait for WhatsApp or say it failed, or it would tell a registered number from the others.
  it("that cannot be sent gives the very same answer, leaves no code behind, and can be asked again at once", async () => {
    const s = await school();
    await admit(s, "Asha");
    configured();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: { message: "template not found" } }), { status: 404 })));
    const res = await send(FATHER);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ expiresInSeconds: 600, resendAfterSeconds: 60 });
    await ParentAuthService.idle();
    const kept = await ParentOtp.findOne({ mobile: FATHER }).lean();
    expect(kept?.codeHash ?? null).toBeNull();
    expect(kept?.sends).toBe(0);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
    expect((await send(FATHER)).status).toBe(200);
  });

  it("is not waited for: the answer comes before WhatsApp has answered", async () => {
    const s = await school();
    await admit(s, "Asha");
    configured();
    let release: () => void = () => undefined;
    const slow = vi.fn(() => new Promise<Response>((resolve) => (release = () => resolve(new Response("{}", { status: 200 })))));
    vi.stubGlobal("fetch", slow);
    const res = await send(FATHER);
    expect(res.status).toBe(200);
    expect(slow).toHaveBeenCalledTimes(1);
    release();
    await ParentAuthService.idle();
  });

  it("a failure that comes late does not take away a code asked for since", async () => {
    const s = await school();
    await admit(s, "Asha");
    configured();
    let fail: () => void = () => undefined;
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((resolve) => (fail = () => resolve(new Response("{}", { status: 404 }))))));
    expect((await send(FATHER)).status).toBe(200);
    await waitedOut(FATHER);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
    expect((await resend(FATHER)).status).toBe(200);
    fail();
    await ParentAuthService.idle();
    expect((await ParentOtp.findOne({ mobile: FATHER }).lean())?.codeHash).toEqual(expect.any(String));
  });

  it("without WhatsApp set up, a live server sends no code and shows none", async () => {
    const s = await school();
    await admit(s, "Asha");
    (env as { isProduction: boolean }).isProduction = true;
    const res = await send(FATHER);
    expect(res.status).toBe(503);
    expect(res.body.code).toBe("OTP_UNAVAILABLE");
    expect(JSON.stringify(res.body)).not.toMatch(/\d{6}/);
  });
});

/** 2026-12-14 (the owner): until WhatsApp is set up, a fixed code (PARENT_TEST_OTP, say 000000) signs in, to try the app. */
describe("the fixed code for trying the app", () => {
  it("is the code of a registered number, nothing is sent on WhatsApp, and it signs in", async () => {
    const s = await school();
    await admit(s, "Asha");
    env.parentTestOtp = "000000";
    env.whatsapp.accessToken = "token";
    env.whatsapp.phoneNumberId = "123";
    const whatsapp = vi.fn();
    vi.stubGlobal("fetch", whatsapp);
    expect(await codeFor(FATHER)).toBe("000000");
    expect(whatsapp).not.toHaveBeenCalled();
    const res = await verify(FATHER, "000000");
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(names(await children(res.body.data.accessToken))).toEqual(["Asha Verma"]);
  });

  it("opens nothing for a number no school has, which is answered the same, or without a code asked for", async () => {
    const s = await school();
    await admit(s, "Asha");
    env.parentTestOtp = "000000";
    expect((await verify(FATHER, "000000")).status).toBe(400);
    expect(await codeFor("9888888888")).toBe("000000");
    const typed = await verify("9888888888", "000000");
    expect([typed.status, typed.body.code]).toEqual([400, "OTP_INVALID"]);
  });

  it("is never used on a live server", async () => {
    const s = await school();
    await admit(s, "Asha");
    env.parentTestOtp = "000000";
    env.whatsapp.accessToken = "token";
    env.whatsapp.phoneNumberId = "123";
    (env as { isProduction: boolean }).isProduction = true;
    const whatsapp = vi.fn(async () => new Response(JSON.stringify({ messages: [{ id: "m" }] }), { status: 200 }));
    vi.stubGlobal("fetch", whatsapp);
    const res = await send(FATHER);
    await ParentAuthService.idle();
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.devOtp).toBeUndefined();
    expect(whatsapp).toHaveBeenCalledTimes(1);
  });
});

/** The Play Store reviewer cannot receive our WhatsApp: one demo number has a fixed code, also on the live server. */
describe("the store reviewer's demo number", () => {
  const REVIEW = "246810";
  const live = () => {
    (env as { isProduction: boolean }).isProduction = true;
    env.parentReview.mobile = FATHER;
    env.parentReview.otp = REVIEW;
  };

  it("signs in with the fixed code on a live server, with nothing sent and the code never in the answer", async () => {
    const s = await school();
    await admit(s, "Asha");
    live();
    const sent = vi.fn();
    vi.stubGlobal("fetch", sent);
    const res = await send(FATHER);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toEqual({ expiresInSeconds: 600, resendAfterSeconds: 60 });
    expect(sent).not.toHaveBeenCalled();
    const wrong = await verify(FATHER, "000000");
    expect([wrong.status, wrong.body.code]).toEqual([400, "OTP_INVALID"]);
    const ok = await verify(FATHER, REVIEW);
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body.data.accessToken).toEqual(expect.any(String));
  });

  it("is only for that number: another parent on the live server gets no fixed code", async () => {
    const s = await school();
    await admit(s, "Asha", [RAVI, parent("Sita Verma", "Mother", MOTHER)]);
    live();
    // No WhatsApp on this server, so any other number cannot be sent a code.
    const other = await send(MOTHER);
    expect([other.status, other.body.code]).toEqual([503, "OTP_UNAVAILABLE"]);
    const tried = await verify(MOTHER, REVIEW);
    expect(tried.status).toBe(400);
  });

  it("is off unless both the number and the code are set", async () => {
    const s = await school();
    await admit(s, "Asha");
    live();
    env.parentReview.otp = "";
    const res = await send(FATHER);
    expect([res.status, res.body.code]).toEqual([503, "OTP_UNAVAILABLE"]);
  });
});
