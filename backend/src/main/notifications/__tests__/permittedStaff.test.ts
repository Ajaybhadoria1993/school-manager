import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { LOGIN_PASSWORD, classroomSchool, signInAs } from "../../../test/classroom";
import { postStaff } from "../../../test/logins";
import { auth } from "../../../test/timetable";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { NotificationService } from "../services/notification.service";

/**
 * A staff member whose role may answer leave (Permissions) hears of it on their bell, like the school admin (2026-12-05, found while checking
 * the Permissions page: they could approve, but nothing told them there was something to approve). One who may only look hears nothing.
 */

const api = "/api/v1";
const today = todayInIndia();

async function bell(token: string) {
  await NotificationService.idle();
  const res = await request(app).get(`${api}/notifications`).set(auth(token));
  expect(res.status).toBe(200);
  return (res.body.data.items as { kind: string; link: string | null }[]).map((n) => n.kind);
}
const tell = async (token: string, profile: string, permissions: string[]) => {
  const res = await request(app).put(`${api}/permissions/${profile}`).set(auth(token)).send({ permissions });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
};

/** The receptionist answers leave (students' and teachers'), the manager only sees it. */
async function setUp() {
  const s = await classroomSchool();
  const staff = async (name: string, role: string, mobile: string, username: string) => {
    const added = await postStaff(s.token, { name, role, mobile, login: { username, password: LOGIN_PASSWORD } });
    expect(added.status, JSON.stringify(added.body)).toBe(201);
    return signInAs(`${username}@mail.test`);
  };
  const desk = await staff("Asha Rao", "receptionist", "9876500001", "sun.desk");
  const office = await staff("Neha Jain", "management", "9876500002", "sun.office");
  await tell(s.token, "receptionist", ["leaves.decide", "staffleaves.decide"]);
  await tell(s.token, "management", ["leaves.view", "staffleaves.view"]);
  return { s, desk, office };
}

const childLeave = async (s: Awaited<ReturnType<typeof classroomSchool>>) => {
  const res = await request(app).post(`${api}/parent/children/${s.asha.id}/leaves`).set(auth(s.tokens.ravi)).send({ fromDate: today, reason: "Fever" });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.data.id as string;
};

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("the bell of a staff member who may answer leave", () => {
  it("rings for a parent's request and for its being taken back", async () => {
    const { s, desk, office } = await setUp();
    const id = await childLeave(s);
    expect(await bell(desk)).toContain("leave.applied");
    expect(await bell(office)).not.toContain("leave.applied");

    const cancelled = await request(app).post(`${api}/parent/children/${s.asha.id}/leaves/${id}/cancel`).set(auth(s.tokens.ravi));
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
    expect(await bell(desk)).toContain("leave.cancelled");
    expect(await bell(office)).not.toContain("leave.cancelled");
  });

  it("rings when someone else answers it, not when they do", async () => {
    const { s, desk } = await setUp();
    const first = await childLeave(s);
    const byAdmin = await request(app).post(`${api}/classroom/leaves/${first}/decide`).set(auth(s.token)).send({ status: "approved" });
    expect(byAdmin.status, JSON.stringify(byAdmin.body)).toBe(200);
    expect(await bell(desk)).toContain("leave.decided");

    const before = (await bell(desk)).filter((k) => k === "leave.decided").length;
    const next = await request(app).post(`${api}/parent/children/${s.kabir.id}/leaves`).set(auth(s.tokens.sita)).send({ fromDate: today, reason: "Wedding" });
    expect(next.status, JSON.stringify(next.body)).toBe(201);
    const byDesk = await request(app).post(`${api}/classroom/leaves/${next.body.data.id}/decide`).set(auth(desk)).send({ status: "approved" });
    expect(byDesk.status, JSON.stringify(byDesk.body)).toBe(200);
    expect((await bell(desk)).filter((k) => k === "leave.decided")).toHaveLength(before);
  });

  it("rings for a teacher's own leave request, and never for the staff member's own", async () => {
    const { s, desk, office } = await setUp();
    const asked = await request(app).post(`${api}/attendance/leaves/mine`).set(auth(s.tokens.meena)).send({ fromDate: today, reason: "Fever" });
    expect(asked.status, JSON.stringify(asked.body)).toBe(201);
    expect(await bell(desk)).toContain("staff_leave.applied");
    expect(await bell(office)).not.toContain("staff_leave.applied");

    const own = await request(app).post(`${api}/attendance/leaves/mine`).set(auth(desk)).send({ fromDate: today, reason: "Fever" });
    expect(own.status, JSON.stringify(own.body)).toBe(201);
    expect((await bell(desk)).filter((k) => k === "staff_leave.applied")).toHaveLength(1);
  });
});
