import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { Types } from "mongoose";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { clock } from "../../../utils/clock";
import { LOGIN_PASSWORD, classroomSchool, signInAs } from "../../../test/classroom";
import { postStaff } from "../../../test/logins";
import { createSchool } from "../../../test/schools";
import { addedToTheApp } from "../../../test/teachers";
import { addTiming, auth } from "../../../test/timetable";
import { itKeepsSchoolsApart } from "../../../test/tenantIsolation";
import { Notification } from "../../notifications/models/Notification";
import { NotificationService } from "../../notifications/services/notification.service";
import { StaffMember } from "../../staff/models/StaffMember";
import { AttendanceQr } from "../models/AttendanceQr";

/**
 * QR attendance (2026-12-05, asked for: "admin end se ek QR generate ho, print karwa lu; teacher/staff app se scan kare to present, time date ke
 * saath, jaate time logout bhi; har school ka QR alag; dusre school ka teacher scan kare to not found; sirf apne school ke liye").
 * 5 Nov 2026 is a Thursday; school runs Monday to Friday, 8:30 AM to 2:20 PM.
 */

const api = "/api/v1/attendance";
const THU = "2026-11-05";
const at = (hhmm: string) => vi.spyOn(clock, "now").mockReturnValue(new Date(`${THU}T${hhmm}:00+05:30`));

const makeQr = (token: string) => request(app).post(`${api}/qr`).set(auth(token));
const readQr = (token: string) => request(app).get(`${api}/qr`).set(auth(token));
const scan = (token: string, code: string) => request(app).post(`${api}/qr/scan`).set(auth(token)).send({ code });

const requests = "/api/v1/tenants/qr-requests";
const waiting = (token: string) => request(app).get(requests).set(auth(token));
const answer = (token: string, id: string, how: "approve" | "reject") => request(app).post(`${requests}/${id}/${how}`).set(auth(token));

const superAdminToken = async () =>
  (await request(app).post("/api/v1/auth/login").send({ email: process.env.SUPER_ADMIN_EMAIL, password: process.env.SUPER_ADMIN_PASSWORD })).body.data.accessToken as string;

/** What the school's bell says about its QR requests. */
const bell = async (tenantId: string) => {
  await NotificationService.idle();
  return (await Notification.find({ tenantId, kind: "attendance.qr" }).lean()).map((n) => n.title);
};

type Row = { id: string; records: { status: string; checkedInTime: string | null; checkedOutTime: string | null; log: { action: string; time: string }[] }[] };
const dayOfRow = (res: request.Response, list: "teachers" | "staff", id: string) => (res.body.data[list] as Row[]).find((p) => p.id === id)!.records[0];

async function setUp() {
  const s = await classroomSchool();
  await addTiming(s.token);
  for (const id of [s.meena, s.dev]) await request(app).patch(`/api/v1/staff/teachers/${id}`).set(auth(s.token)).send({ joiningDate: "2026-04-01" });
  await addedToTheApp(s.tenantId, [s.meena, s.dev]);
  const added = await postStaff(s.token, { name: "Asha Rao", role: "receptionist", mobile: "9876500001", login: { username: "sun.desk", password: LOGIN_PASSWORD } });
  expect(added.status, JSON.stringify(added.body)).toBe(201);
  await StaffMember.collection.updateMany({ tenantId: new Types.ObjectId(s.tenantId) }, { $set: { createdAt: new Date("2026-04-01T00:00:00.000Z"), joiningDate: new Date("2026-04-01T00:00:00.000Z") } });
  const asha = await signInAs("sun.desk@mail.test");
  const code = (await makeQr(s.token)).body.data.code as string;
  // The school scans its QR (2026-12-08: the button until it chooses).
  expect((await request(app).put(`${api}/qr/settings`).set(auth(s.token)).send({ method: "qr", scanOut: true })).status).toBe(200);
  const teacherDay = async () => dayOfRow(await request(app).get(`${api}/teachers?from=${THU}&to=${THU}`).set(auth(s.token)), "teachers", s.meena);
  return { s, code, asha, staffId: added.body.data.id as string, teacherDay };
}

beforeEach(async () => {
  await seedSuperAdmin();
});
afterEach(() => vi.restoreAllMocks());

