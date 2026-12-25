import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createServer, type Server } from "http";
import type { AddressInfo } from "net";
import request from "supertest";
import { io as connect, type Socket } from "socket.io-client";
import app from "../../../app";
import { recheckSockets, startRealtime, stopRealtime } from "../../../realtime/socket";
import { NotificationService } from "../../notifications/services/notification.service";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { addColleague, createSchool } from "../../../test/schools";
import { clock } from "../../../utils/clock";
import { LIVE_WITHIN_SECONDS } from "../constants";
import { Tenant } from "../../tenants/models/Tenant";
import { VehiclePosition } from "../models/VehiclePosition";
import { positionDto } from "../services/tracking.service";

/**
 * Live tracking: a driver's phone (no sign-in, only its private link) sends positions; the school's office reads the last one of every vehicle
 * and hears each new one on the socket; one school never sees another's vehicles.
 */
const api = "/api/v1/transport";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const asLink = (link: string) => ({ "X-Tracking-Link": link });
const BUS = { number: "Bus 1", registrationNumber: "MP09 AB 1234", seats: 40 };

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

const vehicleOf = async (token: string, body: object = BUS) => (await request(app).post(`${api}/vehicles`).set(auth(token)).send(body)).body.data.id as string;
const linkOf = async (token: string, vehicleId: string) => (await request(app).post(`${api}/vehicles/${vehicleId}/tracking-key`).set(auth(token))).body.data.key as string;
const ping = (link: string, body: object = { lat: 23.2599, lng: 77.4126 }) => request(app).post(`${api}/tracking/ping`).set(asLink(link)).send(body);
const live = (token: string) => request(app).get(`${api}/tracking/live`).set(auth(token));

function open(token: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = connect(url, { auth: { token }, transports: ["websocket"], reconnection: false, forceNew: true });
    opened.push(socket);
    socket.once("connect", () => resolve(socket));
    socket.once("connect_error", reject);
  });
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 200));

describe("how a position reads", () => {
  it("is live while it is recent and the trip has not ended, offline otherwise", () => {
    const now = new Date("2026-11-19T08:00:00.000Z");
    const at = (secondsAgo: number, isLive = true) => positionDto({ lat: 1, lng: 2, speedKmph: null, heading: null, accuracy: null, recordedAt: new Date(now.getTime() - secondsAgo * 1000), isLive }, now);
    expect(at(5).status).toBe("live");
    expect(at(LIVE_WITHIN_SECONDS).status).toBe("live");
    expect(at(LIVE_WITHIN_SECONDS + 1).status).toBe("offline");
    expect(at(5, false).status).toBe("offline");
    expect(at(5).ageSeconds).toBe(5);
  });
});

