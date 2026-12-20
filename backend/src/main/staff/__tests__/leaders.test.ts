import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../../../app";
import { createSchool } from "../../../test/schools";
import { emailOf, postStaff } from "../../../test/logins";
import { User } from "../../users/models/User";

/**
 * The people who run a school (2026-12-14, the owner): Owner > Chairman > Director > Principal > Vice principal. Each may add only those
 * below, and chooses at that moment what the new person may do: everything, or only the boxes left ticked (that person's own list). Nobody
 * gives what they do not have themselves.
 */

const PASSWORD = "Sch00l@Lead";
const as = (token: string) => ({ Authorization: `Bearer ${token}` });

async function adminWhoIs(name: string, designation: string) {
  const school = await createSchool(name);
  await User.updateMany({ role: "school_admin", tenantId: school.tenantId }, { $set: { designation } });
  return school;
}

/** Adds a person with a login and signs them in. */
async function add(token: string, username: string, role: string, access?: object) {
  const res = await postStaff(token, { name: "Ravi Kumar", role, ...(access ? { access } : {}), login: { username, password: PASSWORD } });
  return res;
}
async function signIn(username: string) {
  const res = await request(app).post("/api/v1/auth/login").send({ email: emailOf(username), password: PASSWORD });
  expect(res.status).toBe(200);
  return { token: res.body.data.accessToken as string, user: res.body.data.user as { role: string; permissions: string[] } };
}

describe("who can be added", () => {
  it("a Director who is not the admin adds a Principal and a Vice principal, never a Director or a Chairman", async () => {
    const school = await adminWhoIs("Leader One", "Owner");
    expect((await add(school.token, "l1director", "director", { full: true })).status).toBe(201);
    const director = await signIn("l1director");

    for (const role of ["chairman", "director"]) {
      const res = await add(director.token, `l1no${role}`, role, { full: true });
      expect(res.status).toBe(403);
      expect(res.body.code).toBe("ROLE_ABOVE_YOU");
    }
    expect((await add(director.token, "l1principal", "principal", { full: true })).status).toBe(201);
    expect((await add(director.token, "l1vice", "vice_principal", { full: true })).status).toBe(201);

    const options = await request(app).get("/api/v1/staff/members/leader-options").set(as(director.token));
    expect(options.status).toBe(200);
    expect(options.body.data.roles.map((r: { key: string }) => r.key)).toEqual(["principal", "vice_principal"]);
    expect(options.body.data.full).toBe(true);
  });

  it("an Owner adds a Chairman and a Director; with full access they are as the principal is", async () => {
    const school = await adminWhoIs("Leader Two", "Owner");
    expect((await add(school.token, "l2chair", "chairman", { full: true })).status).toBe(201);
    expect((await add(school.token, "l2director", "director", { full: true })).status).toBe(201);
    expect((await signIn("l2director")).user.role).toBe("principal");
  });

  it("someone who only has 'Add staff' cannot add or make a leader", async () => {
    const school = await adminWhoIs("Leader Three", "Owner");
    expect((await add(school.token, "l3desk", "receptionist")).status).toBe(201);
    const desk = await signIn("l3desk");

    const res = await add(desk.token, "l3principal", "principal", { full: true });
    expect(res.status).toBe(403);

    const list = await request(app).get("/api/v1/staff/members").set(as(school.token));
    const own = list.body.data.items.find((m: { role: string }) => m.role === "receptionist");
    const edit = await request(app).patch(`/api/v1/staff/members/${own.id}`).set(as(desk.token)).send({ role: "vice_principal" });
    expect(edit.status).toBe(403);
  });
});

