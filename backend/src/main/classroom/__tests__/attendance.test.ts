import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { LOGIN_PASSWORD, admit, classroomSchool, signInAs } from "../../../test/classroom";
import { emailOf } from "../../../test/logins";
import { schoolDayOnOrBefore } from "../../../test/schoolDay";
import { addClass, addTeacher, auth } from "../../../test/timetable";
import { Notification } from "../../notifications/models/Notification";
import { NotificationService } from "../../notifications/services/notification.service";
import { todayInIndia } from "../../students/schemas/students.schemas";

/**
 * Attendance (docs/parent-teacher-flow.md, phase 3): taken once a day for a section (or a class without sections) by its class teacher ONLY
 * (2026-11-17: the school looks, it does not mark): everyone is Present to start with, an approved leave is already Leave; one Save. Not on a holiday, not in the future. The
 * parent sees their child's days and percentage.
 */

const shift = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
/** The real today (for what is "in the future"), and the day the tests take attendance on: today, or the Saturday before when today is a Sunday. */
const realToday = todayInIndia();
const today = schoolDayOnOrBefore(realToday);
const yesterday = schoolDayOnOrBefore(shift(today, -1));
const sheet = (token: string, unit: { classId: string; sectionId: string | null }, date: string) =>
  request(app).get(`/api/v1/classroom/attendance?classId=${unit.classId}&sectionId=${unit.sectionId ?? "none"}&date=${date}`).set(auth(token));
const save = (token: string, unit: { classId: string; sectionId: string | null }, date: string, marks: object[]) =>
  request(app).put("/api/v1/classroom/attendance").set(auth(token)).send({ ...unit, date, marks });

beforeEach(async () => {
  await seedSuperAdmin();
});

const markOne = (token: string, studentId: string, date: string) =>
  request(app).put("/api/v1/classroom/attendance/student").set(auth(token)).send({ studentId, date, status: "absent" });

describe("a class with three sections (A, B, C): each its own class teacher (asked 2026-12-03)", () => {
  it("gives every class teacher their own section only: its children, its attendance, and nothing of the other two", async () => {
    const s = await classroomSchool();
    const class8 = await addClass(s.token, "Class 8", ["A", "B", "C"]);
    const sections = await Promise.all(
      class8.sections.map(async (section, i) => {
        const unit = { classId: class8.id, sectionId: section.id };
        const username = `eight.${section.name.toLowerCase()}`;
        const teacherId = await addTeacher(s.token, `Teacher ${section.name}`, { mobile: `930000000${i}`, login: { username, password: LOGIN_PASSWORD } });
        const posted = await request(app).put("/api/v1/staff/class-teachers").set(auth(s.token)).send({ ...unit, teacherId });
        expect(posted.status, JSON.stringify(posted.body)).toBe(200);
        const admitted = await admit(s.token, unit.classId, unit.sectionId, `Child ${section.name}`, "Sharma", { name: "Parent Sharma", relation: "Father", isPrimary: true, mobile: `931000000${i}` });
        expect(admitted.status, JSON.stringify(admitted.body)).toBe(201);
        return { unit, name: section.name, child: { id: admitted.body.data.id as string, name: `Child ${section.name} Sharma` }, token: await signInAs(emailOf(username)) };
      })
    );

    for (const mine of sections) {
      const classes = (await request(app).get("/api/v1/classroom/my-classes").set(auth(mine.token))).body.data.items;
      expect(classes.map((c: { label: string; isClassTeacher: boolean }) => [c.label, c.isClassTeacher]), mine.name).toEqual([[`Class 8${mine.name}`, true]]);
      const myClass = (await request(app).get("/api/v1/classroom/my-class").set(auth(mine.token))).body.data;
      expect(myClass.open.students.map((c: { name: string }) => c.name), mine.name).toEqual([mine.child.name]);
      expect(myClass.open.classTeacher.name).toBe(`Teacher ${mine.name}`);
      const saved = await save(mine.token, mine.unit, today, [{ studentId: mine.child.id, status: "present" }]);
      expect(saved.status, JSON.stringify(saved.body)).toBe(200);
      for (const other of sections.filter((o) => o.name !== mine.name)) {
        expect((await sheet(mine.token, other.unit, today)).status, `${mine.name} reads ${other.name}`).toBe(403);
        expect((await save(mine.token, other.unit, today, [{ studentId: other.child.id, status: "absent" }])).status, `${mine.name} marks ${other.name}`).toBe(403);
      }
    }

    // The school sees the three sections apart, each with its own class teacher.
    const day = await request(app).get("/api/v1/attendance/students/day").query({ date: today, classId: class8.id }).set(auth(s.token));
    expect(day.body.data.groups.map((g: { label: string; saved: boolean; classTeacher: { name: string } }) => [g.label, g.classTeacher.name, g.saved])).toEqual([
      ["Class 8A", "Teacher A", true],
      ["Class 8B", "Teacher B", true],
      ["Class 8C", "Teacher C", true],
    ]);
  });
});

