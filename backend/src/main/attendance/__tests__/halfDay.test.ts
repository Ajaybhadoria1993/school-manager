import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { Types } from "mongoose";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { clock } from "../../../utils/clock";
import { LOGIN_PASSWORD, classroomSchool, signInAs } from "../../../test/classroom";
import { postStaff } from "../../../test/logins";
import { schoolDayOnOrBefore } from "../../../test/schoolDay";
import { addedToTheApp } from "../../../test/teachers";
import { addTiming, auth } from "../../../test/timetable";
import { tallyMonth } from "../../payroll/services/payrollCalc";
import { StaffMember } from "../../staff/models/StaffMember";
import { todayInIndia } from "../../students/schemas/students.schemas";

/**
 * Half day (2026-12-18, asked for: "hafe day ka option rkho ... jate time qr scan kre to school time s pehle ho to reason pucho, hafe day ya
 * kuch bhi; scan na ho to teacher staff app se leave page se hafe day daale, management ko bta diya wala tick ... student m bhi H, kitne period tha").
 * 5 Nov 2026 is a Thursday; school runs Monday to Friday, 8:30 AM to 2:20 PM.
 */

const api = "/api/v1/attendance";
const THU = "2026-11-05";
const at = (hhmm: string) => vi.spyOn(clock, "now").mockReturnValue(new Date(`${THU}T${hhmm}:00+05:30`));

type Early = { halfDay: boolean; reason?: string; told?: boolean };
const scan = (token: string, code: string, early?: Early) => request(app).post(`${api}/qr/scan`).set(auth(token)).send({ code, ...(early ? { early } : {}) });
const present = (token: string, who: "teachers" | "staff") => request(app).post(`${api}/${who}/me/present`).set(auth(token)).send({});
const halfDay = (token: string, who: "teachers" | "staff", body: object) => request(app).post(`${api}/${who}/me/half-day`).set(auth(token)).send(body);
const myDay = async (token: string, who: "teachers" | "staff") => (await request(app).get(`${api}/${who}/me`).set(auth(token))).body.data;

async function setUp(method: "button" | "qr" = "button", scanOut = true) {
  const s = await classroomSchool();
  await addTiming(s.token);
  await request(app).patch(`/api/v1/staff/teachers/${s.meena}`).set(auth(s.token)).send({ joiningDate: "2026-04-01" });
  await addedToTheApp(s.tenantId, [s.meena]);
  const added = await postStaff(s.token, { name: "Asha Rao", role: "receptionist", mobile: "9876500001", login: { username: "sun.desk", password: LOGIN_PASSWORD } });
  expect(added.status, JSON.stringify(added.body)).toBe(201);
  await StaffMember.collection.updateMany({ tenantId: new Types.ObjectId(s.tenantId) }, { $set: { createdAt: new Date("2026-04-01T00:00:00.000Z"), joiningDate: new Date("2026-04-01T00:00:00.000Z") } });
  const asha = await signInAs("sun.desk@mail.test");
  const code = (await request(app).post(`${api}/qr`).set(auth(s.token))).body.data.code as string;
  expect((await request(app).put(`${api}/qr/settings`).set(auth(s.token)).send({ method, scanOut })).status).toBe(200);
  const sheet = async () => (await request(app).get(`${api}/teachers?from=${THU}&to=${THU}`).set(auth(s.token))).body.data;
  const teacherDay = async () => (await sheet()).teachers.find((t: { id: string }) => t.id === s.meena).records[0];
  return { s, code, asha, sheet, teacherDay };
}

beforeEach(async () => {
  await seedSuperAdmin();
});
afterEach(() => vi.restoreAllMocks());

