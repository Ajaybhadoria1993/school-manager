import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { admit, auth, feeSchool } from "../../../test/fees";

/**
 * The school bus at admission (2026-12-15, owner: "student add karte waqt bus facility chahiye to bus assign karo, jis route ko follow
 * kar raha hai; bus assign ho jayegi to parent side bus track karna easy"). The person picks a route and the stop the child boards at; the
 * child is put on that route in the same request, so the parent sees the bus at once.
 */
let buses = 0;
const transport = "/api/v1/transport";
const make = (token: string, path: string, body: object) => request(app).post(`${transport}${path}`).set(auth(token)).send(body);
const student = (token: string, id: string) => request(app).get(`/api/v1/students/${id}`).set(auth(token));
const riders = async (token: string, route: string) => (await request(app).get(`${transport}/routes/${route}/riders`).set(auth(token))).body.data.items as { studentId: string; stopName: string }[];

beforeEach(async () => {
  buses = 0;
  await seedSuperAdmin();
});


async function withRoute(token: string, name = "Arera Colony to School") {
  buses += 1;
  const vehicle = (await make(token, "/vehicles", { number: `BUS ${buses}`, registrationNumber: `MP33 MB ${5000 + buses}`, seats: 40 })).body.data.id as string;
  const route = await make(token, "/routes", { name, vehicleId: vehicle, stops: [{ name: "Arera Colony", pickupTime: "07:10" }, { name: "Shahpura", pickupTime: "07:25" }] });
  return { vehicle, route: route.body.data.id as string };
}

