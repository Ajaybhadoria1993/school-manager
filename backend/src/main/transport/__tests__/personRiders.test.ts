import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { emailOf, postStaff, postTeacher } from "../../../test/logins";
import { createSchool } from "../../../test/schools";

/**
 * Teachers and staff who ride a school bus (2026-12-15, owner: "staff aur teacher par bhi bus assign karo; login karein to apni bus ka live
 * location dekh sakein"). The school gives the person a route (no stop); the person sees that route's bus, and where it is while it is live.
 */
const api = "/api/v1/transport";
const staffApi = "/api/v1/staff";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const PASSWORD = "Teach3r@Pass";

beforeEach(async () => {
  await seedSuperAdmin();
});

const signIn = async (username: string) => (await request(app).post("/api/v1/auth/login").send({ identifier: emailOf(username), password: PASSWORD })).body.data.accessToken as string;

async function setUp(name = "Sunrise Public School", prefix = "sun", n = 1) {
  const school = await createSchool(name);
  const vehicle = (await request(app).post(`${api}/vehicles`).set(auth(school.token)).send({ number: "Bus 1", registrationNumber: "MP09 AB 1234", seats: 40 })).body.data.id as string;
  const route = (await request(app).post(`${api}/routes`).set(auth(school.token)).send({ name: "Arera Colony to School", vehicleId: vehicle, stops: [{ name: "Arera Colony", pickupTime: "07:10" }, { name: "Shahpura", pickupTime: "07:25" }] })).body.data.id as string;
  const other = (await request(app).post(`${api}/routes`).set(auth(school.token)).send({ name: "Kolar Road to School", stops: [{ name: "Kolar" }] })).body.data.id as string;
  const teacher = (await postTeacher(school.token, { name: "Poonam Jain", mobile: `981000000${n}`, login: { username: `${prefix}.poonam`, password: PASSWORD } })).body.data.id as string;
  const member = (await postStaff(school.token, { name: "Asha Rao", role: "receptionist", mobile: `987654321${n}`, login: { username: `${prefix}.asha`, password: PASSWORD } })).body.data.id as string;
  return { school, vehicle, route, other, teacher, member };
}
const putBus = (token: string, kind: "teachers" | "members", id: string, routeId: string | null) => request(app).put(`${staffApi}/${kind}/${id}/bus`).set(auth(token)).send({ routeId });
const getBus = (token: string, kind: "teachers" | "members", id: string) => request(app).get(`${staffApi}/${kind}/${id}/bus`).set(auth(token));
const myBus = (token: string) => request(app).get(`${api}/my-bus`).set(auth(token));

describe("giving a teacher or a staff member a bus", () => {
  it("puts a teacher and a staff member on a route, moves them to another and takes them off; one bus each", async () => {
    const s = await setUp();
    expect((await getBus(s.school.token, "teachers", s.teacher)).body.data.bus).toBeNull();

    const given = await putBus(s.school.token, "teachers", s.teacher, s.route);
    expect(given.status, JSON.stringify(given.body)).toBe(200);
    expect(given.body.data.bus).toEqual({ routeId: s.route, routeName: "Arera Colony to School", vehicle: "Bus 1" });
    expect((await putBus(s.school.token, "members", s.member, s.route)).body.data.bus).toMatchObject({ routeName: "Arera Colony to School" });

    const moved = await putBus(s.school.token, "teachers", s.teacher, s.other);
    expect(moved.body.data.bus).toMatchObject({ routeName: "Kolar Road to School", vehicle: null });
    expect((await getBus(s.school.token, "teachers", s.teacher)).body.data.bus).toMatchObject({ routeId: s.other });

    expect((await putBus(s.school.token, "teachers", s.teacher, null)).body.data.bus).toBeNull();
    expect((await getBus(s.school.token, "members", s.member)).body.data.bus).toMatchObject({ routeId: s.route });
  });

  it("lists the open routes with their bus and stops for the form", async () => {
    const s = await setUp();
    const res = await request(app).get(`${staffApi}/bus-choices`).set(auth(s.school.token));
    expect(res.status).toBe(200);
    expect(res.body.data.items).toEqual([
      { id: s.route, name: "Arera Colony to School", vehicle: "Bus 1", stops: ["Arera Colony", "Shahpura"] },
      { id: s.other, name: "Kolar Road to School", vehicle: null, stops: ["Kolar"] },
    ]);
    expect((await request(app).get(`${staffApi}/bus-choices`)).status).toBe(401);
  });

  it("refuses a closed route, a route or person of another school, and a person who may not change teachers or staff", async () => {
    const s = await setUp();
    const b = await setUp("Green Valley School", "gv", 2);
    await request(app).patch(`${api}/routes/${s.other}`).set(auth(s.school.token)).send({ isActive: false });
    expect((await putBus(s.school.token, "teachers", s.teacher, s.other)).status).toBe(409);
    expect((await putBus(s.school.token, "teachers", s.teacher, b.route)).status).toBe(404);
    expect((await putBus(s.school.token, "teachers", b.teacher, s.route)).status).toBe(404);
    expect((await getBus(s.school.token, "members", b.member)).status).toBe(404);
    // A teacher cannot give anyone a bus.
    const teacherToken = await signIn("sun.poonam");
    expect((await putBus(teacherToken, "teachers", s.teacher, s.route)).status).toBe(403);
  });
});

