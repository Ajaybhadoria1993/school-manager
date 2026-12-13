import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { schoolDayOnOrBefore } from "../../../test/schoolDay";
import { addTiming, auth } from "../../../test/timetable";
import { todayInIndia } from "../../students/schemas/students.schemas";

/**
 * The Mother teacher way of a Pre-Primary class (2026-12-03): one teacher (the class teacher) and a helper take the class all day; a day
 * is one subject, or two. The helper takes that time like a teacher does (never in two places) and may take the class's attendance.
 */

type Unit = { classId: string; sectionId: string | null };
const grid = (token: string, unit: Unit) => request(app).get(`/api/v1/timetable/grid?classId=${unit.classId}&sectionId=${unit.sectionId ?? "none"}`).set(auth(token));
const save = (token: string, unit: Unit, cells: object[], style?: string) => request(app).put("/api/v1/timetable/grid").set(auth(token)).send({ ...unit, cells, ...(style ? { style } : {}) });
const helper = (token: string, unit: Unit, teacherId: string | null) => request(app).put("/api/v1/staff/class-teachers/helper").set(auth(token)).send({ ...unit, teacherId });
const head = (token: string, unit: Unit, teacherId: string | null) => request(app).put("/api/v1/staff/class-teachers").set(auth(token)).send({ ...unit, teacherId });
const day = (d: number, subjectId: string, teacherId: string) => Array.from({ length: 8 }, (_, i) => ({ day: d, period: i + 1, lessons: [{ subjectId, teacherId }] }));
const one = (d: number, period: number, subjectId: string, teacherId: string) => ({ day: d, period, lessons: [{ subjectId, teacherId }] });

/** classroomSchool with Class 5 put in a Pre-Primary department: Meena is its class (mother) teacher, Dev and Kiran are free. */
async function nursery(name?: string, prefix?: string, days = [1, 2, 3, 4, 5]) {
  const s = await classroomSchool(name, prefix);
  const department = (await request(app).post("/api/v1/academics/departments").set(auth(s.token)).send({ name: "Pre-Primary" })).body.data;
  const moved = await request(app).patch(`/api/v1/academics/classes/${s.class5.id}`).set(auth(s.token)).send({ departmentId: department.id });
  expect(moved.status, JSON.stringify(moved.body)).toBe(200);
  await addTiming(s.token, { days });
  return s;
}

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("the helper teacher of a Pre-Primary class", () => {
  it("is set and taken away, and the class's timetable names them", async () => {
    const s = await nursery();
    expect((await grid(s.token, s.a)).body.data.helper).toBeNull();
    const set = await helper(s.token, s.a, s.kiran);
    expect(set.status, JSON.stringify(set.body)).toBe(200);
    expect(set.body.data.helper).toEqual({ id: s.kiran, name: "Kiran Rao" });
    // Named as the lists name it: a class with one section is just "Class 5".
    expect(set.body.data.label).toBe("Class 5");
    expect((await grid(s.token, s.a)).body.data.helper).toEqual({ id: s.kiran, name: "Kiran Rao" });
    expect((await helper(s.token, s.a, null)).status).toBe(200);
    expect((await grid(s.token, s.a)).body.data.helper).toBeNull();
  });

  it("is only for a Pre-Primary class that has a class teacher, and is somebody else", async () => {
    const s = await nursery();
    const other = await helper(s.token, s.one, s.kiran);
    expect(other.status).toBe(409);
    expect(other.body.code).toBe("NOT_PRE_PRIMARY");
    const same = await helper(s.token, s.a, s.meena);
    expect(same.status).toBe(400);
    expect(same.body.details).toContainEqual({ path: "teacherId", message: "Meena Singh is the class teacher of this class already" });
    await head(s.token, s.a, null);
    const noHead = await helper(s.token, s.a, s.kiran);
    expect(noHead.status).toBe(409);
    expect(noHead.body.code).toBe("NO_CLASS_TEACHER");
    expect(noHead.body.message).toBe("Choose the class teacher of Class 5 first.");
  });

  it("is not a teacher of another school, and a teacher cannot set it", async () => {
    const s = await nursery();
    const other = await classroomSchool("Other Public School", "oth.");
    expect((await helper(s.token, s.a, other.kiran)).status).toBe(400);
    expect((await helper(other.token, s.a, other.kiran)).status).toBe(404);
    expect((await helper(s.tokens.dev, s.a, s.kiran)).status).toBe(403);
  });

  it("is no longer the helper once they are made the class teacher, or once they leave", async () => {
    const s = await nursery();
    await helper(s.token, s.a, s.kiran);
    await head(s.token, s.a, s.kiran);
    expect((await grid(s.token, s.a)).body.data.helper).toBeNull();
    await helper(s.token, s.a, s.dev);
    const left = await request(app).patch(`/api/v1/staff/teachers/${s.dev}`).set(auth(s.token)).send({ isActive: false });
    expect(left.status, JSON.stringify(left.body)).toBe(200);
    expect((await grid(s.token, s.a)).body.data.helper).toBeNull();
  });
});

