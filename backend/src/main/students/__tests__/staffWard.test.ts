import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { admit, auth, feeSchool } from "../../../test/fees";
import { postStaff, postTeacher } from "../../../test/logins";
import { addColleague } from "../../../test/schools";

/**
 * A child or relative of the school's own staff (2026-12-07, owner: "Add student mein optional; staff ya teacher ka bachcha ya relative,
 * naam batao; fir fees mein dikhega"). Chosen from the school's teachers and staff when the student is admitted or changed; the fees show it.
 */
const message = (res: request.Response) => (res.body.details?.[0]?.message ?? res.body.message) as string;
const student = (token: string, id: string) => request(app).get(`/api/v1/students/${id}`).set(auth(token));
const fees = async (token: string, id: string) => (await request(app).get(`/api/v1/fees/students/${id}`).set(auth(token))).body.data;
const choices = async (token: string) => (await request(app).get("/api/v1/students/staff-choices").set(auth(token))).body.data.items as { personId: string; kind: string; name: string; post: string }[];

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("a student who is a staff member's child or relative", () => {
  it("is chosen from the school's teachers and staff at admission, shown on the student and on the fees, and can be taken off", async () => {
    const s = await feeSchool();
    const teacher = (await postTeacher(s.token, { name: "Ramesh Sharma", designation: "TGT" })).body.data;
    const clerk = (await postStaff(s.token, { name: "Kamla Devi", role: "receptionist" })).body.data;
    const list = await choices(s.token);
    expect(list).toEqual([
      { personId: clerk.id, kind: "staff", name: "Kamla Devi", post: "Receptionist" },
      { personId: teacher.id, kind: "teacher", name: "Ramesh Sharma", post: "TGT" },
    ]);

    const asha = await admit(s.token, s.c1, "Asha", undefined, { staffWard: { personId: teacher.id, kind: "teacher", relation: "child" } });
    const link = { personId: teacher.id, kind: "teacher", name: "Ramesh Sharma", relation: "child" };
    expect((await student(s.token, asha.id)).body.data.staffWard).toEqual(link);
    const a = await fees(s.token, asha.id);
    expect(a.staffWard).toEqual(link);
    expect(a.discount).toBeNull();

    // Changed to a relative of the clerk, then taken off.
    const changed = await request(app).patch(`/api/v1/students/${asha.id}`).set(auth(s.token)).send({ staffWard: { personId: clerk.id, kind: "staff", relation: "relative" } });
    expect(changed.status, JSON.stringify(changed.body)).toBe(200);
    expect(changed.body.data.staffWard).toEqual({ personId: clerk.id, kind: "staff", name: "Kamla Devi", relation: "relative" });
    expect((await request(app).patch(`/api/v1/students/${asha.id}`).set(auth(s.token)).send({ staffWard: null })).body.data.staffWard).toBeNull();
    expect((await fees(s.token, asha.id)).staffWard).toBeNull();

    // A student with no link has none.
    expect((await fees(s.token, (await admit(s.token, s.c1, "Meera")).id)).staffWard).toBeNull();
  });

  it("refuses a person of another school, a wrong kind, and a list to anyone who may not add or change students", async () => {
    const s = await feeSchool();
    const other = await feeSchool("Green Valley School");
    const theirs = (await postTeacher(other.token, { name: "Not Ours" })).body.data;
    const mine = (await postTeacher(s.token, { name: "Ramesh Sharma" })).body.data;
    const body = (staffWard: object) => ({
      firstName: "Asha",
      lastName: "Verma",
      gender: "Female",
      dateOfBirth: "2016-05-14",
      address: { line1: "12 MG Road", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
      previousSchool: { name: "Little Flower School" },
      classId: s.c1,
      sectionId: null,
      guardians: [{ name: "Suresh Verma", relation: "Father", isPrimary: true, mobile: "9811100001" }],
      staffWard,
    });
    const send = (staffWard: object) => request(app).post("/api/v1/students").set(auth(s.token)).send(body(staffWard));
    expect(message(await send({ personId: theirs.id, kind: "teacher", relation: "child" }))).toBe("Choose a teacher or staff member of your school");
    // A teacher's id said to be a staff member's is not found either.
    expect(message(await send({ personId: mine.id, kind: "staff", relation: "child" }))).toBe("Choose a teacher or staff member of your school");
    expect(message(await send({ personId: mine.id, kind: "teacher", relation: "cousin" }))).toBe("Choose child or relative");
    expect((await request(app).get("/api/v1/students?q=Asha").set(auth(s.token))).body.data.items ?? []).toHaveLength(0);
    const teacher = await addColleague(s.tenantId, "teacher");
    expect((await request(app).get("/api/v1/students/staff-choices").set(auth(teacher))).status).toBe(403);
  });
});
