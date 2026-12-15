import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Types } from "mongoose";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { addColleague, createSchool } from "../../../test/schools";
import { NotificationService } from "../../notifications/services/notification.service";
import { clock } from "../../../utils/clock";
import { StaffMember } from "../../staff/models/StaffMember";
import { User } from "../../users/models/User";
import { TRIP_MAX_HOURS } from "../constants";
import { RouteRider } from "../models/RouteRider";

/** A driver signed in to the staff app starts and ends the trip of their own bus; the phone then sends positions with that trip's key. */
const api = "/api/v1/transport";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const BUS = { number: "Bus 1", registrationNumber: "MP09 AB 1234", seats: 40 };
const MOBILE = "9876543210";

beforeEach(async () => {
  await seedSuperAdmin();
});
afterEach(() => vi.restoreAllMocks());

const post = (token: string, path: string, body: object = {}) => request(app).post(`${api}${path}`).set(auth(token)).send(body);
const myTrip = async (token: string) => (await request(app).get(`${api}/my-trip`).set(auth(token))).body.data;
const ping = (key: string) => request(app).post(`${api}/tracking/ping`).set({ "X-Tracking-Link": key }).send({ lat: 23.26, lng: 77.41, speedKmph: 22 });
const onMap = async (token: string) => (await request(app).get(`${api}/tracking/live`).set(auth(token))).body.data.items;

/** A school with a bus, its driver on a route, and the driver's staff login. */
async function setUp({ mobile = MOBILE as string | null, crew = true, route = true } = {}) {
  const school = await createSchool("Sunrise Public School");
  const driver = await addColleague(school.tenantId, "staff");
  const user = await User.findOne({ email: `staff.${school.tenantId}@school.example` }).lean();
  await StaffMember.create({ tenantId: school.tenantId, name: "Ramesh Yadav", nameKey: "ramesh yadav", role: "driver", mobile, status: "active", userId: user!._id });
  const vehicle = (await post(school.token, "/vehicles", BUS)).body.data.id as string;
  const crewId = crew ? ((await post(school.token, "/drivers", { name: "Ramesh Yadav", mobile: MOBILE })).body.data.id as string) : null;
  if (crewId) await request(app).patch(`${api}/vehicles/${vehicle}`).set(auth(school.token)).send({ driverId: crewId });
  if (route) await post(school.token, "/routes", { name: "Route 1", vehicleId: vehicle, stops: [{ name: "Arera" }] });
  return { school, driver, vehicle, userId: user!._id };
}

