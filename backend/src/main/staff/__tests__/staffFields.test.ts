import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { createSchool } from "../../../test/schools";

/**
 * Staff > Manage fields (2026-12-21, owner: every school keeps different details): each school says which usual details Add staff asks and
 * needs, and adds fields of its own.
 */
const api = "/api/v1/staff/members";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const get = (token: string) => request(app).get(`${api}/settings`).set(auth(token));
const put = (token: string, body: object) => request(app).put(`${api}/settings`).set(auth(token)).send(body);
let mobiles = 0;
const add = (token: string, body: object = {}) => request(app).post(api).set(auth(token)).send({ name: "Asha Rao", role: "clerk", mobile: `98200${String(++mobiles).padStart(5, "0")}`, ...body });
const patch = (token: string, id: string, body: object) => request(app).patch(`${api}/${id}`).set(auth(token)).send(body);
const paths = (res: request.Response) => (res.body.details as { path: string }[]).map((d) => d.path).sort();

const PAN = { key: "c_pan00001", label: "PAN number", type: "text", options: [], mode: "required" };
const BLOOD = { key: "c_blood001", label: "Blood group", type: "choice", options: ["A+", "B+"], mode: "optional" };

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("Staff > Manage fields", () => {
  it("a new school asks every usual detail, needs none and has no fields of its own", async () => {
    const s = await createSchool("Sunrise Public School");
    const res = await get(s.token);
    expect(res.status).toBe(200);
    expect(res.body.data.customFields).toEqual([]);
    expect(res.body.data.fields).toEqual({ mobile: "optional", gender: "optional", dateOfBirth: "optional", email: "optional", address: "optional", city: "optional", state: "optional", pincode: "optional", designation: "optional", employeeCode: "optional", joiningDate: "optional" });
  });

  it("keeps what the school chose, and each school its own", async () => {
    const a = await createSchool("Sunrise Public School");
    const b = await createSchool("Moonrise Public School");
    const saved = await put(a.token, { fields: { dateOfBirth: "required", pincode: "hidden" }, customFields: [PAN, BLOOD] });
    expect(saved.status).toBe(200);
    expect(saved.body.data.fields).toMatchObject({ dateOfBirth: "required", pincode: "hidden", city: "optional" });
    expect((await get(a.token)).body.data.customFields.map((f: { label: string }) => f.label)).toEqual(["PAN number", "Blood group"]);
    expect((await get(b.token)).body.data).toMatchObject({ customFields: [], fields: { dateOfBirth: "optional", pincode: "optional" } });
  });

  it("refuses a detail that is not the school's to decide, and a field named like a usual one", async () => {
    const s = await createSchool("Sunrise Public School");
    expect((await put(s.token, { fields: { name: "hidden" } })).status).toBe(400);
    // The mobile number is a detail like the rest (2026-12-22): the school may leave it out or need it.
    expect((await put(s.token, { fields: { mobile: "required" } })).status).toBe(200);
    expect((await put(s.token, { customFields: [{ ...PAN, label: "Designation" }] })).status).toBe(400);
    expect((await put(s.token, {})).status).toBe(400);
  });

  it("adding a person follows the school's needs, and their answers are kept and can be changed", async () => {
    const s = await createSchool("Sunrise Public School");
    await put(s.token, { fields: { dateOfBirth: "required" }, customFields: [PAN, BLOOD] });
    const refused = await add(s.token, { dateOfBirth: null, custom: {} });
    expect(refused.status).toBe(400);
    expect(paths(refused)).toEqual(["dateOfBirth"]);
    expect(paths(await add(s.token, { dateOfBirth: "1990-07-14", custom: {} }))).toEqual(["custom.c_pan00001"]);

    const made = await add(s.token, { dateOfBirth: "1990-07-14", custom: { c_pan00001: "  ABCDE1234F ", c_blood001: "B+" } });
    expect(made.status).toBe(201);
    expect(made.body.data.custom).toEqual({ c_pan00001: "ABCDE1234F", c_blood001: "B+" });

    const id = made.body.data.id as string;
    expect(paths(await patch(s.token, id, { dateOfBirth: null }))).toEqual(["dateOfBirth"]);
    expect(paths(await patch(s.token, id, { custom: { c_pan00001: null } }))).toEqual(["custom.c_pan00001"]);
    const changed = await patch(s.token, id, { custom: { c_blood001: null } });
    expect(changed.status).toBe(200);
    expect(changed.body.data.custom).toEqual({ c_pan00001: "ABCDE1234F" });
    // Another detail alone is saved without asking for the others.
    expect((await patch(s.token, id, { designation: "Office" })).status).toBe(200);
  });

  it("a quick add that sends only a few details (a driver's app login) is not held to the rest", async () => {
    const s = await createSchool("Sunrise Public School");
    await put(s.token, { fields: { dateOfBirth: "required" }, customFields: [PAN] });
    expect((await add(s.token, { role: "driver" })).status).toBe(201);
  });
});