describe("what the new person may do", () => {
  it("unticked boxes are kept for that one person, and the API follows them", async () => {
    const school = await adminWhoIs("Leader Four", "Director");
    const made = await add(school.token, "l4principal", "principal", { full: false, permissions: ["students.add", "staff.add"] });
    expect(made.status).toBe(201);
    expect(made.body.data.access).toEqual({ full: false, permissions: ["students.view", "students.add", "staff.view", "staff.add"] });

    const principal = await signIn("l4principal");
    expect(principal.user.role).toBe("staff");
    expect(principal.user.permissions).toEqual(["students.view", "students.add", "staff.view", "staff.add"]);
    expect((await request(app).get("/api/v1/staff/members").set(as(principal.token))).status).toBe(200);
    expect((await request(app).get("/api/v1/staff/teachers/summary").set(as(principal.token))).status).toBe(403);

    // Ticking everything again gives the principal's own login back.
    const full = await request(app).patch(`/api/v1/staff/members/${made.body.data.id}`).set(as(school.token)).send({ access: { full: true } });
    expect(full.status).toBe(200);
    expect((await signIn("l4principal")).user.role).toBe("principal");
  });

  it("a Principal adds a Vice principal with no more than their own access", async () => {
    const school = await adminWhoIs("Leader Five", "Director");
    await add(school.token, "l5principal", "principal", { full: false, permissions: ["staff.add", "students.view"] });
    const principal = await signIn("l5principal");

    const options = await request(app).get("/api/v1/staff/members/leader-options").set(as(principal.token));
    expect(options.body.data.roles.map((r: { key: string }) => r.key)).toEqual(["vice_principal"]);
    expect(options.body.data.full).toBe(false);
    const offered = options.body.data.groups.flatMap((g: { items: { key: string }[] }) => g.items.map((i) => i.key));
    expect(offered).toEqual(["students.view", "staff.view", "staff.add"]);

    for (const [i, access] of [{ full: true }, { full: false, permissions: ["fees.manage"] }, undefined].entries()) {
      const res = await add(principal.token, `l5more${i}`, "vice_principal", access);
      expect(res.status).toBe(403);
    }
    expect((await add(principal.token, "l5other", "principal", { full: false, permissions: [] })).status).toBe(403);

    const vice = await add(principal.token, "l5vice", "vice_principal", { full: false, permissions: ["students.view"] });
    expect(vice.status).toBe(201);
    expect((await signIn("l5vice")).user.permissions).toEqual(["students.view"]);
  });

  it("a Vice principal added with no choice keeps the usual list of the kind", async () => {
    const school = await adminWhoIs("Leader Six", "Principal");
    const made = await add(school.token, "l6vice", "vice_principal");
    expect(made.status).toBe(201);
    expect(made.body.data.access).toBeNull();
    expect((await signIn("l6vice")).user.permissions).toEqual(["calendar.view", "fees.view"]);
  });
});

describe("the role the school admin says they are", () => {
  it("is one of the five, and not changed by the admin themselves", async () => {
    const school = await createSchool("Leader Seven");
    const put = (designation: string) => request(app).put("/api/v1/profile").set(as(school.token)).send({ designation });
    for (const designation of ["Owner", "Chairman", "Director", "Principal", "Vice Principal"]) expect((await put(designation)).body.code).toBe("ROLE_NEEDS_APPROVAL");
    for (const designation of ["Trustee", "Administrator", "Other"]) expect((await put(designation)).status).toBe(400);
  });
});

describe("Subscription (2026-12-14): asked for each of them, by itself", () => {
  const plan = (token: string) => request(app).get("/api/v1/subscription").set(as(token));

  it("is not part of full access until it is ticked", async () => {
    const school = await adminWhoIs("Leader Eight", "Owner");
    const made = await add(school.token, "l8principal", "principal", { full: true });
    const principal = await signIn("l8principal");
    expect((await plan(principal.token)).status).toBe(403);
    expect(principal.user.permissions).not.toContain("subscription.manage");

    expect((await request(app).patch(`/api/v1/staff/members/${made.body.data.id}`).set(as(school.token)).send({ access: { full: true, subscription: true } })).status).toBe(200);
    const again = await signIn("l8principal");
    expect(again.user.role).toBe("principal");
    expect(again.user.permissions).toContain("subscription.manage");
    expect((await plan(again.token)).status).toBe(200);

    await request(app).patch(`/api/v1/staff/members/${made.body.data.id}`).set(as(school.token)).send({ access: { full: true, subscription: false } });
    expect((await plan((await signIn("l8principal")).token)).status).toBe(403);
  });

  it("goes with a person's own list too, and only someone who has it passes it on", async () => {
    const school = await adminWhoIs("Leader Nine", "Owner");
    const own = { full: false, permissions: ["staff.add"] };
    const director = await add(school.token, "l9director", "director", { ...own, subscription: true });
    expect(director.body.data.access).toEqual({ full: false, permissions: ["staff.view", "staff.add"], subscription: true });
    await add(school.token, "l9principal", "principal", own);

    const principal = await signIn("l9principal");
    expect((await request(app).get("/api/v1/staff/members/leader-options").set(as(principal.token))).body.data.subscription).toBe(false);
    expect((await add(principal.token, "l9no", "vice_principal", { ...own, subscription: true })).status).toBe(403);

    const boss = await signIn("l9director");
    expect((await plan(boss.token)).status).toBe(200);
    expect((await request(app).get("/api/v1/staff/members/leader-options").set(as(boss.token))).body.data.subscription).toBe(true);
    expect((await add(boss.token, "l9vice", "vice_principal", { ...own, subscription: true })).status).toBe(201);
    expect((await plan((await signIn("l9vice")).token)).status).toBe(200);
  });
});
