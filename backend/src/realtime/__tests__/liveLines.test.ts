import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createServer, type Server } from "http";
import type { AddressInfo } from "net";
import request from "supertest";
import { io as connect, type Socket } from "socket.io-client";
import app from "../../app";
import { userFromToken } from "../../middleware/auth";
import { Tenant } from "../../main/tenants/models/Tenant";
import { User } from "../../main/users/models/User";
import { DeviceToken } from "../../main/notifications/models/DeviceToken";
import { ALL_TENANTS } from "../../main/tenants/plugins/tenantScope";
import { recheckSockets, startRealtime, stopRealtime } from "../socket";
import { seedSuperAdmin } from "../../seed/superAdmin.seed";
import { LOGIN_PASSWORD, classroomSchool } from "../../test/classroom";
import { emailOf } from "../../test/logins";
import { createSchool } from "../../test/schools";
import { auth } from "../../test/timetable";

/**
 * A live line (socket) checks its token only when it connects. These are the ways one that is already open is closed afterwards: the school
 * is suspended (at once), or the person's session ends some other way (the re-check, which a timer runs every minute).
 */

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
  vi.useRealTimers();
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

/** What the server told this line when it closed it, or "open" while it is still open after `ms`. */
function fate(socket: Socket, ms = 600): Promise<string> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve("open"), ms);
    socket.once("disconnect", (reason) => {
      clearTimeout(timer);
      resolve(reason);
    });
  });
}

async function superToken() {
  const res = await request(app).post("/api/v1/auth/login").send({ email: process.env.SUPER_ADMIN_EMAIL, password: process.env.SUPER_ADMIN_PASSWORD });
  return res.body.data.accessToken as string;
}
const suspend = async (tenantId: string) =>
  request(app)
    .post(`/api/v1/tenants/${tenantId}/suspend`)
    .set(auth(await superToken()))
    .send({ reason: "The yearly subscription fee is overdue. Please contact the platform team." });

describe("a school that is suspended", () => {
  it("loses every open line of its people at once, and no other school's", async () => {
    const s = await classroomSchool();
    const other = await createSchool("Other School");
    const admin = await open(s.token);
    const teacher = await open(s.tokens.meena);
    const parent = await open(s.tokens.ravi);
    const neighbour = await open(other.token);
    const gone = [fate(admin), fate(teacher), fate(parent)];
    const kept = fate(neighbour);

    const res = await suspend(s.tenantId);
    expect(res.status, JSON.stringify(res.body)).toBe(200);

    expect(await Promise.all(gone)).toEqual(["io server disconnect", "io server disconnect", "io server disconnect"]);
    expect(await kept).toBe("open");
    // The line is not what refuses them from now on; their next request is, with the real reason.
    const next = await request(app).get("/api/v1/auth/me").set(auth(s.token));
    expect([next.status, next.body.code]).toEqual([403, "TENANT_INACTIVE"]);
  });
});

describe("suspending a school signs everyone of it out (2026-12-20)", () => {
  /** What this line is told before it is closed. */
  const told = (socket: Socket) => {
    const heard: unknown[] = [];
    socket.on("session:ended", (p) => heard.push(p));
    return heard;
  };
  const signIn = () => request(app).post("/api/v1/auth/login").send({ identifier: emailOf("sun.meena"), password: LOGIN_PASSWORD });

  it("the admin, a teacher and a parent are each told to sign out at once, and nobody of another school", async () => {
    const s = await classroomSchool();
    const other = await createSchool("Other School");
    const sockets = await Promise.all([s.token, s.tokens.meena, s.tokens.ravi].map(open));
    const heard = sockets.map(told);
    const neighbour = told(await open(other.token));
    const closed = sockets.map((socket) => fate(socket));

    expect((await suspend(s.tenantId)).status).toBe(200);
    await Promise.all(closed);

    expect(heard).toEqual([[{ reason: "suspended" }], [{ reason: "suspended" }], [{ reason: "suspended" }]]);
    expect(neighbour).toEqual([]);
  });

  it("their phones stop ringing, they cannot sign in, and can again when the school is switched back on", async () => {
    const s = await classroomSchool();
    // The newer sign-in on the same kind of device ends the one before it, so the teacher's own token is this one.
    const teacher = (await signIn()).body.data.accessToken as string;
    for (const [token, phone] of [[teacher, "teacher-phone-token-0000000000"], [s.tokens.ravi, "parent-phone-token-00000000000"]]) {
      expect((await request(app).post("/api/v1/notifications/devices").set(auth(token)).send({ token: phone, app: phone === "parent-phone-token-00000000000" ? "parent" : "staff" })).status).toBeLessThan(300);
    }
    const phones = () => DeviceToken.countDocuments({ token: { $in: ["teacher-phone-token-0000000000", "parent-phone-token-00000000000"] } }).setOptions(ALL_TENANTS);
    expect(await phones()).toBe(2);

    expect((await suspend(s.tenantId)).status).toBe(200);
    expect(await phones()).toBe(0);
    const refused = await signIn();
    expect([refused.status, refused.body.code]).toEqual([403, "TENANT_INACTIVE"]);
    const parent = await request(app).get("/api/v1/auth/me").set(auth(s.tokens.ravi));
    expect([parent.status, parent.body.code]).toEqual([403, "TENANT_INACTIVE"]);

    const back = await request(app).post(`/api/v1/tenants/${s.tenantId}/reactivate`).set(auth(await superToken())).send({});
    expect(back.status, JSON.stringify(back.body)).toBe(200);
    expect((await signIn()).status).toBe(200);
  });
});

