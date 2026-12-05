import { afterEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { Types } from "mongoose";
import app from "../../../app";
import { clock } from "../../../utils/clock";
import { hashPassword } from "../../../utils/authUtils";
import { acceptLoginInvite, emailOf } from "../../../test/logins";
import { plannedClasses } from "../../academics/constants";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { StaffAttendance } from "../../attendance/models/StaffAttendance";
import { TeacherAttendance } from "../../attendance/models/TeacherAttendance";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { Section } from "../../academics/models/Section";
import { NotificationService } from "../../notifications/services/notification.service";
import { Tenant, type IMediumPlan } from "../../tenants/models/Tenant";
import { ReviewService } from "../../tenants/services/review.service";
import { createTenant } from "../../tenants/services/tenantFactory";
import { User } from "../../users/models/User";
import { StaffMember } from "../models/StaffMember";
import { Teacher } from "../models/Teacher";

/**
 * One person for two boards or branches (2026-12-05, asked for: "staff ek hi rakhe to wo option rahe, alag bhi ho sakta hai; jab switch kare aur
 * dono board ki permission di ho to dono me rahe; same for teacher; add karte waqt checkbox; attendance aur leave ek baar; class teacher jis
 * board ka hai wahi rahe"). One login, a record on each side chosen; attendance and leave are the person's, so they show on every side.
 */

const api = "/api/v1";
const ADMIN_PASSWORD = "Sch00l@Admin";
const PASSWORD = "Sch00l@Person1";
const passwordHash = hashPassword(ADMIN_PASSWORD);
const auth = (token: string, side?: string) => ({ Authorization: `Bearer ${token}`, ...(side ? { "X-School-Medium": side } : {}) });
/** A Thursday to come; the first medium's school is 8:00 to 8:40, the second's 12:00 to 12:40. */
const THU = "2026-12-10";
const at = (hhmm: string) => vi.spyOn(clock, "now").mockReturnValue(new Date(`${THU}T${hhmm}:00+05:30`));

const plan = (medium: IMediumPlan["medium"], startHour: number): IMediumPlan => ({
  medium,
  lowestClass: "1",
  highestClass: "2",
  seniorStreams: [],
  classes: plannedClasses("1", "2").map((c) => ({ name: c.name, sections: 1, seats: 30 })),
  week: { days: [1, 2, 3, 4, 5], usual: [{ kind: "period", label: "", start: startHour * 60, end: startHour * 60 + 40 }], saturday: null },
});

let serial = 0;

async function school() {
  serial += 1;
  const email = `admin${serial}@sp.example`;
  const tenant = await createTenant({ name: `Shared School ${serial}`, contactEmail: email, approvalStatus: "pending", source: "signup" });
  const mediums: IMediumPlan["medium"][] = ["English", "Hindi"];
  await Tenant.updateOne({ _id: tenant._id }, { $set: { "profile.boardEntries": [{ board: "CBSE", mediums, plans: mediums.map((m, i) => plan(m, 8 + i * 4)) }] } });
  await AcademicYearService.saveOnboardingYear(tenant._id, { name: "2026-2027", startDate: new Date("2026-04-01"), endDate: new Date("2027-03-31") });
  await User.create({ name: "Asha", email, passwordHash: await passwordHash, role: "school_admin", tenantId: tenant._id });
  await ReviewService.approve(tenant._id.toString(), new Types.ObjectId().toString());
  const login = await request(app).post(`${api}/auth/login`).send({ email, password: ADMIN_PASSWORD });
  const side = await Tenant.findOne({ parentTenantId: tenant._id }).select("_id").lean();
  return { tenantId: tenant._id.toString(), token: login.body.data.accessToken as string, hindi: side!._id.toString() };
}
type School = Awaited<ReturnType<typeof school>>;

let mobile = 9100000000;
/** Adds a teacher or a staff member; with `login`, the invitation is opened and the person signed in. */
async function add(s: School, kind: "teachers" | "members", over: object = {}, login = true) {
  mobile += 1;
  serial += 1;
  const email = emailOf(`person_${serial}`);
  const body = { name: kind === "teachers" ? "Meena Singh" : "Neha Jain", mobile: String(mobile), ...(kind === "members" ? { role: "receptionist" } : {}), ...(login ? { email, giveLogin: true } : {}), ...over };
  const res = await request(app).post(`${api}/staff/${kind}`).set(auth(s.token)).send(body);
  if (res.status !== 201 || !login) return { res, id: res.body.data?.id as string, email, token: "" };
  expect((await acceptLoginInvite(res.body.data.invite.devInviteLink, PASSWORD)).status).toBe(200);
  const session = await request(app).post(`${api}/auth/login`).send({ identifier: email, password: PASSWORD });
  return { res, id: res.body.data.id as string, email, token: session.body.data.accessToken as string };
}

const me = async (token: string, side?: string) => (await request(app).get(`${api}/auth/me`).set(auth(token, side))).body.data;
const tell = async (s: School, permissions: string[]) => expect((await request(app).put(`${api}/permissions/receptionist`).set(auth(s.token)).send({ permissions })).status).toBe(200);

afterEach(() => vi.restoreAllMocks());

describe("adding one person to both sides", () => {
  it("a staff member ticked for the other side has one login and the same permissions there", async () => {
    const s = await school();
    await tell(s, ["students.view"]);
    const p = await add(s, "members", { mediumIds: [s.hindi] });
    expect(p.res.status, JSON.stringify(p.res.body)).toBe(201);

    expect(await StaffMember.countDocuments({ tenantId: s.hindi, status: "active" })).toBe(1);
    expect(await User.countDocuments({ email: p.email })).toBe(1);
    expect((await me(p.token)).tenant.mediums.map((m: { id: string }) => m.id)).toEqual([s.tenantId, s.hindi]);
    expect((await request(app).get(`${api}/students`).set(auth(p.token))).status).toBe(200);
    expect((await request(app).get(`${api}/students`).set(auth(p.token, s.hindi))).status).toBe(200);
  });

  it("a staff member not ticked stays on one side", async () => {
    const s = await school();
    await tell(s, ["students.view"]);
    const p = await add(s, "members");
    expect((await me(p.token)).tenant.mediums ?? []).toEqual([]);
    const other = await request(app).get(`${api}/students`).set(auth(p.token, s.hindi));
    expect(other.status).toBe(403);
    expect(other.body.code).toBe("MEDIUM_NOT_FOUND");
  });

  it("a teacher ticked for the other side is a teacher of both with one login", async () => {
    const s = await school();
    const p = await add(s, "teachers", { mediumIds: [s.hindi] });
    expect(p.res.status, JSON.stringify(p.res.body)).toBe(201);
    expect(await Teacher.countDocuments({ tenantId: s.hindi, isActive: true })).toBe(1);
    expect((await me(p.token)).tenant.mediums).toHaveLength(2);
  });

  it("needs a login, and nothing is made without it", async () => {
    const s = await school();
    for (const kind of ["teachers", "members"] as const) {
      const p = await add(s, kind, { mediumIds: [s.hindi] }, false);
      expect(p.res.status).toBe(400);
      expect(p.res.body.details[0].path).toBe("mediumIds");
    }
    expect(await Teacher.countDocuments({ tenantId: s.tenantId })).toBe(0);
    expect(await StaffMember.countDocuments({ tenantId: s.tenantId })).toBe(0);
  });

  it("is the school admin's to choose, and only among the school's own sides", async () => {
    const s = await school();
    const other = await school();
    expect((await add(s, "members", { mediumIds: [other.hindi] })).res.status).toBe(404);
    await tell(s, ["staff.view", "staff.add"]);
    const desk = await add(s, "members");
    const byStaff = await request(app).post(`${api}/staff/members`).set(auth(desk.token)).send({ name: "Ravi Das", role: "receptionist", mobile: "9100999999", email: "ravi.das@mail.test", giveLogin: true, mediumIds: [s.hindi] });
    expect(byStaff.status).toBe(403);
    expect(await StaffMember.countDocuments({ tenantId: s.tenantId })).toBe(1);
  });

  it("can be done later from the staff member's page", async () => {
    const s = await school();
    const p = await add(s, "members");
    const listed = await request(app).get(`${api}/staff/members/${p.id}/mediums`).set(auth(s.token));
    expect(listed.body.data.items.map((m: { teaches: boolean }) => m.teaches)).toEqual([true, false]);
    const added = await request(app).post(`${api}/staff/members/${p.id}/mediums`).set(auth(s.token)).send({ mediumId: s.hindi });
    expect(added.status, JSON.stringify(added.body)).toBe(201);
    expect(added.body.data.items.map((m: { teaches: boolean }) => m.teaches)).toEqual([true, true]);
    expect((await me(p.token)).tenant.mediums).toHaveLength(2);
  });

  it("made inactive on one side keeps the login for the other", async () => {
    const s = await school();
    const p = await add(s, "members", { mediumIds: [s.hindi] });
    expect((await request(app).patch(`${api}/staff/members/${p.id}`).set(auth(s.token)).send({ isActive: false })).status).toBe(200);
    const again = await request(app).post(`${api}/auth/login`).send({ identifier: p.email, password: PASSWORD });
    expect(again.status, JSON.stringify(again.body)).toBe(200);
  });
});

describe("what a person holds stays with its side", () => {
  it("a class teacher of the other side only is one there, and not here", async () => {
    const s = await school();
    const p = await add(s, "teachers", { mediumIds: [s.hindi] });
    const there = await Teacher.findOne({ tenantId: s.hindi }).lean();
    const klass = await SchoolClass.findOne({ tenantId: s.hindi }).lean();
    const section = await Section.findOne({ tenantId: s.hindi, classId: klass!._id }).lean();
    const set = await request(app).put(`${api}/staff/class-teachers`).set(auth(s.token, s.hindi)).send({ classId: klass!._id.toString(), sectionId: section!._id.toString(), teacherId: there!._id.toString() });
    expect(set.status, JSON.stringify(set.body)).toBe(200);
    expect((await me(p.token)).user.holdsClass).toBeFalsy();
    expect((await me(p.token, s.hindi)).user.holdsClass).toBe(true);
  });
});

describe("attendance and leave are the person's", () => {
  it("a staff member marks present once and both sides have it", async () => {
    const s = await school();
    const p = await add(s, "members", { mediumIds: [s.hindi] });
    at("08:10");
    const marked = await request(app).post(`${api}/attendance/staff/me/present`).set(auth(p.token));
    expect(marked.status, JSON.stringify(marked.body)).toBe(201);
    expect(await StaffAttendance.countDocuments({ tenantId: s.tenantId, mark: "present" })).toBe(1);
    expect(await StaffAttendance.countDocuments({ tenantId: s.hindi, mark: "present" })).toBe(1);
  });

  it("the school's correction of a teacher's day shows on both sides", async () => {
    const s = await school();
    const p = await add(s, "teachers", { mediumIds: [s.hindi] });
    at("08:10");
    const set = await request(app).put(`${api}/attendance/teachers/${p.id}/day`).set(auth(s.token)).send({ date: THU, status: "absent" });
    expect(set.status, JSON.stringify(set.body)).toBe(200);
    expect(await TeacherAttendance.countDocuments({ tenantId: s.hindi, mark: "absent" })).toBe(1);
  });

  it("a leave applied once is listed on both, and one answer answers both", async () => {
    const s = await school();
    const p = await add(s, "teachers", { mediumIds: [s.hindi] });
    at("07:00");
    const asked = await request(app).post(`${api}/attendance/leaves/mine`).set(auth(p.token)).send({ fromDate: THU, reason: "Fever" });
    expect(asked.status, JSON.stringify(asked.body)).toBe(201);
    const list = async (side?: string) => (await request(app).get(`${api}/attendance/leaves?status=all`).set(auth(s.token, side))).body.data.items as { id: string; status: string }[];
    expect(await list()).toMatchObject([{ status: "pending" }]);
    const there = await list(s.hindi);
    expect(there).toMatchObject([{ status: "pending" }]);

    const answered = await request(app).post(`${api}/attendance/leaves/${there[0].id}/decide`).set(auth(s.token, s.hindi)).send({ status: "approved" });
    expect(answered.status, JSON.stringify(answered.body)).toBe(200);
    expect(await list()).toMatchObject([{ status: "approved" }]);
  });

  it("a person added later brings the leave still to come", async () => {
    const s = await school();
    const p = await add(s, "members");
    at("07:00");
    expect((await request(app).post(`${api}/attendance/leaves/mine`).set(auth(p.token)).send({ fromDate: THU, reason: "Wedding" })).status).toBe(201);
    expect((await request(app).post(`${api}/staff/members/${p.id}/mediums`).set(auth(s.token)).send({ mediumId: s.hindi })).status).toBe(201);
    const there = await request(app).get(`${api}/attendance/leaves?status=all`).set(auth(s.token, s.hindi));
    expect(there.body.data.items).toMatchObject([{ reason: "Wedding", status: "pending" }]);
  });
});

describe("the bell of the other side", () => {
  it("reaches a staff member who works there and may answer leave", async () => {
    const s = await school();
    await tell(s, ["staffleaves.view", "staffleaves.decide"]);
    const desk = await add(s, "members", { mediumIds: [s.hindi] });
    // A teacher of the second medium only.
    mobile += 1;
    const res = await request(app).post(`${api}/staff/teachers`).set(auth(s.token, s.hindi)).send({ name: "Dev Patel", mobile: String(mobile), email: "dev.patel@mail.test", giveLogin: true });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect((await acceptLoginInvite(res.body.data.invite.devInviteLink, PASSWORD)).status).toBe(200);
    const dev = (await request(app).post(`${api}/auth/login`).send({ identifier: "dev.patel@mail.test", password: PASSWORD })).body.data.accessToken as string;
    at("07:00");
    expect((await request(app).post(`${api}/attendance/leaves/mine`).set(auth(dev)).send({ fromDate: THU, reason: "Fever" })).status).toBe(201);
    await NotificationService.idle();
    const bell = await request(app).get(`${api}/notifications`).set(auth(desk.token, s.hindi));
    expect(bell.body.data.items.map((n: { kind: string }) => n.kind)).toContain("staff_leave.applied");
  });
});