describe("a week kept the Mother teacher way", () => {
  it("remembers the way, and does not call a day of one subject a problem", async () => {
    const s = await nursery();
    expect((await grid(s.token, s.a)).body.data.style).toBe("subjects");
    const res = await save(s.token, s.a, [...day(1, s.english, s.meena), ...day(2, s.maths, s.meena)], "mother");
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.style).toBe("mother");
    const codes = (res.body.data.issues as { code: string }[]).map((i) => i.code);
    for (const code of ["BACK_TO_BACK", "TOO_OFTEN", "TOO_FEW", "TOO_MANY"]) expect(codes).not.toContain(code);
    // A save that does not say keeps it; saying "subjects" goes back.
    expect((await save(s.token, s.a, day(1, s.english, s.meena))).body.data.style).toBe("mother");
    expect((await save(s.token, s.a, day(1, s.english, s.meena), "subjects")).body.data.style).toBe("subjects");
  });

  it("is only for a Pre-Primary class", async () => {
    const s = await nursery();
    const res = await save(s.token, s.one, [], "mother");
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("NOT_PRE_PRIMARY");
  });
});

describe("the helper is never in two places", () => {
  it("cannot be given a lesson elsewhere while the class is with them", async () => {
    const s = await nursery();
    await helper(s.token, s.a, s.kiran);
    expect((await save(s.token, s.a, day(1, s.english, s.meena), "mother")).status).toBe(200);
    const busy = await save(s.token, s.one, [one(1, 1, s.maths, s.kiran)]);
    expect(busy.status).toBe(409);
    expect(busy.body.message).toContain("Kiran Rao is teaching Class 5 (Helper) at the same time");
    // Tuesday has nothing in the Pre-Primary class, so Kiran is free then.
    expect((await save(s.token, s.one, [one(2, 1, s.maths, s.kiran)])).status).toBe(200);
  });

  it("cannot become the helper, or be on a day of the class, while already teaching then", async () => {
    const s = await nursery();
    expect((await save(s.token, s.one, [one(1, 1, s.maths, s.kiran)])).status).toBe(200);
    expect((await save(s.token, s.a, day(1, s.english, s.meena), "mother")).status).toBe(200);
    const asHelper = await helper(s.token, s.a, s.kiran);
    expect(asHelper.status).toBe(409);
    expect(asHelper.body.code).toBe("TEACHER_BUSY");

    await save(s.token, s.a, [], "mother");
    expect((await helper(s.token, s.a, s.kiran)).status).toBe(200);
    const week = await save(s.token, s.a, day(1, s.english, s.meena), "mother");
    expect(week.status).toBe(409);
    expect(week.body.message).toContain("Kiran Rao is teaching Class 1");
  });

  it("takes no time when the class is kept the subject teachers way", async () => {
    const s = await nursery();
    await helper(s.token, s.a, s.kiran);
    await save(s.token, s.a, day(1, s.english, s.meena), "subjects");
    expect((await save(s.token, s.one, [one(1, 1, s.maths, s.kiran)])).status).toBe(200);
  });
});

describe("the helper and the class's attendance", () => {
  const today = schoolDayOnOrBefore(todayInIndia());
  const sheet = (token: string, unit: Unit) => request(app).get(`/api/v1/classroom/attendance?classId=${unit.classId}&sectionId=${unit.sectionId ?? "none"}&date=${today}`).set(auth(token));
  const mark = (token: string, unit: Unit, marks: object[]) => request(app).put("/api/v1/classroom/attendance").set(auth(token)).send({ ...unit, date: today, marks });

  it("is taken by the helper too, and the class is among their classes", async () => {
    // Today may be a Saturday, so this school runs six days.
    const s = await nursery(undefined, undefined, [1, 2, 3, 4, 5, 6]);
    expect((await sheet(s.tokens.kiran, s.a)).status).toBe(403);
    await helper(s.token, s.a, s.kiran);
    expect((await sheet(s.tokens.kiran, s.a)).status).toBe(200);
    const saved = await mark(s.tokens.kiran, s.a, [{ studentId: s.asha.id, status: "absent" }]);
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const mine = await request(app).get("/api/v1/classroom/my-classes").set(auth(s.tokens.kiran));
    expect(mine.body.data.items).toEqual([{ classId: s.a.classId, sectionId: s.a.sectionId, label: "Class 5", isClassTeacher: false, isHelper: true, coversToday: false, subjects: [] }]);

    await helper(s.token, s.a, null);
    expect((await mark(s.tokens.kiran, s.a, [{ studentId: s.asha.id, status: "present" }])).status).toBe(403);
  });
});
