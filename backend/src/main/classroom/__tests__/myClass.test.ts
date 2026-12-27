import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { clock } from "../../../utils/clock";
import { classroomSchool } from "../../../test/classroom";
import { addTiming, auth, saveAllotments } from "../../../test/timetable";
import { schoolDayOnOrBefore } from "../../../test/schoolDay";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { Teacher } from "../../staff/models/Teacher";

/**
 * My class (2026-12-03): every class a teacher holds a post in or teaches, one at a time. A post (class teacher or Mother teacher, or helper
 * teacher) gives the class's students with all their details; a subject taught there gives their names and parents' names only, and its
 * attendance to look at (user: "uss teacher ko ... normal deatils view kr skta h aur kuch nhi").
 */

const API = "/api/v1";
type Unit = { classId: string; sectionId: string | null };
const unitQuery = (unit: Unit) => `classId=${unit.classId}&sectionId=${unit.sectionId ?? "none"}`;
const myClass = (token: string, unit?: Unit) => request(app).get(`${API}/classroom/my-class${unit ? `?${unitQuery(unit)}` : ""}`).set(auth(token));
const oneStudent = (token: string, id: string) => request(app).get(`${API}/classroom/my-class/students/${id}`).set(auth(token));
const attendance = (token: string, unit: Unit, date: string) => request(app).get(`${API}/classroom/my-class/attendance?${unitQuery(unit)}&date=${date}`).set(auth(token));
const teachersAttendance = (token: string, unit: Unit, date: string) => request(app).get(`${API}/classroom/my-class/teachers-attendance?${unitQuery(unit)}&date=${date}`).set(auth(token));
const me = async (token: string) => (await request(app).get(`${API}/auth/me`).set(auth(token))).body.data.user as { holdsClass?: boolean };

const mapNames = (rows: { name: string }[]) => rows.map((r) => r.name);

async function preSchool() {
  const s = await classroomSchool();
  const department = (await request(app).post(`${API}/academics/departments`).set(auth(s.token)).send({ name: "Pre-Primary" })).body.data;
  await request(app).patch(`${API}/academics/classes/${s.class5.id}`).set(auth(s.token)).send({ departmentId: department.id });
  await addTiming(s.token);
  const helper = await request(app).put(`${API}/staff/class-teachers/helper`).set(auth(s.token)).send({ ...s.a, teacherId: s.kiran });
  expect(helper.status, JSON.stringify(helper.body)).toBe(200);
  return s;
}

beforeEach(async () => {
  await seedSuperAdmin();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the section's letter (asked 2026-12-03: a lone \"A\" says nothing)", () => {
  it("a class with one section is named by the class alone on the teacher's pages; with two, each section is named", async () => {
    const s = await classroomSchool();
    const date = schoolDayOnOrBefore(todayInIndia());
    const asked = await request(app).post(`${API}/parent/children/${s.asha.id}/leaves`).set(auth(s.tokens.ravi)).send({ fromDate: todayInIndia(), reason: "Fever" });
    expect(asked.status, JSON.stringify(asked.body)).toBe(201);
    const read = async (path: string) => {
      const res = await request(app).get(`${API}${path}`).set(auth(s.tokens.meena));
      expect(res.status, `${path} ${JSON.stringify(res.body)}`).toBe(200);
      return res.body.data;
    };
    const names = async () => ({
      myClasses: (await read("/classroom/my-classes")).items[0].label,
      myClass: (await read("/classroom/my-class")).open.label,
      attendance: (await read(`/classroom/attendance?${unitQuery(s.a)}&date=${date}`)).label,
      diary: (await read(`/classroom/diary?${unitQuery(s.a)}&date=${date}`)).label,
      tests: (await read(`/classroom/tests?${unitQuery(s.a)}`)).label,
      leave: (await read("/classroom/leaves")).items[0].label,
      away: (await read("/classroom/my-class/teachers-away")).items[0].label,
    });
    const all = (label: string) => ({ myClasses: label, myClass: label, attendance: label, diary: label, tests: label, leave: label, away: label });
    expect(await names()).toEqual(all("Class 5"));
    expect((await request(app).post(`${API}/academics/classes/${s.class5.id}/sections`).set(auth(s.token)).send({ name: "B" })).status).toBe(201);
    expect(await names()).toEqual(all("Class 5A"));
  });
});

