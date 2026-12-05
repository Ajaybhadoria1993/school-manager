import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { schoolDayOnOrBefore } from "../../../test/schoolDay";
import { addTiming, auth } from "../../../test/timetable";
import { todayInIndia } from "../../students/schemas/students.schemas";

/**
 * Mother teacher and Helper teacher on the Permissions page (2026-12-03): lists of their own next to Class teacher, each working only in the
 * class the person holds that post in. A helper starts with the class's attendance and may only SEE its students' leave; a Mother teacher
 * (the class teacher of a Pre-Primary class kept that way) follows the Class teacher list until the school saves one for them.
 */

const API = "/api/v1";
const today = schoolDayOnOrBefore(todayInIndia());
const get = (token: string, path: string) => request(app).get(`${API}${path}`).set(auth(token));
const tell = async (token: string, profile: string, permissions: string[]) => {
  const res = await request(app).put(`${API}/permissions/${profile}`).set(auth(token)).send({ permissions });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
};
const profileOf = async (token: string, key: string) => (await get(token, "/permissions")).body.data.profiles.find((p: { key: string }) => p.key === key);
const mine = async (token: string) => (await get(token, "/auth/me")).body.data.user.permissions as string[];
const leaves = async (token: string) => (await get(token, "/classroom/leaves")).body.data.items as { label: string; canDecide: boolean }[];
const decide = (token: string, id: string) => request(app).post(`${API}/classroom/leaves/${id}/decide`).set(auth(token)).send({ status: "approved" });

type School = Awaited<ReturnType<typeof classroomSchool>>;
type Unit = { classId: string; sectionId: string | null };
const mark = (s: School, token: string, unit: Unit) => request(app).put(`${API}/classroom/attendance`).set(auth(token)).send({ ...unit, date: today, marks: [{ studentId: s.asha.id, status: "late" }] });
const sheet = (token: string, unit: Unit) => get(token, `/classroom/attendance?classId=${unit.classId}&sectionId=${unit.sectionId ?? "none"}&date=${today}`);

/** Class 5 - A in a Pre-Primary department: Meena its class teacher, Kiran its helper, Asha with a leave waiting. */
async function preSchool() {
  const s = await classroomSchool();
  const department = (await request(app).post(`${API}/academics/departments`).set(auth(s.token)).send({ name: "Pre-Primary" })).body.data;
  await request(app).patch(`${API}/academics/classes/${s.class5.id}`).set(auth(s.token)).send({ departmentId: department.id });
  // Monday to Saturday: `today` is only moved off a Sunday, so on a Saturday a Monday-to-Friday school refused the register.
  await addTiming(s.token, { days: [1, 2, 3, 4, 5, 6] });
  const helper = await request(app).put(`${API}/staff/class-teachers/helper`).set(auth(s.token)).send({ ...s.a, teacherId: s.kiran });
  expect(helper.status, JSON.stringify(helper.body)).toBe(200);
  const applied = await request(app).post(`${API}/parent/children/${s.asha.id}/leaves`).set(auth(s.tokens.ravi)).send({ fromDate: todayInIndia(), reason: "Fever" });
  expect(applied.status, JSON.stringify(applied.body)).toBe(201);
  return { ...s, leave: applied.body.data.id as string };
}
const motherWay = async (s: School) => {
  const res = await request(app).put(`${API}/timetable/grid`).set(auth(s.token)).send({ ...s.a, cells: [], style: "mother" });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
};

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("the Mother teacher and Helper teacher lists", () => {
  it("are on the Permissions page after Class teacher, with the same boxes", async () => {
    const s = await classroomSchool();
    const keys = (await get(s.token, "/permissions")).body.data.profiles.map((p: { key: string }) => p.key);
    expect(keys.slice(0, 5)).toEqual(["teacher", "class_teacher", "mother_teacher", "helper_teacher", "parent"]);
    const classTeacher = await profileOf(s.token, "class_teacher");
    expect(await profileOf(s.token, "mother_teacher")).toMatchObject({ label: "Mother teacher", offered: classTeacher.offered, permissions: classTeacher.permissions, isDefault: true });
    expect(await profileOf(s.token, "helper_teacher")).toMatchObject({ label: "Helper teacher", offered: classTeacher.offered, permissions: ["attendance.view", "attendance.mark", "leaves.view"], isDefault: true });
  });

  it("the Mother teacher list follows Class teacher until it has its own", async () => {
    const s = await classroomSchool();
    await tell(s.token, "class_teacher", ["attendance.view"]);
    expect((await profileOf(s.token, "mother_teacher")).permissions).toEqual(["attendance.view"]);
    await tell(s.token, "mother_teacher", ["attendance.view", "attendance.mark"]);
    await tell(s.token, "class_teacher", []);
    expect((await profileOf(s.token, "mother_teacher")).permissions).toEqual(["attendance.view", "attendance.mark"]);
  });
});