describe("the driver's link", () => {
  it("a vehicle has no link until the school makes one, and the list says which have", async () => {
    const s = await createSchool("Sunrise Public School");
    const id = await vehicleOf(s.token);
    expect((await request(app).get(`${api}/vehicles`).set(auth(s.token))).body.data.items[0].trackingOn).toBe(false);
    expect((await ping(`${id}.guess`)).status).toBe(401);

    const link = await linkOf(s.token, id);
    expect(link.startsWith(`${id}.`)).toBe(true);
    expect((await request(app).get(`${api}/vehicles`).set(auth(s.token))).body.data.items[0].trackingOn).toBe(true);
    expect(JSON.stringify((await request(app).get(`${api}/vehicles`).set(auth(s.token))).body)).not.toContain(link.split(".")[1]);
  });

  it("a made-up, half or someone else's link is refused with the same answer; a new link replaces the old; switching off ends it", async () => {
    const s = await createSchool("Sunrise Public School");
    const one = await vehicleOf(s.token);
    const two = await vehicleOf(s.token, { number: "Bus 2", registrationNumber: "MP09 AB 5678", seats: 30 });
    const link1 = await linkOf(s.token, one);
    const link2 = await linkOf(s.token, two);

    for (const bad of ["", "nonsense", `${one}.`, `${one}.wrong`, `${one}.${link2.split(".")[1]}`, "a.b.c"]) {
      const res = await ping(bad);
      expect(res.status, bad).toBe(401);
      expect(res.body.code).toBe("TRACKING_KEY_INVALID");
    }
    expect((await request(app).post(`${api}/tracking/ping`).send({ lat: 1, lng: 2 })).status).toBe(401);
    expect((await ping(link1)).status).toBe(200);

    const fresh = await linkOf(s.token, one);
    expect(fresh).not.toBe(link1);
    expect((await ping(link1)).status).toBe(401);
    expect((await ping(fresh)).status).toBe(200);

    expect((await request(app).delete(`${api}/vehicles/${one}/tracking-key`).set(auth(s.token))).status).toBe(200);
    expect((await ping(fresh)).status).toBe(401);
  });

  it("a vehicle made inactive stops being heard", async () => {
    const s = await createSchool("Sunrise Public School");
    const id = await vehicleOf(s.token);
    const link = await linkOf(s.token, id);
    await request(app).patch(`${api}/vehicles/${id}`).set(auth(s.token)).send({ isActive: false });
    expect((await ping(link)).status).toBe(401);
  });

  it("a suspended school's driver link stops working, and works again when the school is switched back on", async () => {
    const s = await createSchool("Sunrise Public School");
    const id = await vehicleOf(s.token);
    const link = await linkOf(s.token, id);
    expect((await ping(link)).status).toBe(200);

    await Tenant.updateOne({ _id: s.tenantId }, { isActive: false });
    for (const answer of [await ping(link), await request(app).post(`${api}/tracking/session`).set(asLink(link))]) {
      expect(answer.status).toBe(403);
      expect(answer.body.code).toBe("TENANT_INACTIVE");
    }

    await Tenant.updateOne({ _id: s.tenantId }, { isActive: true, approvalStatus: "pending" });
    expect((await ping(link)).body.code).toBe("TENANT_INACTIVE");
    await Tenant.updateOne({ _id: s.tenantId }, { approvalStatus: "approved" });
    expect((await ping(link)).status).toBe(200);
  });

  it("the page of the driver's phone learns which vehicle it is, and refuses a bad link", async () => {
    const s = await createSchool("Sunrise Public School");
    const id = await vehicleOf(s.token);
    await request(app).post(`${api}/routes`).set(auth(s.token)).send({ name: "Route 1", vehicleId: id, stops: [{ name: "Arera" }] });
    const link = await linkOf(s.token, id);
    const ok = await request(app).post(`${api}/tracking/session`).set(asLink(link));
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ vehicle: { id, number: "Bus 1" }, routes: ["Route 1"] });
    expect((await request(app).post(`${api}/tracking/session`).set(asLink(`${id}.nope`))).status).toBe(401);
  });
});

describe("positions", () => {
  it("keeps only the latest of each vehicle, shows it live, and a trip that ends shows offline at once", async () => {
    const s = await createSchool("Sunrise Public School");
    const id = await vehicleOf(s.token);
    const driver = (await request(app).post(`${api}/drivers`).set(auth(s.token)).send({ name: "Ramesh Yadav", mobile: "9876543210" })).body.data.id as string;
    await request(app).patch(`${api}/vehicles/${id}`).set(auth(s.token)).send({ driverId: driver });
    await request(app).post(`${api}/routes`).set(auth(s.token)).send({ name: "Route 1", vehicleId: id, stops: [{ name: "Arera" }] });
    const link = await linkOf(s.token, id);

    // Linked but never reported: on the list, with no position.
    expect((await live(s.token)).body.data.items).toMatchObject([{ vehicleId: id, number: "Bus 1", position: null, routes: ["Route 1"], driver: { name: "Ramesh Yadav" } }]);

    expect((await ping(link, { lat: 23.2599, lng: 77.4126, speedKmph: 31.5, heading: 90, accuracy: 12 })).status).toBe(200);
    expect((await ping(link, { lat: 23.27, lng: 77.42 })).status).toBe(200);
    const items = (await live(s.token)).body.data.items;
    expect(items).toHaveLength(1);
    expect(items[0].position).toMatchObject({ lat: 23.27, lng: 77.42, speedKmph: null, status: "live" });
    expect(await VehiclePosition.countDocuments({ tenantId: s.tenantId })).toBe(1);

    expect((await request(app).post(`${api}/tracking/stop`).set(asLink(link))).status).toBe(200);
    expect((await live(s.token)).body.data.items[0].position.status).toBe("offline");
    // The next trip's first ping makes it live again.
    await ping(link);
    expect((await live(s.token)).body.data.items[0].position.status).toBe("live");
  });

  it("refuses a position that cannot be on Earth, or not a number", async () => {
    const s = await createSchool("Sunrise Public School");
    const link = await linkOf(s.token, await vehicleOf(s.token));
    for (const body of [{}, { lat: 91, lng: 0 }, { lat: 0, lng: 181 }, { lat: "x", lng: 0 }, { lat: 1, lng: 2, speedKmph: -1 }, { lat: 1, lng: 2, heading: 400 }]) {
      expect((await ping(link, body)).status, JSON.stringify(body)).toBe(400);
    }
    expect((await live(s.token)).body.data.items[0].position).toBeNull();
  });

  it("a vehicle whose link was switched off leaves the live list", async () => {
    const s = await createSchool("Sunrise Public School");
    const id = await vehicleOf(s.token);
    await ping(await linkOf(s.token, id));
    await request(app).delete(`${api}/vehicles/${id}/tracking-key`).set(auth(s.token));
    expect((await live(s.token)).body.data.items).toHaveLength(0);
  });
});