describe("the driver's trip from the app", () => {
  it("shows the driver their bus, starts the trip, carries its positions to the school and ends it", async () => {
    const { school, driver, vehicle } = await setUp();
    expect(await myTrip(driver)).toEqual({ isDriver: true, message: null, running: null, givenAway: [], drivers: [], vehicles: [{ id: vehicle, number: "Bus 1", registrationNumber: "MP09 AB 1234", routes: ["Route 1"], plan: [{ name: "Route 1", from: null, to: null, morningStart: null, afternoonStart: null, stops: [{ name: "Arera", pickupTime: null, dropTime: null }] }], from: null, driver: { name: "Ramesh Yadav", mobile: MOBILE }, students: 0, speedLimitKmph: expect.any(Number), position: null }] });
    expect(await onMap(school.token)).toEqual([]);

    const started = await post(driver, "/my-trip/start", { vehicleId: vehicle });
    expect(started.status).toBe(201);
    const key = started.body.data.key as string;
    expect((await myTrip(driver)).running).toMatchObject({ vehicleId: vehicle });
    expect((await ping(key)).status).toBe(200);
    expect((await onMap(school.token))[0]).toMatchObject({ vehicleId: vehicle, position: { status: "live", speedKmph: 22 } });
    expect(JSON.stringify((await request(app).get(`${api}/vehicles`).set(auth(school.token))).body)).not.toContain(key.split(".")[1]);

    // Students on the bus = the children placed on its routes.
    const routeId = (await request(app).get(`${api}/routes`).set(auth(school.token))).body.data.items[0].id as string;
    await RouteRider.create({ tenantId: school.tenantId, studentId: new Types.ObjectId(), routeId, stopName: "Arera" });
    expect((await myTrip(driver)).vehicles[0].students).toBe(1);
    // The driver reads where the bus was last seen, so their map opens on it.
    expect((await myTrip(driver)).vehicles[0].position).toMatchObject({ lat: 23.26, lng: 77.41, speedKmph: 22, isLive: true });
    expect((await post(driver, "/my-trip/end")).status).toBe(200);
    expect((await ping(key)).status).toBe(401);
    expect((await myTrip(driver)).running).toBeNull();
    // Between trips the bus stays on the map, offline, where it was last seen.
    expect((await onMap(school.token))[0]).toMatchObject({ position: { status: "offline" } });
    expect((await post(driver, "/my-trip/end")).status).toBe(200);
  });

  it("starting again (another phone) replaces the key, and the school's web link keeps working beside it", async () => {
    const { school, driver, vehicle } = await setUp();
    const link = (await post(school.token, `/vehicles/${vehicle}/tracking-key`)).body.data.key as string;
    const first = (await post(driver, "/my-trip/start", { vehicleId: vehicle })).body.data.key as string;
    const second = (await post(driver, "/my-trip/start", { vehicleId: vehicle })).body.data.key as string;
    expect((await ping(first)).status).toBe(401);
    expect((await ping(second)).status).toBe(200);
    expect((await ping(link)).status).toBe(200);

    // The school switching tracking off ends the app's trip too.
    await request(app).delete(`${api}/vehicles/${vehicle}/tracking-key`).set(auth(school.token));
    expect((await ping(second)).status).toBe(401);
  });

  it("a trip ends by itself after half a day, and with the driver's login", async () => {
    const { driver, vehicle, userId } = await setUp();
    const key = (await post(driver, "/my-trip/start", { vehicleId: vehicle })).body.data.key as string;
    await User.updateOne({ _id: userId }, { $set: { isActive: false } });
    expect((await ping(key)).status).toBe(401);
    await User.updateOne({ _id: userId }, { $set: { isActive: true } });
    expect((await ping(key)).status).toBe(200);
    vi.spyOn(clock, "now").mockReturnValue(new Date(Date.now() + (TRIP_MAX_HOURS * 3600 + 60) * 1000));
    expect((await ping(key)).status).toBe(401);
  });

  it.each([
    ["no mobile on the staff record", { mobile: null }, /no mobile number/],
    ["not in Transport > Drivers", { crew: false, route: false }, /Transport > Drivers with your mobile number 9876543210/],
    ["on no route", { route: false }, /not on a route/],
  ])("says in words what is missing (%s), and lets them start nothing", async (_what, given, words) => {
    const { driver, vehicle } = await setUp(given);
    const mine = await myTrip(driver);
    expect(mine).toMatchObject({ isDriver: true, vehicles: [] });
    expect(mine.message).toMatch(words);
    expect((await post(driver, "/my-trip/start", { vehicleId: vehicle })).status).toBe(403);
  });

  it("is nothing to anybody else: no card for them, no trip to start", async () => {
    const { school, vehicle } = await setUp();
    const teacher = await addColleague(school.tenantId, "teacher");
    expect(await myTrip(teacher)).toEqual({ isDriver: false, message: null, vehicles: [], givenAway: [], drivers: [], running: null });
    expect((await post(teacher, "/my-trip/start", { vehicleId: vehicle })).status).toBe(403);
    expect((await request(app).get(`${api}/my-trip`)).status).toBe(401);
  });
});

/** A second driver of the school, with their own staff login. */
async function secondDriver(school: { token: string; tenantId: string }) {
  const token = await addColleague(school.tenantId, "management");
  const user = await User.findOne({ email: `management.${school.tenantId}@school.example` }).lean();
  await StaffMember.create({ tenantId: school.tenantId, name: "Suresh Pal", nameKey: "suresh pal", role: "driver", mobile: "9876500002", status: "active", userId: user!._id });
  const crewId = (await post(school.token, "/drivers", { name: "Suresh Pal", mobile: "9876500002" })).body.data.id as string;
  return { token, crewId };
}
const bell = async (token: string) => {
  await NotificationService.idle();
  return ((await request(app).get("/api/v1/notifications").set(auth(token))).body.data.items as { title: string }[]).map((i) => i.title);
};

describe("pausing a trip", () => {
  it("keeps the bus on the map with the reason, and tells the school of the pause and of the resume", async () => {
    const { school, driver, vehicle } = await setUp();
    expect((await post(driver, "/my-trip/pause", { reason: "Puncture" })).status).toBe(409);
    const key = (await post(driver, "/my-trip/start", { vehicleId: vehicle })).body.data.key as string;
    expect((await post(driver, "/my-trip/resume")).status).toBe(409);
    expect((await post(driver, "/my-trip/pause", { reason: " " })).status).toBe(400);
    expect((await post(driver, "/my-trip/pause", { reason: "Puncture near the gate" })).status).toBe(200);
    expect((await post(driver, "/my-trip/pause", { reason: "Again" })).status).toBe(409);

    expect((await ping(key)).status).toBe(200);
    expect((await onMap(school.token))[0]).toMatchObject({ driver: { name: "Ramesh Yadav" }, paused: { reason: "Puncture near the gate" }, position: { status: "live" } });
    expect((await myTrip(driver)).running.paused).toMatchObject({ reason: "Puncture near the gate" });

    vi.spyOn(clock, "now").mockReturnValue(new Date(Date.now() + 12 * 60_000));
    expect((await post(driver, "/my-trip/resume")).status).toBe(200);
    expect((await myTrip(driver)).running.paused).toBeNull();
    expect(await bell(school.token)).toEqual(["Bus 1: trip resumed", "Bus 1: trip paused"]);

    await post(driver, "/my-trip/pause", { reason: "Fuel" });
    await post(driver, "/my-trip/end");
    await post(driver, "/my-trip/start", { vehicleId: vehicle });
    expect((await myTrip(driver)).running.paused).toBeNull();
  });
});