describe("a helper teacher and their class's leave", () => {
  it("sees it and cannot answer it, while the class teacher can", async () => {
    const s = await preSchool();
    expect(await leaves(s.tokens.kiran)).toMatchObject([{ label: "Class 5", canDecide: false }]);
    expect((await decide(s.tokens.kiran, s.leave)).status).toBe(403);
    expect(await leaves(s.tokens.meena)).toMatchObject([{ canDecide: true }]);
    expect(await leaves(s.token)).toMatchObject([{ canDecide: true }]);
  });

  it("answers it once the school ticks Approve or reject for helpers", async () => {
    const s = await preSchool();
    await tell(s.token, "helper_teacher", ["attendance.view", "attendance.mark", "leaves.decide"]);
    expect(await leaves(s.tokens.kiran)).toMatchObject([{ canDecide: true }]);
    expect((await decide(s.tokens.kiran, s.leave)).status).toBe(200);
  });

  it("sees none of it once the school unticks it", async () => {
    const s = await preSchool();
    await tell(s.token, "helper_teacher", ["attendance.view", "attendance.mark"]);
    expect((await get(s.tokens.kiran, "/classroom/leaves")).body.data?.items ?? []).toEqual([]);
  });

  it("the helper's list works only in the class they help: not in one they are the class teacher of, nor the other way", async () => {
    const s = await preSchool();
    await request(app).put(`${API}/staff/class-teachers`).set(auth(s.token)).send({ ...s.one, teacherId: s.kiran });
    // Class teacher of Class 1 (may answer there) and helper of 5 - A (may only look).
    expect(await mine(s.tokens.kiran)).toContain("leaves.decide");
    expect(await leaves(s.tokens.kiran)).toMatchObject([{ label: "Class 5", canDecide: false }]);
    expect((await decide(s.tokens.kiran, s.leave)).status).toBe(403);
  });
});

describe("a helper teacher and their class's attendance", () => {
  it("is taken as ticked: without Take, the helper only looks; the class teacher is not touched", async () => {
    const s = await preSchool();
    expect((await mark(s, s.tokens.kiran, s.a)).status).toBe(200);
    await tell(s.token, "helper_teacher", ["attendance.view"]);
    expect((await sheet(s.tokens.kiran, s.a)).status).toBe(200);
    expect((await mark(s, s.tokens.kiran, s.a)).status).toBe(403);
    expect((await mark(s, s.tokens.meena, s.a)).status).toBe(200);
    await tell(s.token, "helper_teacher", []);
    expect((await sheet(s.tokens.kiran, s.a)).status).toBe(403);
  });

  it("gives nothing to a teacher who holds no such post", async () => {
    const s = await preSchool();
    await tell(s.token, "class_teacher", []);
    expect(await mine(s.tokens.dev)).not.toContain("attendance.mark");
    expect(await mine(s.tokens.kiran)).toContain("attendance.mark");
  });
});

describe("the Mother teacher list", () => {
  it("rules a class kept the Mother teacher way, and the Class teacher list the others", async () => {
    const s = await preSchool();
    await tell(s.token, "mother_teacher", ["attendance.view", "leaves.view"]);
    // Subject teachers way: Meena is the class teacher.
    expect((await mark(s, s.tokens.meena, s.a)).status).toBe(200);
    expect(await leaves(s.tokens.meena)).toMatchObject([{ canDecide: true }]);
    await motherWay(s);
    expect((await mark(s, s.tokens.meena, s.a)).status).toBe(403);
    expect(await leaves(s.tokens.meena)).toMatchObject([{ canDecide: false }]);
    expect((await decide(s.tokens.meena, s.leave)).status).toBe(403);
  });

  it("gives a mother teacher what the Class teacher list no longer has", async () => {
    const s = await preSchool();
    await motherWay(s);
    await tell(s.token, "mother_teacher", ["attendance.view", "attendance.mark"]);
    await tell(s.token, "class_teacher", []);
    expect((await mark(s, s.tokens.meena, s.a)).status).toBe(200);
  });
});
