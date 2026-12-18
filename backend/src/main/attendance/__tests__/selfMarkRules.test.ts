import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { Types } from "mongoose";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { clock } from "../../../utils/clock";
import { LOGIN_PASSWORD, classroomSchool, signInAs } from "../../../test/classroom";
import { postStaff } from "../../../test/logins";
import { addedToTheApp } from "../../../test/teachers";
import { addTiming, auth } from "../../../test/timetable";
import { StaffMember } from "../../staff/models/StaffMember";
import { TeacherAttendance } from "../models/TeacherAttendance";

/**
 * Marking oneself present without mistakes (2026-12-08, asked for: "I am present galti se bhi dal sakta hai; leave par ho to button rahe par
 * message dikhe aur checkbox se hi kare; normal mein bhi are you sure; galti se ho jaye to reason ke saath hatane ka option, 30 min tak; admin
 * bataye QR scan se attendance ya button se, QR mein jaate time scan chahiye ya nahi").
 * 5 Nov 2026 is a Thursday; school runs Monday to Friday, 8:30 AM to 2:20 PM.
 */

const api = "/api/v1/attendance";
const THU = "2026-11-05";
const at = (hhmm: string) => vi.spyOn(clock, "now").mockReturnValue(new Date(`${THU}T${hhmm}:00+05:30`));

const myDay = (token: string, who: "teachers" | "staff" = "teachers") => request(app).get(`${api}/${who}/me`).set(auth(token));
const present = (token: string, body: object = {}, who: "teachers" | "staff" = "teachers") => request(app).post(`${api}/${who}/me/present`).set(auth(token)).send(body);
const undo = (token: string, body: object, who: "teachers" | "staff" = "teachers") => request(app).post(`${api}/${who}/me/undo`).set(auth(token)).send(body);
const settings = (token: string, body: object) => request(app).put(`${api}/qr/settings`).set(auth(token)).send(body);
const readQr = (token: string) => request(app).get(`${api}/qr`).set(auth(token));
const scan = (token: string, code: string) => request(app).post(`${api}/qr/scan`).set(auth(token)).send({ code });

async function setUp() {
  const s = await classroomSchool();
  await addTiming(s.token);
  for (const id of [s.meena, s.dev]) await request(app).patch(`/api/v1/staff/teachers/${id}`).set(auth(s.token)).send({ joiningDate: "2026-04-01" });
  await addedToTheApp(s.tenantId, [s.meena, s.dev]);
  const added = await postStaff(s.token, { name: "Asha Rao", role: "receptionist", mobile: "9876500001", login: { username: "sun.desk", password: LOGIN_PASSWORD } });
  expect(added.status, JSON.stringify(added.body)).toBe(201);
  await StaffMember.collection.updateMany({ tenantId: new Types.ObjectId(s.tenantId) }, { $set: { createdAt: new Date("2026-04-01T00:00:00.000Z"), joiningDate: new Date("2026-04-01T00:00:00.000Z") } });
  return { s, asha: await signInAs("sun.desk@mail.test") };
}

/** Meena asks for today off and the school says yes. */
async function onLeaveToday(s: Awaited<ReturnType<typeof classroomSchool>>) {
  const asked = await request(app).post(`${api}/leaves/mine`).set(auth(s.tokens.meena)).send({ fromDate: THU, reason: "Fever" });
  expect(asked.status, JSON.stringify(asked.body)).toBe(201);
  const said = await request(app).post(`${api}/leaves/${asked.body.data.id}/decide`).set(auth(s.token)).send({ status: "approved" });
  expect(said.status, JSON.stringify(said.body)).toBe(200);
}

beforeEach(async () => {
  await seedSuperAdmin();
});
afterEach(() => vi.restoreAllMocks());

describe("how the school marks attendance: the button or its QR", () => {
  it("is the button until the school says otherwise, and the day says so", async () => {
    const { s } = await setUp();
    at("08:00");
    expect((await readQr(s.token)).body.data).toMatchObject({ method: "button", scanOut: true, code: null });
    expect((await myDay(s.tokens.meena)).body.data).toMatchObject({ method: "button", scanOut: true, canCheckIn: true, onLeave: false, undoUntil: null });
  });

  it("only the people who make the QR choose it; choosing the QR makes one when there is none", async () => {
    const { s } = await setUp();
    expect((await settings(s.tokens.meena, { method: "qr", scanOut: true })).status).toBe(403);
    const chose = await settings(s.token, { method: "qr", scanOut: false });
    expect(chose.status, JSON.stringify(chose.body)).toBe(200);
    expect(chose.body.data).toMatchObject({ method: "qr", scanOut: false });
    expect(chose.body.data.code).toMatch(/^educentrex-attendance:/);
    expect((await settings(s.token, { method: "sms", scanOut: true })).status).toBe(400);
    // Back to the button: the code stays for later.
    const back = await settings(s.token, { method: "button", scanOut: true });
    expect(back.body.data).toMatchObject({ method: "button", code: chose.body.data.code });
  });

  it("with the button, a scan is refused; with the QR, the button is refused", async () => {
    const { s, asha } = await setUp();
    const code = (await settings(s.token, { method: "qr", scanOut: true })).body.data.code as string;
    at("08:10");
    const pressed = await present(s.tokens.meena);
    expect(pressed.status).toBe(409);
    expect(pressed.body.code).toBe("USE_QR");
    expect((await present(asha, {}, "staff")).body.code).toBe("USE_QR");
    expect((await scan(s.tokens.meena, code)).body.data.action).toBe("in");

    await settings(s.token, { method: "button", scanOut: true });
    const scanned = await scan(s.tokens.dev, code);
    expect(scanned.status).toBe(409);
    expect(scanned.body.code).toBe("QR_NOT_IN_USE");
  });

  it("with no scan on the way out, a later scan only says they are already in", async () => {
    const { s } = await setUp();
    const code = (await settings(s.token, { method: "qr", scanOut: false })).body.data.code as string;
    at("08:10");
    expect((await scan(s.tokens.meena, code)).body.data).toMatchObject({ action: "in", time: "08:10" });
    at("14:30");
    expect((await scan(s.tokens.meena, code)).body.data).toMatchObject({ action: "already_in", time: "08:10" });
    expect((await myDay(s.tokens.meena)).body.data.checkedOutTime).toBeNull();
  });
});

