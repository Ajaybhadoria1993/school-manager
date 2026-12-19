import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { createSchool } from "../../../test/schools";
import { Student } from "../models/Student";
import { EXPORT_COLUMNS, STUDENT_SHEET_COLUMNS } from "../constants";

const api = "/api/v1/students";
const academics = "/api/v1/academics";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const post = (token: string, path: string, body: object = {}) => request(app).post(`${api}${path}`).set(auth(token)).send(body);
const patch = (token: string, path: string, body: object) => request(app).patch(`${api}${path}`).set(auth(token)).send(body);
const get = (token: string, path: string) => request(app).get(`${api}${path}`).set(auth(token));
const details = (res: request.Response) => res.body.details as { path: string; message: string }[];

const YEAR = { name: "2026-2027", startDate: "2026-04-01", endDate: "2027-03-31" };

async function school(name = "Sunrise Public School") {
  const s = await createSchool(name, "school_admin", "classic");
  await request(app).post(`${academics}/academic-years/initial`).set(auth(s.token)).send(YEAR);
  const class5 = (await request(app).post(`${academics}/classes`).set(auth(s.token)).send({ name: "Class 5", capacity: 2000, sectionCount: 0 })).body.data;
  return { ...s, class5: class5.id as string };
}

let mobile = 9111111000;
/** A minimal admission: each child has their own parent mobile, so nothing else clashes. */
const child = (classId: string, firstName: string, over: Record<string, unknown> = {}) => ({
  firstName,
  lastName: "Verma",
  gender: "Female",
  dateOfBirth: "2016-05-14",
  category: "OBC",
  classId,
  sectionId: null,
  address: { line1: "12 MG Road", line2: "Near the bus stand", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
  previousSchool: { name: "Little Flower School", lastClass: "Class 4", tcNumber: "TC/12" },
  guardians: [
    { name: `Father of ${firstName}`, relation: "Father", isPrimary: true, mobile: String((mobile += 1)), occupation: "Farmer" },
    { name: `Mother of ${firstName}`, relation: "Mother", isPrimary: false, occupation: "Teacher" },
  ],
  ...over,
});

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("form number: the number of the student's form in the school office", () => {
  it("is optional, kept as typed (trimmed) and given back on the student", async () => {
    const s = await school();
    const without = await post(s.token, "", child(s.class5, "Asha"));
    expect(without.status, JSON.stringify(without.body)).toBe(201);
    expect(without.body.data.formNumber).toBeNull();

    const withIt = await post(s.token, "", child(s.class5, "Bina", { formNumber: "  5  " }));
    expect(withIt.status, JSON.stringify(withIt.body)).toBe(201);
    expect(withIt.body.data.formNumber).toBe("5");
    expect((await get(s.token, `/${withIt.body.data.id}`)).body.data.formNumber).toBe("5");
  });

  it("refuses a number that is another student's, saying whose it is and to use another number", async () => {
    const s = await school();
    const asha = (await post(s.token, "", child(s.class5, "Asha", { formNumber: "5" }))).body.data;
    const twin = await post(s.token, "", child(s.class5, "Bina", { formNumber: "5" }));
    expect(twin.status).toBe(409);
    expect(twin.body.code).toBe("FORM_NUMBER_TAKEN");
    expect(details(twin)).toEqual([{ path: "formNumber", message: `Form number 5 is already Asha Verma's (${asha.admissionNumber}). Use another number` }]);
    // Nothing of the refused admission was saved.
    expect(await Student.countDocuments({ tenantId: s.tenantId, firstName: "Bina" })).toBe(0);
  });

  it("is checked on a change too: another's number is refused, the student's own stays, and it can be cleared", async () => {
    const s = await school();
    await post(s.token, "", child(s.class5, "Asha", { formNumber: "5" }));
    const bina = (await post(s.token, "", child(s.class5, "Bina", { formNumber: "6" }))).body.data;

    const taken = await patch(s.token, `/${bina.id}`, { formNumber: "5" });
    expect(taken.status).toBe(409);
    expect(taken.body.code).toBe("FORM_NUMBER_TAKEN");

    const same = await patch(s.token, `/${bina.id}`, { formNumber: "6", medicalNotes: "None" });
    expect(same.status, JSON.stringify(same.body)).toBe(200);

    const moved = await patch(s.token, `/${bina.id}`, { formNumber: "7" });
    expect(moved.body.data.formNumber).toBe("7");
    // 6 is free again.
    expect((await post(s.token, "", child(s.class5, "Chitra", { formNumber: "6" }))).status).toBe(201);

    const cleared = await patch(s.token, `/${bina.id}`, { formNumber: "" });
    expect(cleared.status).toBe(200);
    expect(cleared.body.data.formNumber).toBeNull();
  });

  it("lets many students have no form number, and lets another school use the same number", async () => {
    const s = await school();
    expect((await post(s.token, "", child(s.class5, "Asha"))).status).toBe(201);
    expect((await post(s.token, "", child(s.class5, "Bina"))).status).toBe(201);
    expect((await post(s.token, "", child(s.class5, "Chitra", { formNumber: "5" }))).status).toBe(201);
    const other = await school("Moonrise Public School");
    expect((await post(other.token, "", child(other.class5, "Dev", { formNumber: "5" }))).status).toBe(201);
  });

  it("keeps the number of an inactive student taken (their file is still in the office)", async () => {
    const s = await school();
    const asha = (await post(s.token, "", child(s.class5, "Asha", { formNumber: "5" }))).body.data;
    const off = await post(s.token, "/deactivate", { ids: [asha.id], reason: "Left" });
    expect(off.status, JSON.stringify(off.body)).toBeLessThan(300);
    const twin = await post(s.token, "", child(s.class5, "Bina", { formNumber: "5" }));
    expect(twin.status).toBe(409);
    expect(twin.body.code).toBe("FORM_NUMBER_TAKEN");
  });

  it("is a detail the school may ask, need or not ask (optional to start with)", async () => {
    const s = await school();
    expect((await get(s.token, "/settings")).body.data.fields.formNumber).toBe("optional");
  });

  it("is a column of the bulk upload sheet and of the export", () => {
    expect(STUDENT_SHEET_COLUMNS.some((c) => c.key === "formNumber")).toBe(true);
    expect(EXPORT_COLUMNS.some((c) => c.key === "formNumber")).toBe(true);
  });
});

describe("the letters of a form number do not matter (B-104 is b-104)", () => {
  it("is kept in capitals with single spaces, so b-104 and B-104 are one number: the second is refused, and the check finds the first", async () => {
    const s = await school();
    const first = await post(s.token, "", child(s.class5, "Asha", { formNumber: "  b-104  " }));
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    expect(first.body.data.formNumber).toBe("B-104");
    const second = await post(s.token, "", child(s.class5, "Bina", { formNumber: "B-104" }));
    expect(second.status).toBe(409);
    expect(second.body.code).toBe("FORM_NUMBER_TAKEN");
    const spaced = await post(s.token, "", child(s.class5, "Chitra", { formNumber: "ab  12" }));
    expect(spaced.body.data.formNumber).toBe("AB 12");
    const checked = await post(s.token, "/form-number-check", { number: "b-104" });
    expect(checked.body.data.taken).toMatchObject({ name: "Asha Verma" });
  });

  it("is the same when a number is changed to one that differs only in letters", async () => {
    const s = await school();
    await post(s.token, "", child(s.class5, "Asha", { formNumber: "X-1" }));
    const other = (await post(s.token, "", child(s.class5, "Bina"))).body.data;
    const res = await patch(s.token, `/${other.id}`, { formNumber: "x-1" });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("FORM_NUMBER_TAKEN");
  });
});

describe("finding a student by the form number", () => {
  it("the list searches the form number too (a part of it, any letter case) and each row carries it", async () => {
    const s = await school();
    await post(s.token, "", child(s.class5, "Asha", { formNumber: "F-77" }));
    await post(s.token, "", child(s.class5, "Bina"));
    const all = (await get(s.token, "?q=f-77")).body.data;
    expect(all.items.map((i: { firstName: string }) => i.firstName)).toEqual(["Asha"]);
    expect(all.items[0].formNumber).toBe("F-77");
    expect(((await get(s.token, "?q=77")).body.data.items as { firstName: string }[]).map((i) => i.firstName)).toEqual(["Asha"]);
    expect((await get(s.token, "?q=F-99")).body.data.items).toEqual([]);
    // A student without one lists it as nothing.
    const none = (await get(s.token, "?q=Bina")).body.data.items[0];
    expect(none.formNumber).toBeNull();
  });
});

describe("asking whether a form number is free while it is typed", () => {
  const check = (token: string, body: object) => post(token, "/form-number-check", body);

  it("says whose it is when another student has it, and nothing when it is free", async () => {
    const s = await school();
    const asha = (await post(s.token, "", child(s.class5, "Asha", { formNumber: "5" }))).body.data;
    const taken = await check(s.token, { number: " 5 " });
    expect(taken.status, JSON.stringify(taken.body)).toBe(200);
    expect(taken.body.data.taken).toEqual({ name: "Asha Verma", admissionNumber: asha.admissionNumber, inactive: false });
    expect((await check(s.token, { number: "6" })).body.data.taken).toBeNull();
    expect((await check(s.token, { number: "" })).body.data.taken).toBeNull();
  });

  it("does not count the student being edited, and is about this school only", async () => {
    const s = await school();
    const asha = (await post(s.token, "", child(s.class5, "Asha", { formNumber: "5" }))).body.data;
    expect((await check(s.token, { number: "5", studentId: asha.id })).body.data.taken).toBeNull();
    const other = await school("Moonrise Public School");
    expect((await check(other.token, { number: "5" })).body.data.taken).toBeNull();
  });

  it("says when the holder is inactive", async () => {
    const s = await school();
    const asha = (await post(s.token, "", child(s.class5, "Asha", { formNumber: "5" }))).body.data;
    await post(s.token, "/deactivate", { ids: [asha.id], reason: "Left" });
    expect((await check(s.token, { number: "5" })).body.data.taken).toMatchObject({ name: "Asha Verma", inactive: true });
  });

  it("refuses a number longer than a form number can be", async () => {
    const s = await school();
    expect((await check(s.token, { number: "x".repeat(21) })).status).toBe(400);
  });
});