describe("choosing the school bus when a student is admitted", () => {
  it("puts the child on the chosen route at the chosen stop, and writes the same words on the student", async () => {
    const s = await feeSchool();
    const r = await withRoute(s.token);
    const asha = await admit(s.token, s.c1, "Asha", undefined, { busRouteId: r.route, busStop: "Shahpura" });
    expect(await riders(s.token, r.route)).toMatchObject([{ studentId: asha.id, stopName: "Shahpura" }]);
    expect((await student(s.token, asha.id)).body.data).toMatchObject({ transportRoute: "Arera Colony to School", transportStop: "Shahpura" });
    // A child admitted with no bus is on none.
    const meera = await admit(s.token, s.c1, "Meera");
    expect((await riders(s.token, r.route)).map((x) => x.studentId)).not.toContain(meera.id);
  });

  it("refuses a route that is not the school's, a stop that is not on it and a closed route, and admits nobody then", async () => {
    const s = await feeSchool();
    const other = await feeSchool("Green Valley School");
    const mine = await withRoute(s.token);
    const theirs = await withRoute(other.token, "Their route");
    const body = (over: object) => ({ firstName: "Asha", lastName: "Verma", gender: "Female", dateOfBirth: "2016-05-14", address: { line1: "12 MG Road", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" }, previousSchool: { name: "Little Flower School" }, classId: s.c1, sectionId: null, guardians: [{ name: "Ravi", relation: "Father", isPrimary: true, mobile: "9811111111" }], ...over });
    const post = (over: object) => request(app).post("/api/v1/students").set(auth(s.token)).send(body(over));

    expect((await post({ busRouteId: theirs.route, busStop: "Arera Colony" })).status).toBe(404);
    const stop = await post({ busRouteId: mine.route, busStop: "Nowhere" });
    expect(stop.status).toBe(400);
    expect(stop.body.code).toBe("STOP_NOT_FOUND");
    await request(app).patch(`${transport}/routes/${mine.route}`).set(auth(s.token)).send({ isActive: false });
    expect((await post({ busRouteId: mine.route, busStop: "Arera Colony" })).status).toBe(409);
    expect((await request(app).get("/api/v1/students").set(auth(s.token))).body.data.total ?? 0).toBe(0);
  });

  it("lists the open routes with their bus and stops for the form, to a person who may add students", async () => {
    const s = await feeSchool();
    const r = await withRoute(s.token);
    await withRoute(s.token, "Closed one").then(async (c) => request(app).patch(`${transport}/routes/${c.route}`).set(auth(s.token)).send({ isActive: false }));
    const res = await request(app).get("/api/v1/students/bus-choices").set(auth(s.token));
    expect(res.status).toBe(200);
    expect(res.body.data.items).toEqual([{ id: r.route, name: "Arera Colony to School", vehicle: "BUS 1", stops: ["Arera Colony", "Shahpura"] }]);
    expect((await request(app).get("/api/v1/students/bus-choices")).status).toBe(401);
  });
});

describe("a bus without a boarding stop (2026-12-15, owner: the person knows the route; the school tells the family where the bus stops)", () => {
  it("admits a child on a route with no stop, and the child is on the route with the stop left empty", async () => {
    const s = await feeSchool();
    const r = await withRoute(s.token);
    const asha = await admit(s.token, s.c1, "Asha", undefined, { busRouteId: r.route });
    expect(await riders(s.token, r.route)).toMatchObject([{ studentId: asha.id, stopName: "" }]);
    const page = (await student(s.token, asha.id)).body.data;
    expect(page.bus).toEqual({ routeId: r.route, routeName: "Arera Colony to School", stop: "", vehicle: "BUS 1" });
    expect(page.transportRoute).toBe("Arera Colony to School");
  });

  it("gives a child already in the school a route with no stop; a stop that is sent is still checked", async () => {
    const s = await feeSchool();
    const r = await withRoute(s.token);
    const asha = await admit(s.token, s.c1, "Asha");
    const given = await request(app).patch(`/api/v1/students/${asha.id}`).set(auth(s.token)).send({ busRouteId: r.route });
    expect(given.status, JSON.stringify(given.body)).toBe(200);
    expect(given.body.data.bus).toMatchObject({ routeName: "Arera Colony to School", stop: "" });
    const wrong = await request(app).patch(`/api/v1/students/${asha.id}`).set(auth(s.token)).send({ busRouteId: r.route, busStop: "Nowhere" });
    expect(wrong.body.code).toBe("STOP_NOT_FOUND");
  });
});

describe("giving a student already in the school a bus, changing it and taking it off", () => {
  const patch = (token: string, id: string, body: object) => request(app).patch(`/api/v1/students/${id}`).set(auth(token)).send(body);

  it("puts the child on a route, moves them to another and takes them off; the student's page says which bus", async () => {
    const s = await feeSchool();
    const a = await withRoute(s.token);
    const b = await withRoute(s.token, "Kolar Road to School");
    const asha = await admit(s.token, s.c1, "Asha");
    expect((await student(s.token, asha.id)).body.data.bus).toBeNull();

    const given = await patch(s.token, asha.id, { busRouteId: a.route, busStop: "Shahpura" });
    expect(given.status, JSON.stringify(given.body)).toBe(200);
    expect(given.body.data.bus).toEqual({ routeId: a.route, routeName: "Arera Colony to School", stop: "Shahpura", vehicle: "BUS 1" });
    expect(given.body.data).toMatchObject({ transportRoute: "Arera Colony to School", transportStop: "Shahpura" });
    expect(await riders(s.token, a.route)).toMatchObject([{ studentId: asha.id, stopName: "Shahpura" }]);

    // Another route: a child has one bus.
    const moved = await patch(s.token, asha.id, { busRouteId: b.route, busStop: "Arera Colony" });
    expect(moved.body.data.bus).toMatchObject({ routeName: "Kolar Road to School", stop: "Arera Colony", vehicle: "BUS 2" });
    expect(await riders(s.token, a.route)).toEqual([]);

    // Taken off: no bus, and the words on the student go too.
    const off = await patch(s.token, asha.id, { busRouteId: null, busStop: null });
    expect(off.body.data.bus).toBeNull();
    expect(off.body.data.transportRoute).toBeNull();
    expect(await riders(s.token, b.route)).toEqual([]);
  });

  it("refuses a route that is not the school's, an unknown stop, a closed route and a route without its stop, and changes nothing then", async () => {
    const s = await feeSchool();
    const other = await feeSchool("Green Valley School");
    const mine = await withRoute(s.token);
    const theirs = await withRoute(other.token, "Their route");
    const asha = await admit(s.token, s.c1, "Asha", undefined, { busRouteId: mine.route, busStop: "Arera Colony" });

    expect((await patch(s.token, asha.id, { busRouteId: theirs.route, busStop: "Arera Colony" })).status).toBe(404);
    expect((await patch(s.token, asha.id, { busRouteId: mine.route, busStop: "Nowhere" })).body.code).toBe("STOP_NOT_FOUND");
    await request(app).patch(`${transport}/routes/${mine.route}`).set(auth(s.token)).send({ isActive: false });
    expect((await patch(s.token, asha.id, { busRouteId: mine.route, busStop: "Shahpura" })).status).toBe(409);
    expect(await riders(s.token, mine.route)).toMatchObject([{ studentId: asha.id, stopName: "Arera Colony" }]);
  });
});
