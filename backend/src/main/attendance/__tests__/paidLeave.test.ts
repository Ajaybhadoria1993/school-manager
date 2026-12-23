import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { Types } from "mongoose";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { clock } from "../../../utils/clock";
import { classroomSchool } from "../../../test/classroom";
import { postStaff } from "../../../test/logins";
import { addedToTheApp } from "../../../test/teachers";
import { addTiming, auth } from "../../../test/timetable";
import { StaffMember } from "../../staff/models/StaffMember";
import { splitPaidLeave } from "../services/paidLeave.service";

/**
 * The school's paid leave rule (2026-12-23, the owner): paid days of leave a year for its teachers, for its staff (each role may have its own), and
 * extra days for one person. Their attendance for the session then says how many of their leave days were paid, how many were not, and how many
 * paid days are left. The leave days are paid in the order they were taken. The school runs Monday to Friday; 6 Nov 2026 is a Friday, read at 4 PM.
 */

const api = "/api/v1/attendance";
const FRI = "2026-11-06";
const at = (day: string, hhmm: string) => vi.spyOn(clock, "now").mockReturnValue(new Date(`${day}T${hhmm}:00+05:30`));

async function setUp() {
  const s = await classroomSchool();
  await addTiming(s.token);
  for (const id of [s.meena, s.dev, s.kiran]) await request(app).patch(`/api/v1/staff/teachers/${id}`).set(auth(s.token)).send({ joiningDate: "2026-04-01" });
  await addedToTheApp(s.tenantId, [s.meena, s.dev, s.kiran]);
  at(FRI, "16:00");
  const leave = (teacherId: string, date: string) => request(app).put(`${api}/teachers/${teacherId}/day`).set(auth(s.token)).send({ date, status: "leave" });
  const summary = (id: string) => request(app).get(`${api}/teachers/${id}/summary`).set(auth(s.token));
  const rule = (body: object, token = s.token) => request(app).put(`${api}/paid-leave`).set(auth(token)).send(body);
  const read = (token = s.token) => request(app).get(`${api}/paid-leave`).set(auth(token));
  return { s, leave, summary, rule, read };
}

beforeEach(async () => {
  await seedSuperAdmin();
});
afterEach(() => vi.restoreAllMocks());

describe("splitting leave days into paid and not paid", () => {
  it("the first days taken are the paid ones, month by month, and what is left is said", () => {
    const r = splitPaidLeave(3, [{ month: "2026-10", leave: 2 }, { month: "2026-11", leave: 2 }, { month: "2026-12", leave: 0 }]);
    expect(r.months).toMatchObject([{ month: "2026-10", paid: 2, unpaid: 0 }, { month: "2026-11", paid: 1, unpaid: 1 }, { month: "2026-12", paid: 0, unpaid: 0 }]);
    expect(r).toMatchObject({ allowed: 3, used: 3, unpaid: 1, left: 0 });
    expect(splitPaidLeave(8, [{ month: "2026-10", leave: 2 }])).toMatchObject({ allowed: 8, used: 2, unpaid: 0, left: 6 });
    expect(splitPaidLeave(0, [{ month: "2026-10", leave: 2 }])).toMatchObject({ allowed: 0, used: 0, unpaid: 2, left: 0 });
  });

  it("a limit a month: no more than that many are paid in one month, the rest of that month are not, and the year keeps what is left", () => {
    const r = splitPaidLeave(8, [{ month: "2026-10", leave: 3 }, { month: "2026-11", leave: 1 }], { perMonth: 1 });
    expect(r.months).toMatchObject([{ month: "2026-10", paid: 1, unpaid: 2 }, { month: "2026-11", paid: 1, unpaid: 0 }]);
    expect(r).toMatchObject({ allowed: 8, used: 2, unpaid: 2, left: 6 });
    // A limit of 0 a month pays none.
    expect(splitPaidLeave(8, [{ month: "2026-10", leave: 1 }], { perMonth: 0 })).toMatchObject({ used: 0, unpaid: 1 });
  });

  it("a half day takes half a day of paid leave when the school says so, after the full days of leave; else it stays a half day with no leave used", () => {
    const months = [{ month: "2026-10", leave: 1, halfDays: 3 }];
    const uses = splitPaidLeave(2, months, { halfDayUsesLeave: true });
    // 1 day of leave and 2 halves (1 day) fill the 2 days; the third half is not covered.
    expect(uses.months[0]).toMatchObject({ paid: 2, unpaid: 0, halfDays: 3, halvesPaid: 2 });
    expect(uses).toMatchObject({ used: 2, left: 0 });
    const not = splitPaidLeave(2, months, { halfDayUsesLeave: false });
    expect(not.months[0]).toMatchObject({ paid: 1, unpaid: 0, halfDays: 3, halvesPaid: 0 });
    expect(not).toMatchObject({ used: 1, left: 1 });
  });
});