describe("My class", () => {
  it("gives the class teacher and the helper the class's name and its students, saying which they are", async () => {
    const s = await preSchool();
    const mine = await myClass(s.tokens.meena);
    expect(mine.status, JSON.stringify(mine.body)).toBe(200);
    expect(mine.body.data.classes).toEqual([{ classId: s.a.classId, sectionId: s.a.sectionId, label: "Class 5", post: "class_teacher", subjects: ["Mathematics"] }]);
    expect(mapNames(mine.body.data.open.students)).toEqual(["Asha Verma", "Kabir Rao"]);
    // Rows as on the school's Students page, with who teaches the class.
    expect(mine.body.data.open).toMatchObject({ label: "Class 5", post: "class_teacher", takesAttendance: true, classTeacher: { id: s.meena, name: "Meena Singh" }, helper: { id: s.kiran, name: "Kiran Rao" }, motherWay: false });
    expect(Object.keys(mine.body.data.open.students[0]).sort()).toEqual(["admissionDate", "admissionNumber", "dateOfBirth", "firstName", "gender", "id", "lastName", "name", "photo", "place", "primaryGuardian", "status"]);
    expect(mine.body.data.open.students[0]).toMatchObject({ dateOfBirth: "2018-05-14", status: "active", place: { className: "Class 5", sectionName: "A" }, primaryGuardian: { name: "Ravi Verma", relation: "Father" } });
    expect(mine.body.data.open.students[0].primaryGuardian.mobile).toMatch(/^[0-9]{10}$/);

    const theirs = (await myClass(s.tokens.kiran)).body.data;
    expect(theirs.classes).toEqual([{ classId: s.a.classId, sectionId: s.a.sectionId, label: "Class 5", post: "helper_teacher", subjects: [] }]);
    expect(mapNames(theirs.open.students)).toEqual(["Asha Verma", "Kabir Rao"]);
  });

  it("calls the class teacher the Mother teacher where the week is kept that way", async () => {
    const s = await preSchool();
    await request(app).put(`${API}/timetable/grid`).set(auth(s.token)).send({ ...s.a, cells: [], style: "mother" });
    expect((await myClass(s.tokens.meena)).body.data.open.post).toBe("mother_teacher");
    // The helper is told the class is kept that way.
    expect((await myClass(s.tokens.kiran)).body.data.open).toMatchObject({ post: "helper_teacher", motherWay: true });
  });

  it("gives the post holder one student of the class with parents and address, nothing of the school's own records", async () => {
    const s = await preSchool();
    const res = await oneStudent(s.tokens.kiran, s.asha.id);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toMatchObject({ name: "Asha Verma", address: { line1: "12 MG Road", city: "Bhopal" }, guardians: [{ name: "Ravi Verma", relation: "Father", isPrimary: true }] });
    expect(res.body.data.guardians[0].mobile).toMatch(/^[0-9]{10}$/);
    expect(Object.keys(res.body.data).sort()).toEqual(["address", "admissionDate", "admissionNumber", "bloodGroup", "dateOfBirth", "emergencyMobile", "firstName", "gender", "guardians", "id", "lastName", "medicalNotes", "name", "place", "primaryGuardian", "status"]);
    // A child of another class, a person who is not a teacher, another school.
    expect((await oneStudent(s.tokens.meena, s.mira.id)).status).toBe(404);
    expect((await oneStudent(s.token, s.asha.id)).status).toBe(403);
    const other = await classroomSchool("Other Public School", "oth.");
    expect((await oneStudent(other.tokens.meena, s.asha.id)).status).toBe(404);
  });

  it("stays when the school takes the attendance away from the post", async () => {
    const s = await preSchool();
    await request(app).put(`${API}/permissions/helper_teacher`).set(auth(s.token)).send({ permissions: [] });
    const open = (await myClass(s.tokens.kiran)).body.data.open;
    expect(open.students).toHaveLength(2);
    expect(open).not.toHaveProperty("takesAttendance");
  });

  it("lists every class a teacher teaches or holds, in school order, and opens their own class first", async () => {
    const s = await classroomSchool();
    await saveAllotments(s.token, s.one, [{ subjectId: s.maths, periodsPerWeek: 4, teacherId: s.meena }]);
    const mine = (await myClass(s.tokens.meena)).body.data;
    expect(mine.classes.map((c: { label: string; post: string | null; subjects: string[] }) => [c.label, c.post, c.subjects])).toEqual([
      ["Class 1", null, ["Mathematics"]],
      ["Class 5", "class_teacher", ["Mathematics"]],
    ]);
    // Their own class, though Class 1 comes first in the school.
    expect(mine.open.label).toBe("Class 5");
    const other = (await myClass(s.tokens.meena, s.one)).body.data;
    expect(other.open).toMatchObject({ label: "Class 1", post: null });
    expect(mapNames(other.open.students)).toEqual(["Mira Shah"]);
    // Not their class there: no phone, nothing to mark.
    expect(other.open.students[0].primaryGuardian).toMatchObject({ name: "Anil Shah", mobile: null });
    expect(other.open).not.toHaveProperty("takesAttendance");
  });

  it("gives a teacher who only teaches a subject the class's students without anyone's phone", async () => {
    const s = await preSchool();
    const mine = (await myClass(s.tokens.dev)).body.data;
    expect(mine.classes).toEqual([{ classId: s.a.classId, sectionId: s.a.sectionId, label: "Class 5", post: null, subjects: ["English"] }]);
    expect(mapNames(mine.open.students)).toEqual(["Asha Verma", "Kabir Rao"]);
    expect(mine.open.students.map((c: { primaryGuardian: { mobile: string | null } }) => c.primaryGuardian.mobile)).toEqual([null, null]);
    expect(mine.open.classTeacher).toEqual({ id: s.meena, name: "Meena Singh" });
  });

  it("gives that subject teacher one student's names and parents' names, never a phone, address or health note", async () => {
    const s = await preSchool();
    const res = await oneStudent(s.tokens.dev, s.asha.id);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(Object.keys(res.body.data).sort()).toEqual(["admissionDate", "admissionNumber", "dateOfBirth", "firstName", "gender", "guardians", "id", "lastName", "name", "place", "primaryGuardian", "status"]);
    expect(res.body.data.guardians).toEqual([{ name: "Ravi Verma", relation: "Father", isPrimary: true }]);
    // Ravi's phone, as the class teacher reads it, is nowhere in what the subject teacher is sent.
    const phone = (await oneStudent(s.tokens.meena, s.asha.id)).body.data.guardians[0].mobile as string;
    expect(phone).toMatch(/^[0-9]{10}$/);
    expect(JSON.stringify(res.body.data)).not.toContain(phone);
    expect(JSON.stringify(res.body.data)).not.toMatch(/MG Road|Bhopal/);
    // A child of a class they do not teach.
    expect((await oneStudent(s.tokens.dev, s.mira.id)).status).toBe(404);
  });

  it("is nothing for a teacher with no class, refused for a class that is not theirs and to anyone who is not a teacher", async () => {
    const s = await classroomSchool();
    expect((await myClass(s.tokens.kiran)).body.data).toEqual({ classes: [], open: null });
    const notTheirs = await myClass(s.tokens.dev, s.one);
    expect(notTheirs.status).toBe(403);
    expect(notTheirs.body.code).toBe("NOT_YOUR_CLASS");
    expect((await myClass(s.token)).status).toBe(403);
    expect((await myClass(s.tokens.ravi)).status).toBe(403);
  });

  it("never shows another school's class", async () => {
    const s = await preSchool();
    const other = await classroomSchool("Other Public School", "oth.");
    const data = (await myClass(other.tokens.meena)).body.data;
    expect(data.classes).toHaveLength(1);
    expect(data.classes[0].classId).not.toBe(s.a.classId);
    expect(data.open.students.map((c: { id: string }) => c.id)).not.toContain(s.asha.id);
    for (const res of [await myClass(other.tokens.meena, s.a), await attendance(other.tokens.meena, s.a, "2026-11-10"), await teachersAttendance(other.tokens.meena, s.a, "2026-11-10")]) {
      expect(res.status).toBe(403);
    }
  });

  it("says Mother teacher on the attendance sheet and in My classes where the week is kept that way", async () => {
    const s = await preSchool();
    const sheet = async () => (await request(app).get(`${API}/classroom/attendance?classId=${s.a.classId}&sectionId=${s.a.sectionId}&date=2026-11-12`).set(auth(s.tokens.kiran))).body.data;
    const mine = async (token: string) => (await request(app).get(`${API}/classroom/my-classes`).set(auth(token))).body.data.items[0];
    expect(await sheet()).not.toHaveProperty("motherWay");
    expect(await mine(s.tokens.meena)).not.toHaveProperty("isMotherTeacher");

    await request(app).put(`${API}/timetable/grid`).set(auth(s.token)).send({ ...s.a, cells: [], style: "mother" });
    expect((await sheet()).motherWay).toBe(true);
    expect(await mine(s.tokens.meena)).toMatchObject({ isClassTeacher: true, isMotherTeacher: true });
    // The helper is the helper there, not the Mother teacher.
    expect(await mine(s.tokens.kiran)).not.toHaveProperty("isMotherTeacher");
  });

  it("is told to the menu by the session, only for a teacher who holds a post", async () => {
    const s = await preSchool();
    expect((await me(s.tokens.meena)).holdsClass).toBe(true);
    expect((await me(s.tokens.kiran)).holdsClass).toBe(true);
    expect((await me(s.tokens.dev)).holdsClass).toBeUndefined();
    expect((await me(s.token)).holdsClass).toBeUndefined();
  });
});

