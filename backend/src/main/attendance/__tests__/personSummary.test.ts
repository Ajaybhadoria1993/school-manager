import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { Types } from "mongoose";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { clock } from "../../../utils/clock";
import { LOGIN_PASSWORD, classroomSchool, signInAs } from "../../../test/classroom";
import { postStaff } from "../../../test/logins";
import { addedToTheApp } from "../../../test/teachers";
import { addTeacher, addTiming, auth } from "../../../test/timetable";
import { StaffMember } from "../../staff/models/StaffMember";

/**
 * One teacher's or staff member's attendance for the session (2026-12-23, the owner): the school's working days of the session, the ones gone,
 * and of those how many they were present, absent and on leave, with the percentage and each month. It is read with the rules of the sheets, so
 * it must agree with them. The school runs Monday to Friday, 8:30 AM to 2:20 PM; 6 Nov 2026 is a Friday, read at 4 PM (school over).
 */

const api = "/api/v1/attendance";
const FRI = "2026-11-06";
const YEAR = { from: "2026-04-01", to: "2027-03-31" };
const at = (day: string, hhmm: string) => vi.spyOn(clock, "now").mockReturnValue(new Date(`${day}T${hhmm}:00+05:30`));

async function setUp() {
  const s = await classroomSchool();
  await addTiming(s.token);
  for (const id of [s.meena, s.dev, s.kiran]) await request(app).patch(`/api/v1/staff/teachers/${id}`).set(auth(s.token)).send({ joiningDate: "2026-04-01" });
  await addedToTheApp(s.tenantId, [s.meena, s.dev, s.kiran]);
  at(FRI, "16:00");
  const mark = (teacherId: string, date: string, status: string) => request(app).put(`${api}/teachers/${teacherId}/day`).set(auth(s.token)).send({ date, status });
  const teacher = (id: string, token = s.token) => request(app).get(`${api}/teachers/${id}/summary`).set(auth(token));
  const staff = (id: string, token = s.token) => request(app).get(`${api}/staff/${id}/summary`).set(auth(token));
  const sheet = (path: string, from = YEAR.from, to = FRI) => request(app).get(`${api}/${path}?from=${from}&to=${to}`).set(auth(s.token));
  return { s, mark, teacher, staff, sheet };
}

beforeEach(async () => {
  await seedSuperAdmin();
});
afterEach(() => vi.restoreAllMocks());

describe("one teacher's attendance for the session", () => {
  it("the school's working days of the session and of the days gone, present, absent and leave: the same as the sheet says for them", async () => {
    const { s, mark, teacher, sheet } = await setUp();
    await mark(s.meena, "2026-11-03", "present");
    await mark(s.meena, "2026-11-04", "leave");
    await mark(s.meena, "2026-11-05", "half_day");
    const res = await teacher(s.meena);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const d = res.body.data;
    expect(d).toMatchObject({ person: { id: s.meena, name: "Meena Singh" }, year: "2026-2027", from: YEAR.from, to: YEAR.to, today: FRI });
    const whole = await sheet("teachers", YEAR.from, YEAR.to);
    expect(d.workingDays.total).toBe(whole.body.data.workingDays);
    // The sheet's row for her up to today: the same counts.
    const row = (await sheet("teachers")).body.data.teachers.find((t: { id: string }) => t.id === s.meena);
    expect(d.present).toBe(row.tally.present + row.tally.late + row.tally.half_day);
    expect(d.absent).toBe(row.tally.absent);
    expect(d.leave).toBe(row.tally.leave);
    expect(d).toMatchObject({ leave: 1 });
    expect(d.present).toBeGreaterThanOrEqual(2);
    // Today (after school) is a day gone; all of them are present, absent, leave or not counted.
    expect(d.workingDays.sofar).toBe(d.present + d.absent + d.leave + d.notCounted);
    expect(d.percent).toBe(Math.round((d.present / (d.present + d.absent)) * 100));
    // Months: only those begun, and they add up.
    expect(d.months[0].month).toBe("2026-04");
    expect(d.months.at(-1).month).toBe("2026-11");
    expect(d.months.reduce((n: number, m: { gone: number }) => n + m.gone, 0)).toBe(d.workingDays.sofar);
    expect(d.months.at(-1)).toMatchObject({ month: "2026-11", leave: 1 });
  });

  it("days before they were added to the app are not theirs to count, and a teacher with no login cannot mark so has none absent", async () => {
    const { s, teacher } = await setUp();
    await addedToTheApp(s.tenantId, [s.dev], "2026-11-04");
    const late = (await teacher(s.dev)).body.data;
    // Tue 3 Nov and every working day before it are not counted; Wed 4 (they were added), Thu 5 and Fri 6 count.
    expect(late.absent).toBe(3);
    expect(late.beforeJoining).toBe(late.workingDays.sofar - 3);
    expect(late.notCounted).toBe(late.beforeJoining);

    const noLogin = (await addTeacher(s.token, "Rahul Sen", { mobile: "9811100001" })) as string;
    await request(app).patch(`/api/v1/staff/teachers/${noLogin}`).set(auth(s.token)).send({ joiningDate: "2026-04-01" });
    await addedToTheApp(s.tenantId, [noLogin]);
    const none = (await teacher(noLogin)).body.data;
    expect(none).toMatchObject({ present: 0, absent: 0, percent: null });
    expect(none.noLogin).toBe(none.workingDays.sofar);
  });

  it("a teacher of another school is not found; who may not see teachers' attendance is refused", async () => {
    const { s, teacher } = await setUp();
    expect((await teacher("64b000000000000000000001")).status).toBe(404);
    expect((await teacher(s.meena, s.tokens.ravi)).status).toBe(403);
  });
});

describe("one staff member's attendance for the session", () => {
  async function withStaff() {
    const base = await setUp();
    const res = await postStaff(base.s.token, { name: "Asha Rao", role: "receptionist", mobile: "9876543301", login: { username: "sun.desk", password: LOGIN_PASSWORD } });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const id = res.body.data.id as string;
    await StaffMember.collection.updateMany({ tenantId: new Types.ObjectId(base.s.tenantId) }, { $set: { createdAt: new Date("2026-04-01T00:00:00.000Z"), joiningDate: new Date("2026-04-01T00:00:00.000Z") } });
    return { ...base, id, token: await signInAs("sun.desk@mail.test") };
  }

  it("the days gone, with the days they marked themselves present, and the rest absent; the same as the staff sheet", async () => {
    const { s, id, token, staff, sheet } = await withStaff();
    at("2026-11-05", "08:00");
    expect((await request(app).post(`${api}/staff/me/present`).set(auth(token))).status).toBe(201);
    at(FRI, "16:00");
    const d = (await staff(id)).body.data;
    expect(d).toMatchObject({ person: { id, name: "Asha Rao" }, present: 1, leave: 0 });
    expect(d.workingDays.total).toBe((await sheet("staff", YEAR.from, YEAR.to)).body.data.workingDays);
    const row = (await sheet("staff")).body.data.staff.find((r: { id: string }) => r.id === id);
    expect(d.absent).toBe(row.tally.absent);
    expect(d.workingDays.sofar).toBe(d.present + d.absent);
    expect(d.percent).toBe(Math.round((1 / (1 + d.absent)) * 100));
    expect(d.months.at(-1)).toMatchObject({ month: "2026-11", present: 1 });
    // Nobody else's, and a login of staff cannot read it.
    expect((await staff(id, s.tokens.ravi)).status).toBe(403);
    expect((await staff("64b000000000000000000001")).status).toBe(404);
  });
});