describe("a teacher or staff member takes a half day from their login", () => {
  it("is half day from that moment and logged out, with the reason; the school sees it", async () => {
    const { s, sheet, teacherDay } = await setUp();
    at("08:10");
    expect((await present(s.tokens.meena, "teachers")).status).toBe(201);
    at("11:00");
    const res = await halfDay(s.tokens.meena, "teachers", { reason: "Doctor visit", told: true });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toMatchObject({ status: "half_day", checkedInTime: "08:10", checkedOutTime: "11:00", leftReason: "Doctor visit" });
    expect(await teacherDay()).toMatchObject({ status: "half_day", checkedOutTime: "11:00", leftReason: "Doctor visit" });
    const shown = await sheet();
    expect(shown.summary).toMatchObject({ half_day: 1, present: 0 });
    expect(shown.teachers.find((t: { id: string }) => t.id === s.meena).tally).toMatchObject({ half_day: 1, days: 1, percent: 100 });
  });

  it("asks why, and that the management team was told", async () => {
    const { s } = await setUp();
    at("08:10");
    await present(s.tokens.meena, "teachers");
    at("11:00");
    for (const body of [{ told: true }, { reason: "Doctor visit" }, { reason: "Doctor visit", told: false }, { reason: "  ", told: true }]) {
      expect((await halfDay(s.tokens.meena, "teachers", body)).status, JSON.stringify(body)).toBe(400);
    }
    expect((await myDay(s.tokens.meena, "teachers")).status).toBe("present");
  });

  it("needs that they came, is taken once, and not after school has ended", async () => {
    const { s, asha } = await setUp();
    const body = { reason: "Family work", told: true };
    at("11:00");
    const early = await halfDay(asha, "staff", body);
    expect([early.status, early.body.code]).toEqual([409, "NOT_MARKED_PRESENT"]);
    await present(asha, "staff");
    expect((await halfDay(asha, "staff", body)).status).toBe(200);
    expect((await halfDay(asha, "staff", body)).body.code).toBe("ALREADY_HALF_DAY");
    at("08:10");
    await present(s.tokens.meena, "teachers");
    at("14:30");
    expect((await halfDay(s.tokens.meena, "teachers", body)).body.code).toBe("SCHOOL_TIME_OVER");
  });

  it("keeps that they also came late", async () => {
    const { s } = await setUp();
    at("09:00");
    await present(s.tokens.meena, "teachers");
    at("12:00");
    const res = await halfDay(s.tokens.meena, "teachers", { reason: "Unwell", told: true });
    expect(res.body.data).toMatchObject({ status: "half_day", lateByMinutes: 30 });
  });
});

describe("a scan on the way out before school ends", () => {
  it("asks why first, and writes nothing until it is said", async () => {
    const { s, code, teacherDay } = await setUp("qr");
    at("08:10");
    await scan(s.tokens.meena, code);
    at("11:00");
    const asked = await scan(s.tokens.meena, code);
    expect([asked.status, asked.body.code]).toEqual([409, "EARLY_REASON_NEEDED"]);
    expect((await teacherDay()).checkedOutTime).toBeNull();

    // Another reason: they left early, the day stays Present.
    expect((await scan(s.tokens.meena, code, { halfDay: false })).status).toBe(400);
    const left = await scan(s.tokens.meena, code, { halfDay: false, reason: "Bank work" });
    expect(left.body.data).toMatchObject({ action: "out", time: "11:00" });
    expect(await teacherDay()).toMatchObject({ status: "present", checkedOutTime: "11:00", leftReason: "Bank work" });
  });

  it("can be taken as a half day, with the management team told", async () => {
    const { code, asha, s } = await setUp("qr");
    at("08:10");
    await scan(asha, code);
    at("11:00");
    expect((await scan(asha, code, { halfDay: true, reason: "Unwell" })).status).toBe(400);
    const left = await scan(asha, code, { halfDay: true, told: true });
    expect(left.status, JSON.stringify(left.body)).toBe(200);
    expect(await myDay(asha, "staff")).toMatchObject({ status: "half_day", checkedOutTime: "11:00" });
    const sheet = await request(app).get(`${api}/staff?from=${THU}&to=${THU}`).set(auth(s.token));
    expect(sheet.body.data.summary).toMatchObject({ half_day: 1 });
  });

  it("asks nothing once school has ended", async () => {
    const { s, code } = await setUp("qr");
    at("08:10");
    await scan(s.tokens.meena, code);
    at("14:20");
    expect((await scan(s.tokens.meena, code)).body.data).toMatchObject({ action: "out", time: "14:20" });
  });

  it("is not needed to log out: a half day from the login logs out a school that scans too", async () => {
    const { s, code } = await setUp("qr", true);
    at("08:10");
    await scan(s.tokens.meena, code);
    at("11:00");
    const res = await halfDay(s.tokens.meena, "teachers", { reason: "Unwell", told: true });
    expect(res.body.data).toMatchObject({ status: "half_day", checkedOutTime: "11:00" });
  });
});

