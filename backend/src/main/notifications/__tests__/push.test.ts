import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { auth } from "../../../test/timetable";
import { DeviceToken } from "../models/DeviceToken";
import { Notification } from "../models/Notification";
import { NotificationService } from "../services/notification.service";
import { PushService, type PushMessage, type PushOutcome, type PushTransport } from "../services/push.service";

/**
 * Phone push (docs/notifications.md > Phone push): a phone is registered by the app after sign-in; every line made for a person's bell
 * also rings their phones through Firebase Cloud Messaging. A fake transport stands in for Firebase here.
 */

const api = "/api/v1";
const TOKEN_MEENA = "meena-phone-token-aaaaaaaaaaaaaaaaaaaa";
const TOKEN_ADMIN = "admin-phone-token-bbbbbbbbbbbbbbbbbbbb";

class FakePush implements PushTransport {
  sent: PushMessage[] = [];
  dead = new Set<string>();
  async send(messages: PushMessage[]): Promise<PushOutcome[]> {
    this.sent.push(...messages);
    return messages.map((m) => (this.dead.has(m.token) ? { ok: false as const, dead: true, error: "messaging/registration-token-not-registered" } : { ok: true as const }));
  }
}

let fake: FakePush;

beforeEach(async () => {
  await seedSuperAdmin();
  fake = new FakePush();
  PushService.useTransport(fake);
});
afterEach(() => PushService.useTransport(undefined));

async function school() {
  const s = await classroomSchool();
  await NotificationService.idle();
  await Notification.deleteMany({ tenantId: s.tenantId });
  fake.sent = [];
  return s;
}

const register = (token: string, phone: string, app_: "parent" | "staff" = "staff") => request(app).post(`${api}/notifications/devices`).set(auth(token)).send({ token: phone, app: app_ });

/** The class teacher's leave notification is made by a parent's leave request. */
async function parentAppliesForLeave(s: Awaited<ReturnType<typeof school>>) {
  const res = await request(app).post(`${api}/parent/children/${s.asha.id}/leaves`).set(auth(s.tokens.ravi)).send({ fromDate: "2026-11-12", toDate: "2026-11-13", reason: "Family wedding" });
  expect(res.status).toBe(201);
  await NotificationService.idle();
}

describe("registering a phone", () => {
  it("keeps the token for the signed-in person and says so", async () => {
    const s = await school();
    const res = await register(s.tokens.meena, TOKEN_MEENA);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ registered: true });
    expect(await DeviceToken.countDocuments({ tenantId: s.tenantId, token: TOKEN_MEENA })).toBe(1);
  });

  it("registering the same phone again changes nothing (the app does it each time it opens)", async () => {
    const s = await school();
    await register(s.tokens.meena, TOKEN_MEENA);
    await register(s.tokens.meena, TOKEN_MEENA);
    expect(await DeviceToken.countDocuments({ tenantId: s.tenantId })).toBe(1);
  });

  it("needs a signed-in person and a real token", async () => {
    const s = await school();
    expect((await request(app).post(`${api}/notifications/devices`).send({ token: TOKEN_MEENA, app: "staff" })).status).toBe(401);
    expect((await register(s.tokens.meena, "short")).status).toBe(400);
    expect((await request(app).post(`${api}/notifications/devices`).set(auth(s.tokens.meena)).send({ token: TOKEN_MEENA, app: "web" })).status).toBe(400);
  });

  it("a phone belongs to one person: when someone else signs in on it, the earlier person's row goes", async () => {
    const s = await school();
    await register(s.tokens.meena, TOKEN_MEENA);
    await register(s.token, TOKEN_MEENA);
    const rows = await DeviceToken.find({ tenantId: s.tenantId, token: TOKEN_MEENA }).lean();
    expect(rows).toHaveLength(1);
    await parentAppliesForLeave(s);
    // Meena signed out in effect: only the school's admin is rung on that phone, and Meena's bell still has her line.
    expect(fake.sent.map((m) => m.token)).toEqual([TOKEN_MEENA]);
    expect(fake.sent).toHaveLength(1);
  });

  it("signing out removes the phone, and another person's removal does nothing to it", async () => {
    const s = await school();
    await register(s.tokens.meena, TOKEN_MEENA);
    const other = await request(app).post(`${api}/notifications/devices/remove`).set(auth(s.token)).send({ token: TOKEN_MEENA });
    expect(other.status).toBe(200);
    expect(await DeviceToken.countDocuments({ tenantId: s.tenantId, token: TOKEN_MEENA })).toBe(1);
    const own = await request(app).post(`${api}/notifications/devices/remove`).set(auth(s.tokens.meena)).send({ token: TOKEN_MEENA });
    expect(own.status).toBe(200);
    expect(await DeviceToken.countDocuments({ tenantId: s.tenantId, token: TOKEN_MEENA })).toBe(0);
  });

  it("another school cannot remove a phone it does not own", async () => {
    const a = await school();
    await register(a.tokens.meena, TOKEN_MEENA);
    const b = await classroomSchool("Moonrise Public School", "moon.");
    const res = await request(app).post(`${api}/notifications/devices/remove`).set(auth(b.token)).send({ token: TOKEN_MEENA });
    expect(res.status).toBe(200);
    expect(await DeviceToken.countDocuments({ tenantId: a.tenantId, token: TOKEN_MEENA })).toBe(1);
  });
});

