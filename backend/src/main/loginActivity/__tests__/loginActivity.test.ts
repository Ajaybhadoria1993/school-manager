import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { addColleague, createSchool, type SchoolSession } from "../../../test/schools";
import { emailOf, postStaff, postTeacher } from "../../../test/logins";
import { auth } from "../../../test/timetable";
import { clock, instantAt } from "../../../utils/clock";
import { HistoryService } from "../../history/services/history.service";

const api = "/api/v1";
const PASSWORD = "Teach3r@Pass";
const DAY = "2026-12-10";

/** 9:00 AM in India on DAY, plus some minutes. */
const at = (minutes: number, day = DAY) => instantAt(day, 9 * 60 + minutes);
const setTime = (when: Date) => vi.spyOn(clock, "now").mockReturnValue(when);

async function signIn(email: string, device: "web" | "android" = "web"): Promise<string> {
  const res = await request(app).post(`${api}/auth/login`).send({ identifier: email, password: PASSWORD, device });
  expect(res.status).toBe(200);
  return res.body.data.accessToken as string;
}

const ping = (token: string, platform: "web" | "app" = "web") => request(app).post(`${api}/login-activity/ping`).set(auth(token)).send({ platform });
const list = (token: string, from = DAY, to = from) => request(app).get(`${api}/login-activity?from=${from}&to=${to}`).set(auth(token));
const rowOf = (body: { data: { people: { name: string }[] } }, name: string) => body.data.people.find((p) => p.name === name) as any;

let school: SchoolSession;

beforeEach(async () => {
  await seedSuperAdmin();
  school = await createSchool("Sunrise Public School");
  // The invitations are accepted (which signs the person in) on an earlier day, so DAY starts clean.
  setTime(at(0, "2026-12-01"));
  await postTeacher(school.token, { name: "Poonam Jain", mobile: "9810000001", login: { username: "poonam", password: PASSWORD } });
  await postStaff(school.token, { name: "Ravi Kumar", role: "receptionist", login: { username: "ravi", password: PASSWORD } });
  await postTeacher(school.token, { name: "Meena Shah", mobile: "9810000002" });
});

afterEach(() => vi.restoreAllMocks());