describe("what a month still has", () => {
  it("with 1 a month, one half day leaves half a day of that month, and a second half day takes it", () => {
    const one = splitPaidLeave(8, [{ month: "2026-10", leave: 0, halfDays: 1 }], { perMonth: 1, halfDayUsesLeave: true });
    expect(one.months[0]).toMatchObject({ paid: 0.5, fromHalfDays: 0.5, left: 0.5 });
    expect(one).toMatchObject({ used: 0.5, usedFromHalfDays: 0.5, left: 7.5 });
    const two = splitPaidLeave(8, [{ month: "2026-10", leave: 0, halfDays: 2 }], { perMonth: 1, halfDayUsesLeave: true });
    expect(two.months[0]).toMatchObject({ paid: 1, fromHalfDays: 1, left: 0 });
    const three = splitPaidLeave(8, [{ month: "2026-10", leave: 0, halfDays: 3 }], { perMonth: 1, halfDayUsesLeave: true });
    expect(three.months[0]).toMatchObject({ paid: 1, halvesPaid: 2, left: 0 });
  });

  it("a day of leave and a half day share the month, the year pool bounds it, and no limit a month leaves what the year has", () => {
    const mixed = splitPaidLeave(8, [{ month: "2026-10", leave: 1, halfDays: 1 }], { perMonth: 2, halfDayUsesLeave: true });
    expect(mixed.months[0]).toMatchObject({ paid: 1.5, fromHalfDays: 0.5, left: 0.5 });
    // The year has only 0.5 left for the second month, so that is all the month can have.
    const pool = splitPaidLeave(1.5, [{ month: "2026-10", leave: 1 }, { month: "2026-11", leave: 0 }], { perMonth: 1 });
    expect(pool.months[1]).toMatchObject({ paid: 0, left: 0.5 });
    const free = splitPaidLeave(8, [{ month: "2026-10", leave: 2, halfDays: 0 }]);
    expect(free.months[0]).toMatchObject({ paid: 2, fromHalfDays: 0, left: 6 });
    // A month never says it could pay more than the session still has: later months took the pool.
    const later = splitPaidLeave(3, [{ month: "2026-10", leave: 1 }, { month: "2026-11", leave: 2 }]);
    expect(later.months[0]).toMatchObject({ paid: 1, left: 0 });
    expect(later.months[1]).toMatchObject({ paid: 2, left: 0 });
    // The half day does not use leave: nothing comes from half days.
    const off = splitPaidLeave(8, [{ month: "2026-10", leave: 0, halfDays: 2 }], { perMonth: 1, halfDayUsesLeave: false });
    expect(off.months[0]).toMatchObject({ paid: 0, fromHalfDays: 0, left: 1 });
    expect(off.usedFromHalfDays).toBe(0);
  });
});

