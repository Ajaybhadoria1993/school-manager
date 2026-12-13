import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createServer, type Server } from "http";
import type { AddressInfo } from "net";
import request from "supertest";
import { io as connect, type Socket } from "socket.io-client";
import app from "../../app";
import { startRealtime, stopRealtime } from "../socket";
import { seedSuperAdmin } from "../../seed/superAdmin.seed";
import { classroomSchool } from "../../test/classroom";
import { createSchool } from "../../test/schools";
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