describe("the school marks a teacher", () => {
  it("can put a half day, and Present again takes it off", async () => {
    const { s, teacherDay } = await setUp();
    at("12:00");
    const mark = (status: string) => request(app).put(`${api}/teachers/${s.meena}/day`).set(auth(s.token)).send({ date: THU, status, time: "08:30" });
    const half = await mark("half_day");
    expect(half.status, JSON.stringify(half.body)).toBeLessThan(300);
    expect(await teacherDay()).toMatchObject({ status: "half_day", checkedInTime: "08:30" });
    await mark("present");
    expect(await teacherDay()).toMatchObject({ status: "present", leftReason: null });
  });
});

describe("salary", () => {
  it("counts a half day as a day they came", () => {
    expect(tallyMonth(["present", "half_day", "late", "absent"])).toEqual({ present: 3, absent: 1, leave: 0 });
  });
});

describe("a child's half day", () => {
  const today = schoolDayOnOrBefore(todayInIndia());

  async function klass() {
    const s = await classroomSchool();
    const unit = s.a;
    const open = () => request(app).get(`/api/v1/classroom/attendance?classId=${unit.classId}&sectionId=${unit.sectionId}&date=${today}`).set(auth(s.tokens.meena));
    const children = (await open()).body.data.students as { id: string }[];
    const save = (first: object) =>
      request(app)
        .put("/api/v1/classroom/attendance")
        .set(auth(s.tokens.meena))
        .send({ ...unit, date: today, marks: children.map((c, i) => ({ studentId: c.id, status: "present", ...(i === 0 ? first : {}) })) });
    return { s, unit, open, save, child: children[0].id, total: children.length };
  }

  it("is put over Present, with how many periods the child was there, and counts as came", async () => {
    const k = await klass();
    expect((await k.save({ status: "present" })).status).toBe(200);
    const res = await k.save({ status: "half_day", periods: 4, reason: "Went home after lunch" });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.students[0]).toMatchObject({ status: "half_day", periods: 4, reason: "Went home after lunch" });
    expect(res.body.data.counts).toMatchObject({ half_day: 1, present: k.total - 1 });
    const day = await request(app).get("/api/v1/attendance/students/day").query({ date: today, classId: k.unit.classId }).set(auth(k.s.token));
    expect(day.body.data.summary.counts).toMatchObject({ half_day: 1 });
    expect(day.body.data.groups.flatMap((g: { students: { id: string }[] }) => g.students).find((c: { id: string }) => c.id === k.child)).toMatchObject({ status: "half_day", periods: 4 });
  });

  it("needs the periods, and another mark keeps none", async () => {
    const k = await klass();
    expect((await k.save({ status: "half_day" })).status).toBe(400);
    expect((await k.save({ status: "half_day", periods: 0 })).status).toBe(400);
    expect((await k.save({ status: "half_day", periods: 4 })).status).toBe(200);
    const res = await k.save({ status: "late", periods: 4 });
    expect(res.body.data.students[0]).toMatchObject({ status: "late" });
    expect(res.body.data.students[0].periods).toBeUndefined();
  });
});