describe("the paid leave rule", () => {
  it("is not set until the school sets it, and then is read back with the names of those given extra days", async () => {
    const { s, rule, read } = await setUp();
    expect((await read()).body.data).toMatchObject({ set: false, teacherDays: 0, staffDays: 0, extras: [] });
    const saved = await rule({ teacherDays: 8, staffDays: 6, roles: [{ role: "accountant", days: 10 }], extras: [{ personType: "teacher", personId: s.meena, days: 2 }] });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const d = (await read()).body.data;
    expect(d).toMatchObject({ set: true, teacherDays: 8, staffDays: 6, teacherPerMonth: null, staffPerMonth: null, halfDayCut: 0, halfDayUsesLeave: false, roles: [{ role: "accountant", days: 10, perMonth: null }] });
    expect(d.extras).toEqual([expect.objectContaining({ personType: "teacher", personId: s.meena, name: "Meena Singh", days: 2 })]);
    // The whole rule is written again each time: a role or person left out has no rule of their own any more.
    await rule({ teacherDays: 8, staffDays: 6, roles: [], extras: [] });
    expect((await read()).body.data).toMatchObject({ roles: [], extras: [] });
  });

  it("keeps the limit a month and the half day rule of each, and a role's own limit a month", async () => {
    const { rule, read } = await setUp();
    const saved = await rule({ teacherDays: 12, teacherPerMonth: 1, staffDays: 6, staffPerMonth: 2, roles: [{ role: "accountant", days: 10, perMonth: 3 }], extras: [], halfDayCut: 0.5, halfDayUsesLeave: true });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect((await read()).body.data).toMatchObject({ teacherDays: 12, teacherPerMonth: 1, staffDays: 6, staffPerMonth: 2, roles: [{ role: "accountant", days: 10, perMonth: 3 }], halfDayCut: 0.5, halfDayUsesLeave: true });
    // Not a cut the school can mean: a quarter day, or more than the day.
    expect((await rule({ teacherDays: 1, staffDays: 0, roles: [], extras: [], halfDayCut: 0.3 })).status).toBe(400);
    expect((await rule({ teacherDays: 1, teacherPerMonth: 32, staffDays: 0, roles: [], extras: [] })).status).toBe(400);
  });

  it("refuses a number that is not a whole number of days, a role that does not exist, a person of another school and the same one twice", async () => {
    const { s, rule } = await setUp();
    expect((await rule({ teacherDays: -1, staffDays: 0, roles: [], extras: [] })).status).toBe(400);
    expect((await rule({ teacherDays: 1.5, staffDays: 0, roles: [], extras: [] })).status).toBe(400);
    expect((await rule({ teacherDays: 1, staffDays: 0, roles: [{ role: "wizard", days: 3 }], extras: [] })).status).toBe(400);
    expect((await rule({ teacherDays: 1, staffDays: 0, roles: [], extras: [{ personType: "teacher", personId: new Types.ObjectId().toString(), days: 1 }] })).status).toBe(404);
    const twice = [{ personType: "teacher", personId: s.meena, days: 1 }, { personType: "teacher", personId: s.meena, days: 2 }];
    expect((await rule({ teacherDays: 1, staffDays: 0, roles: [], extras: twice })).status).toBe(400);
  });

  it("is for the people the school gave it to: a teacher cannot read or change it", async () => {
    const { s, rule, read } = await setUp();
    expect((await read(s.tokens.meena)).status).toBe(403);
    expect((await rule({ teacherDays: 1, staffDays: 0, roles: [], extras: [] }, s.tokens.meena)).status).toBe(403);
  });
});

