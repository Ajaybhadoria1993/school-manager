import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { addClass, addSubject, addTeacher, addTiming, auth, saveAllotments, timetableSchool } from "../../../test/timetable";
import { AuthToken } from "../../auth/models/AuthToken";
import { PasswordService } from "../../auth/services/password.service";
import { parentOf } from "../../../test/parents";
import { User } from "../../users/models/User";

/**
 * What the parent API gives the parent app: a parent is a GUARDIAN with an account, so one parent of two children sees both, and nobody
 * else's child. How a parent signs in is not here (see parentSignIn.test.ts and parentOtp.test.ts).
 */

function admit(token: string, classId: string, sectionId: string | null, firstName: string, guardian: object) {
  return request(app)
    .post("/api/v1/students")
    .set(auth(token))
    .send({
      firstName,
      lastName: "Verma",
      gender: "Female",
      dateOfBirth: "2018-05-14",
      address: { line1: "12 MG Road", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
      previousSchool: { name: "Little Flower School" },
      classId,
      sectionId,
      guardians: [guardian],
    });
}

/** Ravi Verma has two children here (Asha in Class 5 - A, Dev in Class 1); Mira is another family's. */
async function family(name = "Sunrise Public School", mobile = "9000000001") {
  const s = await timetableSchool(name);
  const class5 = await addClass(s.token, "Class 5", ["A"]);
  const class1 = await addClass(s.token, "Class 1");
  const asha = (await admit(s.token, class5.id, class5.sections[0].id, "Asha", { name: "Ravi Verma", relation: "Father", isPrimary: true, mobile })).body.data;
  const fatherId = asha.guardians[0].id as string;
  const dev = (await admit(s.token, class1.id, null, "Dev", { guardianId: fatherId, name: "Ravi Verma", relation: "Father", isPrimary: true, mobile })).body.data;
  const mira = (await admit(s.token, class1.id, null, "Mira", { name: "Sita Rao", relation: "Mother", isPrimary: true, mobile: `9${mobile.slice(1, -1)}9` })).body.data;
  return { ...s, class5, class1, asha, dev, mira, fatherId, unitA: { classId: class5.id, sectionId: class5.sections[0].id } };
}

const parentToken = async (s: { fatherId: string }) => (await parentOf(s.fatherId)).token;

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("a parent is not one of the school's staff", () => {
  it("opens none of the school's own pages", async () => {
    const s = await family();
    const parent = await parentToken(s);
    expect((await request(app).get("/api/v1/students").set(auth(parent))).status).toBe(403);
    expect((await request(app).get(`/api/v1/students/${s.asha.id}`).set(auth(parent))).status).toBe(403);
    expect((await request(app).get("/api/v1/staff/teachers").set(auth(parent))).status).toBe(403);
  });

  it("is sent no password link: a parent has no password (the forgot-password email is for the school's staff)", async () => {
    const s = await family();
    const { userId } = await parentOf(s.fatherId);
    await User.updateOne({ _id: userId }, { $set: { email: "ravi@family.example" } });
    const res = await request(app).post("/api/v1/auth/forgot-password").send({ email: "ravi@family.example" });
    expect(res.status).toBe(200);
    await PasswordService.idle();
    expect(await AuthToken.countDocuments({ type: "password_reset" })).toBe(0);
  });
});

describe("a parent sees only the children who study here now", () => {
  const deactivate = (token: string, ids: string[]) => request(app).post("/api/v1/students/deactivate").set(auth(token)).send({ ids, reason: "Left the school" });
  const names = async (token: string) => (await request(app).get("/api/v1/parent/children").set(auth(token))).body.data.items.map((c: { name: string }) => c.name);

  it("a child who leaves is gone from their list and not found; with no child left the school is shut; one who comes back opens it", async () => {
    const s = await family();
    const parent = await parentToken(s);

    expect((await deactivate(s.token, [s.asha.id])).body.data.deactivated).toBe(1);
    expect(await names(parent)).toEqual(["Dev Verma"]);
    expect((await request(app).get(`/api/v1/parent/children/${s.asha.id}`).set(auth(parent))).status).toBe(404);

    // The last child leaves for another school: the parent cannot open this school any more.
    expect((await request(app).post(`/api/v1/students/${s.dev.id}/transfer-out`).set(auth(s.token)).send({ schoolName: "Moonrise Public School" })).status).toBe(200);
    const shut = await request(app).get("/api/v1/parent/children").set(auth(parent));
    expect(shut.status).toBe(403);
    expect(shut.body.code).toBe("NO_ACTIVE_CHILD");

    expect((await request(app).post("/api/v1/students/reactivate").set(auth(s.token)).send({ ids: [s.asha.id] })).body.data.reactivated).toBe(1);
    expect(await names(parent)).toEqual(["Asha Verma"]);
  });
});

describe("what a signed-in parent sees", () => {
  it("their children (all of them, nobody else's), each with the class", async () => {
    const s = await family();
    const parent = await parentToken(s);
    const res = await request(app).get("/api/v1/parent/children").set(auth(parent));
    expect(res.status).toBe(200);
    expect(res.body.data.items.map((c: { name: string; place: { label: string } | null }) => [c.name, c.place?.label])).toEqual([
      ["Asha Verma", "Class 5 - A"],
      ["Dev Verma", "Class 1"],
    ]);
    expect(res.body.data.parent).toEqual({ name: "Ravi Verma", school: "Sunrise Public School" });
  });

  it("one child's record: who they are, their class and class teacher, their parents and address; another family's child is not found", async () => {
    const s = await family();
    const meena = await addTeacher(s.token, "Meena Singh", { mobile: "9876543210" });
    await request(app).put("/api/v1/staff/class-teachers").set(auth(s.token)).send({ ...s.unitA, teacherId: meena });
    const parent = await parentToken(s);

    const res = await request(app).get(`/api/v1/parent/children/${s.asha.id}`).set(auth(parent));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      id: s.asha.id,
      name: "Asha Verma",
      admissionNumber: s.asha.admissionNumber,
      gender: "Female",
      dateOfBirth: "2018-05-14",
      place: { className: "Class 5", sectionName: "A", label: "Class 5 - A" },
      classTeacher: { name: "Meena Singh" },
      address: { line1: "12 MG Road", city: "Bhopal" },
      guardians: [{ name: "Ravi Verma", relation: "Father", isPrimary: true, mobile: "9000000001" }],
    });
    // Nothing of the school's own bookkeeping.
    expect(res.body.data).not.toHaveProperty("moves");
    expect(res.body.data).not.toHaveProperty("custom");

    expect((await request(app).get(`/api/v1/parent/children/${s.mira.id}`).set(auth(parent))).status).toBe(404);
    expect((await request(app).get(`/api/v1/parent/children/${s.mira.id}/timetable`).set(auth(parent))).status).toBe(404);
  });

  it("the child's timetable only once the school publishes it: subjects, teachers' names, rooms and times, nothing else", async () => {
    const s = await family();
    await addTiming(s.token);
    const maths = await addSubject(s.token, "Mathematics");
    const meena = await addTeacher(s.token, "Meena Singh", { mobile: "9876543210" });
    await saveAllotments(s.token, s.unitA, [{ subjectId: maths, periodsPerWeek: 6, teacherId: meena }]);
    await request(app).put("/api/v1/timetable/grid").set(auth(s.token)).send({ ...s.unitA, cells: [{ day: 1, period: 1, lessons: [{ subjectId: maths, room: "Room 5A" }] }] });
    const parent = await parentToken(s);
    const url = `/api/v1/parent/children/${s.asha.id}/timetable`;

    const draft = await request(app).get(url).set(auth(parent));
    expect(draft.status).toBe(200);
    expect(draft.body.data).toBeNull();

    await request(app).post("/api/v1/timetable/grid/publish").set(auth(s.token)).send(s.unitA);
    const week = (await request(app).get(url).set(auth(parent))).body.data;
    expect(week.status).toBe("published");
    expect(week.days.map((d: { name: string }) => d.name)).toEqual(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]);
    expect(week.cells).toEqual([{ day: 1, period: 1, lessons: [{ subjectId: maths, teacherId: null, room: "Room 5A" }] }]);
    expect(week.allotments).toEqual([expect.objectContaining({ subjectId: maths, subjectName: "Mathematics", periodsPerWeek: 6, teacherId: meena })]);
    expect(week.teachers).toEqual([{ id: meena, name: "Meena Singh" }]);
    for (const key of ["busy", "load", "issues"]) expect(week).not.toHaveProperty(key);
  });

  it("is only for parents, and a parent of another school sees nothing here", async () => {
    const s = await family();
    expect((await request(app).get("/api/v1/parent/children").set(auth(s.token))).status).toBe(403);
    const other = await family("Moonrise Public School", "9100000001");
    const theirs = await parentToken(other);
    expect((await request(app).get(`/api/v1/parent/children/${s.asha.id}`).set(auth(theirs))).status).toBe(404);
    expect((await request(app).get("/api/v1/parent/children").set(auth(theirs))).body.data.items.map((c: { name: string }) => c.name)).toEqual(["Asha Verma", "Dev Verma"]);
  });
});
