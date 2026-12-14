import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { admit, classroomSchool } from "../../../test/classroom";
import { auth } from "../../../test/timetable";
import { schoolDayOnOrBefore } from "../../../test/schoolDay";
import { todayInIndia } from "../schemas/students.schemas";

/**
 * Every list of people reads A to Z (2026-12-14, the owner: "har jagah student list, teacher list, staff list alphabet order m"). The names
 * here are made so that class order, roll order and the order of leaving all differ from the name order, and one is typed in small letters.
 */

const get = (token: string, path: string) => request(app).get(`/api/v1${path}`).set(auth(token));
const names = (rows: { name: string }[]) => rows.map((r) => r.name);

beforeEach(async () => {
  await seedSuperAdmin();
});

/** classroomSchool (Asha Verma and Kabir Rao in 5 - A, Mira Shah in Class 1) and `bina das` in 5 - A; roll numbers run against the names. */
async function ready() {
  const s = await classroomSchool();
  const bina = (await admit(s.token, s.a.classId, s.a.sectionId, "bina", "das", { name: "Om Das", relation: "Father", isPrimary: true, mobile: "9222222222" })).body.data as { id: string };
  const exam = (await request(app).post("/api/v1/exams").set(auth(s.token)).send({ name: "Half-Yearly Exam", type: "half_yearly", startDate: "2026-09-14", endDate: "2026-09-26" })).body.data;
  const rolled = await request(app)
    .put(`/api/v1/exams/${exam.id}/roll-numbers`)
    .set(auth(s.token))
    .send({ rows: [{ studentId: s.kabir.id, rollNumber: 1 }, { studentId: s.asha.id, rollNumber: 3 }, { studentId: bina.id, rollNumber: 2 }] });
  expect(rolled.status, JSON.stringify(rolled.body)).toBe(200);
  return { ...s, bina, exam };
}

describe("students read A to Z", () => {
  it("in the school's student list, whatever their class", async () => {
    const s = await ready();
    expect(names((await get(s.token, "/students")).body.data.items)).toEqual(["Asha Verma", "bina das", "Kabir Rao", "Mira Shah"]);
  });

  it("in a class: the day's attendance, the exam's students and the class teacher's class, not by roll number", async () => {
    const s = await ready();
    const class5 = ["Asha Verma", "bina das", "Kabir Rao"];

    const day = (await get(s.token, `/attendance/students/day?date=${schoolDayOnOrBefore(todayInIndia())}`)).body.data.groups;
    expect(names(day[1].students)).toEqual(class5);

    const roster = (await get(s.token, `/exams/${s.exam.id}/students?classId=${s.a.classId}`)).body.data.items;
    expect(names(roster)).toEqual(class5);

    const mine = (await get(s.tokens.meena, "/classroom/my-class")).body.data.open.students;
    expect(names(mine)).toEqual(class5);
  });

  it("in the inactive list, not by who left last", async () => {
    const s = await ready();
    for (const id of [s.asha.id, s.mira.id, s.kabir.id]) {
      const res = await request(app).post("/api/v1/students/deactivate").set(auth(s.token)).send({ ids: [id], reason: "Left the school" });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
    }
    expect(names((await get(s.token, "/students/inactive")).body.data.items)).toEqual(["Asha Verma", "Kabir Rao", "Mira Shah"]);
  });
});