describe("what a teacher or a staff member who rides sees when they sign in", () => {
  it("is told of no bus until the school gives one, then sees the route, the bus and the driver; the bus is live once it reports", async () => {
    const s = await setUp();
    const teacher = await signIn("sun.poonam");
    expect((await myBus(teacher)).body.data).toEqual({ assigned: false });

    await putBus(s.school.token, "teachers", s.teacher, s.route);
    const seen = (await myBus(teacher)).body.data;
    expect(seen).toMatchObject({ assigned: true, route: { name: "Arera Colony to School", stops: [{ name: "Arera Colony" }, { name: "Shahpura" }] }, vehicle: { number: "Bus 1" }, stop: null });
    expect(seen.tracking).toMatchObject({ enabled: false, live: null });

    // The vehicle gets its driver link and reports once: now it is on the map for them.
    const link = (await request(app).post(`${api}/vehicles/${s.vehicle}/tracking-key`).set(auth(s.school.token))).body.data.key as string;
    expect((await request(app).post(`${api}/tracking/ping`).set({ "X-Tracking-Link": link }).send({ lat: 23.26, lng: 77.41, speedKmph: 22 })).status).toBe(200);
    const live = (await myBus(teacher)).body.data;
    expect(live.tracking).toMatchObject({ enabled: true, live: { lat: 23.26, lng: 77.41, speedKmph: 22 } });

    // A staff member with their own login is told the same of theirs; another person with no bus is told of none.
    const staff = await signIn("sun.asha");
    expect((await myBus(staff)).body.data).toEqual({ assigned: false });
    await putBus(s.school.token, "members", s.member, s.route);
    expect((await myBus(staff)).body.data).toMatchObject({ assigned: true, vehicle: { number: "Bus 1" } });
  });

  it("a closed route, or a person taken off the bus, shows no bus; a route that is deleted takes its riders off", async () => {
    const s = await setUp();
    const teacher = await signIn("sun.poonam");
    await putBus(s.school.token, "teachers", s.teacher, s.other);
    expect((await myBus(teacher)).body.data.assigned).toBe(true);
    await request(app).patch(`${api}/routes/${s.other}`).set(auth(s.school.token)).send({ isActive: false });
    expect((await myBus(teacher)).body.data).toEqual({ assigned: false });
    await request(app).patch(`${api}/routes/${s.other}`).set(auth(s.school.token)).send({ isActive: true });
    expect((await myBus(teacher)).body.data.assigned).toBe(true);
    expect((await request(app).delete(`${api}/routes/${s.other}`).set(auth(s.school.token))).status).toBe(200);
    expect((await myBus(teacher)).body.data).toEqual({ assigned: false });
  });

  it("one school never sees another school's bus", async () => {
    const a = await setUp();
    const b = await setUp("Green Valley School", "gv", 2);
    await putBus(a.school.token, "teachers", a.teacher, a.route);
    expect((await myBus(await signIn("gv.poonam"))).body.data).toEqual({ assigned: false });
    expect(b.route).not.toBe(a.route);
  });
});