/** Today is Tuesday 10 November 2026. */
const TODAY = "2026-11-10";
const atEight = () => vi.spyOn(clock, "now").mockReturnValue(new Date(`${TODAY}T08:00:00+05:30`));

describe("My class: who came, to look at", () => {
  async function taken() {
    const s = await preSchool();
    atEight();
    const saved = await request(app)
      .put(`${API}/classroom/attendance`)
      .set(auth(s.tokens.meena))
      .send({ ...s.a, date: TODAY, marks: [{ studentId: s.asha.id, status: "present" }, { studentId: s.kabir.id, status: "absent", reason: "Fever" }] });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    return s;
  }

  it("shows a subject teacher a child on leave with the days of the leave and why (2026-12-06), and no reason for an absence", async () => {
    const s = await taken();
    const last = new Date(`${TODAY}T00:00:00.000Z`);
    last.setUTCDate(last.getUTCDate() + 2);
    const toDate = last.toISOString().slice(0, 10);
    const leave = (await request(app).post(`${API}/parent/children/${s.kabir.id}/leaves`).set(auth(s.tokens.sita)).send({ fromDate: TODAY, toDate, reason: "Fever" })).body.data;
    await request(app).post(`${API}/classroom/leaves/${leave.id}/decide`).set(auth(s.tokens.meena)).send({ status: "approved" });
    await request(app).put(`${API}/classroom/attendance`).set(auth(s.tokens.meena)).send({ ...s.a, date: TODAY, marks: [{ studentId: s.asha.id, status: "absent", reason: "Cold" }, { studentId: s.kabir.id, status: "leave" }] });
    const kids = (await attendance(s.tokens.dev, s.a, TODAY)).body.data.students as { name: string; status: string | null; leave?: object; reason?: string }[];
    const kabir = kids.find((c) => c.name === "Kabir Rao")!;
    expect(kabir.leave).toEqual({ fromDate: TODAY, toDate, days: 3, reason: "Fever" });
    // Asha was marked absent that day: only the mark, never her reason or a leave.
    const asha = kids.find((c) => c.name === "Asha Verma")!;
    expect(asha.leave).toBeUndefined();
    expect(asha.reason).toBeUndefined();
  });

  it("shows a subject teacher who came and who did not, never the reason", async () => {
    const s = await taken();
    const res = await attendance(s.tokens.dev, s.a, TODAY);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toEqual({
      classId: s.a.classId,
      sectionId: s.a.sectionId,
      label: "Class 5",
      date: TODAY,
      holiday: null,
      saved: true,
      counts: { present: 1, absent: 1, late: 0, half_day: 0, leave: 0 },
      total: 2,
      students: [
        { id: s.asha.id, name: "Asha Verma", admissionNumber: s.asha.admissionNumber, rollNumber: s.asha.rollNumber ?? null, status: "present" },
        { id: s.kabir.id, name: "Kabir Rao", admissionNumber: s.kabir.admissionNumber, rollNumber: s.kabir.rollNumber ?? null, status: "absent" },
      ],
    });
    expect(JSON.stringify(res.body.data)).not.toContain("Fever");
    // Looking is all: they still cannot mark.
    expect((await request(app).put(`${API}/classroom/attendance`).set(auth(s.tokens.dev)).send({ ...s.a, date: TODAY, marks: [] })).status).toBe(403);
  });

  it("gives a subject teacher the register of the class for some days: who came and who did not, never a reason", async () => {
    const s = await taken();
    const res = await request(app).get(`${API}/classroom/my-class/register?${unitQuery(s.a)}&from=2026-11-09&to=${TODAY}`).set(auth(s.tokens.dev));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const kids = res.body.data.students as { name: string; records: { date: string; status: string; reason?: string }[]; tally: { present: number; absent: number } }[];
    expect(kids.map((c) => [c.name, c.records.map((r) => [r.date, r.status])])).toEqual([
      ["Asha Verma", [[TODAY, "present"]]],
      ["Kabir Rao", [[TODAY, "absent"]]],
    ]);
    expect(kids[1].tally).toMatchObject({ absent: 1, present: 0 });
    expect(JSON.stringify(res.body)).not.toContain("Fever");
    expect(res.body.data.days.map((d: { date: string }) => d.date)).toEqual(["2026-11-09", TODAY]);
  });

  it("does not give the register of a class that is not the teacher's", async () => {
    const s = await taken();
    const res = await request(app).get(`${API}/classroom/my-class/register?${unitQuery(s.one)}&from=2026-11-09&to=${TODAY}`).set(auth(s.tokens.dev));
    expect(res.status).toBe(403);
  });

  it("says nobody is marked on a day it was not taken, and when the school is closed", async () => {
    const s = await taken();
    const before = (await attendance(s.tokens.dev, s.a, "2026-11-09")).body.data;
    expect(before).toMatchObject({ saved: false, counts: { present: 0, absent: 0, late: 0, half_day: 0, leave: 0 }, total: 2 });
    expect(before.students.map((c: { status: string | null }) => c.status)).toEqual([null, null]);
    expect((await attendance(s.tokens.dev, s.a, "2026-11-08")).body.data).toMatchObject({ closed: true, saved: false });
    await request(app).post(`${API}/classroom/calendar`).set(auth(s.token)).send({ title: "Founders Day", kind: "holiday", startDate: "2026-11-06" });
    expect((await attendance(s.tokens.dev, s.a, "2026-11-06")).body.data.holiday).toEqual({ title: "Founders Day" });
  });

  it("opens any day of the running year, not one ahead or outside it", async () => {
    const s = await taken();
    expect((await attendance(s.tokens.dev, s.a, "2026-04-01")).status).toBe(200);
    for (const date of ["2026-11-11", "2026-03-31"]) {
      const res = await attendance(s.tokens.dev, s.a, date);
      expect(res.status, date).toBe(400);
      expect(res.body.code).toBe("VALIDATION_ERROR");
    }
  });

  it("is only for a class they teach or hold with the attendance, and only for a teacher", async () => {
    const s = await taken();
    expect((await attendance(s.tokens.dev, s.one, TODAY)).status).toBe(403);
    expect((await attendance(s.token, s.a, TODAY)).status).toBe(403);
    expect((await attendance(s.tokens.kiran, s.a, TODAY)).status).toBe(200);
    await request(app).put(`${API}/permissions/helper_teacher`).set(auth(s.token)).send({ permissions: [] });
    expect((await attendance(s.tokens.kiran, s.a, TODAY)).status).toBe(403);
  });
});