describe("the re-check of the open lines", () => {
  it("closes the line of a person who signed out, and leaves a quiet one alone", async () => {
    const s = await classroomSchool();
    const login = await request(app).post("/api/v1/auth/login").send({ identifier: emailOf("sun.meena"), password: LOGIN_PASSWORD });
    expect(login.status, JSON.stringify(login.body)).toBe(200);
    const leaving = await open(login.body.data.accessToken);
    const staying = await open(s.tokens.dev);

    await recheckSockets();
    expect(await fate(leaving, 300)).toBe("open");

    expect((await request(app).post("/api/v1/auth/logout").send({ refreshToken: login.body.data.refreshToken })).status).toBe(200);
    const closed = fate(leaving);
    await recheckSockets();
    expect(await closed).toBe("io server disconnect");
    expect(await fate(staying, 300)).toBe("open");
  });

  it("closes the line of an account that was switched off, and of a school suspended behind its back", async () => {
    const s = await classroomSchool();
    const meena = await open(s.tokens.meena);
    const dev = await open(s.tokens.dev);

    await User.updateOne({ email: emailOf("sun.meena") }, { isActive: false });
    const meenaClosed = fate(meena);
    await recheckSockets();
    expect(await meenaClosed).toBe("io server disconnect");
    expect(await fate(dev, 300)).toBe("open");

    await Tenant.updateOne({ _id: s.tenantId }, { isActive: false });
    const devClosed = fate(dev);
    await recheckSockets();
    expect(await devClosed).toBe("io server disconnect");
  });

  it("closes a parent's line when no child of theirs is at the school any more", async () => {
    const s = await classroomSchool();
    const ravi = await open(s.tokens.ravi);
    await recheckSockets();
    expect(await fate(ravi, 300)).toBe("open");

    // Asha is Ravi's only child here: she moves to another school.
    const left = await request(app).post(`/api/v1/students/${s.asha.id}/transfer-out`).set(auth(s.token)).send({ schoolName: "Moonrise Public School" });
    expect(left.status, JSON.stringify(left.body)).toBe(200);
    const closed = fate(ravi);
    await recheckSockets();
    expect(await closed).toBe("io server disconnect");
  });

  it("does not close a line only because its access token has run out: the app has a newer one for its requests", async () => {
    const s = await classroomSchool();
    const line = await open(s.tokens.meena);

    // A day later: the token the line signed in with is long dead for a request, but the session is the same.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 24 * 3_600_000);
    await expect(userFromToken(s.tokens.meena, true)).rejects.toMatchObject({ code: "TOKEN_INVALID" });
    await expect(userFromToken(s.tokens.meena, true, { ignoreExpiry: true })).resolves.toMatchObject({ role: "teacher" });
    await recheckSockets();
    vi.useRealTimers();

    expect(await fate(line, 400)).toBe("open");
  });

  it("closes the line of a token that is not ours at all, even with expiry ignored", async () => {
    await expect(userFromToken("not.a.token", true, { ignoreExpiry: true })).rejects.toMatchObject({ code: "TOKEN_INVALID" });
    await expect(userFromToken(null, true, { ignoreExpiry: true })).rejects.toMatchObject({ code: "TOKEN_MISSING" });
  });
});
