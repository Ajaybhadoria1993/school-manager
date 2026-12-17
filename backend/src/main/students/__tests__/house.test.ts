import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { createSchool } from "../../../test/schools";
import { StudentSettings } from "../models/StudentSettings";

const api = "/api/v1/students";
const academics = "/api/v1/academics";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const YEAR = { name: "2026-2027", startDate: "2026-04-01", endDate: "2027-03-31" };

async function school() {
  const s = await createSchool("Sunrise Public School");
  await request(app).post(`${academics}/academic-years/initial`).set(auth(s.token)).send(YEAR);
  const class1 = (await request(app).post(`${academics}/classes`).set(auth(s.token)).send({ name: "Class 1", capacity: 2000, sectionCount: 0 })).body.data.id as string;
  return { ...s, class1 };
}
const body = (classId: string, over: Record<string, unknown> = {}) => ({
  firstName: "Asha",
  lastName: "Verma",
  gender: "Female",
  dateOfBirth: "2016-05-14",
  admissionDate: "2026-06-01",
  address: { line1: "12 MG Road", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
  previousSchool: { name: "Little Flower School" },
  classId,
  sectionId: null,
  guardians: [{ name: "Ravi Verma", relation: "Father", isPrimary: true, mobile: "9876543210" }],
  ...over,
});
const detail = (token: string, id: string) => request(app).get(`${api}/${id}`).set(auth(token));

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("a student's house (2026-12-17)", () => {
  it("is optional, kept with the student, shown on the page, changed and cleared on the student's page", async () => {
    const s = await school();
    const without = await request(app).post(api).set(auth(s.token)).send(body(s.class1));
    expect(without.status).toBe(201);
    expect((await detail(s.token, without.body.data.id)).body.data.house).toBeNull();

    const made = await request(app).post(api).set(auth(s.token)).send(body(s.class1, { firstName: "Mira", house: "  Blue House ", guardians: [{ name: "Anil Verma", relation: "Father", isPrimary: true, mobile: "9222222222" }] }));
    expect(made.status).toBe(201);
    const id = made.body.data.id as string;
    expect((await detail(s.token, id)).body.data.house).toBe("Blue House");

    expect((await request(app).patch(`${api}/${id}`).set(auth(s.token)).send({ house: "Red House" })).status).toBe(200);
    expect((await detail(s.token, id)).body.data.house).toBe("Red House");
    expect((await request(app).patch(`${api}/${id}`).set(auth(s.token)).send({ house: null })).status).toBe(200);
    expect((await detail(s.token, id)).body.data.house).toBeNull();
  });

  it("is up to 40 letters,", async () => {
    const s = await school();
    const long = await request(app).post(api).set(auth(s.token)).send(body(s.class1, { house: "x".repeat(41) }));
    expect(long.status).toBe(400);
    expect(long.body.details[0].path).toBe("house");
  });

  it("can be put in the Excel upload: a House column is read", async () => {
    const s = await school();
    const res = await request(app).post(`${api}/import`).set(auth(s.token)).send({ dryRun: false, rows: [{ row: 3, student: { firstName: "Asha", classId: s.class1, house: "Yellow" } }] });
    expect(res.body.data).toMatchObject({ ok: 1, failed: 0 });
    expect((await detail(s.token, res.body.data.results[0].student.id)).body.data.house).toBe("Yellow");
  });
});

// A school that already had a field of its own called "House" before the built-in one came: its field stays, the school can still save its fields,
// and no new field may take the name (the built-in House is the one to use).
describe("a school's own field called House, made before the built-in House", () => {
  const OLD = { key: "c_house1", label: "House", type: "choice", options: ["Red", "Blue"], mode: "optional" };

  it("stays and can be saved with the other fields; a new field cannot take the name, and the old one cannot be given it by another key", async () => {
    const s = await school();
    await request(app).get(`${api}/settings`).set(auth(s.token));
    await StudentSettings.updateOne({ tenantId: s.tenantId }, { $set: { customFields: [OLD] } });
    const put = (customFields: object[]) => request(app).put(`${api}/settings`).set(auth(s.token)).send({ customFields });

    const kept = await put([OLD, { key: "c_club001", label: "Club", type: "text", mode: "optional" }]);
    expect(kept.status).toBe(200);
    expect(kept.body.data.customFields.map((f: { label: string }) => f.label)).toEqual(["House", "Club"]);

    const another = await put([{ key: "c_new0001", label: "house", type: "text", mode: "optional" }]);
    expect(another.status).toBe(400);
    expect(another.body.details).toEqual([{ path: "customFields.0.label", message: "There is already a field called House: switch it on in the list" }]);

    // Taken away, it cannot come back.
    expect((await put([])).status).toBe(200);
    const back = await put([OLD]);
    expect(back.status).toBe(400);
  });

  it("a school that never had one cannot make one", async () => {
    const s = await school();
    const res = await request(app).put(`${api}/settings`).set(auth(s.token)).send({ customFields: [OLD] });
    expect(res.status).toBe(400);
    expect(res.body.details).toEqual([{ path: "customFields.0.label", message: "There is already a field called House: switch it on in the list" }]);
  });
});
