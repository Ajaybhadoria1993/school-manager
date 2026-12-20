import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../../../app";
import { emailOf, postStaff } from "../../../test/logins";
import { addClass, auth, timetableSchool } from "../../../test/timetable";

/**
 * A staff member who teaches can be stopped from teaching (2026-12-20, the owner): the main admin turns *Also a teacher* off. Their classes are
 * left without a teacher, the login is their staff role's again, the Teacher list no longer has them; the old record is kept and used again
 * when the switch goes back on. The people above a teaching leader alone change them from the Teacher page.
 */

const PASSWORD = "Sch00l@Lead";
const get = (token: string, path: string) => request(app).get(`/api/v1${path}`).set(auth(token));
const patch = (token: string, path: string, body: object) => request(app).patch(`/api/v1${path}`).set(auth(token)).send(body);

const signIn = async (username: string) => {
  const res = await request(app).post("/api/v1/auth/login").send({ email: emailOf(username), password: PASSWORD });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return { token: res.body.data.accessToken as string, role: res.body.data.user.role as string };
};

async function addStaff(token: string, username: string, name: string, role: string, extra: object = {}) {
  const res = await postStaff(token, { name, role, login: { username, password: PASSWORD }, ...extra });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.data.id as string;
}

const tell = async (token: string, profile: string, permissions: string[]) => {
  const res = await request(app).put(`/api/v1/permissions/${profile}`).set(auth(token)).send({ permissions });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
};
const member = async (token: string, id: string) => (await get(token, `/staff/members/${id}`)).body.data;
const teachers = async (token: string) => (await get(token, "/staff/teachers")).body.data.items as { id: string; name: string; isActive: boolean }[];

/** A librarian who also teaches and is Class 5 A's class teacher. */
async function teachingLibrarian(name: string, username: string) {
  const s = await timetableSchool(name);
  const class5 = await addClass(s.token, "Class 5", ["A"]);
  const id = await addStaff(s.token, username, "Meena Singh", "librarian", { alsoTeacher: true });
  const teacherId = (await teachers(s.token))[0].id;
  const head = await request(app).put("/api/v1/staff/class-teachers").set(auth(s.token)).send({ classId: class5.id, sectionId: class5.sections[0].id, teacherId });
  expect(head.status, JSON.stringify(head.body)).toBe(200);
  return { ...s, id, teacherId };
}

