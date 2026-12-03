import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { clock } from "../../../utils/clock";
import { classroomSchool } from "../../../test/classroom";
import { addTiming, auth } from "../../../test/timetable";
import { Notification } from "../../notifications/models/Notification";
import { NotificationService } from "../../notifications/services/notification.service";
import { Teacher } from "../../staff/models/Teacher";

/**
 * Teachers of my class who are away (2026-12-03, user: "class teacher ko pta rhe uske class m kon sa teacher nhi aaya"): the class teacher
 * (and the helper) of a class see which of its teachers are absent or on leave, today and to come, and their bell rings when one asks for leave.
 * Today is Tuesday 10 November 2026.
 */
const TODAY = "2026-11-10";
const TUESDAY = 2;
const API = "/api/v1";
const at = (time: string) => vi.spyOn(clock, "now").mockReturnValue(new Date(`${TODAY}T${time}:00+05:30`));

const away = (token: string) => request(app).get(`${API}/classroom/my-class/teachers-away`).set(auth(token));
const mark = (token: string, teacherId: string, status: "absent" | "leave" | "present") =>
  request(app).put(`${API}/attendance/teachers/${teacherId}/day`).set(auth(token)).send({ date: TODAY, status, ...(status === "present" ? { time: "08:20" } : {}) });
const apply = (token: string, fromDate: string, toDate: string) => request(app).post(`${API}/attendance/leaves/mine`).set(auth(token)).send({ fromDate, toDate, reason: "Family function" });
const decide = (token: string, id: string, status: "approved" | "declined") => request(app).post(`${API}/attendance/leaves/${id}/decide`).set(auth(token)).send({ status });

/** Class 5 - A (class teacher Meena, Mathematics; English by Dev) with a published week: Maths in period 1, English in period 2 on Tuesday. */
async function ready() {
  const s = await classroomSchool();
  await addTiming(s.token);
  const cells = [
    { day: TUESDAY, period: 1, lessons: [{ subjectId: s.maths }] },
    { day: TUESDAY, period: 2, lessons: [{ subjectId: s.english }] },
  ];
  const saved = await request(app).put(`${API}/timetable/grid`).set(auth(s.token)).send({ ...s.a, cells });
  expect(saved.status, JSON.stringify(saved.body)).toBe(200);
  expect((await request(app).post(`${API}/timetable/grid/publish`).set(auth(s.token)).send(s.a)).status).toBe(200);
  return s;
}

const teachersOf = async (token: string) => {
  const res = await away(token);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body.data.items[0].teachers;
};

/** What a login's bell holds of this kind, oldest first: "title | body". */
async function bell(tenantId: string, token: string) {
  await NotificationService.idle();
  const me = (await request(app).get(`${API}/auth/me`).set(auth(token))).body.data.user as { id: string };
  const rows = await Notification.find({ tenantId, userId: me.id, kind: "class.teacher_away" }).sort({ _id: 1 }).lean();
  return rows.map((n) => `${n.title} | ${n.body}`);
}