describe("ringing the phones", () => {
  it("rings the phones of the people a line was made for, with the page it opens, and nobody else's", async () => {
    const s = await school();
    await register(s.tokens.meena, TOKEN_MEENA);
    await register(s.token, TOKEN_ADMIN);
    await parentAppliesForLeave(s);

    expect(fake.sent.map((m) => m.token).sort()).toEqual([TOKEN_ADMIN, TOKEN_MEENA].sort());
    const toMeena = fake.sent.find((m) => m.token === TOKEN_MEENA)!;
    expect(toMeena.title).toContain("Leave request");
    expect(toMeena.data.kind).toBe("leave.applied");
    expect(toMeena.data.id).toMatch(/^[a-f\d]{24}$/i);
    // Every value of `data` is text, as FCM wants.
    expect(Object.values(toMeena.data).every((v) => typeof v === "string")).toBe(true);
  });

  it("a person with no phone registered only gets the bell", async () => {
    const s = await school();
    await parentAppliesForLeave(s);
    expect(fake.sent).toEqual([]);
    const bell = await request(app).get(`${api}/notifications`).set(auth(s.tokens.meena));
    expect(bell.body.data.items).toHaveLength(1);
  });

  it("a phone Firebase says is gone is forgotten, so it is not tried again", async () => {
    const s = await school();
    await register(s.tokens.meena, TOKEN_MEENA);
    fake.dead.add(TOKEN_MEENA);
    await parentAppliesForLeave(s);
    expect(fake.sent).toHaveLength(1);
    expect(await DeviceToken.countDocuments({ tenantId: s.tenantId, token: TOKEN_MEENA })).toBe(0);
  });

  it("a person with two phones has both rung", async () => {
    const s = await school();
    await register(s.tokens.meena, TOKEN_MEENA);
    await register(s.tokens.meena, "meena-second-phone-ccccccccccccccc");
    await parentAppliesForLeave(s);
    expect(fake.sent).toHaveLength(2);
  });

  it("a failing push never fails the action or loses the bell line", async () => {
    const s = await school();
    await register(s.tokens.meena, TOKEN_MEENA);
    PushService.useTransport({
      send: async () => {
        throw new Error("Firebase is down");
      },
    });
    await parentAppliesForLeave(s);
    const bell = await request(app).get(`${api}/notifications`).set(auth(s.tokens.meena));
    expect(bell.body.data.items).toHaveLength(1);
  });

  it("a server with no Firebase key sends nothing and nothing breaks", async () => {
    const s = await school();
    await register(s.tokens.meena, TOKEN_MEENA);
    PushService.useTransport(null);
    expect(await PushService.isOn()).toBe(false);
    await parentAppliesForLeave(s);
    const bell = await request(app).get(`${api}/notifications`).set(auth(s.tokens.meena));
    expect(bell.body.data.items).toHaveLength(1);
  });
});
