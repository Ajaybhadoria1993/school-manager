import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { acceptLoginInvite, emailOf, postStaff } from "../../../test/logins";
import { addColleague, createSchool } from "../../../test/schools";
import { DEFAULT_PERMISSIONS } from "../../permissions/constants";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { paperOf } from "../services/transport.service";

const api = "/api/v1/transport";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const get = (token: string, path: string) => request(app).get(`${api}${path}`).set(auth(token));
const send = (method: "post" | "put" | "patch" | "delete", token: string, path: string, body: object = {}) => request(app)[method](`${api}${path}`).set(auth(token)).send(body);
const details = (res: request.Response) => res.body.details as { path: string; message: string }[];

const shift = (days: number) => {
  const d = new Date(`${todayInIndia()}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const BUS = { number: "Bus 1", registrationNumber: "MP09 AB 1234", type: "bus", seats: 40, model: "Tata Starbus", insuranceExpiry: shift(200), fitnessExpiry: shift(10), pollutionExpiry: shift(-3), permitExpiry: null };
const RAMESH = { name: "Ramesh Yadav", role: "driver", mobile: "9876543210", licenseNumber: "mp0920110012345", licenseExpiry: shift(400) };
const SUNITA = { name: "Sunita Bai", role: "attendant", mobile: "9876543211" };

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("how a paper stands", () => {
  it("not given, ended, ending within a month, and fine", () => {
    const today = "2026-11-10";
    expect(paperOf("k", "Insurance", null, today)).toMatchObject({ status: "missing", daysLeft: null });
    expect(paperOf("k", "Insurance", "2026-11-09", today)).toMatchObject({ status: "expired", daysLeft: -1 });
    expect(paperOf("k", "Insurance", "2026-11-10", today)).toMatchObject({ status: "soon", daysLeft: 0 });
    expect(paperOf("k", "Insurance", "2026-12-10", today)).toMatchObject({ status: "soon", daysLeft: 30 });
    expect(paperOf("k", "Insurance", "2026-12-11", today)).toMatchObject({ status: "ok", daysLeft: 31 });
  });
});

describe("vehicles", () => {
  it("adds a vehicle with its papers, lists it with how each stands today, and finds it by its plate or number", async () => {
    const s = await createSchool("Sunrise Public School");
    const made = await send("post", s.token, "/vehicles", BUS);
    expect(made.status).toBe(201);
    expect(made.body.data).toMatchObject({ number: "Bus 1", registrationNumber: "MP09 AB 1234", typeLabel: "Bus", seats: 40, isActive: true, routes: [] });
    expect(made.body.data.papers.map((p: { key: string; status: string }) => [p.key, p.status])).toEqual([
      ["insuranceExpiry", "ok"],
      ["fitnessExpiry", "soon"],
      ["pollutionExpiry", "expired"],
      ["permitExpiry", "missing"],
    ]);
    expect((await get(s.token, "/vehicles")).body.data.items).toHaveLength(1);
    expect((await get(s.token, "/vehicles?search=ab%201234")).body.data.items).toHaveLength(1);
    expect((await get(s.token, "/vehicles?search=starbus")).body.data.items).toHaveLength(1);
    expect((await get(s.token, "/vehicles?search=nothing")).body.data.items).toHaveLength(0);
  });

  it("one plate and one number once in a school, however they are spaced or cased", async () => {
    const s = await createSchool("Sunrise Public School");
    await send("post", s.token, "/vehicles", BUS);
    const samePlate = await send("post", s.token, "/vehicles", { ...BUS, number: "Bus 2", registrationNumber: "mp09ab1234" });
    expect(samePlate.status).toBe(409);
    expect(samePlate.body.code).toBe("PLATE_TAKEN");
    const sameNumber = await send("post", s.token, "/vehicles", { ...BUS, number: "bus  1", registrationNumber: "MP09 CD 5678" });
    expect(sameNumber.status).toBe(409);
    expect(sameNumber.body.code).toBe("VEHICLE_NUMBER_TAKEN");
    // Another school may use them.
    const other = await createSchool("Moonrise Public School");
    expect((await send("post", other.token, "/vehicles", BUS)).status).toBe(201);
  });

  it("says what is wrong with each box", async () => {
    const s = await createSchool("Sunrise Public School");
    const res = await send("post", s.token, "/vehicles", { number: "", registrationNumber: "12", seats: 0, type: "rocket", insuranceExpiry: "2027-02-31" });
    expect(res.status).toBe(400);
    const paths = details(res).map((d) => d.path);
    for (const path of ["number", "registrationNumber", "seats", "type", "insuranceExpiry"]) expect(paths, path).toContain(path);
  });

  it("changes a vehicle, makes it inactive (it leaves the active list), and keeps one plate when it is changed to another's", async () => {
    const s = await createSchool("Sunrise Public School");
    const one = (await send("post", s.token, "/vehicles", BUS)).body.data;
    await send("post", s.token, "/vehicles", { ...BUS, number: "Bus 2", registrationNumber: "MP09 CD 5678" });
    const changed = await send("patch", s.token, `/vehicles/${one.id}`, { seats: 45, insuranceExpiry: shift(-1) });
    expect(changed.body.data).toMatchObject({ seats: 45 });
    expect(changed.body.data.papers[0].status).toBe("expired");
    expect((await send("patch", s.token, `/vehicles/${one.id}`, { registrationNumber: "MP09 CD 5678" })).status).toBe(409);
    expect((await send("patch", s.token, `/vehicles/${one.id}`, {})).status).toBe(400);
    await send("patch", s.token, `/vehicles/${one.id}`, { isActive: false });
    expect((await get(s.token, "/vehicles")).body.data.items).toHaveLength(1);
    expect((await get(s.token, "/vehicles?status=all")).body.data.items).toHaveLength(2);
    expect((await send("patch", s.token, "/vehicles/6af2b7c87fdf3025aeb6d521", { seats: 3 })).status).toBe(404);
  });
});

describe("a vehicle's driver (2026-12-15): each vehicle has its own, and one driver is on one vehicle at a time", () => {
  const BUS2 = { ...BUS, number: "Bus 2", registrationNumber: "MP09 CD 5678" };
  async function twoDrivers(token: string) {
    const ramesh = (await send("post", token, "/drivers", RAMESH)).body.data.id as string;
    const mohan = (await send("post", token, "/drivers", { ...RAMESH, name: "Mohan Lal", mobile: "9811122233", licenseNumber: null, licenseExpiry: null })).body.data.id as string;
    return { ramesh, mohan };
  }

  it("a vehicle is added with its driver; the vehicle list and the driver list each say who is with whom", async () => {
    const s = await createSchool("Sunrise Public School");
    const d = await twoDrivers(s.token);
    const made = await send("post", s.token, "/vehicles", { ...BUS, driverId: d.ramesh });
    expect(made.status, JSON.stringify(made.body).slice(0, 300)).toBe(201);
    expect(made.body.data).toMatchObject({ driverId: d.ramesh, driver: { id: d.ramesh, name: "Ramesh Yadav", mobile: "9876543210" } });
    const second = await send("post", s.token, "/vehicles", { ...BUS2, driverId: d.mohan });
    expect(second.body.data.driver.name).toBe("Mohan Lal");
    expect((await get(s.token, "/vehicles")).body.data.items.map((v: { number: string; driver: { name: string } }) => [v.number, v.driver.name])).toEqual([["Bus 1", "Ramesh Yadav"], ["Bus 2", "Mohan Lal"]]);
    expect((await get(s.token, "/drivers")).body.data.items.map((p: { name: string; vehicle: { number: string } }) => [p.name, p.vehicle.number])).toEqual([["Mohan Lal", "Bus 2"], ["Ramesh Yadav", "Bus 1"]]);
    // A vehicle may be added before its driver is known.
    const none = await send("post", s.token, "/vehicles", { ...BUS, number: "Bus 3", registrationNumber: "MP09 EF 9999" });
    expect(none.body.data).toMatchObject({ driverId: null, driver: null });
    expect((await send("post", s.token, "/vehicles", { ...BUS, number: "Bus 4", registrationNumber: "MP09 GH 1111", driverId: "" })).body.data.driver).toBeNull();
  });

  it("one driver on one vehicle only: a second vehicle (added or changed) is refused and says which vehicle has them; nothing is left behind", async () => {
    const s = await createSchool("Sunrise Public School");
    const d = await twoDrivers(s.token);
    await send("post", s.token, "/vehicles", { ...BUS, driverId: d.ramesh });
    const again = await send("post", s.token, "/vehicles", { ...BUS2, driverId: d.ramesh });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("DRIVER_ON_ANOTHER_VEHICLE");
    expect(details(again)).toEqual([expect.objectContaining({ path: "driverId", message: "Ramesh Yadav is already the driver of Bus 1" })]);
    expect((await get(s.token, "/vehicles?status=all")).body.data.items).toHaveLength(1);
    const two = (await send("post", s.token, "/vehicles", { ...BUS2, driverId: d.mohan })).body.data;
    const moved = await send("patch", s.token, `/vehicles/${two.id}`, { driverId: d.ramesh });
    expect(moved.status).toBe(409);
    expect(moved.body.code).toBe("DRIVER_ON_ANOTHER_VEHICLE");
    expect((await get(s.token, "/vehicles")).body.data.items[1].driver.name).toBe("Mohan Lal");
    // Saving a vehicle with the driver it already has is not a clash.
    expect((await send("patch", s.token, `/vehicles/${two.id}`, { driverId: d.mohan, seats: 30 })).status).toBe(200);
  });

  it("a driver is freed by taking them off (driverId empty), then another vehicle may take them", async () => {
    const s = await createSchool("Sunrise Public School");
    const d = await twoDrivers(s.token);
    const one = (await send("post", s.token, "/vehicles", { ...BUS, driverId: d.ramesh })).body.data;
    const two = (await send("post", s.token, "/vehicles", BUS2)).body.data;
    expect((await send("patch", s.token, `/vehicles/${one.id}`, { driverId: null })).body.data.driver).toBeNull();
    expect((await send("patch", s.token, `/vehicles/${two.id}`, { driverId: d.ramesh })).body.data.driver.name).toBe("Ramesh Yadav");
    // Left out of a change, the driver stays.
    expect((await send("patch", s.token, `/vehicles/${two.id}`, { seats: 20 })).body.data.driver.name).toBe("Ramesh Yadav");
  });

  it("only a working driver of the school can be chosen: not an attendant, not another school's, not someone inactive", async () => {
    const s = await createSchool("Sunrise Public School");
    const other = await createSchool("Moonrise Public School");
    const attendant = (await send("post", s.token, "/drivers", SUNITA)).body.data.id as string;
    const stranger = (await send("post", other.token, "/drivers", RAMESH)).body.data.id as string;
    const left = (await send("post", s.token, "/drivers", { ...RAMESH, name: "Old Driver", mobile: "9811100000" })).body.data.id as string;
    await send("patch", s.token, `/drivers/${left}`, { isActive: false });
    for (const driverId of [attendant, stranger, left, "6af2b7c87fdf3025aeb6d521"]) {
      const res = await send("post", s.token, "/vehicles", { ...BUS, driverId });
      expect(res.status, driverId).toBe(400);
      expect(details(res).map((x) => x.path), driverId).toContain("driverId");
    }
    expect((await get(s.token, "/vehicles?status=all")).body.data.items).toHaveLength(0);
  });

  it("a vehicle made inactive frees its driver; a driver made inactive frees the vehicle; a driver on a vehicle is not deleted", async () => {
    const s = await createSchool("Sunrise Public School");
    const d = await twoDrivers(s.token);
    const one = (await send("post", s.token, "/vehicles", { ...BUS, driverId: d.ramesh })).body.data;
    const two = (await send("post", s.token, "/vehicles", { ...BUS2, driverId: d.mohan })).body.data;
    const del = await send("delete", s.token, `/drivers/${d.ramesh}`);
    expect(del.status).toBe(409);
    expect(del.body.code).toBe("CREW_IN_USE");

    await send("patch", s.token, `/vehicles/${one.id}`, { isActive: false });
    expect((await get(s.token, "/vehicles?status=inactive")).body.data.items[0].driver).toBeNull();
    expect((await get(s.token, "/drivers")).body.data.items.find((p: { name: string }) => p.name === "Ramesh Yadav").vehicle).toBeNull();

    await send("patch", s.token, `/drivers/${d.mohan}`, { isActive: false });
    expect((await get(s.token, "/vehicles")).body.data.items.find((v: { id: string }) => v.id === two.id).driver).toBeNull();
  });
});

describe("drivers and attendants", () => {
  it("adds a driver with the licence and an attendant; a mobile is written the usual ways and kept as 10 digits", async () => {
    const s = await createSchool("Sunrise Public School");
    const driver = await send("post", s.token, "/drivers", { ...RAMESH, mobile: "+91 98765-43210" });
    expect(driver.status).toBe(201);
    expect(driver.body.data).toMatchObject({ name: "Ramesh Yadav", mobile: "9876543210", licenseNumber: "MP0920110012345", role: "driver" });
    expect(driver.body.data.license).toMatchObject({ status: "ok", label: "Licence" });
    const attendant = await send("post", s.token, "/drivers", SUNITA);
    expect(attendant.body.data.license).toBeNull();
    expect((await get(s.token, "/drivers?role=attendant")).body.data.items.map((p: { name: string }) => p.name)).toEqual(["Sunita Bai"]);
    expect((await get(s.token, "/drivers?search=mp0920")).body.data.items).toHaveLength(1);
  });

  it("a driver keeps the 8 details the school asks: name, mobile, email, alternate number, licence, licence valid till, joined on, address", async () => {
    const s = await createSchool("Sunrise Public School");
    const made = await send("post", s.token, "/drivers", {
      ...RAMESH,
      email: "  Ramesh.Yadav@Example.COM ",
      emergencyMobile: "+91 98111-22233",
      joiningDate: "2024-04-01",
      address: "  12, Arera   Colony, Bhopal ",
    });
    expect(made.status).toBe(201);
    expect(made.body.data).toMatchObject({
      name: "Ramesh Yadav",
      mobile: "9876543210",
      email: "ramesh.yadav@example.com",
      emergencyMobile: "9811122233",
      licenseNumber: "MP0920110012345",
      licenseExpiry: shift(400),
      joiningDate: "2024-04-01",
      address: "12, Arera Colony, Bhopal",
    });
    // The email is looked up like the name and the mobile.
    expect((await get(s.token, "/drivers?search=ramesh.yadav@example")).body.data.items).toHaveLength(1);
    // Left empty it is none (null). Once given it is never changed (see "once given" below).
    const plain = await send("post", s.token, "/drivers", { ...SUNITA, email: "" });
    expect(plain.body.data.email).toBeNull();
    // A wrong email says so under its box.
    const bad = await send("post", s.token, "/drivers", { ...SUNITA, mobile: "9811100000", email: "not-an-email" });
    expect(bad.status).toBe(400);
    expect(details(bad).map((d) => d.path)).toContain("email");
  });

  it("a driver added with the app login box ticked needs an email, and the invitation goes to it; they set the password and sign in", async () => {
    const s = await createSchool("Sunrise Public School");
    // Ticked, no email: refused under the email box, nothing is made.
    const noEmail = await send("post", s.token, "/drivers", { ...RAMESH, giveLogin: true });
    expect(noEmail.status).toBe(400);
    expect(details(noEmail)).toEqual(expect.arrayContaining([expect.objectContaining({ path: "email", message: "Enter the email: the login invitation is sent to it" })]));
    expect((await get(s.token, "/drivers?status=all")).body.data.items).toHaveLength(0);
    // An attendant has no app login.
    const attendant = await send("post", s.token, "/drivers", { ...SUNITA, email: "sunita@mail.test", giveLogin: true });
    expect(attendant.status).toBe(400);
    expect(details(attendant).map((d) => d.path)).toContain("giveLogin");

    const made = await send("post", s.token, "/drivers", { ...RAMESH, email: "Ramesh.Login@Mail.test", giveLogin: true });
    expect(made.status, JSON.stringify(made.body).slice(0, 300)).toBe(201);
    expect(made.body.data).toMatchObject({ email: "ramesh.login@mail.test", appLogin: { state: "invited", email: "ramesh.login@mail.test" } });
    expect(made.body.data.invite).toMatchObject({ email: "ramesh.login@mail.test" });
    // The driver is on the school's staff, post Driver, and the list says the invitation waits.
    expect((await get(s.token, "/drivers")).body.data.items[0].appLogin.state).toBe("invited");
    const staff = await request(app).get("/api/v1/staff/members").set(auth(s.token));
    expect(staff.body.data.items.map((m: { name: string; role: string }) => [m.name, m.role])).toEqual([["Ramesh Yadav", "driver"]]);
    // They choose the password from the link and sign in.
    expect((await acceptLoginInvite(made.body.data.invite.devInviteLink, "Chosen#123")).status).toBe(200);
    const session = await request(app).post("/api/v1/auth/login").send({ identifier: "ramesh.login@mail.test", password: "Chosen#123" });
    expect(session.status).toBe(200);
    expect((await get(s.token, "/drivers")).body.data.items[0].appLogin.state).toBe("active");

    // An email that is already someone's login: the driver is not left behind half made.
    const again = await send("post", s.token, "/drivers", { ...SUNITA, role: "driver", email: "ramesh.login@mail.test", giveLogin: true });
    expect(again.status).toBeGreaterThanOrEqual(400);
    expect((await get(s.token, "/drivers?status=all")).body.data.items.map((p: { name: string }) => p.name)).toEqual(["Ramesh Yadav"]);
  });

  it("a driver's email, once given, is never changed; a driver without one may be given it once", async () => {
    const s = await createSchool("Sunrise Public School");
    const driver = (await send("post", s.token, "/drivers", { ...RAMESH, email: "ramesh@mail.test" })).body.data;
    // The same email again, or other boxes changed, is fine.
    expect((await send("patch", s.token, `/drivers/${driver.id}`, { email: "Ramesh@Mail.test", address: "Arera Colony" })).status).toBe(200);
    for (const email of ["other@mail.test", ""]) {
      const res = await send("patch", s.token, `/drivers/${driver.id}`, { email });
      expect(res.status, email).toBe(400);
      expect(details(res)).toEqual(expect.arrayContaining([expect.objectContaining({ path: "email", message: "The email cannot be changed once it is given" })]));
    }
    expect((await get(s.token, "/drivers")).body.data.items[0].email).toBe("ramesh@mail.test");
    // No email yet: it can be given, and then it stays.
    const plain = (await send("post", s.token, "/drivers", SUNITA)).body.data;
    expect((await send("patch", s.token, `/drivers/${plain.id}`, { email: "sunita@mail.test" })).body.data.email).toBe("sunita@mail.test");
    expect((await send("patch", s.token, `/drivers/${plain.id}`, { email: "sunita2@mail.test" })).status).toBe(400);
  });

  it("a driver whose staff login already has an email cannot be given another one", async () => {
    const s = await createSchool("Sunrise Public School");
    await postStaff(s.token, { name: "Ramesh Yadav", role: "driver", mobile: RAMESH.mobile, email: "login@mail.test" });
    const driver = (await send("post", s.token, "/drivers", RAMESH)).body.data;
    expect((await send("patch", s.token, `/drivers/${driver.id}`, { email: "someone.else@mail.test" })).status).toBe(400);
    expect((await send("patch", s.token, `/drivers/${driver.id}`, { email: "login@mail.test" })).status).toBe(200);
  });

  it("a driver who leaves the school is made inactive (and active again); an inactive driver is not in the active list", async () => {
    const s = await createSchool("Sunrise Public School");
    const driver = (await send("post", s.token, "/drivers", RAMESH)).body.data;
    expect((await send("patch", s.token, `/drivers/${driver.id}`, { isActive: false })).body.data.isActive).toBe(false);
    expect((await get(s.token, "/drivers")).body.data.items).toHaveLength(0);
    expect((await get(s.token, "/drivers?status=inactive")).body.data.items).toHaveLength(1);
    expect((await send("patch", s.token, `/drivers/${driver.id}`, { isActive: true })).body.data.isActive).toBe(true);
  });

  it("only a person who may add staff can tick the app login box", async () => {
    const s = await createSchool("Sunrise Public School");
    const password = "Bus@Route1";
    await postStaff(s.token, { name: "Vikram Joshi", role: "transport", login: { username: "vikram_transport", password } });
    const manager = (await request(app).post("/api/v1/auth/login").send({ identifier: emailOf("vikram_transport"), password })).body.data.accessToken as string;
    // The Transport manager may manage transport, but a login is a staff record: that needs "add staff".
    const res = await send("post", manager, "/drivers", { ...RAMESH, email: "r@mail.test", giveLogin: true });
    expect(res.status).toBe(403);
    expect((await get(manager, "/drivers?status=all")).body.data.items).toHaveLength(0);
    expect((await send("post", manager, "/drivers", { ...RAMESH, email: "r@mail.test" })).status).toBe(201);
  });

  it("one person per mobile number in a school; a wrong number says so", async () => {
    const s = await createSchool("Sunrise Public School");
    await send("post", s.token, "/drivers", RAMESH);
    const again = await send("post", s.token, "/drivers", { ...SUNITA, mobile: "98765 43210" });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("CREW_MOBILE_TAKEN");
    const bad = await send("post", s.token, "/drivers", { ...SUNITA, mobile: "12345", emergencyMobile: "999" });
    expect(bad.status).toBe(400);
    expect(details(bad).map((d) => d.path)).toEqual(expect.arrayContaining(["mobile", "emergencyMobile"]));
    // 10 digits, but not starting with 6, 7, 8 or 9: refused too, for the mobile and the alternate number.
    const five = await send("post", s.token, "/drivers", { ...SUNITA, mobile: "5876543210", emergencyMobile: "1234567890" });
    expect(five.status).toBe(400);
    expect(details(five).map((d) => d.path)).toEqual(expect.arrayContaining(["mobile", "emergencyMobile"]));
  });
});

describe("routes", () => {
  async function team(token: string, mobiles = [RAMESH.mobile, SUNITA.mobile]) {
    const vehicle = (await send("post", token, "/vehicles", BUS)).body.data.id as string;
    const driver = (await send("post", token, "/drivers", { ...RAMESH, mobile: mobiles[0] })).body.data.id as string;
    const attendant = (await send("post", token, "/drivers", { ...SUNITA, mobile: mobiles[1] })).body.data.id as string;
    // A bus has its own driver; a route has none of its own.
    await send("patch", token, `/vehicles/${vehicle}`, { driverId: driver });
    return { vehicle, driver, attendant };
  }
  const STOPS = [
    { name: "Arera Colony", pickupTime: "07:10", dropTime: "14:40", fee: 800 },
    { name: "Shahpura", pickupTime: "07:25", dropTime: "14:25", fee: 700 },
    { name: "School gate", pickupTime: null, dropTime: null, fee: null },
  ];

  it("makes a route from one place to another with its bus, attendant, times and stops in order; the driver is the bus's driver", async () => {
    const s = await createSchool("Sunrise Public School");
    const t = await team(s.token);
    const made = await send("post", s.token, "/routes", { from: "Arera Colony", to: "School", vehicleId: t.vehicle, attendantId: t.attendant, morningStart: "07:00", afternoonStart: "14:30", stops: STOPS });
    expect(made.status).toBe(201);
    expect(made.body.data).toMatchObject({
      name: "Arera Colony to School",
      from: "Arera Colony",
      to: "School",
      cover: null,
      vehicle: { number: "Bus 1", registrationNumber: "MP09 AB 1234", seats: 40 },
      driver: { name: "Ramesh Yadav", mobile: "9876543210" },
      attendant: { name: "Sunita Bai" },
      morningStart: "07:00",
      afternoonStart: "14:30",
    });
    expect(made.body.data.stops.map((x: { name: string }) => x.name)).toEqual(["Arera Colony", "Shahpura", "School gate"]);
    expect(made.body.data.stops[1]).toMatchObject({ pickupTime: "07:25", dropTime: "14:25", fee: 700 });
    // A stop with no fee typed has none (null), not 0; a fee of 0 is kept as 0.
    expect(made.body.data.stops[2].fee).toBeNull();
    const blank = await send("post", s.token, "/routes", { name: "Route 9", stops: [{ name: "A", fee: "" }, { name: "B", fee: "0" }, { name: "C", fee: "650" }] });
    expect(blank.body.data.stops.map((x: { fee: number | null }) => x.fee)).toEqual([null, 0, 650]);
    // The vehicle and the people say which route they run.
    expect((await get(s.token, "/vehicles")).body.data.items[0].routes).toEqual(["Arera Colony to School"]);
    expect((await get(s.token, "/drivers")).body.data.items.every((p: { routes: string[] }) => p.routes.length === 1)).toBe(true);
    // A stop can be found.
    expect((await get(s.token, "/routes?search=shahpura")).body.data.items).toHaveLength(1);
    expect((await get(s.token, "/routes?search=nowhere")).body.data.items).toHaveLength(0);
  });

  it("only the school's own vehicle and people, and a driver must be a driver", async () => {
    const s = await createSchool("Sunrise Public School");
    const other = await createSchool("Moonrise Public School");
    const mine = await team(s.token);
    const theirs = await team(other.token, ["9876500001", "9876500002"]);
    const stolen = await send("post", s.token, "/routes", { name: "R", vehicleId: theirs.vehicle });
    expect(stolen.status).toBe(400);
    expect(stolen.body.code).toBe("TEAM_NOT_FOUND");
    const swapped = await send("post", s.token, "/routes", { name: "R", attendantId: mine.driver });
    expect(swapped.status).toBe(400);
    expect(details(swapped).map((d) => d.path)).toEqual(expect.arrayContaining(["attendantId"]));
  });

  it("checks the times and the fee, one name per route, and changes a route's stops", async () => {
    const s = await createSchool("Sunrise Public School");
    const bad = await send("post", s.token, "/routes", { name: "R", morningStart: "25:00", stops: [{ name: "A", pickupTime: "7.30", fee: -5 }] });
    expect(bad.status).toBe(400);
    const made = (await send("post", s.token, "/routes", { name: "Route 2", stops: [{ name: "A" }] })).body.data;
    expect((await send("post", s.token, "/routes", { name: "route  2" })).status).toBe(409);
    const changed = await send("patch", s.token, `/routes/${made.id}`, { stops: [{ name: "B", pickupTime: "07:00" }, { name: "A" }], morningStart: "06:50" });
    expect(changed.body.data.stops.map((x: { name: string }) => x.name)).toEqual(["B", "A"]);
    expect(changed.body.data.morningStart).toBe("06:50");
    // Taking the vehicle off: null.
    const t = await team(s.token);
    await send("patch", s.token, `/routes/${made.id}`, { vehicleId: t.vehicle });
    expect((await send("patch", s.token, `/routes/${made.id}`, { vehicleId: null })).body.data.vehicle).toBeNull();
  });

  it("a route needs a From and a To (or a name), its name is 'From to To', one name per route, and changing a place changes the name", async () => {
    const s = await createSchool("Sunrise Public School");
    const t = await team(s.token);
    const none = await send("post", s.token, "/routes", { stops: [], vehicleId: t.vehicle });
    expect(none.status).toBe(400);
    expect(details(none).map((d) => [d.path, d.message])).toEqual(expect.arrayContaining([["from", "Enter the place the route starts from"], ["to", "Enter the place the route goes to"]]));
    expect((await send("post", s.token, "/routes", { from: "Arera", vehicleId: t.vehicle })).status).toBe(400);
    const made = (await send("post", s.token, "/routes", { from: "  Arera   Colony ", to: "Shahpura", vehicleId: t.vehicle })).body.data;
    expect(made).toMatchObject({ name: "Arera Colony to Shahpura", from: "Arera Colony", to: "Shahpura" });
    const again = await send("post", s.token, "/routes", { from: "arera colony", to: "SHAHPURA", vehicleId: t.vehicle });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("ROUTE_NAME_TAKEN");
    const moved = await send("patch", s.token, `/routes/${made.id}`, { to: "Kolar" });
    expect(moved.body.data).toMatchObject({ name: "Arera Colony to Kolar", from: "Arera Colony", to: "Kolar" });
  });

  it("a new route needs its vehicle (an older route with only a name does not)", async () => {
    const s = await createSchool("Sunrise Public School");
    const none = await send("post", s.token, "/routes", { from: "A", to: "B" });
    expect(none.status).toBe(400);
    expect(details(none)).toEqual(expect.arrayContaining([{ path: "vehicleId", message: "Choose the vehicle" }]));
    const t = await team(s.token);
    const made = (await send("post", s.token, "/routes", { from: "A", to: "B", vehicleId: t.vehicle })).body.data;
    const off = await send("patch", s.token, `/routes/${made.id}`, { vehicleId: null });
    expect(off.status).toBe(400);
    expect(details(off).map((d) => d.path)).toContain("vehicleId");
    expect((await send("post", s.token, "/routes", { name: "Old route" })).status).toBe(201);
  });

  it("a driver chosen with the route goes to the bus when the bus has none; a bus with another driver, or a driver on another bus, is refused", async () => {
    const s = await createSchool("Sunrise Public School");
    const t = await team(s.token); // Bus 1 with Ramesh
    const bare = (await send("post", s.token, "/vehicles", { ...BUS, number: "Bus 2", registrationNumber: "MP09 AB 2222" })).body.data.id as string;
    const spare = (await send("post", s.token, "/drivers", { ...RAMESH, name: "Mohan Lal", mobile: "9876500003" })).body.data.id as string;
    // Bus 1 has Ramesh: another driver is not put over him (that is Change driver); naming Ramesh again is fine.
    const over = await send("post", s.token, "/routes", { from: "A", to: "B", vehicleId: t.vehicle, driverId: spare });
    expect(over.status).toBe(409);
    expect(over.body.code).toBe("VEHICLE_HAS_DRIVER");
    expect((await send("post", s.token, "/routes", { from: "A", to: "B", vehicleId: t.vehicle, driverId: t.driver })).status).toBe(201);
    // Ramesh is on Bus 1, so Bus 2 cannot take him.
    const taken = await send("post", s.token, "/routes", { from: "C", to: "D", vehicleId: bare, driverId: t.driver });
    expect(taken.status).toBe(409);
    expect(taken.body.code).toBe("DRIVER_ON_ANOTHER_VEHICLE");
    // Not a driver of the school: refused, and nothing was made.
    expect((await send("post", s.token, "/routes", { from: "C", to: "D", vehicleId: bare, driverId: t.attendant })).status).toBe(400);
    expect((await get(s.token, "/routes")).body.data.items).toHaveLength(1);
    // A route name already taken leaves the bus without the driver too.
    await send("post", s.token, "/routes", { from: "C", to: "D", vehicleId: bare });
    const clash = await send("post", s.token, "/routes", { from: "C", to: "D", vehicleId: bare, driverId: spare });
    expect(clash.status).toBe(409);
    expect((await get(s.token, "/vehicles")).body.data.items.find((v: { id: string }) => v.id === bare).driver).toBeNull();
    // Free driver, bus with none: the bus gets him, and the route shows him.
    const made = await send("post", s.token, "/routes", { from: "E", to: "F", vehicleId: bare, driverId: spare });
    expect(made.status).toBe(201);
    expect(made.body.data.driver).toMatchObject({ name: "Mohan Lal" });
    expect((await get(s.token, "/vehicles")).body.data.items.find((v: { id: string }) => v.id === bare).driver).toMatchObject({ name: "Mohan Lal" });
  });

  it("changing a route can give a driver to its bus that has none; a route with no bus cannot take one", async () => {
    const s = await createSchool("Sunrise Public School");
    const bare = (await send("post", s.token, "/vehicles", BUS)).body.data.id as string;
    const spare = (await send("post", s.token, "/drivers", { ...RAMESH, mobile: "9876500003" })).body.data.id as string;
    const route = (await send("post", s.token, "/routes", { from: "A", to: "B", vehicleId: bare })).body.data;
    const done = await send("patch", s.token, `/routes/${route.id}`, { driverId: spare });
    expect(done.status).toBe(200);
    expect(done.body.data.driver).toMatchObject({ name: "Ramesh Yadav" });
    const old = (await send("post", s.token, "/routes", { name: "Old route" })).body.data;
    const none = await send("patch", s.token, `/routes/${old.id}`, { driverId: spare });
    expect(none.status).toBe(400);
    expect(details(none).map((d) => d.path)).toContain("driverId");
  });

  it("the route's driver is its bus's driver; a route with no bus or a bus with no driver has none", async () => {
    const s = await createSchool("Sunrise Public School");
    const t = await team(s.token);
    const bare = (await send("post", s.token, "/vehicles", { ...BUS, number: "Bus 2", registrationNumber: "MP09 AB 2222" })).body.data.id as string;
    const withDriver = (await send("post", s.token, "/routes", { from: "A", to: "B", vehicleId: t.vehicle })).body.data;
    const withoutDriver = (await send("post", s.token, "/routes", { from: "C", to: "D", vehicleId: bare })).body.data;
    const noBus = (await send("post", s.token, "/routes", { name: "Old route" })).body.data; // a route made before a vehicle was needed
    expect(withDriver.driver).toMatchObject({ name: "Ramesh Yadav", mobile: "9876543210" });
    expect(withoutDriver.driver).toBeNull();
    expect(noBus.driver).toBeNull();
    expect((await get(s.token, "/summary")).body.data.routes).toMatchObject({ total: 3, withoutDriver: 2 });
    // The driver's own list says which routes they run (the routes of their bus).
    const drivers = (await get(s.token, "/drivers")).body.data.items as { id: string; routes: string[] }[];
    expect(drivers.find((d) => d.id === t.driver)!.routes).toEqual(["A to B"]);
  });

  it("only today: any working driver can cover a bus for one day, with or without a reason; the permanent driver stays", async () => {
    const s = await createSchool("Sunrise Public School");
    const t = await team(s.token);
    const route = (await send("post", s.token, "/routes", { from: "A", to: "B", vehicleId: t.vehicle })).body.data;
    const spare = (await send("post", s.token, "/drivers", { ...RAMESH, name: "Mohan Lal", mobile: "9876500003" })).body.data.id as string;
    const cover = await send("put", s.token, `/vehicles/${t.vehicle}/driver-today`, { driverId: spare, reason: "Ramesh is ill" });
    expect(cover.status).toBe(200);
    expect(cover.body.data.today).toMatchObject({ id: spare, name: "Mohan Lal", reason: "Ramesh is ill" });
    const shown = (await get(s.token, "/routes")).body.data.items.find((r: { id: string }) => r.id === route.id);
    expect(shown.driver).toMatchObject({ name: "Ramesh Yadav" });
    expect(shown.cover).toMatchObject({ name: "Mohan Lal", reason: "Ramesh is ill" });
    // Without a reason it is fine too; naming the permanent driver again puts everything back.
    expect((await send("put", s.token, `/vehicles/${t.vehicle}/driver-today`, { driverId: spare })).status).toBe(200);
    const back = await send("put", s.token, `/vehicles/${t.vehicle}/driver-today`, { driverId: t.driver });
    expect(back.body.data.today).toBeNull();
    expect((await get(s.token, "/routes")).body.data.items[0].cover).toBeNull();
  });

  it("covering for a day is refused for a bus with no driver, an attendant, another school's driver, an unknown bus; and needs transport.manage", async () => {
    const s = await createSchool("Sunrise Public School");
    const other = await createSchool("Moonrise Public School");
    const t = await team(s.token);
    const theirs = await team(other.token, ["9876500001", "9876500002"]);
    const bare = (await send("post", s.token, "/vehicles", { ...BUS, number: "Bus 2", registrationNumber: "MP09 AB 2222" })).body.data.id as string;
    const cover = (token: string, vehicle: string, driverId: string) => send("put", token, `/vehicles/${vehicle}/driver-today`, { driverId });
    const none = await cover(s.token, bare, t.driver);
    expect(none.status).toBe(409);
    expect(none.body.code).toBe("NO_DRIVER");
    expect(details(await cover(s.token, t.vehicle, t.attendant)).map((d) => d.path)).toContain("driverId");
    expect(details(await cover(s.token, t.vehicle, theirs.driver)).map((d) => d.path)).toContain("driverId");
    expect((await cover(s.token, "64b000000000000000000001", t.driver)).status).toBe(404);
    expect((await cover(other.token, t.vehicle, theirs.driver)).status).toBe(404);
    const teacher = await addColleague(s.tenantId, "teacher");
    expect((await cover(teacher, t.vehicle, t.driver)).status).toBe(403);
  });

  it("a vehicle or a person on a route cannot be removed until they are off it; a route can always be removed", async () => {
    const s = await createSchool("Sunrise Public School");
    const t = await team(s.token);
    const route = (await send("post", s.token, "/routes", { name: "Route 1", vehicleId: t.vehicle })).body.data;
    const vehicle = await send("delete", s.token, `/vehicles/${t.vehicle}`);
    expect(vehicle.status).toBe(409);
    expect(vehicle.body.code).toBe("VEHICLE_IN_USE");
    expect((await send("delete", s.token, `/drivers/${t.driver}`)).body.code).toBe("CREW_IN_USE");
    expect((await send("delete", s.token, `/routes/${route.id}`)).status).toBe(200);
    expect((await send("delete", s.token, `/vehicles/${t.vehicle}`)).status).toBe(200);
    expect((await send("delete", s.token, `/drivers/${t.driver}`)).status).toBe(200);
    expect((await send("delete", s.token, `/routes/${route.id}`)).status).toBe(404);
  });
});

describe("the order of the lists", () => {
  it("numbers are read as numbers: Route 2 before Route 10, Bus 2 before Bus 10", async () => {
    const s = await createSchool("Order School");
    for (const n of [10, 2, 1]) {
      await send("post", s.token, "/routes", { name: `Route ${n}` });
      await send("post", s.token, "/vehicles", { ...BUS, number: `Bus ${n}`, registrationNumber: `MP09 AB 10${String(n).padStart(2, "0")}` });
    }
    const names = (await get(s.token, "/routes")).body.data.items.map((r: { name: string }) => r.name);
    expect(names).toEqual(["Route 1", "Route 2", "Route 10"]);
    const numbers = (await get(s.token, "/vehicles")).body.data.items.map((v: { number: string }) => v.number);
    expect(numbers).toEqual(["Bus 1", "Bus 2", "Bus 10"]);
  });
});

describe("the numbers on top, and what needs attention", () => {
  it("counts the active vehicles, drivers, attendants, routes and stops, and lists every paper that has ended or ends within a month, nearest first", async () => {
    const s = await createSchool("Sunrise Public School");
    await send("post", s.token, "/vehicles", BUS);
    await send("post", s.token, "/vehicles", { ...BUS, number: "Van 1", registrationNumber: "MP09 ZZ 0001", type: "van", seats: 12, insuranceExpiry: shift(300), fitnessExpiry: shift(300), pollutionExpiry: shift(300), isActive: false });
    await send("post", s.token, "/drivers", { ...RAMESH, licenseExpiry: shift(5) });
    await send("post", s.token, "/drivers", SUNITA);
    await send("post", s.token, "/routes", { name: "Route 1", stops: [{ name: "A" }, { name: "B" }] });
    const sum = (await get(s.token, "/summary")).body.data;
    expect(sum.vehicles).toMatchObject({ total: 2, seats: 52 });
    expect(sum.drivers).toEqual({ total: 1, attendants: 1 });
    expect(sum.routes).toMatchObject({ total: 1, stops: 2, withoutVehicle: 1, withoutDriver: 1 });
    expect(sum.attention.map((a: { who: string; what: string; status: string }) => [a.what, a.status])).toEqual([
      ["Pollution (PUC)", "expired"],
      ["Licence", "soon"],
      ["Fitness certificate", "soon"],
    ]);
    expect(sum.attentionCount).toBe(3);
  });
});

describe("who may use it (Permissions)", () => {
  it("a receptionist has no transport until the school allows it; seeing is not changing; teachers and parents are never let in", async () => {
    const s = await createSchool("Sunrise Public School");
    const reception = await addColleague(s.tenantId, "management");
    expect((await get(reception, "/vehicles")).status).toBe(403);
    await request(app).put("/api/v1/permissions/management").set(auth(s.token)).send({ permissions: ["transport.view"] });
    expect((await get(reception, "/vehicles")).status).toBe(200);
    expect((await get(reception, "/summary")).status).toBe(200);
    expect((await send("post", reception, "/vehicles", BUS)).status).toBe(403);
    await request(app).put("/api/v1/permissions/management").set(auth(s.token)).send({ permissions: ["transport.manage"] });
    expect((await send("post", reception, "/vehicles", BUS)).status).toBe(201);
    expect((await send("post", reception, "/routes", { name: "R" })).status).toBe(201);
    const people = { teacher: await addColleague(s.tenantId, "teacher"), parent: await addColleague(s.tenantId, "parent") };
    for (const role of ["teacher", "parent"] as const) expect((await get(people[role], "/vehicles")).status, role).toBe(403);
    // Every role can be given what the admin does (2026-12-20, the owner): a teacher's list holds the school's permissions too, off until
    // ticked. A parent's does not: a parent sees the bus of their own child only.
    expect((await request(app).put("/api/v1/permissions/teacher").set(auth(s.token)).send({ permissions: ["transport.view"] })).status).toBe(200);
    expect((await get(people.teacher, "/vehicles")).status, "a teacher who was given it").toBe(200);
    expect((await request(app).put("/api/v1/permissions/parent").set(auth(s.token)).send({ permissions: ["transport.view"] })).status).toBe(400);
  });

  it("the transport manager starts with transport (it is new, so nobody loses anything); the others do not", () => {
    expect(DEFAULT_PERMISSIONS.transport).toEqual(["calendar.view", "transport.view", "transport.manage"]);
    expect(DEFAULT_PERMISSIONS.management).toEqual(["calendar.view", "fees.view"]); // management looks at fees (2026-12-07)
    expect(DEFAULT_PERMISSIONS.driver).toEqual(["calendar.view"]);
  });

  it("a Transport manager added in Add staff signs in with their email and manages the transport, nothing else of the school (2026-11-29)", async () => {
    const s = await createSchool("Sunrise Public School");
    const password = "Bus@Route1";
    const added = await postStaff(s.token, { name: "Vikram Joshi", role: "transport", login: { username: "vikram_transport", password } });
    expect(added.status).toBe(201);
    const signed = await request(app).post("/api/v1/auth/login").send({ identifier: emailOf("vikram_transport"), password });
    expect(signed.body.data.user).toMatchObject({ role: "staff", roleLabel: "Transport manager" });
    expect([...signed.body.data.user.permissions].sort()).toEqual(["calendar.view", "transport.manage", "transport.view"]);
    const manager = signed.body.data.accessToken as string;

    expect((await send("post", manager, "/vehicles", BUS)).status).toBe(201);
    expect((await send("post", manager, "/drivers", RAMESH)).status).toBe(201);
    const route = await send("post", manager, "/routes", { name: "Route 1", stops: [{ name: "A" }] });
    expect(route.status).toBe(201);
    expect((await get(manager, `/routes/${route.body.data.id}/riders`)).status).toBe(200);
    expect((await get(manager, "/students/search?q=as")).status).toBe(200);

    for (const path of ["/students", "/staff/members", "/staff/teachers", "/fees/structure", "/fees/students"]) {
      expect((await request(app).get(`/api/v1${path}`).set(auth(manager))).status, path).toBe(403);
    }
  });
});
