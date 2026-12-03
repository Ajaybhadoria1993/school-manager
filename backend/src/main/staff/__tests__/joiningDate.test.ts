import { describe, expect, it, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { createSchool } from "../../../test/schools";
import { auth } from "../../../test/timetable";

/** A joining date is a day of a working life: 1900 is a typing mistake, and the next year is the furthest ahead (an appointment made early). */

const details = (res: request.Response) => res.body.details as { path: string; message: string }[];
const TOO_OLD = { path: "joiningDate", message: "The joining date cannot be before 1950" };

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("the joining date of a teacher and of a staff member", () => {
  it("is refused before 1950, for a teacher and for a staff member", async () => {
    const s = await createSchool("Joining School");
    const teacher = await request(app).post("/api/v1/staff/teachers").set(auth(s.token)).send({ name: "Old Teacher", gender: "Male", mobile: "9876500011", email: "old.teacher@joining.example", joiningDate: "1900-01-01" });
    expect(teacher.status).toBe(400);
    expect(details(teacher)).toContainEqual(TOO_OLD);
    const staff = await request(app).post("/api/v1/staff/members").set(auth(s.token)).send({ name: "Old Timer", role: "receptionist", mobile: "9876500012", joiningDate: "1900-01-01" });
    expect(staff.status).toBe(400);
    expect(details(staff)).toContainEqual(TOO_OLD);
  });

  it("takes 1950 itself and a recent day", async () => {
    const s = await createSchool("Joining Fine School");
    const a = await request(app).post("/api/v1/staff/members").set(auth(s.token)).send({ name: "Senior Clerk", role: "receptionist", mobile: "9876500013", joiningDate: "1950-01-01" });
    expect(a.status, JSON.stringify(a.body)).toBe(201);
    const b = await request(app).post("/api/v1/staff/members").set(auth(s.token)).send({ name: "New Clerk", role: "receptionist", mobile: "9876500014", joiningDate: "2026-04-01" });
    expect(b.status).toBe(201);
  });
});