describe("a child who joined after the day was saved (found in the real app, 2026-12-03)", () => {
  it("is flagged as not marked and is in no count, until the sheet is saved again", async () => {
    const s = await classroomSchool();
    await save(s.tokens.meena, s.a, today, [
      { studentId: s.asha.id, status: "present" },
      { studentId: s.kabir.id, status: "absent" },
    ]);
    const zoya = (await admit(s.token, s.a.classId, s.a.sectionId, "Zoya", "Khan", { name: "Imran Khan", relation: "Father", isPrimary: true, mobile: "9000000099" })).body.data;
    const read = (await sheet(s.tokens.meena, s.a, today)).body.data as { students: { name: string; unmarked?: true }[] };
    expect(read.students.map((c) => [c.name, !!c.unmarked])).toEqual([
      ["Asha Verma", false],
      ["Kabir Rao", false],
      ["Zoya Khan", true],
    ]);
    expect(read).toMatchObject({ saved: true, total: 3, counts: { present: 1, absent: 1, late: 0, half_day: 0, leave: 0 } });
    const again = await save(s.tokens.meena, s.a, today, [s.asha, s.kabir, zoya].map((c) => ({ studentId: c.id, status: "present" })));
    expect(again.body.data.counts).toEqual({ present: 3, absent: 0, late: 0, half_day: 0, leave: 0 });
    expect(again.body.data.students.some((c: { unmarked?: true }) => c.unmarked)).toBe(false);
    // A day nobody saved flags nobody: it starts as everyone Present.
    expect((await sheet(s.tokens.meena, s.a, yesterday)).body.data.students.some((c: { unmarked?: true }) => c.unmarked)).toBe(false);
  });
});

describe("a day that cannot be a school day of this year", () => {
  const YEAR = "(1 Apr 2026 to 31 Mar 2027)";

  it("is refused outside the running academic year, for a whole sheet and for one child: it would count in this year's tally", async () => {
    const s = await classroomSchool();
    for (const date of ["2020-01-06", "2026-03-31", "2027-04-01"]) {
      const whole = await save(s.tokens.meena, s.a, date, [{ studentId: s.asha.id, status: "absent" }]);
      expect(whole.status, date).toBe(400);
      expect(whole.body.details).toContainEqual({ path: "date", message: `Attendance is taken only on days of the running academic year ${YEAR}` });
      const one = await markOne(s.tokens.meena, s.asha.id, date);
      expect(one.status, date).toBe(400);
      expect(one.body.details).toContainEqual({ path: "date", message: `Attendance is taken only on days of the running academic year ${YEAR}` });
    }
    // Nothing of it reached the parent's tally.
    const month = await request(app).get(`/api/v1/parent/children/${s.asha.id}/attendance?month=2020-01`).set(auth(s.tokens.ravi));
    expect(month.body.data.year.days).toBe(0);
  });

  it("does not take the same child twice in one sheet (which mark would count?)", async () => {
    const s = await classroomSchool();
    const res = await save(s.tokens.meena, s.a, yesterday, [{ studentId: s.asha.id, status: "present" }, { studentId: s.asha.id, status: "absent" }]);
    expect(res.status).toBe(400);
    expect(res.body.details).toContainEqual({ path: "marks.1.studentId", message: "A child is listed twice" });
  });

  it("is refused on a day the school does not run (a Sunday), for a whole sheet and for one child: it would count as a day in the year's percentage", async () => {
    const s = await classroomSchool();
    const SUNDAY = "2026-11-29";
    const whole = await save(s.tokens.meena, s.a, SUNDAY, [{ studentId: s.asha.id, status: "absent" }]);
    expect(whole.status).toBe(409);
    expect(whole.body.code).toBe("NOT_A_SCHOOL_DAY");
    const one = await markOne(s.tokens.meena, s.asha.id, SUNDAY);
    expect(one.status).toBe(409);
    expect(one.body.code).toBe("NOT_A_SCHOOL_DAY");
    // The day before is a school day.
    expect((await save(s.tokens.meena, s.a, "2026-11-28", [{ studentId: s.asha.id, status: "absent" }])).status).toBe(200);
  });
});