describe("the school's attendance QR", () => {
  it("is none until the school makes it; once made it stays, and no two schools have the same one", async () => {
    const a = await createSchool("Sunrise Public School");
    const b = await createSchool("Moonrise Public School");
    expect((await readQr(a.token)).body.data).toMatchObject({ code: null, schoolName: "Sunrise Public School", branchName: null });

    const made = await makeQr(a.token);
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    expect(made.body.data.code).toMatch(/^educentrex-attendance:[\w-]{30,}$/);
    expect((await readQr(a.token)).body.data.code).toBe(made.body.data.code);
    expect((await makeQr(b.token)).body.data.code).not.toBe(made.body.data.code);
  });

  it("is made and seen by the people who run the school only, and scanned only by teachers and staff", async () => {
    const { s, code } = await setUp();
    expect((await readQr(s.tokens.meena)).status).toBe(403);
    expect((await makeQr(s.tokens.meena)).status).toBe(403);
    expect((await scan(s.token, code)).status).toBe(403);
    expect((await scan(s.tokens.ravi, code)).status).toBe(403);
  });

  it("is made and seen also by a staff member whose role the school ticked QR code for", async () => {
    const { s, asha } = await setUp();
    expect((await readQr(asha)).status).toBe(403);
    expect((await makeQr(asha)).status).toBe(403);
    const ticked = await request(app).put("/api/v1/permissions/receptionist").set(auth(s.token)).send({ permissions: ["attendance.qr"] });
    expect(ticked.status, JSON.stringify(ticked.body)).toBe(200);
    expect((await readQr(asha)).status).toBe(200);
    const made = await makeQr(asha);
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    expect((await readQr(s.token)).body.data.code).toBe(made.body.data.code);
  });
});

describe("asking for a new one", () => {
  it("keeps the old QR working and tells the super admin which school asked", async () => {
    const { s, code } = await setUp();
    const madeAt = (await readQr(s.token)).body.data.createdAt;
    const asked = await makeQr(s.token);
    expect(asked.body).toMatchObject({ message: "Request sent. The old QR code works until it is approved.", data: { code } });
    expect(asked.body.data.newCodeAskedAt).not.toBeNull();
    expect(asked.body.data.createdAt).toBe(madeAt);
    // Asking again is the same one request.
    await makeQr(s.token);
    expect((await waiting(await superAdminToken())).body.data).toMatchObject([{ schoolName: "Sunrise Public School", branchName: null }]);
    at("08:10");
    expect((await scan(s.tokens.meena, code)).body.data.action).toBe("in");
  });

  it("keeps the old QR when the super admin refuses, and lets the school ask again", async () => {
    const { s, code } = await setUp();
    await makeQr(s.token);
    const root = await superAdminToken();
    const [{ id }] = (await waiting(root)).body.data;
    expect((await answer(root, id, "reject")).status).toBe(200);
    expect(await bell(s.tenantId)).toEqual(["New attendance QR code was not approved"]);
    expect((await readQr(s.token)).body.data).toMatchObject({ code, newCodeAskedAt: null });
    expect((await answer(root, id, "approve")).body.code).toBe("QR_REQUEST_NOT_FOUND");
    expect((await makeQr(s.token)).body.data.newCodeAskedAt).not.toBeNull();
  });

  it("is answered by the super admin only", async () => {
    const { s } = await setUp();
    await makeQr(s.token);
    const [{ id }] = (await waiting(await superAdminToken())).body.data;
    expect((await waiting(s.token)).status).toBe(403);
    expect((await answer(s.token, id, "approve")).status).toBe(403);
  });
});

