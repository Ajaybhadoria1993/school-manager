import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { emailOf, postStaff } from "../../../test/logins";

/**
 * What the school admin does that had no checkbox (2026-12-20, the owner: "jo admin karta hai wo sab checkbox har role mein ho"): each is a
 * permission now, off until the admin ticks it. A teacher's list has the whole school's boxes too. Still the admin's alone: the Permissions
 * page, switching off or on the people who run the school, their own role, adding a branch, boards of a person.
 */

const API = "/api/v1";
const PASSWORD = "Sch00l@Lead";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const get = (token: string, path: string) => request(app).get(`${API}${path}`).set(auth(token));
const post = (token: string, path: string, body: object = {}) => request(app).post(`${API}${path}`).set(auth(token)).send(body);
const NOBODY = "0123456789abcdef01234567";

let school: Awaited<ReturnType<typeof classroomSchool>>;
const tell = async (profile: string, permissions: string[]) => {
  const res = await request(app).put(`${API}/permissions/${profile}`).set(auth(school.token)).send({ permissions });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body.data.permissions as string[];
};
const signIn = async (username: string) => {
  const res = await post("", "/auth/login", { email: emailOf(username), password: PASSWORD });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body.data.accessToken as string;
};
/** One of the staff with a login; returns their record's id. */
const addStaff = async (username: string, name: string, role: string) => {
  const res = await postStaff(school.token, { name, role, login: { username, password: PASSWORD } });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.data.id as string;
};
const librarian = async (permissions: string[] = []) => {
  await addStaff("ag.lib", "Lata Verma", "librarian");
  if (permissions.length) await tell("librarian", permissions);
  return signIn("ag.lib");
};

beforeEach(async () => {
  await seedSuperAdmin();
  school = await classroomSchool();
});

const DOORS: [string, string, (token: string) => request.Test][] = [
  ["feedback.view", "the Feedback Inbox", (t) => get(t, "/classroom/feedback/all")],
  ["loginactivity.view", "Login activity", (t) => get(t, "/login-activity")],
  ["classtests.view", "every class's class tests", (t) => get(t, "/classroom/tests/all")],
  ["requests.decide", "the change requests", (t) => get(t, "/requests")],
  ["promotion.approve", "approving the promotion list", (t) => post(t, `/students/promotions/${NOBODY}/approve`)],
  ["logins.reset", "a login's reset", (t) => post(t, `/staff/members/${NOBODY}/login/reset`, {})],
  ["school.settings", "the school's details", (t) => get(t, "/onboarding")],
  ["school.settings", "WhatsApp messages", (t) => get(t, "/whatsapp")],
];

describe("adding and removing the staff and teachers is the admin's to give", () => {
  const patch = (token: string, path: string, body: object) => request(app).patch(`${API}${path}`).set(auth(token)).send(body);
  const del = (token: string, path: string) => request(app).delete(`${API}${path}`).set(auth(token));
  const addPlain = async (name: string) => {
    const res = await postStaff(school.token, { name, role: "clerk" });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body.data.id as string;
  };

  it("switching one of the staff off and on, and removing one, needs staff.status", async () => {
    const clerk = await addStaff("ag.clerk", "Mohan Das", "clerk");
    const plain = await addPlain("Sohan Lal");
    const token = await librarian(["staff.edit"]);
    for (const res of [await patch(token, `/staff/members/${clerk}`, { isActive: false }), await del(token, `/staff/members/${plain}`)]) {
      expect(res.status).toBe(403);
      expect(res.body.code).toBe("PERMISSION_DENIED");
    }
    expect(await tell("librarian", ["staff.status"])).toEqual(["staff.view", "staff.edit", "staff.status"]);
    expect((await patch(token, `/staff/members/${clerk}`, { isActive: false })).status).toBe(200);
    expect((await patch(token, `/staff/members/${clerk}`, { isActive: true })).status).toBe(200);
    expect((await del(token, `/staff/members/${plain}`)).status).toBe(200);
  });

  it("never their own, and never the people who run the school", async () => {
    const own = await addStaff("ag.lib", "Lata Verma", "librarian");
    await tell("librarian", ["staff.status"]);
    const token = await signIn("ag.lib");
    const res = await postStaff(school.token, { name: "Head Person", role: "principal" });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect((await patch(token, `/staff/members/${own}`, { isActive: false })).status).toBe(403);
    expect((await patch(token, `/staff/members/${res.body.data.id}`, { isActive: false })).status).toBe(403);
  });

  it("a teacher can be given it too, and both boxes are on every list", async () => {
    const page = (await get(school.token, "/permissions")).body.data as { profiles: { key: string; offered: string[] }[] };
    for (const key of ["librarian", "receptionist", "teacher"]) {
      expect(page.profiles.find((p) => p.key === key)!.offered, key).toEqual(expect.arrayContaining(["staff.status", "staff.teaching"]));
    }
    expect(await tell("librarian", ["staff.teaching"])).toEqual(["staff.view", "staff.edit", "staff.teaching"]);
  });
});

