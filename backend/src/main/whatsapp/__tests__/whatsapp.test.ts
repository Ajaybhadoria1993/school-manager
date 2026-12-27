import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import app from "../../../app";
import { env } from "../../../config/env";
import { WHATSAPP_RETRY } from "../../../utils/whatsapp";
import { Student } from "../../students/models/Student";
import { SchoolLogo } from "../../tenants/models/SchoolLogo";
import { FeeAccount } from "../../fees/models/FeeAccount";
import { Enrolment } from "../../students/models/Enrolment";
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
import { forgetRefusals } from "../services/newestTemplate";
import { SchoolBanner } from "../services/schoolBanner";
import { WhatsAppMessages } from "../services/whatsappMessages";
import { pdfToJpeg } from "../../../utils/pdfToJpeg";

// Ghostscript is on the server, not on every computer that runs the tests.
vi.mock("../../../utils/pdfToJpeg", () => ({ pdfToJpeg: vi.fn() }));

/**
 * WhatsApp messages to parents (docs/whatsapp.md): nothing is sent until the super admin gives a school the feature; the school may then
 * switch it off and on. Meta is never called: fetch is a stub.
 */
const meta = vi.fn();
/** Meta's answer when it says no: its own code tells why. */
const no = (code: number, status = 400) => new Response(JSON.stringify({ error: { code, message: "no" } }), { status });
const ok = () => new Response("{}", { status: 200 });
const waits = WHATSAPP_RETRY.waitsMs;

/** Meta takes everything: an uploaded file gets an id. `refusing` names the templates it does not know. */
function accepting(refusing: string[] = []) {
  meta.mockImplementation(async (url: string, init: { body: unknown }) => {
    if (url.endsWith("/media")) return new Response(JSON.stringify({ id: "media-1" }), { status: 200 });
    const name = JSON.parse(init.body as string).template.name as string;
    return refusing.includes(name) ? no(132001, 404) : ok();
  });
}

