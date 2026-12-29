import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { postStaff } from "../../../test/logins";
import { schoolDayOnOrBefore } from "../../../test/schoolDay";
import { addColleague } from "../../../test/schools";
import { auth } from "../../../test/timetable";
import { Inquiry } from "../../inquiries/models/Inquiry";
import { StaffMember } from "../../staff/models/StaffMember";
import { Teacher } from "../../staff/models/Teacher";
import { todayInIndia } from "../../students/schemas/students.schemas";

/**
 * The receptionist's home (2026-12-07, owner: "reception ke dashboard me batao kaun se bachche aaye, teacher staff sab ka dikhe, aur reception ki jo
 * important cheezein hain wo dikhao"): `GET /api/v1/dashboard/reception?date=`. One day; each part the same as its own page and only for a person who
 * may open that page.
 */

const date = schoolDayOnOrBefore(todayInIndia());

/**
 * A person counts from the day they were added to the app (teacher.service.ts `startOf`). On a Sunday `date` is yesterday, before these
 * tests' people were added, so they are written as added some days ago.
 */
async function addedDaysAgo() {
  const change = { $set: { createdAt: new Date(Date.now() - 10 * 86_400_000) } };
  await Promise.all([Teacher.collection.updateMany({}, change), StaffMember.collection.updateMany({}, change)]);
}
const desk = (token: string) => request(app).get("/api/v1/dashboard/reception").query({ date }).set(auth(token));
const person = { userId: "64b000000000000000000001", name: "Priya" };

let s: Awaited<ReturnType<typeof classroomSchool>>;
let reception: string;

beforeEach(async () => {
  await seedSuperAdmin();
  s = await classroomSchool();
  reception = await addColleague(s.tenantId, "receptionist");
  await addedDaysAgo();
  await request(app)
    .put("/api/v1/classroom/attendance")
    .set(auth(s.tokens.meena))
    .send({ ...s.a, date, marks: [{ studentId: s.asha.id, status: "present" }, { studentId: s.kabir.id, status: "absent", reason: "Fever" }] });
  await request(app).put(`/api/v1/attendance/teachers/${s.meena}/day`).set(auth(s.token)).send({ date, status: "present", time: "00:00" });
  await request(app).put(`/api/v1/attendance/teachers/${s.dev}/day`).set(auth(s.token)).send({ date, status: "absent" });
});

describe("the children of the day", () => {
  it("counts only the classes that were taken, names the ones not taken, and gives the parent to call for each absent child", async () => {
    const res = await desk(reception);
    expect(res.status).toBe(200);
    expect(res.body.data.students).toEqual({
      total: 3,
      classes: 2,
      taken: 1,
      counts: { present: 1, late: 0, half_day: 0, absent: 1, leave: 0 },
      notTaken: ["Class 1"],
      absent: [
        {
          id: s.kabir.id,
          name: "Kabir Rao",
          admissionNumber: expect.any(String),
          className: "Class 5",
          reason: "Fever",
          parent: { name: "Sita Rao", relation: "Mother", mobile: s.kabir.guardians[0].mobile },
        },
      ],
    });
  });
});

describe("the teachers and the staff of the day", () => {
  it("says where each one is: in (with the time), absent, or not in yet", async () => {
    await postStaff(s.token, { name: "Ramesh Kumar", role: "peon" });
    await addedDaysAgo();
    const data = (await desk(reception)).body.data;
    const meena = data.teachers.people.find((p: { name: string }) => p.name === "Meena Singh");
    expect(meena).toMatchObject({ status: "present", time: "00:00" });
    expect(data.teachers.people.find((p: { name: string }) => p.name === "Dev Patel")).toMatchObject({ status: "absent", time: null });
    // Kiran has a login and no mark: not in yet (or absent once the school day is over).
    expect(["not_in", "absent"]).toContain(data.teachers.people.find((p: { name: string }) => p.name === "Kiran Rao").status);
    expect(data.teachers.total).toBe(3);
    const c = data.teachers.counts;
    expect(c.present + c.late + c.absent + c.leave + c.not_in).toBe(3);
    expect(data.staff.people).toEqual([expect.objectContaining({ name: "Ramesh Kumar", post: expect.any(String) })]);
  });
});

describe("the desk's own work", () => {
  it("lists the follow-up calls due (today or missed), not the later ones, and counts the families who asked today", async () => {
    const make = (seq: number, nextFollowUp: string | null, status = "follow_up") =>
      Inquiry.create({ tenantId: s.tenantId, seq, number: `INQ-000${seq}`, parentName: `Parent ${seq}`, mobile: `987654321${seq}`, children: [{ name: `Child ${seq}` }], source: "walk_in", status, nextFollowUp, createdBy: person });
    await make(1, date);
    await make(2, "2020-01-01");
    await make(3, "2099-01-01");
    await make(4, date, "admitted");
    const inquiries = (await desk(reception)).body.data.inquiries;
    expect(inquiries.followUpsDue).toBe(2);
    expect(inquiries.followUps.map((q: { childName: string }) => q.childName)).toEqual(["Child 2", "Child 1"]);
    expect(inquiries.followUps[1]).toMatchObject({ parentName: "Parent 1", mobile: "9876543211", nextFollowUp: date });
    expect(inquiries.today).toBe(date === todayInIndia() ? 4 : 0);
  });

  it("gives the fees taken that day and what is coming up", async () => {
    const data = (await desk(reception)).body.data;
    expect(data.fees).toEqual({ collected: 0, receipts: 0 });
    expect(Array.isArray(data.upcoming)).toBe(true);
    expect(data.day).toMatchObject({ working: true, holiday: null });
  });
});

describe("who sees what", () => {
  it("a part is null for a person who may not open its page; a teacher who may open none of them is refused", async () => {
    // The school leaves its receptionist only the children's attendance and the inquiries.
    expect((await request(app).put("/api/v1/permissions/receptionist").set(auth(s.token)).send({ permissions: ["attendance.view", "inquiries.view"] })).status).toBe(200);
    const data = (await desk(reception)).body.data;
    expect(data.students).not.toBeNull();
    expect(data.inquiries).not.toBeNull();
    expect(data).toMatchObject({ teachers: null, staff: null, fees: null, upcoming: null });
    // The accountant opens none of these pages, nor does a teacher who is not given them.
    expect((await desk(await addColleague(s.tenantId, "accountant"))).status).toBe(403);
    expect((await desk(s.tokens.dev)).status).toBe(403);
  });

  it("another school sees only its own day", async () => {
    const other = await classroomSchool("Other Public School", "oth.");
    const otherDesk = await addColleague(other.tenantId, "receptionist");
    await addedDaysAgo();
    const data = (await desk(otherDesk)).body.data;
    expect(data.students).toMatchObject({ taken: 0, absent: [] });
    // Its own Meena Singh was marked by nobody.
    expect(data.teachers.people.find((p: { name: string }) => p.name === "Meena Singh").status).not.toBe("present");
  });

  it("refuses a day that is not a date", async () => {
    expect((await request(app).get("/api/v1/dashboard/reception?date=today").set(auth(reception))).status).toBe(400);
  });
});
