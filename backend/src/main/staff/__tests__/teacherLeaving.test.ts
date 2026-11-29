import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { LOGIN_PASSWORD } from "../../../test/classroom";
import { emailOf, postStaff } from "../../../test/logins";
import { addClass, addSubject, addTeacher, addTiming, auth, saveAllotments, timetableSchool } from "../../../test/timetable";
import { StaffMember } from "../models/StaffMember";

/**
 * A teacher who leaves (2026-11-29, the owner: "left karne par ye aa raha hai, hata do; agar nahi dena kisi aur teacher ko to wo option rakho,
 * mandatory nahi"). Classes and timetable lessons never stop it. The school may give them to another teacher first (timetable replace); whatever it
 * does not give has no teacher until it gives one, and a period where the one who left stood in falls back to the subject's teacher, or is emptied if
 * that teacher is elsewhere then.
 */
const grid = "/api/v1/timetable/grid";
const put = (token: string, unit: { classId: string; sectionId: string | null }, cells: object[]) => request(app).put(grid).set(auth(token)).send({ ...unit, cells });
const lesson = (subjectId: string, over: object = {}) => ({ subjectId, ...over });
const cell = (day: number, period: number, ...lessons: object[]) => ({ day, period, lessons });
const leave = (token: string, id: string) => request(app).patch(`/api/v1/staff/teachers/${id}`).set(auth(token)).send({ isActive: false });
const giveAndLeave = (token: string, id: string, withTeacherId: string) => request(app).post(`/api/v1/timetable/teachers/${id}/replace`).set(auth(token)).send({ withTeacherId, deactivate: true });
const teacherOf = async (token: string, id: string) => (await request(app).get(`/api/v1/staff/teachers/${id}`).set(auth(token))).body.data as { isActive: boolean; load: { sections: number } };

interface Row {
  subjectId: string;
  teacherId: string | null;
  backups: { id: string }[];
}
interface Lesson {
  subjectId: string;
  teacherId: string | null;
}

/** Class 5 - A and B. Meena: Mathematics of A (Anil backs them up), English of B. Dev: English of A (Meena backs up), Mathematics of B. */
async function ready() {
  const s = await timetableSchool();
  const class5 = await addClass(s.token, "Class 5", ["A", "B"]);
  await addTiming(s.token);
  const maths = await addSubject(s.token, "Mathematics");
  const english = await addSubject(s.token, "English");
  const meena = await addTeacher(s.token, "Meena Singh");
  const dev = await addTeacher(s.token, "Dev Patel");
  const anil = await addTeacher(s.token, "Anil Rao");
  const a = { classId: class5.id, sectionId: class5.sections[0].id };
  const b = { classId: class5.id, sectionId: class5.sections[1].id };
  await saveAllotments(s.token, a, [{ subjectId: maths, periodsPerWeek: 6, teacherId: meena, backupTeacherIds: [anil] }, { subjectId: english, periodsPerWeek: 5, teacherId: dev, backupTeacherIds: [meena] }]);
  await saveAllotments(s.token, b, [{ subjectId: maths, periodsPerWeek: 6, teacherId: dev }, { subjectId: english, periodsPerWeek: 5, teacherId: meena }]);
  const rows = async (unit: typeof a) => (await request(app).get(`/api/v1/subjects/allotments?classId=${unit.classId}&sectionId=${unit.sectionId}`).set(auth(s.token))).body.data.rows as Row[];
  const row = async (unit: typeof a, subjectId: string) => (await rows(unit)).find((r) => r.subjectId === subjectId)!;
  const lessonAt = async (unit: typeof a, day: number, period: number) => {
    const view = await request(app).get(`${grid}?classId=${unit.classId}&sectionId=${unit.sectionId}`).set(auth(s.token));
    const found = (view.body.data.cells as { day: number; period: number; lessons: Lesson[] }[]).find((c) => c.day === day && c.period === period);
    return found?.lessons[0] ?? null;
  };
  return { ...s, a, b, maths, english, meena, dev, anil, row, lessonAt };
}

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("a teacher leaves and nobody takes over", () => {
  it("is never stopped by their classes: those have no teacher now, and the lessons stay in the timetable", async () => {
    const r = await ready();
    expect((await put(r.token, r.a, [cell(1, 1, lesson(r.maths)), cell(1, 2, lesson(r.english))])).status).toBe(200);
    const res = await leave(r.token, r.meena);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.isActive).toBe(false);
    expect(res.body.data.load.sections).toBe(0);
    expect(res.body.data.emptiedPeriods).toBeUndefined();
    expect(await r.row(r.a, r.maths)).toMatchObject({ teacherId: null, backups: [] });
    expect(await r.row(r.b, r.english)).toMatchObject({ teacherId: null });
    // Where they were only a backup, they are one no longer; the subject keeps its teacher.
    expect(await r.row(r.a, r.english)).toMatchObject({ teacherId: r.dev, backups: [] });
    expect(await r.lessonAt(r.a, 1, 1)).toMatchObject({ subjectId: r.maths, teacherId: null });
    // The timetable can be saved afterwards.
    expect((await put(r.token, r.a, [cell(1, 1, lesson(r.maths))])).status).toBe(200);
  });

  it("a period they stood in goes back to the subject's teacher, or is emptied when that teacher is elsewhere then", async () => {
    const r = await ready();
    // Anil stands in for Meena in 5-A's Mathematics on Monday and Tuesday; on Monday Meena is in 5-B at that time.
    expect((await put(r.token, r.a, [cell(1, 1, lesson(r.maths, { teacherId: r.anil })), cell(2, 1, lesson(r.maths, { teacherId: r.anil }))])).status).toBe(200);
    expect((await put(r.token, r.b, [cell(1, 1, lesson(r.english))])).status).toBe(200);
    const res = await leave(r.token, r.anil);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.emptiedPeriods).toBe(1);
    expect(await r.lessonAt(r.a, 1, 1)).toBeNull();
    expect(await r.lessonAt(r.a, 2, 1)).toMatchObject({ subjectId: r.maths, teacherId: null });
    expect(await r.lessonAt(r.b, 1, 1)).toMatchObject({ subjectId: r.english });
    expect(await r.row(r.a, r.maths)).toMatchObject({ teacherId: r.meena, backups: [] });
  });
});