beforeEach(async () => {
  await seedSuperAdmin();
  env.whatsapp.accessToken = "test-token";
  env.whatsapp.phoneNumberId = "1234567890";
  meta.mockReset();
  SchoolBanner.forget();
  forgetRefusals();
  vi.mocked(pdfToJpeg).mockResolvedValue(Buffer.from("jpeg"));
  accepting();
  WHATSAPP_RETRY.waitsMs = [0, 0];
  vi.stubGlobal("fetch", meta);
});
afterEach(async () => {
  await WhatsAppMessages.idle();
  env.whatsapp.accessToken = "";
  env.whatsapp.phoneNumberId = "";
  WHATSAPP_RETRY.waitsMs = waits;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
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

/** What Meta was asked to send: the number, the template, its values and the file at its head. */
async function sent() {
  await WhatsAppMessages.idle();
  return meta.mock.calls
    .filter(([url]) => !(url as string).endsWith("/media"))
    .map(([, init]) => {
      const body = JSON.parse((init as { body: string }).body);
      const parts = body.template.components as { type: string; parameters: { text: string; image?: { id: string }; document?: { id: string; filename: string } }[] }[];
      return {
        to: body.to as string,
        template: body.template.name as string,
        values: parts.find((c) => c.type === "body")!.parameters.map((p) => p.text),
        file: parts.find((c) => c.type === "header")?.parameters[0].document,
        picture: parts.find((c) => c.type === "header")?.parameters[0].image,
      };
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
  it("the fee reminder names the fee, to the primary guardian's mobile", async () => {
    const s = await withStudent();
    await allow(s.tenantId, true);
    await FeeReminderJob.send(s.tenantId, day(25));
    const [message] = await sent();
    expect(message).toMatchObject({ to: s.to, template: "fee_due_instalment_banner", picture: { id: "media-1" } });
    expect(message.values.slice(0, 2)).toEqual(["Sunrise Public School", "Asha Verma"]);
    expect(message.values[2]).toContain("Instalment 3 of 4");
    expect(message.values[3]).toBe("5,600");
    expect(message.values[4]).toMatch(/^\d{1,2} [A-Z][a-z]{2} \d{4}$/);
  });

  it("the older reminders while Meta does not know the new ones", async () => {
    const s = await withStudent();
    await allow(s.tenantId, true);
    accepting(["fee_due_instalment_banner", "fee_due_instalment"]);
    await FeeReminderJob.send(s.tenantId, day(25));
    const messages = await sent();
    expect(messages.map((m) => m.template)).toEqual(["fee_due_instalment_banner", "fee_due_instalment", "fee_due_reminder"]);
    expect(messages[2].values.slice(0, 3)).toEqual(["5,600", "Asha Verma", "Sunrise Public School"]);
  });

  const receiptsOf = async (s: Awaited<ReturnType<typeof withStudent>>) => (await account(s.token, s.asha.id)).payments;

  it("the receipt as a PDF, as soon as the payment is taken, with paid, due and the next date", async () => {
    const s = await withStudent();
    await allow(s.tenantId, true);
    const paid = await pay(s.token, s.asha.id, 5000, { key: "8b0f4c1e-1d2a-4c3b-9e8f-5a6b7c8d9e0f" });
    expect(paid.status, JSON.stringify(paid.body)).toBeLessThan(300);
    const [receipt] = await receiptsOf(s);
    const [message, ...more] = await sent();
    expect(more).toEqual([]);
    expect(message).toMatchObject({ to: s.to, template: "fee_receipt_pdf_new", file: { id: "media-1" } });
    expect(message.file!.filename).toMatch(/^Receipt-.*\.pdf$/);
    expect(message.values.slice(0, 4)).toEqual(["Sunrise Public School", "5,000", "Asha Verma", receipt.number]);
    expect(message.values[5]).toBe("5,000");
    expect(message.values[6]).toBe("22,600");
    expect(message.values[7]).toContain("₹");

    // The same save sent again adds nothing and tells nobody again.
    await pay(s.token, s.asha.id, 5000, { key: "8b0f4c1e-1d2a-4c3b-9e8f-5a6b7c8d9e0f" });
    expect(await sent()).toHaveLength(1);
  });

  it("a cheque's receipt goes only when the school marks it cleared", async () => {
    const s = await withStudent();
    await allow(s.tenantId, true);
    const paid = await pay(s.token, s.asha.id, 5000, { mode: "cheque", reference: "000123" });
    expect(paid.status, JSON.stringify(paid.body)).toBeLessThan(300);
    expect(await sent()).toEqual([]);
    const cleared = await request(app).post(`/api/v1/fees/students/${s.asha.id}/payments/${paid.body.data.receiptId}/clear`).set(auth(s.token)).send({});
    expect(cleared.status, JSON.stringify(cleared.body)).toBe(200);
    const [message] = await sent();
    expect(message).toMatchObject({ to: s.to, template: "fee_receipt_pdf_new" });
  });

  it("the words alone while Meta does not know the PDF message", async () => {
    const s = await withStudent();
    await allow(s.tenantId, true);
    accepting(["fee_receipt_pdf_new", "fee_receipt_pdf"]);
    await pay(s.token, s.asha.id, 5000);
    const messages = await sent();
    expect(messages.map((m) => m.template)).toEqual(["fee_receipt_pdf_new", "fee_receipt_pdf", "fee_receipt_banner"]);
    expect(messages[2].values).toHaveLength(5);
  });

  it("no second message when the office also sends it to the app", async () => {
    const s = await withStudent();
    await allow(s.tenantId, true);
    const paid = await pay(s.token, s.asha.id, 5000);
    await sent();
    const share = await request(app).post(`/api/v1/accounts/papers/fee-receipt/${paid.body.data.receiptId}/share`).set(auth(s.token)).send({ notify: true });
    expect(share.status, JSON.stringify(share.body)).toBe(200);
    expect(await sent()).toHaveLength(1);
  });

  it("nothing for a school without the feature", async () => {
    const s = await withStudent();
    await pay(s.token, s.asha.id, 5000);
    expect(await sent()).toEqual([]);
    expect(meta).not.toHaveBeenCalled();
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

describe("when something goes wrong on the way", () => {
  /** A student of a school that may send; `answer` is what Meta says to each message (files are taken). */
  async function sending(...answers: (() => Response | never)[]) {
    const s = await withStudent();
    await allow(s.tenantId, true);
    let at = 0;
    meta.mockImplementation(async (url: string) => {
      if (url.endsWith("/media")) return new Response(JSON.stringify({ id: "media-1" }), { status: 200 });
      return (answers[at++] ?? ok)();
    });
    return s;
  }
  const templates = async () => (await sent()).map((m) => m.template);
  const timedOut = () => {
    throw new DOMException("The operation timed out.", "TimeoutError");
  };

  it.each([
    ["too many messages", 130429, 429],
    ["this pair too fast", 131056, 400],
    ["Meta down for a moment", 131016, 503],
  ])("tries the same message again (%s), never the older one", async (_why, code, status) => {
    const s = await sending(() => no(code, status));
    await pay(s.token, s.asha.id, 5000);
    expect(await templates()).toEqual(["fee_receipt_pdf_new", "fee_receipt_pdf_new"]);
  });

  it("gives up after three tries while Meta stays busy, without sending the older one", async () => {
    const busy = () => no(130429, 429);
    const s = await sending(busy, busy, busy);
    await pay(s.token, s.asha.id, 5000);
    expect(await templates()).toEqual(["fee_receipt_pdf_new", "fee_receipt_pdf_new", "fee_receipt_pdf_new"]);
  });

  it.each([
    ["a number not on WhatsApp", 131026],
    ["no payment method on the account", 131042],
    ["a value Meta does not like", 100],
  ])("says nothing twice for %s", async (_why, code) => {
    const s = await sending(() => no(code));
    await pay(s.token, s.asha.id, 5000);
    expect(await templates()).toEqual(["fee_receipt_pdf_new"]);
  });

  it.each([
    ["not approved", 132001],
    ["paused", 132015],
    ["other values than it takes", 132000],
    ["the PDF", 131053],
  ])("sends the older message when the new one cannot be used (%s)", async (_why, code) => {
    const s = await sending(() => no(code));
    await pay(s.token, s.asha.id, 5000);
    expect(await templates()).toEqual(["fee_receipt_pdf_new", "fee_receipt_pdf"]);
  });

  it("does not send again after a time-out: the message may have gone", async () => {
    const s = await sending(timedOut);
    await pay(s.token, s.asha.id, 5000);
    expect(await templates()).toEqual(["fee_receipt_pdf_new"]);
  });

  it.each([
    ["times out", () => Promise.reject(new DOMException("The operation timed out.", "TimeoutError"))],
    ["is refused", () => Promise.resolve(no(131053))],
    ["answers nonsense", () => Promise.resolve(new Response("<html>", { status: 200 }))],
    ["gives no id", () => Promise.resolve(ok())],
  ])("sends the words alone when putting up the PDF %s", async (_how, upload) => {
    const s = await sending();
    meta.mockImplementation((url: string) => (url.endsWith("/media") ? upload() : Promise.resolve(ok())));
    await pay(s.token, s.asha.id, 5000);
    const messages = await sent();
    expect(messages.map((m) => m.template)).toEqual(["fee_receipt"]);
    expect(messages[0].values.slice(0, 3)).toEqual(["Sunrise Public School", "5,000", "Asha Verma"]);
  });

  it("puts the PDF up again when it fails once", async () => {
    const s = await sending();
    let uploads = 0;
    meta.mockImplementation(async (url: string) => {
      if (!url.endsWith("/media")) return ok();
      if (++uploads === 1) throw new TypeError("fetch failed");
      return new Response(JSON.stringify({ id: "media-2" }), { status: 200 });
    });
    await pay(s.token, s.asha.id, 5000);
    const [message, ...more] = await sent();
    expect(more).toEqual([]);
    expect(message).toMatchObject({ template: "fee_receipt_pdf_new", file: { id: "media-2" } });
  });

  it("sends the words alone when the PDF cannot be drawn", async () => {
    const s = await sending();
    vi.spyOn(SchoolLogo, "findOne").mockImplementation(() => {
      throw new Error("the database is away");
    });
    await pay(s.token, s.asha.id, 5000);
    expect(await templates()).toEqual(["fee_receipt"]);
  });

  it("still sends the receipt of a child who is no longer active, but no reminder", async () => {
    const s = await sending();
    await Student.updateOne({ tenantId: s.tenantId, _id: s.asha.id }, { $set: { status: "inactive" } });
    await FeeReminderJob.send(s.tenantId, day(25));
    expect(await sent()).toEqual([]);
    const paid = await pay(s.token, s.asha.id, 5000);
    expect(paid.status, JSON.stringify(paid.body)).toBeLessThan(300);
    expect(await templates()).toEqual(["fee_receipt_pdf_new"]);
  });

  it.each([
    ["while the PDF is going up", 200],
    ["while the PDF fails to go up", 500],
  ])("sends nothing for a receipt cancelled %s", async (_when, status) => {
    const s = await sending();
    meta.mockImplementation(async (url: string) => {
      if (!url.endsWith("/media")) return ok();
      await FeeAccount.collection.updateMany({}, { $set: { "payments.$[].cancelled": { at: new Date(), by: { userId: null, name: "Office" }, reason: "Wrong" } } });
      return new Response(JSON.stringify({ id: "media-1" }), { status });
    });
    await pay(s.token, s.asha.id, 5000);
    expect(await sent()).toEqual([]);
  });

  it("names the session beside \"paid so far\" when the receipt is of an earlier one", async () => {
    const s = await sending();
    // A cheque taken last session and cleared in this one: its receipt is last session's.
    const cheque = await pay(s.token, s.asha.id, 5000, { mode: "cheque", reference: "000123" });
    const next = (await request(app).post("/api/v1/academics/academic-years").set(auth(s.token)).send({ name: "2027-2028", startDate: day(201), endDate: day(560) })).body.data.id as string;
    await Enrolment.create({ tenantId: s.tenantId, studentId: s.asha.id, academicYearId: next, classId: s.c2, sectionId: null, enrolledAt: new Date() });
    expect((await request(app).post(`/api/v1/academics/academic-years/${next}/activate`).set(auth(s.token))).status).toBe(200);
    const cleared = await request(app).post(`/api/v1/fees/students/${s.asha.id}/payments/${cheque.body.data.receiptId}/clear`).set(auth(s.token)).send({});
    expect(cleared.status, JSON.stringify(cleared.body)).toBe(200);
    const [message] = await sent();
    expect(message.values[5]).toBe("5,000 (session 2026-2027)");
  });

  it("a shutdown waits for a message going out, but only so long", async () => {
    const s = await sending();
    let finish = () => undefined as void;
    meta.mockImplementation((url: string) => (url.endsWith("/media") ? new Promise<Response>((done) => (finish = () => done(new Response(JSON.stringify({ id: "media-1" }), { status: 200 })))) : Promise.resolve(ok())));
    await pay(s.token, s.asha.id, 5000);
    const started = Date.now();
    await WhatsAppMessages.idle(300);
    expect(Date.now() - started).toBeGreaterThanOrEqual(250);
    await vi.waitFor(() => expect(meta).toHaveBeenCalled());
    finish();
    expect(await sent()).toHaveLength(1);
  });

  it("says a cheque is in hand while its money is still counted as due", async () => {
    const s = await sending();
    await pay(s.token, s.asha.id, 5000, { mode: "cheque", reference: "000123" });
    await pay(s.token, s.asha.id, 1000);
    const [message] = await sent();
    expect(message.values[7]).toContain("cheque of ₹5,000 not cleared yet");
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
    expect(messages[0]).toMatchObject({ to: `91${NUMBER}`, template: "staff_attendance_banner", picture: { id: "media-1" } });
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