describe("passing today's ride to another driver", () => {
  it("moves the bus to them for the day, ends the running trip, and can be taken back", async () => {
    const { school, driver, vehicle } = await setUp();
    const other = await secondDriver(school);
    expect((await myTrip(driver)).drivers).toEqual([{ id: other.crewId, name: "Suresh Pal" }]);
    const key = (await post(driver, "/my-trip/start", { vehicleId: vehicle })).body.data.key as string;

    expect((await post(driver, "/my-trip/handover", { vehicleId: vehicle })).status).toBe(400); // who gets it is needed; the reason is not (2026-12-15)
    expect((await post(driver, "/my-trip/handover", { vehicleId: vehicle, toDriverId: other.crewId, reason: "Fever" })).status).toBe(200);
    expect((await ping(key)).status).toBe(401);
    expect(await myTrip(driver)).toMatchObject({ running: null, message: null, vehicles: [], givenAway: [{ vehicleId: vehicle, number: "Bus 1", toName: "Suresh Pal", reason: "Fever" }] });
    expect((await post(driver, "/my-trip/start", { vehicleId: vehicle })).status).toBe(403);
    expect((await myTrip(other.token)).vehicles).toMatchObject([{ id: vehicle, routes: ["Route 1"], from: { name: "Ramesh Yadav", reason: "Fever" } }]);
    expect(await bell(other.token)).toContain("Today's ride is yours: Bus 1");
    expect(await bell(school.token)).toContain("Bus 1: today's ride given to Suresh Pal");

    // Not while the other driver is on the road with it.
    expect((await post(other.token, "/my-trip/start", { vehicleId: vehicle })).status).toBe(201);
    expect((await onMap(school.token))[0].driver.name).toBe("Suresh Pal");
    expect((await post(driver, "/my-trip/take-back", { vehicleId: vehicle })).body.code).toBe("TRIP_RUNNING");
    await post(other.token, "/my-trip/end");
    expect((await post(driver, "/my-trip/take-back", { vehicleId: vehicle })).status).toBe(200);
    expect(await myTrip(driver)).toMatchObject({ givenAway: [], vehicles: [{ id: vehicle, from: null }] });
    expect((await myTrip(other.token)).vehicles).toEqual([]);
    expect((await post(driver, "/my-trip/take-back", { vehicleId: vehicle })).status).toBe(404);
  });

  it("needs no reason to pass the ride", async () => {
    const { school, driver, vehicle } = await setUp();
    const other = await secondDriver(school);
    expect((await post(driver, "/my-trip/handover", { vehicleId: vehicle, toDriverId: other.crewId })).status).toBe(200);
    expect((await myTrip(other.token)).vehicles).toMatchObject([{ id: vehicle, from: { name: "Ramesh Yadav", reason: "" } }]);
  });

  it("can be handed back by the one who got it, and lasts only that day", async () => {
    const { school, driver, vehicle } = await setUp();
    const other = await secondDriver(school);
    const me = (await myTrip(other.token)).drivers[0].id as string;
    await post(driver, "/my-trip/handover", { vehicleId: vehicle, toDriverId: other.crewId, reason: "Fever" });
    expect((await post(other.token, "/my-trip/handover", { vehicleId: vehicle, toDriverId: me, reason: "Cannot today" })).status).toBe(200);
    expect(await myTrip(driver)).toMatchObject({ givenAway: [], vehicles: [{ id: vehicle }] });

    await post(driver, "/my-trip/handover", { vehicleId: vehicle, toDriverId: other.crewId, reason: "Fever" });
    vi.spyOn(clock, "now").mockReturnValue(new Date(Date.now() + 25 * 3_600_000));
    expect(await myTrip(driver)).toMatchObject({ givenAway: [], vehicles: [{ id: vehicle }] });
  });

  it("shows on Transport > Drivers who can sign in to the app", async () => {
    const { school } = await setUp();
    await post(school.token, "/drivers", { name: "No Login", mobile: "9876500003" });
    const { items } = (await request(app).get(`${api}/drivers`).set(auth(school.token))).body.data;
    expect(items.map((i: { name: string; appLogin: { state: string; staffId: string | null } }) => [i.name, i.appLogin.state, !!i.appLogin.staffId])).toEqual([
      ["No Login", "none", false],
      ["Ramesh Yadav", "active", true],
    ]);
  });
});