describe("the main admin stops a staff member teaching", () => {
  it("leaves their classes, gives back the staff login and takes them off the Teacher list", async () => {
    const s = await teachingLibrarian("Stop One", "s1meena");
    const before = await signIn("s1meena");
    expect(before.role).toBe("teacher");

    const res = await patch(s.token, `/staff/members/${s.id}`, { alsoTeacher: false });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toMatchObject({ alsoTeacher: false, isTeacher: false, status: "active" });

    expect(await teachers(s.token)).toEqual([]);
    expect((await get(s.token, "/staff/teachers/summary")).body.data).toMatchObject({ teaching: 0, left: 0 });
    expect((await get(s.token, `/staff/teachers/${s.teacherId}`)).body.data).toMatchObject({ isActive: false, stoppedTeaching: true, classTeacherOf: [] });
    expect((await get(before.token, "/auth/me")).status).toBe(401);
    expect((await signIn("s1meena")).role).toBe("staff");
    // Once in the salary list, as staff.
    const pay = (await get(s.token, "/payroll/people?show=all")).body.data.items as { type: string; name: string }[];
    expect(pay.filter((p) => p.name === "Meena Singh").map((p) => p.type)).toEqual(["staff"]);
  });

  it("cannot be brought back from the Teacher page", async () => {
    const s = await teachingLibrarian("Stop Two", "s2meena");
    await patch(s.token, `/staff/members/${s.id}`, { alsoTeacher: false });
    const res = await patch(s.token, `/staff/teachers/${s.teacherId}`, { isActive: true });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("STOPPED_TEACHING");
  });

  it("uses the same teacher record when the switch goes back on", async () => {
    const s = await teachingLibrarian("Stop Three", "s3meena");
    await patch(s.token, `/staff/members/${s.id}`, { alsoTeacher: false });
    const res = await patch(s.token, `/staff/members/${s.id}`, { alsoTeacher: true });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toMatchObject({ alsoTeacher: true, isTeacher: true });
    expect((await teachers(s.token)).map((t) => [t.id, t.isActive])).toEqual([[s.teacherId, true]]);
    expect((await signIn("s3meena")).role).toBe("teacher");
  });

  it("and making one a teacher needs the box for it", async () => {
    const s = await timetableSchool("Stop Make");
    const id = await addStaff(s.token, "smlib", "Ritu Rao", "librarian");
    await addStaff(s.token, "smclerk", "Dev Patel", "clerk");
    await tell(s.token, "clerk", ["staff.edit"]);
    const clerk = await signIn("smclerk");
    const res = await patch(clerk.token, `/staff/members/${id}`, { alsoTeacher: true });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("PERMISSION_DENIED");
    expect((await member(s.token, id)).alsoTeacher).toBe(false);
    // The rest of their details is still theirs to change, with the switch sent as it was.
    expect((await patch(clerk.token, `/staff/members/${id}`, { name: "Ritu Sharma", alsoTeacher: false })).status).toBe(200);

    await tell(s.token, "clerk", ["staff.teaching"]);
    expect((await patch(clerk.token, `/staff/members/${id}`, { alsoTeacher: true })).status).toBe(200);
    expect((await member(s.token, id)).isTeacher).toBe(true);
  });

  it("needs the box for it, and nobody does it to themselves", async () => {
    const s = await teachingLibrarian("Stop Four", "s4meena");
    const own = await addStaff(s.token, "s4clerk", "Dev Patel", "clerk");
    await tell(s.token, "clerk", ["staff.edit"]);
    const clerk = await signIn("s4clerk");
    const res = await patch(clerk.token, `/staff/members/${s.id}`, { alsoTeacher: false });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("PERMISSION_DENIED");
    expect((await member(s.token, s.id)).isTeacher).toBe(true);

    await tell(s.token, "clerk", ["staff.teaching"]);
    expect((await patch(clerk.token, `/staff/members/${own}`, { alsoTeacher: true })).status).toBe(403);
    expect((await patch(clerk.token, `/staff/members/${s.id}`, { alsoTeacher: false })).status).toBe(200);
  });

  it("keeps a Principal's own login as it is", async () => {
    const s = await timetableSchool("Stop Five");
    const id = await addStaff(s.token, "s5principal", "Asha Rao", "principal", { alsoTeacher: true, access: { full: true } });
    expect((await patch(s.token, `/staff/members/${id}`, { alsoTeacher: false })).status).toBe(200);
    expect(await teachers(s.token)).toEqual([]);
    expect((await signIn("s5principal")).role).toBe("principal");
  });
});

describe("a teaching leader on the Teacher page", () => {
  it("is changed only from above, like on the Staff page", async () => {
    const s = await timetableSchool("Above One");
    await addStaff(s.token, "a1chair", "Vikram Rao", "chairman", { alsoTeacher: true, access: { full: true } });
    await addStaff(s.token, "a1director", "Rohit Sharma", "director", { access: { full: true } });
    const director = await signIn("a1director");
    const chairman = (await teachers(s.token))[0];

    const res = await patch(director.token, `/staff/teachers/${chairman.id}`, { name: "Changed Name" });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("ROLE_ABOVE_YOU");
    const photo = await request(app).delete(`/api/v1/staff/teachers/${chairman.id}/photo`).set(auth(director.token));
    expect(photo.body.code).toBe("ROLE_ABOVE_YOU");
    expect((await patch(s.token, `/staff/teachers/${chairman.id}`, { name: "Vikram Singh" })).status).toBe(200);
  });

  it("an ordinary teaching staff member is still changed by whoever may change teachers", async () => {
    const s = await teachingLibrarian("Above Two", "a2meena");
    await addStaff(s.token, "a2director", "Rohit Sharma", "director", { access: { full: true } });
    const director = await signIn("a2director");
    expect((await patch(director.token, `/staff/teachers/${s.teacherId}`, { name: "Meena Sharma" })).status).toBe(200);
  });
});