describe("scanning it", () => {
  it("a teacher's first scan is coming, a later one is leaving, both with the time", async () => {
    const { s, code, teacherDay } = await setUp();
    at("08:10");
    const came = await scan(s.tokens.meena, code);
    expect(came.status, JSON.stringify(came.body)).toBe(200);
    expect(came.body.data).toMatchObject({ action: "in", date: THU, time: "08:10", name: "Meena Singh", schoolName: "Sunrise Public School", lateByMinutes: 0 });
    expect(await teacherDay()).toMatchObject({ status: "present", checkedInTime: "08:10", checkedOutTime: null });

    // The camera reading it twice is not leaving.
    at("08:12");
    expect((await scan(s.tokens.meena, code)).body.data).toMatchObject({ action: "already_in", time: "08:10" });
    expect((await teacherDay()).checkedOutTime).toBeNull();

    at("14:25");
    expect((await scan(s.tokens.meena, code)).body.data).toMatchObject({ action: "out", time: "14:25" });
    const day = await teacherDay();
    expect(day).toMatchObject({ status: "present", checkedInTime: "08:10", checkedOutTime: "14:25" });
    expect(day.log.map((l) => [l.action, l.time])).toEqual([["checked_in", "08:10"], ["checked_out", "14:25"]]);

    // The last scan of the day is when they left.
    at("15:00");
    await scan(s.tokens.meena, code);
    expect((await teacherDay()).checkedOutTime).toBe("15:00");
  });

  it("a staff member's scans are on the staff's sheet", async () => {
    const { s, code, asha, staffId } = await setUp();
    at("09:00");
    expect((await scan(asha, code)).body.data).toMatchObject({ action: "in", time: "09:00", name: "Asha Rao", lateByMinutes: 30 });
    at("14:30");
    expect((await scan(asha, code)).body.data).toMatchObject({ action: "out", time: "14:30" });
    const sheet = await request(app).get(`${api}/staff?from=${THU}&to=${THU}`).set(auth(s.token));
    expect(dayOfRow(sheet, "staff", staffId)).toMatchObject({ status: "late", checkedInTime: "09:00", checkedOutTime: "14:30" });
  });

  it("another school's QR, or any other code, marks nothing", async () => {
    const { s, teacherDay } = await setUp();
    const other = await createSchool("Moonrise Public School");
    const theirs = (await makeQr(other.token)).body.data.code as string;
    at("08:10");
    for (const code of [theirs, "https://example.com/menu"]) {
      const res = await scan(s.tokens.meena, code);
      expect(res.status).toBe(404);
      expect(res.body).toMatchObject({ code: "QR_NOT_YOURS", message: "This is not your school's attendance QR code." });
    }
    expect((await teacherDay()).checkedInTime).toBeNull();
  });

  it("a new QR, once the super admin approves it, ends the old one", async () => {
    const { s, code } = await setUp();
    await makeQr(s.token);
    const root = await superAdminToken();
    const [request_] = (await waiting(root)).body.data;
    expect((await answer(root, request_.id, "approve")).status).toBe(200);
    expect(await bell(s.tenantId)).toEqual(["New attendance QR code is ready"]);
    const fresh = (await readQr(s.token)).body.data;
    expect(fresh.newCodeAskedAt).toBeNull();
    expect(fresh.code).not.toBe(code);
    at("08:10");
    expect((await scan(s.tokens.meena, code)).body.code).toBe("QR_NOT_YOURS");
    expect((await scan(s.tokens.meena, fresh.code)).body.data.action).toBe("in");
  });

  it("another branch's QR is refused to someone who does not work there", async () => {
    const { s } = await setUp();
    await AttendanceQr.create({ tenantId: s.tenantId, branchKey: "b2", code: "educentrex-attendance:the-other-branch" });
    at("08:10");
    const res = await scan(s.tokens.meena, "educentrex-attendance:the-other-branch");
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("QR_OTHER_BRANCH");
  });

  it("does not undo a day the school marked, nor take someone who comes after school", async () => {
    const { s, code } = await setUp();
    at("10:00");
    await request(app).put(`${api}/teachers/${s.meena}/day`).set(auth(s.token)).send({ date: THU, status: "absent" });
    expect((await scan(s.tokens.meena, code)).body.code).toBe("ALREADY_MARKED");
    at("15:00");
    expect((await scan(s.tokens.dev, code)).body.code).toBe("SCHOOL_TIME_OVER");
  });
});

itKeepsSchoolsApart("attendance QR", {
  seed: async (a) => ({ code: (await makeQr(a.token)).body.data.code as string }),
  snapshot: async (a) => (await readQr(a.token)).body.data,
  lists: [{ name: "the school's QR", path: `${api}/qr`, showsRecords: (body) => !!body.data.code }],
  probes: [],
});
