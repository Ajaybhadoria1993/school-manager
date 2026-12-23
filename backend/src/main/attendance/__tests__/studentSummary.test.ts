import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { clock } from "../../../utils/clock";
import { classroomSchool } from "../../../test/classroom";
import { addTiming, auth } from "../../../test/timetable";
import { Student } from "../../students/models/Student";
import { ALL_TENANTS } from "../../tenants/plugins/tenantScope";

/**
 * One child's attendance for the year (2026-12-23, the owner): on the child's page, how many days the school works in all, how many have gone,
 * and of those how many the child was present and absent, with the percentage and each month. School runs Monday to Friday; 2 Nov 2026 is a
 * Monday; the year of these tests is 1 Apr 2026 to 31 Mar 2027.
 */

const FRI = "2026-11-06";
const NOW = new Date(`${FRI}T10:00:00+05:30`);
const api = "/api/v1/attendance";

async function setUp() {
  const s = await classroomSchool();
  await addTiming(s.token);
  vi.spyOn(clock, "now").mockReturnValue(NOW);
  const take = (date: string, marks: object[]) => request(app).put("/api/v1/classroom/attendance").set(auth(s.tokens.meena)).send({ ...s.a, date, marks });
  const summary = (studentId: string, token = s.token) => request(app).get(`${api}/students/${studentId}/summary`).set(auth(token));
  const range = (from: string, to: string) => request(app).get(`${api}/students?classId=${s.a.classId}&sectionId=${s.a.sectionId ?? "none"}&from=${from}&to=${to}`).set(auth(s.token));
  return { s, take, summary, range };
}

beforeEach(async () => {
  await seedSuperAdmin();
});
afterEach(() => vi.restoreAllMocks());

describe("one child's attendance for the year", () => {
  it("the school's working days in all, the ones that have gone, and the child's present and absent in them, with the percentage", async () => {
    const { s, take, summary, range } = await setUp();
    await take("2026-11-03", [{ studentId: s.asha.id, status: "present" }, { studentId: s.kabir.id, status: "absent" }]);
    await take("2026-11-04", [{ studentId: s.asha.id, status: "absent", reason: "Fever" }, { studentId: s.kabir.id, status: "present" }]);
    await take("2026-11-05", [{ studentId: s.asha.id, status: "late" }, { studentId: s.kabir.id, status: "present" }]);

    const res = await summary(s.asha.id);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const d = res.body.data;
    expect(d).toMatchObject({ student: { id: s.asha.id, name: "Asha Verma" }, year: "2026-2027", from: "2026-04-01", to: "2027-03-31" });
    // The whole year, and the days up to the day before today (today is not over and was not taken).
    expect(d.workingDays.total).toBe((await range("2026-04-01", "2027-03-31")).body.data.workingDays);
    expect(d.workingDays.sofar).toBe((await range("2026-04-01", "2026-11-05")).body.data.workingDays);
    // Late counts as there; the child is absent one day; the rest of the days up to now nobody took.
    expect(d).toMatchObject({ present: 2, absent: 1, percent: 67 });
    expect(d.notTaken).toBe(d.workingDays.sofar - 3);
  });

  it("the months of the year gone, each with its own working days, present, absent and percentage; no month still to come", async () => {
    const { s, take, summary, range } = await setUp();
    await take("2026-11-03", [{ studentId: s.asha.id, status: "present" }]);
    await take("2026-11-04", [{ studentId: s.asha.id, status: "leave" }]);
    const d = (await summary(s.asha.id)).body.data;
    expect(d.months.map((m: { month: string }) => m.month)).toEqual(["2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"]);
    const nov = d.months.at(-1);
    // Leave is said apart from Absent and is left out of the percentage: 1 present of 1 counted day.
    expect(nov).toMatchObject({ month: "2026-11", present: 1, absent: 0, leave: 1, percent: 100 });
    // The month's own working days: all of them, and the ones that have gone (not the 6th, today, nor after).
    expect(nov.total).toBe((await range("2026-11-01", "2026-11-30")).body.data.workingDays);
    expect(nov.gone).toBe((await range("2026-11-01", "2026-11-05")).body.data.workingDays);
    expect(d.months.reduce((n: number, m: { gone: number }) => n + m.gone, 0)).toBe(d.workingDays.sofar);
  });

  it("today counts once it was taken for the child, a holiday and a Sunday never do", async () => {
    const { s, take, summary } = await setUp();
    const before = (await summary(s.asha.id)).body.data;
    await take(FRI, [{ studentId: s.asha.id, status: "present" }]);
    const after = (await summary(s.asha.id)).body.data;
    expect(after.workingDays.sofar).toBe(before.workingDays.sofar + 1);
    expect(after.present).toBe(1);

    // Marks saved on a day school was closed (a holiday made later) are left out.
    await take("2026-11-03", [{ studentId: s.asha.id, status: "absent" }]);
    await request(app).post("/api/v1/classroom/calendar").set(auth(s.token)).send({ title: "Diwali", kind: "holiday", startDate: "2026-11-03" });
    const closed = (await summary(s.asha.id)).body.data;
    expect(closed.absent).toBe(0);
    expect(closed.workingDays.sofar).toBe(after.workingDays.sofar - 1);
  });

  it("a child who joined during the year: the session's days are the school's (the dashboard's number); the days before joining are no one's mark", async () => {
    const { s, take, summary, range } = await setUp();
    await Student.updateOne({ _id: s.asha.id }, { $set: { admissionDate: new Date("2026-11-03T00:00:00.000Z") } }).setOptions(ALL_TENANTS);
    // A mark before the day they joined (a wrong one) is left out.
    await take("2026-11-02", [{ studentId: s.asha.id, status: "absent" }]);
    await take("2026-11-03", [{ studentId: s.asha.id, status: "present" }]);
    const d = (await summary(s.asha.id)).body.data;
    expect(d).toMatchObject({ from: "2026-04-01", joined: "2026-11-03" });
    expect(d.workingDays.total).toBe((await range("2026-04-01", "2027-03-31")).body.data.workingDays);
    expect(d.workingDays.sofar).toBe((await range("2026-04-01", "2026-11-05")).body.data.workingDays);
    // Tue 3 Nov joined: 4 and 5 Nov were not taken; every day before the 3rd is before joining.
    expect(d).toMatchObject({ present: 1, absent: 0, notTaken: 2, percent: 100 });
    expect(d.beforeJoining).toBe(d.workingDays.sofar - 3);
    expect(d.months.at(-1)).toMatchObject({ month: "2026-11", present: 1, notTaken: 2, beforeJoining: 1 });
  });

  it("a child with nothing taken has no percentage, not 0", async () => {
    const { s, summary } = await setUp();
    const d = (await summary(s.asha.id)).body.data;
    expect(d).toMatchObject({ present: 0, absent: 0, percent: null });
  });

  it("a child of another school is not found; someone with no right to see attendance is refused", async () => {
    const { s, summary } = await setUp();
    expect((await summary("64b000000000000000000001")).status).toBe(404);
    expect((await summary(s.asha.id, s.tokens.ravi)).status).toBe(403);
  });
});
