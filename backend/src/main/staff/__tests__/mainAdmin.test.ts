import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../../../app";
import { createSchool } from "../../../test/schools";
import { emailOf, postStaff, postTeacher } from "../../../test/logins";
import { User } from "../../users/models/User";

/**
 * The main admin (2026-12-20, the owner): the one school admin stays the top whatever their own post is, so a "Director" admin adds other
 * Directors. Only the admin switches a person of the Staff list off or on, also from the Teacher page. When a school has more than one of a
 * post, each is shown with their number ("Director 2 of 3").
 */

const PASSWORD = "Sch00l@Lead";
const as = (token: string) => ({ Authorization: `Bearer ${token}` });
const get = (token: string, path: string) => request(app).get(`/api/v1${path}`).set(as(token));
const patch = (token: string, path: string, body: object) => request(app).patch(`/api/v1${path}`).set(as(token)).send(body);

async function adminWhoIs(name: string, designation: string) {
  const school = await createSchool(name);
  await User.updateMany({ role: "school_admin", tenantId: school.tenantId }, { $set: { designation } });
  return school;
}

/** A name is letters only: the username with its digits written as letters. */
const nameOf = (username: string) => `Person ${username.replace(/\d/g, (d) => "abcdefghij"[Number(d)])}`;

async function add(token: string, username: string, role: string, extra: object = {}) {
  const res = await postStaff(token, { name: nameOf(username), role, login: { username, password: PASSWORD }, ...extra });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.data as { id: string };
}

async function signIn(username: string) {
  const res = await request(app).post("/api/v1/auth/login").send({ email: emailOf(username), password: PASSWORD });
  expect(res.status).toBe(200);
  return { token: res.body.data.accessToken as string, user: res.body.data.user as { role: string; roleLabel: string | null } };
}

describe("the main admin is above every post", () => {
  it("a Director admin adds another Director, a Chairman and an Owner", async () => {
    const school = await adminWhoIs("Main One", "Director");
    for (const role of ["director", "chairman", "owner"]) await add(school.token, `m1${role}`, role, { access: { full: true } });

    const options = await get(school.token, "/staff/members/leader-options");
    expect(options.body.data.adminPost).toBe("Director");
    expect(options.body.data.roles.map((r: { key: string; above: boolean }) => [r.key, r.above])).toEqual([
      ["owner", true],
      ["chairman", true],
      ["director", false],
      ["principal", false],
      ["vice_principal", false],
    ]);
  });

  it("a Director who is not the admin still cannot add a Director", async () => {
    const school = await adminWhoIs("Main Two", "Director");
    await add(school.token, "m2director", "director", { access: { full: true } });
    const director = await signIn("m2director");

    const res = await postStaff(director.token, { name: "Another One", role: "director", access: { full: true } });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("ROLE_ABOVE_YOU");
    const owner = await postStaff(director.token, { name: "The Owner", role: "owner", access: { full: true } });
    expect(owner.body.message).toBe("Only someone above an Owner can add one.");
    const options = await get(director.token, "/staff/members/leader-options");
    expect(options.body.data.adminPost).toBeNull();
  });
});

describe("who switches a staff member off or on", () => {
  it("a Director with full access switches the staff, the admin alone switches the people who run the school", async () => {
    const school = await adminWhoIs("Main Three", "Principal");
    await add(school.token, "m3director", "director", { access: { full: true } });
    const clerk = await add(school.token, "m3clerk", "clerk");
    const principal = await add(school.token, "m3second", "principal", { access: { full: true } });
    const director = await signIn("m3director");

    // A Principal is below a Director, so theirs to change, yet not theirs to switch off.
    const res = await patch(director.token, `/staff/members/${principal.id}`, { isActive: false });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("ONLY_ADMIN");
    expect((await patch(director.token, `/staff/members/${principal.id}`, { name: "New Name" })).status).toBe(200);
    expect((await patch(director.token, `/staff/members/${clerk.id}`, { isActive: false })).status).toBe(200);
    expect((await patch(director.token, `/staff/members/${clerk.id}`, { isActive: true })).status).toBe(200);
  });

  it("the Teacher page does not get around it; a teacher who is not on the Staff list is as before", async () => {
    // (A teaching leader: the admin's alone to switch off.)
    const school = await adminWhoIs("Main Four", "Owner");
    await add(school.token, "m4principal", "principal", { access: { full: true } });
    await add(school.token, "m4director", "director", { access: { full: true }, alsoTeacher: true });
    const plain = await postTeacher(school.token, { name: "Plain Teacher", mobile: "9812345670" });
    expect(plain.status, JSON.stringify(plain.body)).toBe(201);
    await add(school.token, "m4chairman", "chairman", { access: { full: true } });
    const principal = await signIn("m4principal");
    const chairman = await signIn("m4chairman");

    const teachers = (await get(school.token, "/staff/teachers?status=active")).body.data.items as { id: string; name: string }[];
    const leader = teachers.find((t) => t.name === nameOf("m4director"))!;
    expect((await get(principal.token, `/staff/teachers/${leader.id}`)).body.data.onStaff).toBe(true);
    expect((await get(principal.token, `/staff/teachers/${plain.body.data.id}`)).body.data.onStaff).toBeUndefined();

    // Below them: not theirs to change at all. Above them: still not theirs to switch off.
    expect((await patch(principal.token, `/staff/teachers/${leader.id}`, { isActive: false })).body.code).toBe("ROLE_ABOVE_YOU");
    const refused = await patch(chairman.token, `/staff/teachers/${leader.id}`, { isActive: false });
    expect(refused.status).toBe(403);
    expect(refused.body.code).toBe("ONLY_ADMIN");

    expect((await patch(principal.token, `/staff/teachers/${plain.body.data.id}`, { isActive: false })).status).toBe(200);
    expect((await patch(school.token, `/staff/teachers/${leader.id}`, { isActive: false })).status).toBe(200);
  });
});

describe("more than one of a post", () => {
  it("numbers them, the admin first, on the list and in their own session", async () => {
    const school = await adminWhoIs("Main Five", "Director");
    await add(school.token, "m5second", "director", { access: { full: true } });
    const third = await add(school.token, "m5third", "director", { access: { full: true } });
    await add(school.token, "m5principal", "principal", { access: { full: true } });

    const list = async () =>
      Object.fromEntries(
        ((await get(school.token, "/staff/members?status=all")).body.data.items as { name: string; postNumber: unknown }[]).map((m) => [m.name, m.postNumber])
      );
    expect(await list()).toEqual({
      [nameOf("m5second")]: { n: 2, of: 3 },
      [nameOf("m5third")]: { n: 3, of: 3 },
      [nameOf("m5principal")]: null,
    });
    expect((await signIn("m5second")).user.roleLabel).toBe("Director 2 of 3");
    expect((await signIn("m5principal")).user.roleLabel).toBe("Principal");
    expect((await get(school.token, "/auth/me")).body.data.user.roleLabel).toBe("Director 1 of 3");

    expect((await patch(school.token, `/staff/members/${third.id}`, { isActive: false })).status).toBe(200);
    expect((await list())[nameOf("m5second")]).toEqual({ n: 2, of: 2 });
    expect((await list())[nameOf("m5third")]).toBeNull();
  });
});