describe("taking attendance", () => {
  it("the class teacher opens the day: every child Present to start with, a child on approved leave already Leave", async () => {
    const s = await classroomSchool();
    const leave = (await request(app).post(`/api/v1/parent/children/${s.kabir.id}/leaves`).set(auth(s.tokens.sita)).send({ fromDate: today, reason: "Fever" })).body.data;
    await request(app).post(`/api/v1/classroom/leaves/${leave.id}/decide`).set(auth(s.tokens.meena)).send({ status: "approved" });

    const res = await sheet(s.tokens.meena, s.a, today);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ label: "Class 5", date: today, holiday: null, saved: false });
    expect(res.body.data.students.map((st: { name: string; status: string }) => [st.name, st.status])).toEqual([
      ["Asha Verma", "present"],
      ["Kabir Rao", "leave"],
    ]);
  });

  it("the sheet names the class teacher of the class, so the school's page can say whose class it is (2026-11-23); a class with none says null", async () => {
    const s = await classroomSchool();
    const res = await sheet(s.token, s.a, today);
    expect(res.body.data.classTeacher).toEqual({ id: s.meena, name: "Meena Singh" });
    // Class 1 has no class teacher in this school.
    const other = await sheet(s.token, s.one, today);
    expect(other.body.data.classTeacher).toBeNull();
  });

  describe("a search on the day's sheet (2026-11-22): the server narrows the children, the class's own numbers stay whole", () => {
    const find = (token: string, unit: { classId: string; sectionId: string | null }, search: string) =>
      request(app).get(`/api/v1/classroom/attendance`).query({ classId: unit.classId, sectionId: unit.sectionId ?? "none", date: today, search }).set(auth(token));

    it("keeps the children whose name or admission number holds the words typed (any case), with the place each has in the whole class", async () => {
      const s = await classroomSchool();
      const byName = await find(s.token, s.a, "  KAB ");
      expect(byName.status).toBe(200);
      expect(byName.body.data.students.map((st: { name: string }) => st.name)).toEqual(["Kabir Rao"]);
      // Kabir is the second child of the class, so a short list still says "02", not "01".
      expect(byName.body.data.students[0].position).toBe(2);

      const byNumber = await find(s.token, s.a, s.asha.admissionNumber.toLowerCase());
      expect(byNumber.body.data.students.map((st: { name: string }) => st.name)).toEqual(["Asha Verma"]);
      expect(byNumber.body.data.students[0].position).toBe(1);
    });

    it("the totals are the class's, not the search's: the ring and the counts do not shrink to the children shown", async () => {
      const s = await classroomSchool();
      await save(s.tokens.meena, s.a, today, [
        { studentId: s.asha.id, status: "present" },
        { studentId: s.kabir.id, status: "absent" },
      ]);
      const res = await find(s.token, s.a, "kabir");
      expect(res.body.data.students).toHaveLength(1);
      expect(res.body.data.total).toBe(2);
      expect(res.body.data.counts).toEqual({ present: 1, absent: 1, late: 0, half_day: 0, leave: 0 });
    });

    it("says nobody when nobody matches (and takes odd characters as plain text, not as a pattern); no search, or a blank one, is the whole class", async () => {
      const s = await classroomSchool();
      const none = await find(s.token, s.a, "zzz");
      expect(none.status).toBe(200);
      expect(none.body.data.students).toEqual([]);
      expect(none.body.data.total).toBe(2);
      expect((await find(s.token, s.a, "a(.*[")).body.data.students).toEqual([]);
      expect((await find(s.token, s.a, "   ")).body.data.students).toHaveLength(2);
      const plain = await sheet(s.token, s.a, today);
      expect(plain.body.data.students).toHaveLength(2);
      expect(plain.body.data.total).toBe(2);
      expect(plain.body.data.students.map((st: { position: number }) => st.position)).toEqual([1, 2]);
    });

    it("a very long search is refused", async () => {
      const s = await classroomSchool();
      expect((await find(s.token, s.a, "a".repeat(61))).status).toBe(400);
    });

    it("saving the day never depends on a search: the saved sheet that comes back is the whole class", async () => {
      const s = await classroomSchool();
      const saved = await save(s.tokens.meena, s.a, today, [
        { studentId: s.asha.id, status: "present" },
        { studentId: s.kabir.id, status: "late" },
      ]);
      expect(saved.body.data.students).toHaveLength(2);
      expect(saved.body.data.total).toBe(2);
    });
  });

  it("one Save keeps the day; opening it again shows what was saved, with who took it; saving again changes it", async () => {
    const s = await classroomSchool();
    const saved = await save(s.tokens.meena, s.a, today, [
      { studentId: s.asha.id, status: "present" },
      { studentId: s.kabir.id, status: "absent" },
    ]);
    expect(saved.status).toBe(200);
    expect(saved.body.data).toMatchObject({ saved: true, counts: { present: 1, absent: 1, late: 0, half_day: 0, leave: 0 }, markedBy: { name: "Meena Singh" } });
    expect((await sheet(s.token, s.a, today)).body.data.students.map((st: { status: string }) => st.status)).toEqual(["present", "absent"]);
    const again = await save(s.tokens.meena, s.a, today, [
      { studentId: s.asha.id, status: "late" },
      { studentId: s.kabir.id, status: "present" },
    ]);
    expect(again.body.data.counts).toEqual({ present: 1, absent: 0, late: 1, half_day: 0, leave: 0 });
  });

  it("is not taken on a holiday, in the future, or for a child who is not in that class", async () => {
    const s = await classroomSchool();
    await request(app).post("/api/v1/classroom/calendar").set(auth(s.token)).send({ title: "Diwali", kind: "holiday", startDate: yesterday });
    const holiday = await sheet(s.tokens.meena, s.a, yesterday);
    expect(holiday.body.data.holiday).toEqual({ title: "Diwali" });
    const onHoliday = await save(s.tokens.meena, s.a, yesterday, [{ studentId: s.asha.id, status: "present" }]);
    expect(onHoliday.status).toBe(409);
    expect(onHoliday.body.code).toBe("HOLIDAY");
    const future = await save(s.tokens.meena, s.a, shift(realToday, 1), [{ studentId: s.asha.id, status: "present" }]);
    expect(future.status).toBe(400);
    const stranger = await save(s.tokens.meena, s.a, today, [{ studentId: s.mira.id, status: "present" }]);
    expect(stranger.status).toBe(400);
    expect(stranger.body.code).toBe("NOT_IN_CLASS");
  });

  it("is taken only by the class teacher of that class; the school may open the day to look, but not take it", async () => {
    const s = await classroomSchool();
    for (const token of [s.tokens.dev, s.tokens.kiran]) {
      const res = await save(token, s.a, today, [{ studentId: s.asha.id, status: "present" }]);
      expect(res.status).toBe(403);
      expect(res.body.code).toBe("NOT_CLASS_TEACHER");
      expect((await sheet(token, s.a, today)).status).toBe(403);
    }
    expect((await save(s.tokens.ravi, s.a, today, [])).status).toBe(403);
    // The school (admin) sees the day and can not take it.
    expect((await sheet(s.token, s.a, today)).status).toBe(200);
    const school = await save(s.token, s.a, today, [{ studentId: s.asha.id, status: "absent" }]);
    expect(school.status).toBe(403);
    expect(school.body.code).toBe("NOT_CLASS_TEACHER");
    expect((await sheet(s.tokens.meena, s.a, today)).body.data.saved).toBe(false);
  });
});

