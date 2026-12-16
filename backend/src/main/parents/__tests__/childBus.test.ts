import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { ALL_TENANTS } from "../../tenants/plugins/tenantScope";
import { Vehicle } from "../../transport/models/Vehicle";
import { Tenant } from "../../tenants/models/Tenant";

/**
 * A parent reads their own child's school bus (2026-11-19). Ravi is Asha's father (Class 5 - A); Sita is Kabir's mother (the
 * same class); Anil is Mira's father (Class 1). Only a child's own parent reads it, and only while the school allows it (Permissions).
 */
const parent = "/api/v1/parent";
const transport = "/api/v1/transport";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

beforeEach(async () => {
  await seedSuperAdmin();
});

const bus = (token: string, childId: string) => request(app).get(`${parent}/children/${childId}/bus`).set(auth(token));

/** The school, with Route 1 (Bus 1, driver Ramesh, stops with times and a fee) and Asha on it at Arera Colony; the driver's link and phone. */
async function withBus() {
  const s = await classroomSchool();
  const vehicle = (await request(app).post(`${transport}/vehicles`).set(auth(s.token)).send({ number: "Bus 1", registrationNumber: "MP09 AB 1234", seats: 40 })).body.data.id as string;
  const driver = (await request(app).post(`${transport}/drivers`).set(auth(s.token)).send({ name: "Ramesh Yadav", mobile: "9876543210" })).body.data.id as string;
  await request(app).patch(`${transport}/vehicles/${vehicle}`).set(auth(s.token)).send({ driverId: driver });
  const route = (
    await request(app)
      .post(`${transport}/routes`)
      .set(auth(s.token))
      .send({ name: "Route 1", vehicleId: vehicle, morningStart: "07:00", afternoonStart: "14:15", stops: [{ name: "Arera Colony", pickupTime: "07:10", dropTime: "14:40", fee: "900" }] })
  ).body.data.id as string;
  const link = (await request(app).post(`${transport}/vehicles/${vehicle}/tracking-key`).set(auth(s.token))).body.data.key as string;
  const ping = (body: object) => request(app).post(`${transport}/tracking/ping`).set({ "X-Tracking-Link": link }).send(body);
  return { ...s, vehicle, route, link, ping };
}
const board = (s: { token: string; route: string }, studentId: string) => request(app).post(`${transport}/routes/${s.route}/riders`).set(auth(s.token)).send({ studentId, stopName: "Arera Colony" });