describe("My class: the class's teachers' attendance", () => {
  const mark = (token: string, teacherId: string, status: "present" | "absent" | "leave", extra: object = {}) =>
    request(app).put(`${API}/attendance/teachers/${teacherId}/day`).set(auth(token)).send({ date: TODAY, status, ...extra });

  async function marked() {
    const s = await preSchool();
    // A check-in at 08:40 is marked once 08:40 has come (a time still ahead today is refused).
    vi.spyOn(clock, "now").mockReturnValue(new Date(`${TODAY}T09:00:00+05:30`));
    expect((await mark(s.token, s.dev, "present", { time: "08:40" })).status).toBe(200);
    expect((await mark(s.token, s.kiran, "absent", { note: "Family matter" })).status).toBe(200);
    return s;
  }

  it("tells the class teacher when each teacher of the class came, and who is absent, never a note", async () => {
    const s = await marked();
    const res = await teachersAttendance(s.tokens.meena, s.a, TODAY);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toEqual({
      classId: s.a.classId,
      sectionId: s.a.sectionId,
      label: "Class 5",
      date: TODAY,
      holiday: null,
      teachers: [
        { teacherId: s.dev, name: "Dev Patel", subjects: ["English"], post: null, status: "late", checkedInTime: "08:40", lateByMinutes: 10 },
        { teacherId: s.kiran, name: "Kiran Rao", subjects: [], post: "helper_teacher", status: "absent", checkedInTime: null, lateByMinutes: null },
      ],
    });
    expect(JSON.stringify(res.body.data)).not.toContain("Family matter");
  });

  it("shows the helper the same, with the class teacher in it and never themselves", async () => {
    const s = await marked();
    // Meena was in the app before this day and has no mark yet: still to check in.
    await Teacher.collection.updateMany({}, { $set: { createdAt: new Date("2026-04-01T00:00:00Z") } });
    const rows = (await teachersAttendance(s.tokens.kiran, s.a, TODAY)).body.data.teachers;
    expect(rows.map((t: { name: string; post: string | null; status: string }) => [t.name, t.post, t.status])).toEqual([
      ["Dev Patel", null, "late"],
      ["Meena Singh", "class_teacher", "pending"],
    ]);
  });

  it("is only for the class's own teacher, on a day that is not ahead", async () => {
    const s = await marked();
    expect((await teachersAttendance(s.tokens.dev, s.a, TODAY)).status).toBe(403);
    expect((await teachersAttendance(s.token, s.a, TODAY)).status).toBe(403);
    expect((await teachersAttendance(s.tokens.meena, s.one, TODAY)).status).toBe(403);
    expect((await teachersAttendance(s.tokens.meena, s.a, "2026-11-11")).status).toBe(400);
  });
});

