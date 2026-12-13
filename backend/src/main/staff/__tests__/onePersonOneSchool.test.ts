import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { LOGIN_PASSWORD } from "../../../test/classroom";
import { emailOf, postStaff, postTeacher } from "../../../test/logins";
import { createSchool } from "../../../test/schools";

/**
 * One person, one school at a time (2026-12-13, the owner: schools are independent; names may repeat, but a mobile number or an email of
 * somebody working in one school cannot be added in another until the first makes them inactive). Teachers, staff, drivers and attendants.
 */
const as = (token: string) => ({ Authorization: `Bearer ${token}` });
const teachers = "/api/v1/staff/teachers";
const staff = "/api/v1/staff/members";
const drivers = "/api/v1/transport/drivers";
const post = (token: string, path: string, body: object) => request(app).post(path).set(as(token)).send(body);
const patch = (token: string, path: string, body: object) => request(app).patch(path).set(as(token)).send(body);

const AMIT = { name: "Amit Sharma", mobile: "9812345678", email: "amit.sharma@mail.test" };
const OTHER_MOBILE = "9812345679";

async function twoSchools() {
  return { a: (await createSchool("Alpha School")).token, b: (await createSchool("Beta School")).token };
}

function refused(res: request.Response, path: "mobile" | "email") {
  expect(res.status, JSON.stringify(res.body)).toBe(409);
  expect(res.body.code).toBe("PERSON_IN_OTHER_SCHOOL");
  expect(res.body.details).toEqual([{ path, message: "This person is already onboarded in another school" }]);
  // Which school is nobody else's business.
  expect(JSON.stringify(res.body)).not.toContain("Alpha");
}

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("a person active in one school", () => {
  it("cannot be added to another with the same mobile number or email; the same name alone is fine", async () => {
    const { a, b } = await twoSchools();
    expect((await post(a, teachers, AMIT)).status).toBe(201);
    refused(await post(b, teachers, { name: "Amit Sharma", mobile: AMIT.mobile }), "mobile");
    refused(await post(b, teachers, { name: "Amit Sharma", mobile: OTHER_MOBILE, email: AMIT.email }), "email");
    expect((await post(b, teachers, { name: "Amit Sharma", mobile: OTHER_MOBILE, email: "another.amit@mail.test" })).status).toBe(201);
  });

  it("whatever they are there: teacher, staff or driver", async () => {
    const { a, b } = await twoSchools();
    await post(a, teachers, AMIT);
    refused(await post(b, staff, { name: "Amit", role: "clerk", mobile: AMIT.mobile }), "mobile");
    refused(await post(b, drivers, { name: "Amit", mobile: AMIT.mobile }), "mobile");
    await post(a, staff, { name: "Ravi", role: "clerk", mobile: "9700000001", email: "ravi@mail.test" });
    refused(await post(b, teachers, { name: "Ravi", email: "ravi@mail.test" }), "email");
    await post(a, drivers, { name: "Kishan", mobile: "9700000002" });
    refused(await post(b, teachers, { name: "Kishan", mobile: "9700000002" }), "mobile");
  });

  it("nor by changing somebody's number or email to theirs", async () => {
    const { a, b } = await twoSchools();
    await post(a, teachers, AMIT);
    const teacher = (await post(b, teachers, { name: "Dev", mobile: OTHER_MOBILE })).body.data;
    refused(await patch(b, `${teachers}/${teacher.id}`, { mobile: AMIT.mobile }), "mobile");
    const member = (await post(b, staff, { name: "Neha", role: "clerk", mobile: "9700000003" })).body.data;
    refused(await patch(b, `${staff}/${member.id}`, { email: AMIT.email }), "email");
    const driver = (await post(b, drivers, { name: "Raju", mobile: "9700000004" })).body.data;
    refused(await patch(b, `${drivers}/${driver.id}`, { mobile: AMIT.mobile }), "mobile");
  });
});

