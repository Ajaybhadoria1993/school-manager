import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { Types } from "mongoose";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { clock } from "../../../utils/clock";
import { LOGIN_PASSWORD, classroomSchool, signInAs } from "../../../test/classroom";
import { postStaff } from "../../../test/logins";
import { addedToTheApp } from "../../../test/teachers";
import { addTiming, auth } from "../../../test/timetable";
import { Tenant } from "../../tenants/models/Tenant";
import { StaffMember } from "../../staff/models/StaffMember";

/**
 * Teachers and staff mark only within 50 metres of the school's map pin (2026-12-16). 5 Nov 2026 is a Thursday; school runs 8:30 AM to 2:20 PM.
 */

const api = "/api/v1/attendance";
const PIN = { latitude: 23.2332, longitude: 77.4343 };
/** North of the pin by this many metres (a degree of latitude is about 111.2 km). */
const away = (metres: number, accuracy = 10) => ({ latitude: PIN.latitude + metres / 111_195, longitude: PIN.longitude, accuracy });

async function setUp({ pinned = true } = {}) {
  const s = await classroomSchool();
  await addTiming(s.token);
  await request(app).patch(`/api/v1/staff/teachers/${s.meena}`).set(auth(s.token)).send({ joiningDate: "2026-04-01" });
  await addedToTheApp(s.tenantId, [s.meena]);
  await postStaff(s.token, { name: "Asha Rao", role: "receptionist", mobile: "9876500001", login: { username: "sun.desk", password: LOGIN_PASSWORD } });
  await StaffMember.collection.updateMany({ tenantId: new Types.ObjectId(s.tenantId) }, { $set: { createdAt: new Date("2026-04-01T00:00:00.000Z"), joiningDate: new Date("2026-04-01T00:00:00.000Z") } });
  if (pinned) await Tenant.updateOne({ _id: s.tenantId }, { $set: { "address.latitude": PIN.latitude, "address.longitude": PIN.longitude } });
  const asha = await signInAs("sun.desk@mail.test");
  return { s, teacher: s.tokens.meena, asha };
}

const mark = (token: string, who: "teachers" | "staff", location?: object) => request(app).post(`${api}/${who}/me/present`).set(auth(token)).send(location ? { location } : {});

beforeEach(async () => {
  await seedSuperAdmin();
  vi.spyOn(clock, "now").mockReturnValue(new Date("2026-11-05T08:25:00+05:30"));
});
afterEach(() => vi.restoreAllMocks());

describe("attendance only at school", () => {
  for (const who of ["teachers", "staff"] as const) {
    it(`${who}: asks for the location, refuses a far or rough one, and marks within 50 m`, async () => {
      const { teacher, asha } = await setUp();
      const token = who === "teachers" ? teacher : asha;

      const none = await mark(token, who);
      expect(none.status, JSON.stringify(none.body)).toBe(409);
      expect(none.body.code).toBe("LOCATION_NEEDED");

      const far = await mark(token, who, away(80));
      expect(far.body.code).toBe("NOT_AT_SCHOOL");
      expect(far.body.message).toMatch(/about 80 m from school.*within 50 m/);
      expect((await mark(token, who, away(10, 60))).body.code).toBe("LOCATION_NOT_EXACT");

      const near = await mark(token, who, away(40, 50));
      expect(near.status, JSON.stringify(near.body)).toBe(201);
    });
  }

  it("a school with no pin is not held to any place", async () => {
    const { teacher } = await setUp({ pinned: false });
    expect((await mark(teacher, "teachers")).status).toBe(201);
  });

  it("the QR is held to the school too, coming and leaving", async () => {
    const { s, teacher } = await setUp();
    const qr = (await request(app).post(`${api}/qr`).set(auth(s.token))).body.data;
    expect(qr).toMatchObject({ pinSet: true, withinMetres: 50 });
    await request(app).put(`${api}/qr/settings`).set(auth(s.token)).send({ method: "qr", scanOut: true });
    const scan = (location?: object) => request(app).post(`${api}/qr/scan`).set(auth(teacher)).send({ code: qr.code, ...(location ? { location } : {}) });

    expect((await scan()).body.code).toBe("LOCATION_NEEDED");
    expect((await scan(away(500))).body.code).toBe("NOT_AT_SCHOOL");
    expect((await scan(away(5))).body.data.action).toBe("in");

    vi.spyOn(clock, "now").mockReturnValue(new Date("2026-11-05T14:30:00+05:30"));
    expect((await scan(away(500))).body.code).toBe("NOT_AT_SCHOOL");
    expect((await scan(away(5))).body.data.action).toBe("out");
  });
});