describe("a teacher's attendance with the rule", () => {
  it("says nothing of paid leave while the school has set no rule", async () => {
    const { s, leave, summary } = await setUp();
    await leave(s.meena, "2026-11-03");
    expect((await summary(s.meena)).body.data.paidLeave).toBeNull();
  });

  it("the school's days and the person's extra: the first days are paid, the rest are not, with what is left; the months say it too", async () => {
    const { s, leave, summary, rule } = await setUp();
    await rule({ teacherDays: 2, staffDays: 0, roles: [], extras: [{ personType: "teacher", personId: s.meena, days: 1 }] });
    for (const day of ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05"]) await leave(s.meena, day);
    await leave(s.dev, "2026-11-02");
    const meena = (await summary(s.meena)).body.data;
    expect(meena.leave).toBe(4);
    expect(meena.paidLeave).toMatchObject({ allowed: 3, used: 3, unpaid: 1, left: 0 });
    expect(meena.months.at(-1)).toMatchObject({ month: "2026-11", leave: 4, paidLeave: 3, unpaidLeave: 1 });
    const dev = (await summary(s.dev)).body.data;
    expect(dev.paidLeave).toMatchObject({ allowed: 2, used: 1, unpaid: 0, left: 1 });
  });
});

describe("a teacher's attendance with a limit a month and a half day rule", () => {
  it("pays no more than the limit in a month; the rest of the month's leave is not paid, though the year has days left", async () => {
    const { s, leave, summary, rule } = await setUp();
    await rule({ teacherDays: 8, teacherPerMonth: 1, staffDays: 0, roles: [], extras: [] });
    for (const day of ["2026-11-02", "2026-11-03", "2026-11-04"]) await leave(s.meena, day);
    const d = (await summary(s.meena)).body.data;
    expect(d.paidLeave).toMatchObject({ allowed: 8, used: 1, unpaid: 2, left: 7, perMonth: 1 });
    expect(d.months.at(-1)).toMatchObject({ month: "2026-11", leave: 3, paidLeave: 1, unpaidLeave: 2 });
  });

  it("half days are counted, and take half a day of paid leave each when the school says so", async () => {
    const { s, summary, rule } = await setUp();
    const half = (date: string) => request(app).put(`${api}/teachers/${s.meena}/day`).set(auth(s.token)).send({ date, status: "half_day" });
    await half("2026-11-02");
    await half("2026-11-03");
    await rule({ teacherDays: 4, staffDays: 0, roles: [], extras: [], halfDayCut: 0.5, halfDayUsesLeave: true });
    const d = (await summary(s.meena)).body.data;
    expect(d.paidLeave).toMatchObject({ allowed: 4, used: 1, unpaid: 0, left: 3, halfDays: 2 });
    expect(d.months.at(-1)).toMatchObject({ halfDays: 2, paidLeave: 1 });
    // The half days still count as days they came.
    expect(d.present).toBeGreaterThanOrEqual(2);
  });
});

describe("a staff member's attendance with the rule", () => {
  it("a role's own days, else the staff days, and the person's extra on top", async () => {
    const s = await classroomSchool();
    await addTiming(s.token);
    at(FRI, "16:00");
    const make = async (name: string, role: string, mobile: string) => {
      const res = await postStaff(s.token, { name, role, mobile });
      expect(res.status, JSON.stringify(res.body)).toBe(201);
      return res.body.data.id as string;
    };
    const clerk = await make("Asha Rao", "receptionist", "9876543301");
    const books = await make("Ravi Kumar", "accountant", "9876543302");
    await StaffMember.collection.updateMany({ tenantId: new Types.ObjectId(s.tenantId) }, { $set: { createdAt: new Date("2026-04-01T00:00:00.000Z"), joiningDate: new Date("2026-04-01T00:00:00.000Z") } });
    const saved = await request(app).put(`${api}/paid-leave`).set(auth(s.token)).send({ teacherDays: 0, staffDays: 5, roles: [{ role: "accountant", days: 12 }], extras: [{ personType: "staff", personId: clerk, days: 3 }] });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const get = (id: string) => request(app).get(`${api}/staff/${id}/summary`).set(auth(s.token));
    expect((await get(clerk)).body.data.paidLeave).toMatchObject({ allowed: 8 });
    expect((await get(books)).body.data.paidLeave).toMatchObject({ allowed: 12 });
  });
});

describe("my own attendance for the session", () => {
  it("a teacher reads their own, with their paid leave, and nobody else's", async () => {
    const { s, leave, rule } = await setUp();
    await rule({ teacherDays: 4, staffDays: 0, roles: [], extras: [] });
    await leave(s.meena, "2026-11-02");
    const mine = await request(app).get(`${api}/me/summary`).set(auth(s.tokens.meena));
    expect(mine.status, JSON.stringify(mine.body)).toBe(200);
    expect(mine.body.data).toMatchObject({ person: { id: s.meena }, leave: 1, paidLeave: { allowed: 4, used: 1, left: 3 } });
  });
});
