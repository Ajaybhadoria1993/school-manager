import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import app from "../../../app";
import { env } from "../../../config/env";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { account, admit, auth, day, feeSchool, pay } from "../../../test/fees";
import { schoolDayOnOrBefore } from "../../../test/schoolDay";
import { clock, instantAt } from "../../../utils/clock";
import { FeeReminderJob } from "../../fees/services/feeReminders.job";
import { StaffReportJob } from "../services/staffReport.job";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { TeacherAttendance } from "../../attendance/models/TeacherAttendance";
import { Teacher } from "../../staff/models/Teacher";
import { WhatsAppMessages } from "../services/whatsappMessages";

/**
 * WhatsApp messages to parents (docs/whatsapp.md): nothing is sent until the super admin gives a school the feature; the school may then
 * switch it off and on. Meta is never called: fetch is a stub.
 */
const meta = vi.fn();

beforeEach(async () => {
  await seedSuperAdmin();
  env.whatsapp.accessToken = "test-token";
  env.whatsapp.phoneNumberId = "1234567890";
  meta.mockReset();
  meta.mockResolvedValue(new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", meta);
});
afterEach(async () => {
  await WhatsAppMessages.idle();
  env.whatsapp.accessToken = "";
  env.whatsapp.phoneNumberId = "";
  vi.unstubAllGlobals();
});

async function superToken() {
  const res = await request(app)
    .post("/api/v1/auth/login")
    .send({ email: process.env.SUPER_ADMIN_EMAIL, password: process.env.SUPER_ADMIN_PASSWORD });
  return res.body.data.accessToken as string;
}
const allow = async (tenantId: string, allowed: boolean) => request(app).put(`/api/v1/tenants/${tenantId}/whatsapp`).set(auth(await superToken())).send({ allowed });
const enable = (token: string, enabled: boolean) => request(app).put("/api/v1/whatsapp").set(auth(token)).send({ enabled });
const access = async (token: string) => (await request(app).get("/api/v1/whatsapp").set(auth(token))).body.data;

/** What Meta was asked to send: the number, the template and its values. */
async function sent() {
  await WhatsAppMessages.idle();
  return meta.mock.calls.map(([, init]) => {
    const body = JSON.parse((init as { body: string }).body);
    return { to: body.to as string, template: body.template.name as string, values: body.template.components[0].parameters.map((p: { text: string }) => p.text) as string[] };
  });
}

/** A school with a student who has something to pay; the parent has no app account. */
async function withStudent() {
  const s = await feeSchool();
  const asha = await admit(s.token, s.c1, "Asha");
  await account(s.token, asha.id);
  return { ...s, asha, to: `91${asha.guardians[0].mobile}` };
}

describe("who may send", () => {
  it("sends nothing until the super admin gives the school the feature", async () => {
    const s = await withStudent();
    expect(await access(s.token)).toMatchObject({ allowed: false, enabled: true });
    await FeeReminderJob.send(s.tenantId, day(25));
    expect(await sent()).toEqual([]);
    const own = await enable(s.token, true);
    expect(own.status).toBe(403);
    expect(own.body.code).toBe("WHATSAPP_NOT_ALLOWED");
  });

  it("once given it works, and the school can switch it off and on again", async () => {
    const s = await withStudent();
    const given = await allow(s.tenantId, true);
    expect(given.status, JSON.stringify(given.body)).toBe(200);
    expect(await access(s.token)).toMatchObject({ allowed: true, enabled: true, staffReport: { mobile: null, time: "11:00" } });

    await enable(s.token, false);
    await FeeReminderJob.send(s.tenantId, day(25));
    expect(await sent()).toEqual([]);

    await enable(s.token, true);
    await FeeReminderJob.send(s.tenantId, day(25));
    expect(await sent()).toHaveLength(1);
  });

  it("stops when the super admin takes it back", async () => {
    const s = await withStudent();
    await allow(s.tenantId, true);
    await allow(s.tenantId, false);
    await FeeReminderJob.send(s.tenantId, day(25));
    expect(await sent()).toEqual([]);
    expect((await enable(s.token, true)).status).toBe(403);
  });
});

describe("what is sent", () => {
  it("the fee reminder, to the primary guardian's mobile", async () => {
    const s = await withStudent();
    await allow(s.tenantId, true);
    await FeeReminderJob.send(s.tenantId, day(25));
    const [message] = await sent();
    expect(message).toMatchObject({ to: s.to, template: "fee_due_reminder" });
    expect(message.values.slice(0, 3)).toEqual(["5,600", "Asha Verma", "Sunrise Public School"]);
    expect(message.values[3]).toMatch(/^\d{1,2} [A-Z][a-z]{2} \d{4}$/);
  });

  it("the receipt, when the office tells the parents of it", async () => {
    const s = await withStudent();
    await allow(s.tenantId, true);
    const paid = await pay(s.token, s.asha.id, 5000);
    expect(paid.status, JSON.stringify(paid.body)).toBeLessThan(300);
    expect(await sent()).toEqual([]);
    const receipts = (await account(s.token, s.asha.id)) as unknown as { payments: { id: string; number: string }[] };
    const share = await request(app).post(`/api/v1/accounts/papers/fee-receipt/${receipts.payments[0].id}/share`).set(auth(s.token)).send({ notify: true });
    expect(share.status, JSON.stringify(share.body)).toBe(200);
    const [message] = await sent();
    expect(message).toMatchObject({ to: s.to, template: "fee_receipt" });
    expect(message.values.slice(0, 4)).toEqual(["Sunrise Public School", "5,000", "Asha Verma", receipts.payments[0].number]);
  });

  it("nothing for an absence: attendance is left to the parent app", async () => {
    const s = await classroomSchool();
    await allow(s.tenantId, true);
    const date = schoolDayOnOrBefore(day(0));
    const saved = await request(app).put("/api/v1/classroom/attendance").set(auth(s.tokens.meena)).send({ ...s.a, date, marks: [{ studentId: s.kabir.id, status: "absent" }] });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(await sent()).toEqual([]);
  });

  it("a refusal by Meta does not fail what the school was doing", async () => {
    const s = await withStudent();
    await allow(s.tenantId, true);
    meta.mockResolvedValue(new Response("no", { status: 400 }));
    await expect(FeeReminderJob.send(s.tenantId, day(25))).resolves.toBeUndefined();
    expect(await sent()).toHaveLength(1);
  });
});

describe("the staff attendance report", () => {
  const NUMBER = "9812345678";
  const report = (token: string, body: object) => request(app).put("/api/v1/whatsapp/staff-report").set(auth(token)).send(body);
  // A Monday and the Sunday before it, in the session the test school runs.
  const MONDAY = "2026-12-14";
  const SUNDAY = "2026-12-13";
  const at = (date: string, hhmm: number) => vi.spyOn(clock, "now").mockReturnValue(instantAt(date, hhmm));

  async function school() {
    const s = await classroomSchool();
    await allow(s.tenantId, true);
    const saved = await report(s.token, { mobile: NUMBER, time: "11:00" });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    // The teachers were on the rolls long before the day asked about, whenever this test runs.
    await Teacher.collection.updateMany({}, { $set: { createdAt: new Date("2026-04-01T00:00:00.000Z") } });
    return s;
  }

  afterEach(() => vi.restoreAllMocks());

  it("needs the super admin's permission and a real mobile number", async () => {
    const s = await classroomSchool();
    expect((await report(s.token, { mobile: NUMBER, time: "11:00" })).status).toBe(403);
    await allow(s.tenantId, true);
    expect((await report(s.token, { mobile: "12345", time: "11:00" })).status).toBe(400);
    expect((await report(s.token, { mobile: NUMBER, time: "23:00" })).status).toBe(400);
  });

  it("goes once a day, from the chosen time, to the school's number", async () => {
    const s = await school();
    at(MONDAY, 10 * 60 + 55);
    await StaffReportJob.runDue();
    expect(await sent()).toEqual([]);

    at(MONDAY, 11 * 60);
    await StaffReportJob.runDue();
    await StaffReportJob.runDue();
    const messages = await sent();
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ to: `91${NUMBER}`, template: "staff_attendance_report" });
    const [name, date, present, absent, leave, notMarked, absentNames, waiting] = messages[0].values;
    expect([name, date, present, absent, leave]).toEqual(["Sunrise Public School", "14 Dec 2026", "0", "0", "0"]);
    expect(Number(notMarked)).toBe(3);
    expect(absentNames).toBe("None");
    expect(waiting).toBe("Dev Patel, Kiran Rao, Meena Singh");
  });

  it("counts who came, who is absent and who is on leave", async () => {
    const s = await school();
    const academicYearId = await AcademicYearService.activeYearId(s.tenantId);
    const marks = [
      [s.meena, "present"],
      [s.dev, "absent"],
      [s.kiran, "leave"],
    ] as const;
    for (const [teacherId, mark] of marks) {
      await TeacherAttendance.create({ tenantId: s.tenantId, academicYearId, teacherId, date: new Date(`${MONDAY}T00:00:00.000Z`), mark, source: "school" });
    }
    at(MONDAY, 11 * 60);
    await StaffReportJob.runDue();
    const [message] = await sent();
    expect(message.values.slice(2)).toEqual(["1", "1", "1", "0", "Dev Patel", "None"]);
  });

  it("is not sent on a holiday", async () => {
    const s = await school();
    const holiday = await request(app).post("/api/v1/classroom/calendar").set(auth(s.token)).send({ kind: "holiday", title: "School closed", startDate: MONDAY, endDate: MONDAY });
    expect(holiday.status, JSON.stringify(holiday.body)).toBeLessThan(300);
    at(MONDAY, 12 * 60);
    await StaffReportJob.runDue();
    expect(await sent()).toEqual([]);
  });

  it("is not sent on a day the school is closed, or once the number is taken away", async () => {
    const s = await school();
    at(SUNDAY, 12 * 60);
    await StaffReportJob.runDue();
    expect(await sent()).toEqual([]);

    await report(s.token, { mobile: "", time: "11:00" });
    at(MONDAY, 12 * 60);
    await StaffReportJob.runDue();
    expect(await sent()).toEqual([]);
  });
});