describe("login activity", () => {
  it("lists every teacher and staff member, also one without a login", async () => {
    setTime(at(0));
    const res = await list(school.token);
    expect(res.status).toBe(200);
    expect(res.body.data.people.map((p: any) => [p.name, p.role, p.login]).sort()).toEqual([
      ["Meena Shah", "Teacher", "none"],
      ["Poonam Jain", "Teacher", "ready"],
      ["Ravi Kumar", "Receptionist", "ready"],
    ]);
    expect(rowOf(res.body, "Poonam Jain")).toMatchObject({ isTeacher: true, isStaff: false, minutes: 0, days: 0, online: false, lastSeenAt: at(0, "2026-12-01").toISOString() });
    expect(rowOf(res.body, "Meena Shah")).toMatchObject({ lastSeenAt: null, lastLoginAt: null });
    expect(res.body.data.summary).toEqual({ total: 3, online: 0, used: 0, notUsed: 3 });
  });

  it("keeps each sign-in with its time and whether it was the web or the app", async () => {
    setTime(at(5));
    await signIn(emailOf("poonam"), "android");
    const row = rowOf((await list(school.token)).body, "Poonam Jain");
    expect(row.lastLoginAt).toBe(at(5).toISOString());
    expect(row.days).toBe(1);
    const detail = await request(app).get(`${api}/login-activity/${row.userId}?from=${DAY}&to=${DAY}`).set(auth(school.token));
    expect(detail.body.data.days[0].logins).toEqual([{ at: at(5).toISOString(), platform: "app" }]);
  });

  it("counts a minute once however often it is told, on the web and the app together", async () => {
    setTime(at(0));
    const token = await signIn(emailOf("poonam"));
    await ping(token);
    await ping(token);
    await ping(token, "app");
    setTime(at(1));
    await ping(token);

    const res = await list(school.token);
    const row = rowOf(res.body, "Poonam Jain");
    expect(row).toMatchObject({ minutes: 2, days: 1, online: true, lastSeenAt: at(1).toISOString() });
    expect(res.body.data.summary).toEqual({ total: 3, online: 1, used: 1, notUsed: 2 });
  });

  it("is online only while it was heard from in the last 3 minutes", async () => {
    setTime(at(0));
    const token = await signIn(emailOf("poonam"));
    await ping(token);
    setTime(at(4));
    expect(rowOf((await list(school.token)).body, "Poonam Jain").online).toBe(false);
  });

  it("adds up the days of the range asked for, and always says when the person was last seen", async () => {
    setTime(at(0, "2026-12-09"));
    let token = await signIn(emailOf("poonam"));
    await ping(token);
    setTime(at(0));
    token = await signIn(emailOf("poonam"));
    await ping(token);

    expect(rowOf((await list(school.token, "2026-12-09", DAY)).body, "Poonam Jain")).toMatchObject({ minutes: 2, days: 2 });
    expect(rowOf((await list(school.token, "2026-12-05")).body, "Poonam Jain")).toMatchObject({ minutes: 0, days: 0, lastSeenAt: at(0).toISOString() });
  });

  it("shows one person day by day, the newest first", async () => {
    setTime(at(0, "2026-12-09"));
    let token = await signIn(emailOf("ravi"));
    await ping(token);
    setTime(at(0));
    token = await signIn(emailOf("ravi"));
    await ping(token);
    setTime(at(30));
    await ping(token, "app");

    const userId = rowOf((await list(school.token)).body, "Ravi Kumar").userId;
    const res = await request(app).get(`${api}/login-activity/${userId}?from=2026-12-01&to=${DAY}`).set(auth(school.token));
    expect(res.body.data.person).toMatchObject({ name: "Ravi Kumar", role: "Receptionist" });
    expect(res.body.data.days.map((d: any) => d.day)).toEqual([DAY, "2026-12-09", "2026-12-01"]);
    expect(res.body.data.days[0]).toMatchObject({ firstAt: at(0).toISOString(), lastAt: at(30).toISOString(), minutes: 2, platforms: ["web", "app"] });
  });

  it("tells at what hour of the day it was used, and day by day, for all, the teachers and the staff", async () => {
    setTime(at(0));
    const teacher = await signIn(emailOf("poonam"));
    await ping(teacher);
    setTime(at(1));
    await ping(teacher);
    // 2 PM.
    setTime(at(300));
    await ping(await signIn(emailOf("ravi")));

    const { hours, trend } = (await list(school.token, "2026-12-09", DAY)).body.data;
    expect([hours.all[9], hours.all[14], hours.teachers[9], hours.teachers[14], hours.staff[14]]).toEqual([2, 1, 2, 0, 1]);
    expect(hours.all).toHaveLength(24);
    const none = { minutes: 0, people: 0 };
    expect(trend).toEqual([
      { day: "2026-12-09", all: none, teachers: none, staff: none },
      { day: DAY, all: { minutes: 3, people: 2 }, teachers: { minutes: 2, people: 1 }, staff: { minutes: 1, people: 1 } },
    ]);

    const userId = rowOf((await list(school.token)).body, "Poonam Jain").userId;
    const person = await request(app).get(`${api}/login-activity/${userId}?from=${DAY}&to=${DAY}`).set(auth(school.token));
    expect(person.body.data.hours[9]).toBe(2);
    expect(person.body.data.hours).toHaveLength(24);
  });

  it("is read by the school admin and the principal only", async () => {
    setTime(at(0));
    const teacher = await signIn(emailOf("poonam"));
    expect((await list(teacher)).status).toBe(403);
    expect((await list(await signIn(emailOf("ravi")))).status).toBe(403);
    expect((await list(await addColleague(school.tenantId, "principal"))).status).toBe(200);
  });

  it("does not keep the administrator's own use, and answers 404 for who is not a teacher or staff member", async () => {
    setTime(at(0));
    expect((await ping(school.token)).status).toBe(200);
    expect((await list(school.token)).body.data.summary.used).toBe(0);
    const res = await request(app).get(`${api}/login-activity/65f000000000000000000001?from=${DAY}&to=${DAY}`).set(auth(school.token));
    expect(res.status).toBe(404);
  });

  it("is not a change of the school: nothing of it goes into History", async () => {
    setTime(at(0));
    await HistoryService.idle();
    const before = (await request(app).get(`${api}/history`).set(auth(school.token))).body.data.items.length;
    await ping(await signIn(emailOf("poonam")));
    await HistoryService.idle();
    const after = (await request(app).get(`${api}/history`).set(auth(school.token))).body.data.items.length;
    expect(after).toBe(before);
  });

  it("refuses a range that ends before it starts or is longer than a year", async () => {
    expect((await list(school.token, DAY, "2026-12-09")).status).toBe(400);
    expect((await list(school.token, "2024-01-01", DAY)).status).toBe(400);
  });
});
