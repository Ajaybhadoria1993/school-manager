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
import { Teacher } from "../../staff/models/Teacher";
import { StaffReportJob } from "../../whatsapp/services/staffReport.job";

/**
 * One person, one attendance, on every list they are on (2026-12-20, owner: "main receptionist bhi hoon aur teacher bhi; subah QR scan kiya to
 * attendance dono jagah lagni chahiye; sirf staff hoon to staff, sirf teacher to teacher, dono to dono jagah").
 * 5 Nov 2026 is a Thursday; school runs Monday to Friday, 8:30 AM to 2:20 PM.
 */

const api = "/api/v1/attendance";
const THU = "2026-11-05";
const WED = "2026-11-04";
const at = (hhmm: string, day = THU) => vi.spyOn(clock, "now").mockReturnValue(new Date(`${day}T${hhmm}:00+05:30`));
const get = (token: string, path: string) => request(app).get(`${api}${path}`).set(auth(token));
const post = (token: string, path: string, body: object = {}) => request(app).post(`${api}${path}`).set(auth(token)).send(body);

type Row = { id: string; name: string; records: { date: string; status: string; checkedInTime: string | null }[]; department?: { label: string } };
const staffSheet = async (token: string, from = THU) => (await get(token, `/staff?from=${from}&to=${THU}`)).body.data as { staff: Row[]; summary: { staff: number; present: number } };
const teacherSheet = async (token: string) => (await get(token, `/teachers?from=${THU}&to=${THU}`)).body.data as { teachers: Row[] };
const rowOf = (rows: Row[], name: string) => rows.find((r) => r.name === name);

async function setUp() {
  const s = await classroomSchool();
  await addTiming(s.token);
  await addedToTheApp(s.tenantId, [s.meena, s.dev]);
  return s;
}
/** One of the staff with a login, on the school's books since April. */
async function addStaff(s: Awaited<ReturnType<typeof setUp>>, username: string, name: string, role: string, extra: object = {}) {
  const res = await postStaff(s.token, { name, role, login: { username, password: LOGIN_PASSWORD }, ...extra });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const since = new Date("2026-04-01T00:00:00.000Z");
  const tenantId = new Types.ObjectId(s.tenantId);
  await StaffMember.collection.updateMany({ tenantId }, { $set: { createdAt: since, joiningDate: since } });
  const member = await StaffMember.findOne({ tenantId: s.tenantId, _id: res.body.data.id }).lean();
  if (member!.teacherId) await Teacher.collection.updateOne({ _id: member!.teacherId }, { $set: { createdAt: since, joiningDate: since } });
  return { id: res.body.data.id as string, token: await signInAs(`${username}@mail.test`) };
}
const useQr = async (token: string) => (await request(app).put(`${api}/qr/settings`).set(auth(token)).send({ method: "qr", scanOut: true })).body.data.code as string;

beforeEach(async () => {
  await seedSuperAdmin();
});
afterEach(() => vi.restoreAllMocks());

describe("one scan, every list the person is on", () => {
  it("a Receptionist who also teaches is present on the staff's sheet and on the teachers'", async () => {
    const s = await setUp();
    at("07:00");
    const amit = await addStaff(s, "bs.amit", "Amit Sharma", "receptionist", { alsoTeacher: true });
    const code = await useQr(s.token);
    at("08:10");
    expect((await post(amit.token, "/qr/scan", { code })).body.data.action).toBe("in");

    const staff = await staffSheet(s.token);
    expect(rowOf(staff.staff, "Amit Sharma")).toMatchObject({ id: amit.id, department: { label: "Receptionist" }, records: [{ status: "present", checkedInTime: "08:10" }] });
    expect(staff.summary.present).toBe(1);
    expect(rowOf((await teacherSheet(s.token)).teachers, "Amit Sharma")!.records[0]).toMatchObject({ status: "present", checkedInTime: "08:10" });
  });

  it("only staff: only the staff's sheet; only a teacher: only the teachers'", async () => {
    const s = await setUp();
    at("07:00");
    const asha = await addStaff(s, "bs.asha", "Asha Rao", "receptionist");
    at("08:10");
    expect((await post(asha.token, "/staff/me/present")).status).toBe(201);
    expect(rowOf((await teacherSheet(s.token)).teachers, "Asha Rao")).toBeUndefined();
    const names = (await staffSheet(s.token)).staff.map((r) => r.name);
    expect(names).toEqual(["Asha Rao"]);
  });

  it("a Principal who teaches and keeps their own login can scan too, and shows on both", async () => {
    const s = await setUp();
    at("07:00");
    const head = await addStaff(s, "bs.head", "Vandana Jain", "principal", { alsoTeacher: true, access: { full: true } });
    const code = await useQr(s.token);
    at("08:10");
    const scanned = await post(head.token, "/qr/scan", { code });
    expect(scanned.status, JSON.stringify(scanned.body)).toBe(200);
    expect(scanned.body.data.action).toBe("in");
    expect((await get(head.token, "/staff/me")).body.data).toMatchObject({ status: "present", checkedInTime: "08:10" });
    expect((await get(head.token, "/staff/me/month?month=2026-11")).body.data.row.records.at(-1)).toMatchObject({ status: "present" });
    expect(rowOf((await staffSheet(s.token)).staff, "Vandana Jain")!.records[0].status).toBe("present");
    expect(rowOf((await teacherSheet(s.token)).teachers, "Vandana Jain")!.records[0].status).toBe("present");
  });

  it("their approved leave shows on both too", async () => {
    const s = await setUp();
    at("07:00");
    const head = await addStaff(s, "bs.head2", "Vandana Jain", "principal", { alsoTeacher: true, access: { full: true } });
    const asked = await post(head.token, "/leaves/mine", { fromDate: THU, reason: "Fever" });
    expect(asked.status, JSON.stringify(asked.body)).toBe(201);
    expect((await post(s.token, `/leaves/${asked.body.data.id}/decide`, { status: "approved" })).status).toBe(200);
    expect(rowOf((await staffSheet(s.token)).staff, "Vandana Jain")!.records[0].status).toBe("leave");
    expect(rowOf((await teacherSheet(s.token)).teachers, "Vandana Jain")!.records[0].status).toBe("leave");
  });

  it("days marked before they began to teach stay theirs", async () => {
    const s = await setUp();
    at("07:00", WED);
    const asha = await addStaff(s, "bs.asha2", "Asha Rao", "receptionist");
    at("08:10", WED);
    expect((await post(asha.token, "/staff/me/present")).status).toBe(201);
    at("07:00");
    expect((await request(app).patch(`/api/v1/staff/members/${asha.id}`).set(auth(s.token)).send({ alsoTeacher: true })).status).toBe(200);
    expect(rowOf((await staffSheet(s.token, WED)).staff, "Asha Rao")!.records[0]).toMatchObject({ date: WED, status: "present" });
  });

  it("the daily report to the school counts them once", async () => {
    const s = await setUp();
    at("07:00");
    await addStaff(s, "bs.head3", "Vandana Jain", "principal", { alsoTeacher: true, access: { full: true } });
    at("08:10");
    const report = (await StaffReportJob.dayOf(s.tenantId, THU))!;
    const all = [...report.present, ...report.absent, ...report.leave, ...report.notMarked];
    expect(all.filter((name) => name === "Vandana Jain")).toHaveLength(1);
  });
});