describe("a teacher leaves and another takes over first", () => {
  it("gives the classes; the new teacher is never also their own backup, and the one who left is nobody's", async () => {
    const r = await ready();
    const res = await giveAndLeave(r.token, r.meena, r.anil);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((await teacherOf(r.token, r.meena)).isActive).toBe(false);
    expect(await r.row(r.a, r.maths)).toMatchObject({ teacherId: r.anil, backups: [] });
    expect(await r.row(r.a, r.english)).toMatchObject({ teacherId: r.dev, backups: [] });
    expect(await r.row(r.b, r.english)).toMatchObject({ teacherId: r.anil });
    expect((await teacherOf(r.token, r.anil)).load.sections).toBe(2);
  });

  it("is refused when the new teacher would be in two places, and the teacher can still leave without giving them", async () => {
    const r = await ready();
    expect((await put(r.token, r.a, [cell(1, 1, lesson(r.maths))])).status).toBe(200);
    expect((await put(r.token, r.b, [cell(1, 1, lesson(r.maths))])).status).toBe(200);
    expect((await giveAndLeave(r.token, r.meena, r.dev)).body.code).toBe("TIMETABLE_CLASHES");
    expect((await teacherOf(r.token, r.meena)).isActive).toBe(true);
    expect((await leave(r.token, r.meena)).status).toBe(200);
  });

  it("a staff member who also teaches is inactive on the Staff list too, and their login closes", async () => {
    const r = await ready();
    const neha = (await postStaff(r.token, { name: "Neha Joshi", role: "vice_principal", alsoTeacher: true, mobile: "9876500002", login: { username: "sun.neha", password: LOGIN_PASSWORD } })).body.data as { id: string };
    const teacherId = (await StaffMember.findOne({ _id: neha.id, tenantId: r.tenantId }).lean())!.teacherId!.toString();
    await saveAllotments(r.token, r.b, [{ subjectId: r.maths, periodsPerWeek: 6, teacherId }, { subjectId: r.english, periodsPerWeek: 5, teacherId: r.meena }]);
    expect((await giveAndLeave(r.token, teacherId, r.anil)).status).toBe(200);
    expect((await request(app).get(`/api/v1/staff/members/${neha.id}`).set(auth(r.token))).body.data.status).toBe("inactive");
    expect((await request(app).post("/api/v1/auth/login").send({ identifier: emailOf("sun.neha"), password: LOGIN_PASSWORD })).status).toBe(403);
    expect(await r.row(r.b, r.maths)).toMatchObject({ teacherId: r.anil });
  });
});

describe("a principal who also teaches", () => {
  it("marked as left on the Teacher page, cannot sign in; brought back, can again", async () => {
    const r = await ready();
    const made = (await postStaff(r.token, { name: "Prem Nath", role: "principal", alsoTeacher: true, mobile: "9876500003", login: { username: "sun.prem", password: LOGIN_PASSWORD } })).body.data as { id: string };
    const teacherId = (await StaffMember.findOne({ _id: made.id, tenantId: r.tenantId }).lean())!.teacherId!.toString();
    const signIn = () => request(app).post("/api/v1/auth/login").send({ identifier: emailOf("sun.prem"), password: LOGIN_PASSWORD });
    expect((await signIn()).status).toBe(200);
    expect((await leave(r.token, teacherId)).status).toBe(200);
    expect((await signIn()).status).toBe(403);
    expect((await request(app).patch(`/api/v1/staff/teachers/${teacherId}`).set(auth(r.token)).send({ isActive: true })).status).toBe(200);
    expect((await signIn()).status).toBe(200);
  });
});