describe("a parent sees the attendance", () => {
  it("their child's days of a month and the percentage of the year (late counts as present); another family's child is not found", async () => {
    const s = await classroomSchool();
    await save(s.tokens.meena, s.a, yesterday, [
      { studentId: s.asha.id, status: "absent" },
      { studentId: s.kabir.id, status: "present" },
    ]);
    await save(s.tokens.meena, s.a, today, [
      { studentId: s.asha.id, status: "late" },
      { studentId: s.kabir.id, status: "present" },
    ]);
    const res = await request(app).get(`/api/v1/parent/children/${s.asha.id}/attendance?month=${today.slice(0, 7)}`).set(auth(s.tokens.ravi));
    expect(res.status).toBe(200);
    expect(res.body.data.year).toEqual({ present: 0, absent: 1, late: 1, half_day: 0, leave: 0, days: 2, percent: 50 });
    const days = res.body.data.days.map((d: { date: string; status: string }) => [d.date, d.status]);
    expect(days).toContainEqual([today, "late"]);
    if (yesterday.slice(0, 7) === today.slice(0, 7)) expect(days).toContainEqual([yesterday, "absent"]);
    expect((await request(app).get(`/api/v1/parent/children/${s.kabir.id}/attendance`).set(auth(s.tokens.ravi))).status).toBe(404);
  });
});

