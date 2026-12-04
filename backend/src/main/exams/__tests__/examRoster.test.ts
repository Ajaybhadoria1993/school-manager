import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { auth } from "../../../test/timetable";

/**
 * Exam > Students (2026-12-03, user: "kitne student hain jinka exam hai, All mein sab student, aur class wise filter"): every child of every class
 * the exam is for, in one reading, each with the class they are in.
 */

const api = "/api/v1/exams";
const EXAM = { name: "Half-Yearly Exam", type: "half_yearly", startDate: "2026-09-14", endDate: "2026-09-26" };

interface Row {
  name: string;
  classId: string;
  className: string;
  sectionName: string | null;
  rollNumber: number | null;
  room: string | null;
}

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("all the children of an exam", () => {
  it("are listed class by class (the school's order) when no class is asked for, with the classes and their counts", async () => {
    const s = await classroomSchool();
    const exam = (await request(app).post(api).set(auth(s.token)).send(EXAM)).body.data;
    await request(app).put(`${api}/${exam.id}/roll-numbers`).set(auth(s.token)).send({ rows: [{ studentId: s.asha.id, rollNumber: 1 }, { studentId: s.mira.id, rollNumber: 1 }] });
    await request(app).post(`${api}/${exam.id}/rooms`).set(auth(s.token)).send({ room: "Room 101", ...s.a, fromRoll: 1, toRoll: 30 });

    const res = await request(app).get(`${api}/${exam.id}/students`).set(auth(s.token));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const data = res.body.data;
    expect((data.items as Row[]).map((r) => [r.className, r.sectionName, r.name, r.rollNumber, r.room])).toEqual([
      ["Class 1", null, "Mira Shah", 1, null],
      ["Class 5", "A", "Asha Verma", 1, "Room 101"],
      ["Class 5", "A", "Kabir Rao", null, null],
    ]);
    expect((data.items as Row[])[0].classId).toBe(s.class1.id);
    expect(data.counts).toEqual({ students: 3, withoutRoll: 1, withoutRoom: 1 });
    expect(data.classes).toEqual([
      { id: s.class1.id, name: "Class 1", sections: [] },
      { id: s.class5.id, name: "Class 5", sections: [{ id: s.a.sectionId, name: "A" }] },
    ]);
    expect(data.classId).toBeNull();
  });

  it("are only those of the classes the exam is for, and a school admin's reading only", async () => {
    const s = await classroomSchool();
    const exam = (await request(app).post(api).set(auth(s.token)).send({ ...EXAM, scope: "classes", classIds: [s.class1.id] })).body.data;
    const data = (await request(app).get(`${api}/${exam.id}/students`).set(auth(s.token))).body.data;
    expect((data.items as Row[]).map((r) => r.name)).toEqual(["Mira Shah"]);
    expect(data.classes.map((c: { name: string }) => c.name)).toEqual(["Class 1"]);
    expect((await request(app).get(`${api}/${exam.id}/students`).set(auth(s.tokens.dev))).status).toBe(403);
    // A section without its class says nothing.
    expect((await request(app).get(`${api}/${exam.id}/students?sectionId=${s.a.sectionId}`).set(auth(s.token))).status).toBe(400);
  });
});