beforeEach(async () => {
  await seedSuperAdmin();
  at("08:00");
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the teachers of my class who are away", () => {
  it("tells the class teacher who is marked absent, with their periods in the class today and who was put in", async () => {
    const s = await ready();
    expect(await teachersOf(s.tokens.meena)).toEqual([]);
    expect((await mark(s.token, s.dev, "absent")).status).toBe(200);
    const res = await away(s.tokens.meena);
    expect(res.body.data.items).toMatchObject([{ classId: s.a.classId, sectionId: s.a.sectionId, label: "Class 5 - A" }]);
    expect(res.body.data.items[0].teachers).toEqual([
      { teacherId: s.dev, name: "Dev Patel", subjects: ["English"], today: { status: "absent", periods: [{ period: 2, start: "09:10", end: "09:50", subjectName: "English", substitute: null }] }, leaves: [] },
    ]);
    const put = await request(app).put(`${API}/timetable/arrangements`).set(auth(s.token)).send({ date: TODAY, ...s.a, period: 2, absentTeacherId: s.dev, substituteTeacherId: s.kiran });
    expect(put.status, JSON.stringify(put.body)).toBe(200);
    expect((await teachersOf(s.tokens.meena))[0].today.periods[0].substitute).toBe("Kiran Rao");
  });

  it("lists leave asked and approved for the days to come, with the days and never the reason", async () => {
    const s = await ready();
    const asked = await apply(s.tokens.dev, "2026-11-12", "2026-11-13");
    expect(asked.status, JSON.stringify(asked.body)).toBe(201);
    let [dev] = await teachersOf(s.tokens.meena);
    expect(dev).toEqual({ teacherId: s.dev, name: "Dev Patel", subjects: ["English"], today: null, leaves: [{ fromDate: "2026-11-12", toDate: "2026-11-13", status: "pending" }] });
    expect(JSON.stringify(dev)).not.toContain("Family function");
    expect((await decide(s.token, asked.body.data.id, "approved")).status).toBe(200);
    [dev] = await teachersOf(s.tokens.meena);
    expect(dev.leaves[0].status).toBe("approved");
    // A leave that is on today counts as away today.
    vi.spyOn(clock, "now").mockReturnValue(new Date("2026-11-12T08:00:00+05:30"));
    [dev] = await teachersOf(s.tokens.meena);
    expect(dev.today).toEqual({ status: "leave", periods: [] });
  });

  it("says Not checked in only once the period has started, and only on a day the school is marking its teachers", async () => {
    const s = await ready();
    at("09:20");
    // Nobody is marked today: the school is not using the teachers' attendance, so nothing is said.
    expect(await teachersOf(s.tokens.meena)).toEqual([]);
    expect((await mark(s.token, s.meena, "present")).status).toBe(200);
    expect((await teachersOf(s.tokens.meena))[0]).toMatchObject({ name: "Dev Patel", today: { status: "not_in", periods: [{ period: 2 }] } });
    at("09:00");
    expect(await teachersOf(s.tokens.meena)).toEqual([]);
  });

  it("never says Not checked in of a teacher with no login, who cannot check in; what the school marks still shows (found in the real app, 2026-12-03)", async () => {
    const s = await ready();
    await Teacher.updateOne({ tenantId: s.tenantId, _id: s.dev }, { $unset: { userId: "" } });
    at("09:20");
    expect((await mark(s.token, s.meena, "present")).status).toBe(200);
    expect(await teachersOf(s.tokens.meena)).toEqual([]);
    expect((await mark(s.token, s.dev, "absent")).status).toBe(200);
    expect((await teachersOf(s.tokens.meena))[0]).toMatchObject({ name: "Dev Patel", today: { status: "absent" } });
  });

  it("says Not checked in of the class's helper once the class's day has begun, though a helper has no period (found in the real app, 2026-12-03)", async () => {
    const s = await ready();
    const department = (await request(app).post(`${API}/academics/departments`).set(auth(s.token)).send({ name: "Pre-Primary" })).body.data;
    await request(app).patch(`${API}/academics/classes/${s.class5.id}`).set(auth(s.token)).send({ departmentId: department.id });
    const helper = await request(app).put(`${API}/staff/class-teachers/helper`).set(auth(s.token)).send({ ...s.a, teacherId: s.kiran });
    expect(helper.status, JSON.stringify(helper.body)).toBe(200);
    expect((await mark(s.token, s.meena, "present")).status).toBe(200);
    // Before the class's first period nothing is said of anyone.
    expect(await teachersOf(s.tokens.meena)).toEqual([]);
    at("08:45");
    expect(await teachersOf(s.tokens.meena)).toEqual([{ teacherId: s.kiran, name: "Kiran Rao", subjects: [], today: { status: "not_in", periods: [] }, leaves: [] }]);
    expect((await mark(s.token, s.kiran, "present")).status).toBe(200);
    expect(await teachersOf(s.tokens.meena)).toEqual([]);
  });

  it("is only for the class's own teacher: never a subject teacher, never themselves, nobody who is not a teacher", async () => {
    const s = await ready();
    await mark(s.token, s.meena, "absent");
    expect(await teachersOf(s.tokens.meena)).toEqual([]);
    expect((await away(s.tokens.dev)).body.data.items).toEqual([]);
    expect((await away(s.token)).status).toBe(403);
  });
});

describe("the class teacher's bell when a teacher of the class will not be there", () => {
  it("rings when they ask for leave, when it is answered and when they take it back", async () => {
    const s = await ready();
    const asked = await apply(s.tokens.dev, "2026-11-12", "2026-11-13");
    expect(await bell(s.tenantId, s.tokens.meena)).toEqual(["Dev Patel asked for leave | 12 Nov to 13 Nov · Class 5 - A"]);
    await decide(s.token, asked.body.data.id, "approved");
    expect((await bell(s.tenantId, s.tokens.meena)).at(-1)).toBe("Dev Patel will be on leave | 12 Nov to 13 Nov · Class 5 - A");
    const cancel = await request(app).post(`${API}/attendance/leaves/mine/${asked.body.data.id}/cancel`).set(auth(s.tokens.dev)).send({});
    expect(cancel.status, JSON.stringify(cancel.body)).toBe(200);
    expect((await bell(s.tenantId, s.tokens.meena)).at(-1)).toBe("Dev Patel took back a leave | 12 Nov to 13 Nov · Class 5 - A");
    const again = await apply(s.tokens.dev, "2026-11-16", "2026-11-16");
    await decide(s.token, again.body.data.id, "declined");
    expect((await bell(s.tenantId, s.tokens.meena)).at(-1)).toBe("Leave not approved: Dev Patel | 16 Nov · Class 5 - A");
    // A teacher who has no class of their own hears nothing, nor does the one who asked.
    expect(await bell(s.tenantId, s.tokens.dev)).toEqual([]);
    expect(await bell(s.tenantId, s.tokens.kiran)).toEqual([]);
  });

  it("rings when the school marks one of the class's teachers absent today, and for the helper teacher too", async () => {
    const s = await ready();
    const department = (await request(app).post(`${API}/academics/departments`).set(auth(s.token)).send({ name: "Pre-Primary" })).body.data;
    await request(app).patch(`${API}/academics/classes/${s.class5.id}`).set(auth(s.token)).send({ departmentId: department.id });
    const helper = await request(app).put(`${API}/staff/class-teachers/helper`).set(auth(s.token)).send({ ...s.a, teacherId: s.kiran });
    expect(helper.status, JSON.stringify(helper.body)).toBe(200);
    await mark(s.token, s.dev, "absent");
    for (const token of [s.tokens.meena, s.tokens.kiran]) expect(await bell(s.tenantId, token)).toEqual(["Dev Patel is absent today | 10 Nov · Class 5 - A"]);
    // A click opens the class's own timetable tab, where the teachers away are shown.
    expect((await Notification.findOne({ tenantId: s.tenantId, kind: "class.teacher_away" }).lean())?.link).toBe("/class-timetable?view=class");
  });
});