describe("who may watch (Permissions)", () => {
  it("whoever may see Transport reads the live list; a teacher, a parent, or one who may not, does not; making a link needs transport.manage", async () => {
    const s = await createSchool("Sunrise Public School");
    const id = await vehicleOf(s.token);
    const reception = await addColleague(s.tenantId, "management");
    expect((await live(reception)).status).toBe(403);
    await request(app).put("/api/v1/permissions/management").set(auth(s.token)).send({ permissions: ["transport.view"] });
    expect((await live(reception)).status).toBe(200);
    expect((await request(app).post(`${api}/vehicles/${id}/tracking-key`).set(auth(reception))).status).toBe(403);
    for (const role of ["teacher", "parent"] as const) expect((await live(await addColleague(s.tenantId, role))).status, role).toBe(403);
    expect((await request(app).get(`${api}/tracking/live`)).status).toBe(401);
  });
});

describe("on the socket", () => {
  it("each new position reaches the open tabs of the SAME school's people who may watch, and nobody else", async () => {
    const a = await createSchool("Sunrise Public School");
    const b = await createSchool("Moonrise Public School");
    const id = await vehicleOf(a.token);
    const link = await linkOf(a.token, id);
    const reception = await addColleague(a.tenantId, "management");
    const teacher = await addColleague(a.tenantId, "teacher");
    await request(app).put("/api/v1/permissions/management").set(auth(a.token)).send({ permissions: ["transport.view"] });

    const hear = async (token: string) => {
      const socket = await open(token);
      const got: { vehicleId: string; position: { lat: number; status: string } }[] = [];
      socket.on("vehicle:position", (p) => got.push(p));
      return got;
    };
    const admin = await hear(a.token);
    const allowed = await hear(reception);
    const teachers = await hear(teacher);
    const rival = await hear(b.token);
    await settle(); // the right to watch is read just after the socket connects

    await ping(link, { lat: 23.3, lng: 77.5 });
    await settle();
    expect(admin).toHaveLength(1);
    expect(admin[0]).toMatchObject({ vehicleId: id, position: { lat: 23.3, status: "live" } });
    expect(allowed).toHaveLength(1);
    expect(teachers).toHaveLength(0);
    expect(rival).toHaveLength(0);

    await request(app).post(`${api}/tracking/stop`).set(asLink(link));
    await settle();
    expect(admin).toHaveLength(2);
    expect(admin[1].position.status).toBe("offline");
  });

  it("one who loses the right to watch stops hearing the vehicles at the next look, though their tab stays open; the others keep hearing", async () => {
    const s = await createSchool("Sunrise Public School");
    const id = await vehicleOf(s.token);
    const link = await linkOf(s.token, id);
    const reception = await addColleague(s.tenantId, "management");
    await request(app).put("/api/v1/permissions/management").set(auth(s.token)).send({ permissions: ["transport.view"] });

    const hear = async (token: string) => {
      const socket = await open(token);
      const got: { vehicleId: string }[] = [];
      socket.on("vehicle:position", (p) => got.push(p));
      return { socket, got };
    };
    const admin = await hear(s.token);
    const desk = await hear(reception);
    await settle();
    await ping(link, { lat: 23.3, lng: 77.5 });
    await settle();
    expect(desk.got).toHaveLength(1);

    // The school takes the right away while the tab is open.
    await request(app).put("/api/v1/permissions/management").set(auth(s.token)).send({ permissions: [] });
    await recheckSockets();

    await ping(link, { lat: 23.3002, lng: 77.5002 });
    await settle();
    expect(desk.got, "no more positions once the right is gone").toHaveLength(1);
    expect(desk.socket.connected, "the line itself stays open: only the vehicles stop").toBe(true);
    expect(admin.got, "the school admin always may").toHaveLength(2);
  });
});

