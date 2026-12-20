import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createServer, type Server } from "http";
import type { AddressInfo } from "net";
import request from "supertest";
import { io as connect, type Socket } from "socket.io-client";
import app from "../../app";
import { recheckSockets, startRealtime, stopRealtime } from "../socket";
import { Tenant } from "../../main/tenants/models/Tenant";
import { User } from "../../main/users/models/User";
import { hashPassword } from "../../utils/authUtils";
import { seedSuperAdmin } from "../../seed/superAdmin.seed";
import { classroomSchool } from "../../test/classroom";
import { addColleague, createSchool, PASSWORD } from "../../test/schools";
import { auth } from "../../test/timetable";

/** Every change in a school is told to the school's open screens (a signal with the module's name only), and to nobody else's. */

let server: Server;
let url = "";
const opened: Socket[] = [];

beforeAll(async () => {
  server = createServer(app);
  startRealtime(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await stopRealtime();
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(async () => {
  await seedSuperAdmin();
});

afterEach(() => {
  for (const s of opened.splice(0)) s.disconnect();
});

function open(token: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = connect(url, { auth: { token }, transports: ["websocket"], reconnection: false, forceNew: true });
    opened.push(socket);
    socket.once("connect", () => resolve(socket));
    socket.once("connect_error", (err) => reject(err));
  });
}

type Change = { areas: string[]; by: string | null };

function heard(socket: Socket): Change[] {
  const got: Change[] = [];
  socket.on("data:changed", (c: Change) => got.push(c));
  return got;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 200));

const holiday = { title: "Founders day", kind: "holiday", startDate: "2026-09-18" };

describe("a change is told to the school's open screens", () => {
  it("a save reaches everyone of the school (the person's own other tabs too), says the module and who sent it, and carries no data", async () => {
    const s = await classroomSchool();
    const mine = await open(s.token);
    const admin = heard(mine);
    const teacher = heard(await open(s.tokens.meena));

    const res = await request(app).post("/api/v1/classroom/calendar").set(auth(s.token)).set("X-Socket-Id", mine.id!).send(holiday);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    await settle();

    expect(teacher).toEqual([{ areas: ["classroom"], by: mine.id }]);
    expect(admin).toEqual([{ areas: ["classroom"], by: mine.id }]);
  });

  it("another school hears nothing", async () => {
    const s = await classroomSchool();
    const other = await createSchool("Other School");
    const theirs = heard(await open(other.token));

    await request(app).post("/api/v1/classroom/calendar").set(auth(s.token)).send(holiday);
    await settle();

    expect(theirs).toHaveLength(0);
  });

  it("a read, and a save that was refused, tell nothing", async () => {
    const s = await classroomSchool();
    const told = heard(await open(s.token));

    await request(app).get("/api/v1/classroom/calendar").set(auth(s.token));
    expect((await request(app).post("/api/v1/classroom/calendar").set(auth(s.token)).send({})).status).toBe(400);
    await request(app).post("/api/v1/students/guardians/lookup").set(auth(s.token)).send({ mobile: "9876543210" });
    await request(app).post("/api/v1/notifications/read-all").set(auth(s.token));
    await settle();

    expect(told).toHaveLength(0);
  });

  it("an X-Socket-Id that is not one is not passed on", async () => {
    const s = await classroomSchool();
    const told = heard(await open(s.token));

    await request(app).post("/api/v1/classroom/calendar").set(auth(s.token)).set("X-Socket-Id", "x".repeat(200)).send(holiday);
    await settle();

    expect(told).toEqual([{ areas: ["classroom"], by: null }]);
  });
});

/** The platform team and a school work on the same things from two sides: each side's open screens hear the other (2026-12-20). */
describe("between a school and the platform team", () => {
  async function superAdmin(): Promise<string> {
    await User.create({ name: "Platform", email: "platform@live.example", passwordHash: await hashPassword(PASSWORD), role: "super_admin", tenantId: null });
    const res = await request(app).post("/api/v1/auth/login").send({ email: "platform@live.example", password: PASSWORD });
    return res.body.data.accessToken as string;
  }
  async function asked(name: string) {
    const platform = await superAdmin();
    const school = await createSchool(name);
    const atPlatform = heard(await open(platform));
    const atSchool = heard(await open(school.token));
    const res = await request(app).post("/api/v1/role-change").set(auth(school.token)).send({ role: "Director", reason: "New post from April" });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    await settle();
    return { platform, school, atPlatform, atSchool, id: res.body.data.id as string };
  }

  it("a role change asked, or taken back, is heard by the platform team at once", async () => {
    const { school, atPlatform } = await asked("Asking School");
    expect(atPlatform.map((c) => c.areas)).toEqual([["role-change"]]);
    await request(app).delete("/api/v1/role-change").set(auth(school.token));
    await settle();
    expect(atPlatform.map((c) => c.areas)).toEqual([["role-change"], ["role-change"]]);
  });

  it.each(["approve", "reject"])("the platform team's answer (%s) is heard by that school at once, and by no other", async (answer) => {
    const { platform, atSchool, id } = await asked("Answered School");
    const other = await createSchool("Another School");
    const atOther = heard(await open(other.token));
    atSchool.length = 0;

    const res = await request(app).post(`/api/v1/tenants/role-changes/${id}/${answer}`).set(auth(platform)).send(answer === "reject" ? { reason: "Not now" } : {});
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    await settle();

    expect(atSchool.map((c) => c.areas)).toEqual([["tenants"]]);
    expect(atOther).toHaveLength(0);
  });

  it("free days given to a school are heard by that school", async () => {
    const platform = await superAdmin();
    const school = await createSchool("Free School");
    const atSchool = heard(await open(school.token));
    const res = await request(app).put(`/api/v1/plans/schools/${school.tenantId}/free-till`).set(auth(platform)).send({ freeTill: "2099-01-01" });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    await settle();
    expect(atSchool.map((c) => c.areas)).toEqual([["plans"]]);
  });

  it("the admin of a school still waiting for approval has a line, and hears the answer; nobody else of it does", async () => {
    const platform = await superAdmin();
    const school = await createSchool("Waiting School");
    const teacher = await addColleague(school.tenantId, "teacher");
    await Tenant.updateOne({ _id: school.tenantId }, { $set: { approvalStatus: "pending" } });
    await expect(open(teacher)).rejects.toThrow("TENANT_NOT_APPROVED");
    const socket = await open(school.token);
    const atSchool = heard(socket);
    // The every-minute look keeps it.
    await recheckSockets();
    await settle();
    expect(socket.connected).toBe(true);

    const res = await request(app).post(`/api/v1/tenants/${school.tenantId}/reject`).set(auth(platform)).send({ reason: "The address is not complete" });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    await settle();
    expect(atSchool.map((c) => c.areas)).toEqual([["tenants"]]);
  });
});