describe("a teacher's own classes", () => {
  it("are the ones they are the class teacher of and the ones they teach a subject in, with those subjects", async () => {
    const s = await classroomSchool();
    const mine = (token: string) => request(app).get("/api/v1/classroom/my-classes").set(auth(token));
    expect((await mine(s.tokens.meena)).body.data.items).toEqual([
      { classId: s.a.classId, sectionId: s.a.sectionId, label: "Class 5", isClassTeacher: true, coversToday: false, subjects: [{ id: s.maths, name: "Mathematics" }] },
    ]);
    expect((await mine(s.tokens.dev)).body.data.items).toEqual([
      { classId: s.a.classId, sectionId: s.a.sectionId, label: "Class 5", isClassTeacher: false, coversToday: false, subjects: [{ id: s.english, name: "English" }] },
    ]);
    expect((await mine(s.tokens.kiran)).body.data.items).toEqual([]);
    expect((await mine(s.tokens.ravi)).status).toBe(403);
  });
});

describe("the reason of an absence (2026-11-06)", () => {
  it("a mark can carry a reason; it is kept, comes back on the sheet and the child's month, and a present child keeps none", async () => {
    const s = await classroomSchool();
    const saved = await save(s.tokens.meena, s.a, today, [
      { studentId: s.asha.id, status: "present", reason: "ignored for a child who came" },
      { studentId: s.kabir.id, status: "absent", reason: "  Fever, doctor's advice  " },
    ]);
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const byName = Object.fromEntries(saved.body.data.students.map((st: { name: string }) => [st.name, st]));
    expect(byName["Kabir Rao"]).toMatchObject({ status: "absent", reason: "Fever, doctor's advice" });
    expect(byName["Asha Verma"]).toMatchObject({ status: "present", reason: null });
    // Opening the day again (as the school) shows the same.
    expect((await sheet(s.token, s.a, today)).body.data.students.find((st: { name: string }) => st.name === "Kabir Rao").reason).toBe("Fever, doctor's advice");
    // The child's parent sees the reason on that day.
    const month = await request(app).get(`/api/v1/parent/children/${s.kabir.id}/attendance`).set(auth(s.tokens.sita));
    expect(month.body.data.days).toEqual([{ date: today, status: "absent", reason: "Fever, doctor's advice" }]);
  });

  it("late and leave may give a reason too; a reason left empty is none; saving the day again without it clears it", async () => {
    const s = await classroomSchool();
    await save(s.tokens.meena, s.a, today, [{ studentId: s.asha.id, status: "late", reason: "Bus was late" }, { studentId: s.kabir.id, status: "leave", reason: "" }]);
    let now = (await sheet(s.token, s.a, today)).body.data.students;
    expect(now.map((st: { reason: string | null }) => st.reason)).toEqual(["Bus was late", null]);
    await save(s.tokens.meena, s.a, today, [{ studentId: s.asha.id, status: "late" }, { studentId: s.kabir.id, status: "leave" }]);
    now = (await sheet(s.token, s.a, today)).body.data.students;
    expect(now.map((st: { reason: string | null }) => st.reason)).toEqual([null, null]);
  });

  it("a reason of more than 200 letters is refused; a reason that is not text is refused", async () => {
    const s = await classroomSchool();
    const long = await save(s.tokens.meena, s.a, today, [{ studentId: s.asha.id, status: "absent", reason: "x".repeat(201) }]);
    expect(long.status).toBe(400);
    expect((long.body.details as { message: string }[]).map((d) => d.message)).toContain("The reason is up to 200 letters");
    expect((await save(s.tokens.meena, s.a, today, [{ studentId: s.asha.id, status: "absent", reason: 12 }])).status).toBe(400);
  });

  it("the parent is told the reason with the absence", async () => {
    const s = await classroomSchool();
    await NotificationService.idle();
    await Notification.deleteMany({ tenantId: s.tenantId });
    await save(s.tokens.meena, s.a, today, [{ studentId: s.asha.id, status: "absent", reason: "Family function" }, { studentId: s.kabir.id, status: "present" }]);
    await NotificationService.idle();
    const items = (await request(app).get("/api/v1/notifications").set(auth(s.tokens.ravi))).body.data.items as { kind: string; title: string; body: string }[];
    expect(items.find((i) => i.kind === "attendance.saved")).toMatchObject({ title: "Asha Verma was absent" });
    expect(items.find((i) => i.kind === "attendance.saved")!.body).toContain("Family function");
  });
});