describe("a position that cannot be right (QA 2026-12-03)", () => {
  it("is refused: 0, 0 (a phone with no GPS fix yet), and a jump no road vehicle could make; the last good position stays", async () => {
    const s = await createSchool("Sunrise Public School");
    const link = await linkOf(s.token, await vehicleOf(s.token));
    expect((await ping(link, { lat: 23.2599, lng: 77.4126 })).status).toBe(200);

    expect((await ping(link, { lat: 0, lng: 0 })).status).toBe(400);
    // Bhopal to Delhi in a second.
    const jump = await ping(link, { lat: 28.6139, lng: 77.209 });
    expect(jump.status).toBe(400);
    expect(jump.body.code).toBe("TRACKING_POSITION_JUMP");
    const kept = (await live(s.token)).body.data.items[0].position;
    expect(kept.lat).toBeCloseTo(23.2599, 4);

    // A few hundred metres, as a bus really moves, is fine.
    expect((await ping(link, { lat: 23.2625, lng: 77.4126 })).status).toBe(200);
  });
});

// The History panel came after tracking (2026-12-08): it must not show the link's hash, nor keep a row for every position the phone sends.
describe("tracking and the History panel", () => {
  it("keeps no hash of a driver link, and nothing for the phone's positions", async () => {
    const s = await createSchool("Sunrise Public School");
    const id = await vehicleOf(s.token);
    await linkOf(s.token, id);
    const link = await linkOf(s.token, id);
    await ping(link);
    await settle();
    const res = await request(app).get("/api/v1/history").set(auth(s.token));
    expect(res.status).toBe(200);
    const text = JSON.stringify(res.body);
    expect(text).not.toContain("trackingKeyHash");
    expect(text).not.toContain("tracking/ping");
    expect(text).not.toContain("23.2599");
  });
});