describe("each is closed until ticked, then open", () => {
  it.each(DOORS)("%s opens %s", async (key, _what, open) => {
    const token = await librarian();
    expect((await open(token)).status).toBe(403);
    await tell("librarian", ["calendar.view", key]);
    expect((await open(token)).status).not.toBe(403);
  });

  it("is on the list of every staff role and of the teachers, and ticking brings what it needs", async () => {
    const page = (await get(school.token, "/permissions")).body.data as { profiles: { key: string; offered: string[] }[] };
    for (const profile of ["librarian", "receptionist", "teacher"]) {
      const offered = page.profiles.find((p) => p.key === profile)!.offered;
      for (const [key] of DOORS) expect(offered, `${profile} ${key}`).toContain(key);
      expect(offered, profile).toEqual(expect.arrayContaining(["fees.backdate", "payroll.undo", "students.add", "staff.add"]));
    }
    expect(page.profiles.find((p) => p.key === "parent")!.offered).not.toContain("students.add");
    expect(await tell("librarian", ["promotion.approve"])).toEqual(["students.view", "promotion.manage", "promotion.approve"]);
    expect(await tell("librarian", ["payroll.undo"])).toEqual(["payroll.view", "payroll.manage", "payroll.undo"]);
  });

  it("the adding of a branch stays the admin's", async () => {
    const token = await librarian(["school.settings"]);
    expect((await post(token, "/onboarding/branches", {})).status).toBe(403);
    expect((await post(token, "/onboarding/submit", {})).status).toBe(403);
    const state = JSON.stringify((await get(token, "/onboarding")).body.data);
    expect(state).not.toContain("Lata Verma");
  });
});

describe("a teacher's list has the whole school's boxes too", () => {
  it("opens the school's pages for every teacher, and nothing until ticked", async () => {
    const meena = school.tokens.meena;
    expect((await get(meena, "/students")).status).toBe(403);
    const me = async () => (await get(meena, "/auth/me")).body.data.user as { permissions: string[]; schoolPermissions: string[] };
    expect((await me()).schoolPermissions).toEqual([]);
    await tell("teacher", ["calendar.view", "classwork.view", "students.view"]);
    expect((await get(meena, "/students")).status).toBe(200);
    expect((await me()).schoolPermissions).toEqual(["students.view"]);
  });
});

describe("Reset login given to one of the staff", () => {
  const reset = (token: string, id: string, email: string) => post(token, `/staff/members/${id}/login/reset`, { email });

  it("works for a person who can do no more than them, never for one who can", async () => {
    const lata = await librarian(["calendar.view", "staff.view", "logins.reset"]);
    const nurse = await addStaff("ag.nurse", "Nina Das", "nurse");
    const accounts = await addStaff("ag.acc", "Arun Jain", "accountant");

    const done = await reset(lata, nurse, "nina.new@example.com");
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    const refused = await reset(lata, accounts, "arun.new@example.com");
    expect(refused.status).toBe(403);
    expect(refused.body.code).toBe("ACCESS_MORE_THAN_YOURS");
    // The admin resets anyone.
    expect((await reset(school.token, accounts, "arun.new@example.com")).status).toBe(200);
  });
});