describe("on approved leave", () => {
  it("the button stays, the day says leave, and only the second tick marks present", async () => {
    const { s } = await setUp();
    at("07:30");
    await onLeaveToday(s);
    at("08:40");
    expect((await myDay(s.tokens.meena)).body.data).toMatchObject({ status: "leave", onLeave: true, canCheckIn: true });
    const once = await present(s.tokens.meena);
    expect(once.status).toBe(409);
    expect(once.body.code).toBe("ON_LEAVE");
    const twice = await present(s.tokens.meena, { evenOnLeave: true });
    expect(twice.status, JSON.stringify(twice.body)).toBe(201);
    expect(twice.body.data).toMatchObject({ status: "late", onLeave: true, canCheckIn: false });
  });

  it("once school is over there is nothing to mark", async () => {
    const { s } = await setUp();
    at("07:30");
    await onLeaveToday(s);
    at("14:30");
    expect((await myDay(s.tokens.meena)).body.data).toMatchObject({ status: "leave", canCheckIn: false });
  });
});

describe("taking back a mark made by mistake", () => {
  it("within 30 minutes, with a reason, the day is as it was and can be marked again", async () => {
    const { s } = await setUp();
    at("08:10");
    const marked = await present(s.tokens.meena);
    expect(marked.body.data.undoUntil).toBe(new Date(`${THU}T08:40:00+05:30`).toISOString());
    at("08:30");
    expect((await undo(s.tokens.meena, {})).status).toBe(400);
    expect((await undo(s.tokens.meena, { reason: "  " })).status).toBe(400);
    const back = await undo(s.tokens.meena, { reason: "Pressed it at home by mistake" });
    expect(back.status, JSON.stringify(back.body)).toBe(200);
    expect(back.body.data).toMatchObject({ status: "pending", canCheckIn: true, undoUntil: null, checkedInTime: null });
    expect(await TeacherAttendance.countDocuments({ tenantId: new Types.ObjectId(s.tenantId) })).toBe(0);
    at("08:50");
    expect((await present(s.tokens.meena)).body.data).toMatchObject({ status: "late", checkedInTime: "08:50" });
  });

  it("after 30 minutes it stays", async () => {
    const { s } = await setUp();
    at("08:10");
    await present(s.tokens.meena);
    at("08:41");
    expect((await myDay(s.tokens.meena)).body.data.undoUntil).toBeNull();
    const late = await undo(s.tokens.meena, { reason: "Mistake" });
    expect(late.status).toBe(409);
    expect(late.body.code).toBe("UNDO_TIME_OVER");
    expect((await myDay(s.tokens.meena)).body.data.status).toBe("present");
  });

  it("a day the school marked, or no mark at all, is not theirs to take back", async () => {
    const { s } = await setUp();
    at("08:10");
    expect((await undo(s.tokens.meena, { reason: "Mistake" })).body.code).toBe("NOTHING_TO_UNDO");
    const put = await request(app).put(`${api}/teachers/${s.meena}/day`).set(auth(s.token)).send({ date: THU, status: "present", time: "08:05", note: "Came early" });
    expect(put.status, JSON.stringify(put.body)).toBe(200);
    const res = await undo(s.tokens.meena, { reason: "Mistake" });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("MARKED_BY_SCHOOL");
  });

  it("on leave, taking it back puts the day back on leave; a staff member can take theirs back too", async () => {
    const { s, asha } = await setUp();
    at("07:30");
    await onLeaveToday(s);
    at("08:40");
    await present(s.tokens.meena, { evenOnLeave: true });
    expect((await undo(s.tokens.meena, { reason: "I am on leave, pressed by mistake" })).body.data).toMatchObject({ status: "leave", onLeave: true });

    expect((await present(asha, {}, "staff")).body.data.status).toBe("late");
    const staffBack = await undo(asha, { reason: "Mistake" }, "staff");
    expect(staffBack.status, JSON.stringify(staffBack.body)).toBe(200);
    expect(staffBack.body.data).toMatchObject({ status: "pending", canCheckIn: true });
  });

  it("a QR scan in can be taken back too, but not once they scanned out", async () => {
    const { s } = await setUp();
    const code = (await settings(s.token, { method: "qr", scanOut: true })).body.data.code as string;
    at("08:10");
    await scan(s.tokens.meena, code);
    expect((await undo(s.tokens.meena, { reason: "Scanned for a friend's phone test" })).status).toBe(200);
    await scan(s.tokens.meena, code);
    at("08:20");
    // Going before school ends says why (2026-12-18).
    const out = await request(app).post(`${api}/qr/scan`).set(auth(s.tokens.meena)).send({ code, early: { halfDay: false, reason: "Bank work" } });
    expect(out.body.data.action).toBe("out");
    const res = await undo(s.tokens.meena, { reason: "Mistake" });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("ALREADY_LEFT");
  });
});