describe("the child's school bus", () => {
  it("says there is none until the school puts the child on a route", async () => {
    const s = await withBus();
    expect((await bus(s.tokens.ravi, s.asha.id)).body.data).toEqual({ assigned: false });
  });

  it("gives the route, the stop and its times, the vehicle, and who drives; and where it is only while it is live", async () => {
    const s = await withBus();
    await board(s, s.asha.id);

    // The driver link is made but the bus has not reported yet: it can be followed, it is not out.
    const quiet = (await bus(s.tokens.ravi, s.asha.id)).body.data;
    expect(quiet).toMatchObject({
      assigned: true,
      route: { name: "Route 1", morningStart: "07:00", afternoonStart: "14:15" },
      stop: { name: "Arera Colony", pickupTime: "07:10", dropTime: "14:40", fee: 900 },
      vehicle: { number: "Bus 1", registrationNumber: "MP09 AB 1234" },
      driver: { name: "Ramesh Yadav", mobile: "9876543210" },
      attendant: null,
      tracking: { enabled: true, live: null, lastSeenSeconds: null },
    });

    await s.ping({ lat: 23.2599, lng: 77.4126, speedKmph: 28, heading: 90, accuracy: 10 });
    const out = (await bus(s.tokens.ravi, s.asha.id)).body.data;
    expect(out.tracking.live).toMatchObject({ lat: 23.2599, lng: 77.4126, speedKmph: 28, heading: 90 });
    expect(out.tracking.lastSeenSeconds).toBeGreaterThanOrEqual(0);

    // The trip ends: no position is given at all (where the bus is parked at night is not the parents' business), only "last seen".
    await request(app).post(`${transport}/tracking/stop`).set({ "X-Tracking-Link": s.link });
    const after = await bus(s.tokens.ravi, s.asha.id);
    expect(after.body.data.tracking.live).toBeNull();
    expect(after.body.data.tracking.lastSeenSeconds).toBeGreaterThanOrEqual(0);
    expect(JSON.stringify(after.body)).not.toContain("23.2599");
    expect(JSON.stringify(after.body)).not.toContain("77.4126");
  });

  it("gives the whole route (from, to, every stop with its times, no fee) and says why a live bus is stopped", async () => {
    const s = await withBus();
    await board(s, s.asha.id);
    const out = (await bus(s.tokens.ravi, s.asha.id)).body.data;
    expect(out.route).toMatchObject({ name: "Route 1", from: null, to: null, stops: [{ name: "Arera Colony", pickupTime: "07:10", dropTime: "14:40" }] });
    expect(JSON.stringify(out.route)).not.toContain("900");
    expect(out.tracking.paused).toBeNull();

    // The driver pauses the running trip with a reason: the parents are told the bus is standing, and why.
    await s.ping({ lat: 23.2599, lng: 77.4126, speedKmph: 0 });
    await Vehicle.updateOne({ _id: s.vehicle }, { $set: { tripKeyAt: new Date(), tripPausedAt: new Date(), tripPauseReason: "Puncture" } }).setOptions(ALL_TENANTS);
    expect((await bus(s.tokens.ravi, s.asha.id)).body.data.tracking.paused).toEqual({ reason: "Puncture" });
  });

  it("says tracking is off at once when the super admin switches it off, though the bus was just out", async () => {
    const s = await withBus();
    await board(s, s.asha.id);
    await s.ping({ lat: 23.2599, lng: 77.4126, speedKmph: 28 });

    for (const feature of ["busTracking", "transport"]) {
      await Tenant.updateOne({ _id: s.tenantId }, { $set: { disabledFeatures: [feature] } });
      const res = await bus(s.tokens.ravi, s.asha.id);
      expect(res.body.data.tracking, feature).toEqual({ enabled: false, live: null, lastSeenSeconds: null, paused: null });
      expect(res.body.data.route.name).toBe("Route 1");
    }

    await Tenant.updateOne({ _id: s.tenantId }, { $set: { disabledFeatures: [] } });
    expect((await bus(s.tokens.ravi, s.asha.id)).body.data.tracking.enabled).toBe(true);
  });

  it("a route with no driver link has no tracking, and a closed route is no bus at all", async () => {
    const s = await withBus();
    await board(s, s.asha.id);
    await request(app).delete(`${transport}/vehicles/${s.vehicle}/tracking-key`).set(auth(s.token));
    expect((await bus(s.tokens.ravi, s.asha.id)).body.data.tracking).toEqual({ enabled: false, live: null, lastSeenSeconds: null, paused: null });
    await request(app).patch(`${transport}/routes/${s.route}`).set(auth(s.token)).send({ isActive: false });
    expect((await bus(s.tokens.ravi, s.asha.id)).body.data).toEqual({ assigned: false });
  });

  it("is only the parent's own child's: another family's child, in the same class or not, is not found", async () => {
    const s = await withBus();
    await board(s, s.asha.id);
    await board(s, s.kabir.id);
    for (const other of [s.kabir.id, s.mira.id]) {
      const res = await bus(s.tokens.ravi, other);
      expect(res.status).toBe(404);
      expect(res.body.code).toBe("STUDENT_NOT_FOUND");
    }
    expect((await bus(s.tokens.sita, s.kabir.id)).body.data.assigned).toBe(true);
    expect((await bus(s.tokens.anil, s.mira.id)).body.data.assigned).toBe(false);
  });

  it("is refused to staff and teachers (parents only), and to a parent the school has not allowed it", async () => {
    const s = await withBus();
    await board(s, s.asha.id);
    expect((await bus(s.tokens.meena, s.asha.id)).status).toBe(403);
    expect((await bus(s.token, s.asha.id)).status).toBe(403);
    expect((await request(app).get(`${parent}/children/${s.asha.id}/bus`)).status).toBe(401);
    await request(app).put("/api/v1/permissions/parent").set(auth(s.token)).send({ permissions: ["calendar.view", "child.attendance"] });
    const refused = await bus(s.tokens.ravi, s.asha.id);
    expect(refused.status).toBe(403);
    // Allowed again: it works.
    await request(app).put("/api/v1/permissions/parent").set(auth(s.token)).send({ permissions: ["child.transport"] });
    expect((await bus(s.tokens.ravi, s.asha.id)).status).toBe(200);
  });

  it("another school's parent cannot read it either", async () => {
    const a = await withBus();
    await board(a, a.asha.id);
    const b = await classroomSchool("Moonrise Public School", "moon.");
    expect((await bus(b.tokens.ravi, a.asha.id)).status).toBe(404);
  });
});
