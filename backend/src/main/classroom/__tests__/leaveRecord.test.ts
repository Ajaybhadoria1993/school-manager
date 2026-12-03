import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { addTiming, auth } from "../../../test/timetable";
import { todayInIndia } from "../../students/schemas/students.schemas";

/**
 * Leave on the attendance sheet (2026-12-03): the sheet says from which day to which a child is on leave and why, and what is coming; the
 * class teacher (or the school) writes down a leave a family told them about, and can take such a one away again.
 */

const API = "/api/v1";
const today = todayInIndia();
const plus = (n: number) => new Date(Date.parse(`${today}T00:00:00.000Z`) + n * 86_400_000).toISOString().slice(0, 10);

type School = Awaited<ReturnType<typeof classroomSchool>>;
type Child = { id: string; status: string; leave?: Record<string, unknown> };

const record = (token: string, body: object) => request(app).post(`${API}/classroom/leaves/record`).set(auth(token)).send(body);
const remove = (token: string, id: string) => request(app).post(`${API}/classroom/leaves/${id}/remove`).set(auth(token));
const apply = (token: string, childId: string, body: object) => request(app).post(`${API}/parent/children/${childId}/leaves`).set(auth(token)).send(body);
const sheetOf = async (token: string, s: School, date = today) => {
  const res = await request(app).get(`${API}/classroom/attendance?classId=${s.a.classId}&sectionId=${s.a.sectionId}&date=${date}`).set(auth(token));
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body.data as { students: Child[]; canRecordLeave?: boolean; upcomingLeaves?: object[] };
};
const childIn = (sheet: { students: Child[] }, id: string) => sheet.students.find((c) => c.id === id)!;
const wedding = (s: School, over: object = {}) => ({ studentId: s.asha.id, fromDate: today, toDate: plus(2), reason: "Family wedding", ...over });