describe("My class: find a student (the search on a teacher's home)", () => {
  const find = (token: string, search: string) => request(app).get(`${API}/classroom/my-class/search?search=${encodeURIComponent(search)}`).set(auth(token));

  it("finds a student of any of my classes by name or admission number, and says only where they sit", async () => {
    const s = await classroomSchool();
    await saveAllotments(s.token, s.one, [{ subjectId: s.maths, periodsPerWeek: 4, teacherId: s.meena }]);
    const byName = await find(s.tokens.meena, "ash");
    expect(byName.status, JSON.stringify(byName.body)).toBe(200);
    expect(mapNames(byName.body.data.items)).toEqual(["Asha Verma", "Mira Shah"].filter((n) => n.toLowerCase().includes("ash")));
    expect(byName.body.data.more).toBe(false);
    expect(Object.keys(byName.body.data.items[0]).sort()).toEqual(["admissionNumber", "classId", "classLabel", "id", "name", "rollNumber", "sectionId"]);
    expect(byName.body.data.items[0]).toMatchObject({ id: s.asha.id, classId: s.a.classId, sectionId: s.a.sectionId, classLabel: "Class 5" });
    // A class they only teach a subject in is searched too.
    expect((await find(s.tokens.meena, "mira")).body.data.items).toMatchObject([{ name: "Mira Shah", classLabel: "Class 1", sectionId: null }]);
    expect(mapNames((await find(s.tokens.meena, s.kabir.admissionNumber)).body.data.items)).toEqual(["Kabir Rao"]);
  });

  it("never reaches a class that is not mine or another school, needs a word and is a teacher's only", async () => {
    const s = await classroomSchool();
    expect((await find(s.tokens.dev, "mira")).body.data.items).toEqual([]);
    expect((await find(s.tokens.kiran, "asha")).body.data).toEqual({ items: [], more: false });
    const other = await classroomSchool("Other Public School", "oth.");
    const theirs = (await find(other.tokens.meena, "asha")).body.data.items as { id: string }[];
    expect(theirs.map((c) => c.id)).toEqual([other.asha.id]);
    expect((await find(s.tokens.meena, "   ")).status).toBe(400);
    expect((await find(s.token, "asha")).status).toBe(403);
    expect((await find(s.tokens.ravi, "asha")).status).toBe(403);
  });
});