describe("once the first school makes them inactive", () => {
  it("the other school adds them, and the first cannot bring them back while they are there", async () => {
    const { a, b } = await twoSchools();
    const teacher = (await post(a, teachers, AMIT)).body.data;
    const driver = (await post(a, drivers, { name: "Kishan", mobile: "9700000002" })).body.data;
    const member = (await post(a, staff, { name: "Ravi", role: "clerk", mobile: "9700000001" })).body.data;
    await patch(a, `${teachers}/${teacher.id}`, { isActive: false });
    await patch(a, `${drivers}/${driver.id}`, { isActive: false });
    await patch(a, `${staff}/${member.id}`, { isActive: false });

    expect((await post(b, teachers, AMIT)).status).toBe(201);
    expect((await post(b, drivers, { name: "Kishan", mobile: "9700000002" })).status).toBe(201);
    expect((await post(b, staff, { name: "Ravi", role: "clerk", mobile: "9700000001" })).status).toBe(201);

    refused(await patch(a, `${teachers}/${teacher.id}`, { isActive: true }), "mobile");
    refused(await patch(a, `${drivers}/${driver.id}`, { isActive: true }), "mobile");
    refused(await patch(a, `${staff}/${member.id}`, { isActive: true }), "mobile");
    // Their old record can still be corrected: they stay inactive.
    expect((await patch(a, `${teachers}/${teacher.id}`, { name: "Amit K Sharma", mobile: AMIT.mobile, email: AMIT.email })).status).toBe(200);
  });

  it("the other school gives them a login on the same email, and the first school can give one again when they return", async () => {
    const { a, b } = await twoSchools();
    const login = { username: "amit.sharma", password: LOGIN_PASSWORD };
    const first = (await postTeacher(a, { name: AMIT.name, mobile: AMIT.mobile, login })).body.data;
    await patch(a, `${teachers}/${first.id}`, { isActive: false });

    const second = await postTeacher(b, { name: AMIT.name, mobile: AMIT.mobile, login: { ...login, password: "N3w@School#1" } });
    expect(second.status, JSON.stringify(second.body)).toBe(201);
    const signIn = await request(app).post("/api/v1/auth/login").send({ email: emailOf("amit.sharma"), password: "N3w@School#1" });
    expect(signIn.status).toBe(200);

    // The first school's record still opens and saves.
    expect((await patch(a, `${teachers}/${first.id}`, { name: "Amit S", email: emailOf("amit.sharma") })).status).toBe(200);

    await patch(b, `${teachers}/${second.body.data.id}`, { isActive: false });
    expect((await patch(a, `${teachers}/${first.id}`, { isActive: true })).status).toBe(200);
    const again = await post(a, `${teachers}/${first.id}/login`, {});
    expect(again.status, JSON.stringify(again.body)).toBe(200);
    expect(again.body.data.login).toMatchObject({ email: emailOf("amit.sharma"), isActive: true, pending: true });
  });

  it("a staff member's login email is freed the same way", async () => {
    const { a, b } = await twoSchools();
    const login = { username: "ravi.kumar", password: LOGIN_PASSWORD };
    const first = (await postStaff(a, { name: "Ravi Kumar", role: "clerk", mobile: "9700000001", login })).body.data;
    await patch(a, `${staff}/${first.id}`, { isActive: false });
    const second = await postStaff(b, { name: "Ravi Kumar", role: "clerk", mobile: "9700000001", login });
    expect(second.status, JSON.stringify(second.body)).toBe(201);
  });
});

describe("a bulk upload", () => {
  it("refuses the row of somebody working elsewhere, and makes nothing for it", async () => {
    const { a, b } = await twoSchools();
    await post(a, teachers, AMIT);
    const res = await post(b, `${teachers}/import`, { rows: [{ row: 2, teacher: { name: "Amit Sharma", mobile: AMIT.mobile }, subjectNames: ["Astronomy"] }] });
    expect(res.body.data.results[0]).toMatchObject({ ok: false, code: "PERSON_IN_OTHER_SCHOOL" });
    const subjects = await request(app).get("/api/v1/subjects").set(as(b));
    expect(JSON.stringify(subjects.body.data)).not.toContain("Astronomy");
  });
});