/** Class 5 - A as a Pre-Primary class with a helper teacher (Kiran). */
async function withHelper() {
  const s = await classroomSchool();
  const department = (await request(app).post(`${API}/academics/departments`).set(auth(s.token)).send({ name: "Pre-Primary" })).body.data;
  await request(app).patch(`${API}/academics/classes/${s.class5.id}`).set(auth(s.token)).send({ departmentId: department.id });
  await addTiming(s.token);
  await request(app).put(`${API}/staff/class-teachers/helper`).set(auth(s.token)).send({ ...s.a, teacherId: s.kiran });
  return s;
}

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("a leave the class teacher writes down", () => {
  it("is approved at once, is on the sheet with its days and reason, and those days start as Leave", async () => {
    const s = await classroomSchool();
    const res = await record(s.tokens.meena, wedding(s));
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data).toMatchObject({ status: "approved", days: 3, appliedBy: "Entered by Meena Singh", decidedBy: { name: "Meena Singh", role: "teacher" } });

    const sheet = await sheetOf(s.tokens.meena, s);
    expect(sheet.canRecordLeave).toBe(true);
    expect(childIn(sheet, s.asha.id).status).toBe("leave");
    expect(childIn(sheet, s.asha.id).leave).toEqual({ id: res.body.data.id, fromDate: today, toDate: plus(2), days: 3, reason: "Family wedding", appliedBy: "Entered by Meena Singh", status: "approved", removable: true });
    expect(childIn(sheet, s.kabir.id)).not.toHaveProperty("leave");
    expect(sheet).not.toHaveProperty("upcomingLeaves");

    // The family sees it too.
    const theirs = await request(app).get(`${API}/parent/children/${s.asha.id}/leaves`).set(auth(s.tokens.ravi));
    expect(theirs.body.data.items).toMatchObject([{ reason: "Family wedding", status: "approved", appliedBy: "Entered by Meena Singh" }]);
  });

  it("that starts later is listed as coming, with the child's name", async () => {
    const s = await classroomSchool();
    await record(s.token, wedding(s, { fromDate: plus(5), toDate: plus(6), reason: "Village visit" }));
    const sheet = await sheetOf(s.tokens.meena, s);
    expect(childIn(sheet, s.asha.id)).not.toHaveProperty("leave");
    expect(sheet.upcomingLeaves).toMatchObject([{ studentId: s.asha.id, name: "Asha Verma", fromDate: plus(5), toDate: plus(6), days: 2, reason: "Village visit", status: "approved", removable: true }]);
  });

  it("is refused for days that already have a leave, days outside the year, and with no reason", async () => {
    const s = await classroomSchool();
    expect((await record(s.tokens.meena, wedding(s))).status).toBe(201);
    const twice = await record(s.tokens.meena, wedding(s, { fromDate: plus(1), toDate: plus(1) }));
    expect([twice.status, twice.body.code]).toEqual([409, "LEAVE_OVERLAP"]);
    const old = await record(s.tokens.meena, wedding(s, { fromDate: "2025-01-01", toDate: "2025-01-02" }));
    expect([old.status, old.body.code]).toEqual([400, "LEAVE_OUTSIDE_YEAR"]);
    const silent = await record(s.tokens.meena, wedding(s, { studentId: s.kabir.id, reason: "  " }));
    expect(silent.status).toBe(400);
    expect(silent.body.details).toEqual([{ path: "reason", message: "Write why the child will not come" }]);
  });

  it("is written only by who may answer leave there; another school's child is not found", async () => {
    const s = await classroomSchool();
    const other = await classroomSchool("Other Public School", "oth.");
    // A subject teacher of the class, and the class teacher for a child of another class.
    expect((await record(s.tokens.dev, wedding(s))).body.code).toBe("NOT_CLASS_TEACHER");
    expect((await record(s.tokens.meena, wedding(s, { studentId: s.mira.id }))).body.code).toBe("NOT_CLASS_TEACHER");
    expect((await record(s.token, wedding(s, { studentId: s.mira.id }))).status).toBe(201);
    const theirs = await record(s.token, wedding(s, { studentId: other.asha.id }));
    expect([theirs.status, theirs.body.code]).toEqual([404, "STUDENT_NOT_FOUND"]);
  });

  it("a helper who may only look at leave sees it, and cannot enter or take away one", async () => {
    const s = await withHelper();
    const id = (await record(s.tokens.meena, wedding(s))).body.data.id as string;
    expect((await record(s.tokens.kiran, wedding(s, { studentId: s.kabir.id }))).status).toBe(403);
    expect((await remove(s.tokens.kiran, id)).status).toBe(403);
    const sheet = await sheetOf(s.tokens.kiran, s);
    expect(sheet).not.toHaveProperty("canRecordLeave");
    expect(childIn(sheet, s.asha.id).leave).toMatchObject({ reason: "Family wedding", removable: false });
  });

  it("a post that may not see leave is told nothing of it, only that the day starts as Leave", async () => {
    const s = await withHelper();
    await record(s.tokens.meena, wedding(s));
    await record(s.tokens.meena, wedding(s, { studentId: s.kabir.id, fromDate: plus(4), toDate: plus(4) }));
    await request(app).put(`${API}/permissions/helper_teacher`).set(auth(s.token)).send({ permissions: ["attendance.view", "attendance.mark"] });
    // The helper is also a teacher: the Class teacher list they carry is for a class of their own, and they have none.
    const sheet = await sheetOf(s.tokens.kiran, s);
    expect(childIn(sheet, s.asha.id).status).toBe("leave");
    expect(childIn(sheet, s.asha.id)).not.toHaveProperty("leave");
    expect(sheet).not.toHaveProperty("upcomingLeaves");
  });

  it("is taken away once: the days start as Present again; another school cannot, and a parent's own is not the school's to remove", async () => {
    const s = await classroomSchool();
    const other = await classroomSchool("Other Public School", "oth.");
    const id = (await record(s.tokens.meena, wedding(s))).body.data.id as string;
    expect((await remove(other.token, id)).status).toBe(404);
    const gone = await remove(s.tokens.meena, id);
    expect([gone.status, gone.body.data.status]).toEqual([200, "cancelled"]);
    const sheet = await sheetOf(s.tokens.meena, s);
    expect(childIn(sheet, s.asha.id).status).toBe("present");
    expect(childIn(sheet, s.asha.id)).not.toHaveProperty("leave");
    expect((await remove(s.tokens.meena, id)).body.code).toBe("LEAVE_DECIDED");

    const asked = await apply(s.tokens.sita, s.kabir.id, { fromDate: today, toDate: today, reason: "Fever" });
    const waiting = childIn(await sheetOf(s.tokens.meena, s), s.kabir.id);
    // Still waiting: the child starts as Present, and the sheet says it was asked.
    expect(waiting.status).toBe("present");
    expect(waiting.leave).toMatchObject({ status: "pending", reason: "Fever", appliedBy: "Sita Rao (Mother)", removable: false });
    const no = await remove(s.tokens.meena, asked.body.data.id);
    expect([no.status, no.body.code]).toEqual([409, "LEAVE_NOT_REMOVABLE"]);
  });
});
