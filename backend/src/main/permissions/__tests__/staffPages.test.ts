import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { addColleague } from "../../../test/schools";
import { auth } from "../../../test/timetable";

/**
 * A page given to a staff member by ONE permission works: nothing it reads on opening is refused (QA, 2026-12-04: each permission given alone
 * to a receptionist, and the pages it opens walked in the browser).
 */

const API = "/api/v1";
let school: Awaited<ReturnType<typeof classroomSchool>>;
let reception: string;

const tell = (permissions: string[]) => request(app).put(`${API}/permissions/receptionist`).set(auth(school.token)).send({ permissions });
const status = async (path: string, token = reception) => (await request(app).get(`${API}${path}`).set(auth(token))).status;

beforeEach(async () => {
  await seedSuperAdmin();
  school = await classroomSchool();
  reception = await addColleague(school.tenantId, "receptionist");
});

describe("what a page reads comes with the permission that opens it", () => {
  it("Classes: the seat counts of the school, and still none of the students", async () => {
    await tell(["classes.view"]);
    expect(await status("/students/capacity")).toBe(200);
    expect(await status("/students")).toBe(403);
  });

  it("Teacher attendance: the classes its filter lists", async () => {
    expect(await status("/academics/structure")).toBe(403);
    await tell(["attendance.teachers"]);
    expect(await status("/academics/structure")).toBe(200);
  });

  it("Add and change staff: the subjects of a staff member who also teaches, and no change to subjects", async () => {
    for (const key of ["staff.add", "staff.edit"]) {
      await tell([key]);
      expect(await status("/subjects?status=active"), key).toBe(200);
      expect((await request(app).post(`${API}/subjects`).set(auth(reception)).send({ name: "Hindi" })).status, key).toBe(403);
    }
  });

  it("Timetable: the exam days of a class, which its week gives way to, and not the marks of an exam", async () => {
    await tell(["timetable.edit"]);
    expect(await status(`/exams/class?classId=${school.a.classId}&sectionId=${school.a.sectionId}`)).toBe(200);
    expect(await status("/exams")).toBe(403);
  });

  it("Make classes alone moves students between sections: lower the seats, or delete a section that has them", async () => {
    await tell(["classes.manage"]);
    const { classId, sectionId } = school.a;
    const made = await request(app).post(`${API}/academics/classes/${classId}/sections`).set(auth(reception)).send({ name: "Z", capacity: 10, room: "R9" });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const there = made.body.data.id as string;
    const roster = (await request(app).get(`${API}/academics/sections/${sectionId}/students`).set(auth(reception))).body.data as { id: string }[];
    expect(roster.length).toBeGreaterThan(1);
    const move = { to: there, studentIds: [roster[0].id] };
    const lowered = await request(app).patch(`${API}/academics/sections/${sectionId}`).set(auth(reception)).send({ capacity: roster.length - 1, room: "R1", move });
    expect(lowered.status, JSON.stringify(lowered.body)).toBe(200);
    const removed = await request(app).delete(`${API}/academics/sections/${there}?moveTo=${sectionId}`).set(auth(reception));
    expect(removed.status, JSON.stringify(removed.body)).toBe(200);
    expect(removed.body.data).toEqual({ moved: 1 });
  });
});

describe("the Teacher Daily Report's reminder", () => {
  const save = (token: string) => request(app).put(`${API}/classroom/reminder`).set(auth(token)).send({ enabled: true, time: "15:30" });

  it("is a permission of its own: seeing the report does not set it", async () => {
    await tell(["progress.view"]);
    expect(await status("/classroom/reminder")).toBe(403);
    expect((await save(reception)).status).toBe(403);
    await tell(["progress.manage"]);
    expect((await request(app).get(`${API}/auth/me`).set(auth(reception))).body.data.user.permissions).toEqual(["progress.view", "progress.manage"]);
    expect(await status("/classroom/reminder")).toBe(200);
    const saved = await save(reception);
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
  });

  it("stays out of a teacher's reach", async () => {
    expect((await save(school.tokens.meena)).status).toBe(403);
  });
});