describe("speed", () => {
  const speeding = (token: string, query = "") => request(app).get(`${api}/tracking/speeding${query}`).set(auth(token));
  // 0.0003 of latitude is about 33 m: each reading is a new point a few seconds further down the road.
  const START = Date.parse("2026-12-14T02:00:00.000Z"); // 7:30 in the morning in India
  const at = (seconds: number) => vi.spyOn(clock, "now").mockReturnValue(new Date(START + seconds * 1000));
  const drive = async (link: string, seconds: number, step: number, speedKmph: number | null, accuracy = 10) => {
    at(seconds);
    expect((await ping(link, { lat: 23.26 + step * 0.0003, lng: 77.41, speedKmph, accuracy })).status).toBe(200);
  };
  const setUp = async (vehicle: object = BUS) => {
    const s = await createSchool("Sunrise Public School");
    const id = await vehicleOf(s.token, vehicle);
    return { s, id, link: await linkOf(s.token, id) };
  };
  const onMap = async (token: string) => (await live(token)).body.data.items[0];
  afterEach(() => vi.restoreAllMocks());

  it("records the top speed and each stretch over the school-bus limit, with where it was fastest", async () => {
    const { s, id, link } = await setUp();
    await drive(link, 0, 0, 30);
    await drive(link, 5, 1, 36);
    await drive(link, 10, 2, 52);
    await drive(link, 15, 3, 58); // held 52: over
    await drive(link, 20, 4, 55); // held 55: same stretch, faster
    await drive(link, 25, 5, 30);
    expect(await onMap(s.token)).toMatchObject({ speedLimitKmph: 40, today: { topSpeedKmph: 55, overCount: 1 } });

    const { items } = (await speeding(s.token)).body.data;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ vehicleId: id, number: "Bus 1", date: "2026-12-14", limitKmph: 40, topSpeedKmph: 55 });
    expect(items[0].spells).toHaveLength(1);
    expect(items[0].spells[0]).toMatchObject({ topSpeedKmph: 55, lat: 23.26 + 4 * 0.0003 });

    // Three minutes later is another stretch.
    await drive(link, 200, 6, 48);
    await drive(link, 205, 7, 47);
    expect((await onMap(s.token)).today.overCount).toBe(2);
  });

  it("does not hold one wrong reading, a repeated fix or a poor fix against the driver", async () => {
    const { s, link } = await setUp();
    await drive(link, 0, 0, 30);
    await drive(link, 5, 1, 110); // one wild reading
    await drive(link, 10, 2, 31);
    await drive(link, 15, 3, 70);
    await drive(link, 20, 3, 70); // the phone sent the same fix again
    await drive(link, 25, 4, 30);
    await drive(link, 30, 5, 80, 400);
    await drive(link, 35, 6, 80, 400);
    expect((await onMap(s.token)).today.overCount).toBe(0);
    expect((await speeding(s.token)).body.data.items).toEqual([]);
  });

  it("works the speed out for a phone that gives none", async () => {
    const { s, link } = await setUp();
    await drive(link, 0, 0, null);
    await drive(link, 5, 2, null); // about 67 m in 5 s
    const first = (await onMap(s.token)).position.speedKmph as number;
    expect(first).toBeGreaterThan(45);
    expect(first).toBeLessThan(51);
    await drive(link, 10, 2, null); // still waiting for a new fix: the same figure
    expect((await onMap(s.token)).position.speedKmph).toBe(first);
    await drive(link, 15, 6, null); // 133 m since the point was first seen, 10 s ago
    expect((await onMap(s.token)).today.overCount).toBe(1);
    await drive(link, 60, 6, null);
    expect((await onMap(s.token)).position.speedKmph).toBe(0);
  });

  it("uses the vehicle's own limit, which an empty box turns back into the usual one", async () => {
    const { s, id, link } = await setUp({ ...BUS, speedLimitKmph: 60 });
    await drive(link, 0, 0, 55);
    await drive(link, 5, 1, 55);
    expect(await onMap(s.token)).toMatchObject({ speedLimitKmph: 60, today: { topSpeedKmph: 55, overCount: 0 } });

    const change = (body: object) => request(app).patch(`${api}/vehicles/${id}`).set(auth(s.token)).send(body);
    expect((await change({ seats: 41 })).body.data.speedLimitKmph).toBe(60);
    expect((await change({ speedLimitKmph: "" })).body.data.speedLimitKmph).toBe(null);
    expect((await change({ speedLimitKmph: 500 })).status).toBe(400);
  });

  it("rings the bell of those who run the school, at most once in ten minutes for a vehicle", async () => {
    const { s, id, link } = await setUp();
    const driver = await request(app).post(`${api}/drivers`).set(auth(s.token)).send({ name: "Ramesh Kumar", role: "driver", mobile: "9876543210" });
    await request(app).patch(`${api}/vehicles/${id}`).set(auth(s.token)).send({ driverId: driver.body.data.id });
    expect((await request(app).post(`${api}/routes`).set(auth(s.token)).send({ name: "North", vehicleId: id, stops: [{ name: "Gate" }] })).status).toBe(201);
    const reception = await addColleague(s.tenantId, "management");
    const bell = async (token: string) => {
      await NotificationService.idle();
      const { items } = (await request(app).get("/api/v1/notifications").set(auth(token))).body.data as { items: { kind: string }[] };
      return items.filter((i) => i.kind === "transport.speeding");
    };

    await drive(link, 0, 0, 36);
    await drive(link, 5, 1, 38);
    expect(await bell(s.token)).toEqual([]);
    await drive(link, 10, 2, 52);
    await drive(link, 15, 3, 58); // held 52: over
    expect(await bell(s.token)).toMatchObject([{ title: "Bus 1 is going too fast: 52 km/h", body: "Limit 40 km/h · Driver Ramesh Kumar", link: "/transport/tracking" }]);
    expect(await bell(reception)).toEqual([]);

    await drive(link, 20, 4, 60); // still at it
    await drive(link, 300, 5, 55);
    await drive(link, 305, 6, 55); // a new stretch, five minutes on
    expect(await bell(s.token)).toHaveLength(1);
    await drive(link, 700, 7, 50);
    await drive(link, 705, 8, 50);
    expect(await bell(s.token)).toHaveLength(2);
  });

  it("is only for those who may see Transport", async () => {
    const { s } = await setUp();
    expect((await request(app).get(`${api}/tracking/speeding`)).status).toBe(401);
    const teacher = await addColleague(s.tenantId, "teacher");
    expect((await speeding(teacher)).status).toBe(403);
    expect((await speeding(s.token, "?days=0")).status).toBe(400);
  });
});
