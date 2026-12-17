import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { Types } from "mongoose";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { addColleague, createSchool } from "../../../test/schools";
import { Student } from "../../students/models/Student";
import { User } from "../../users/models/User";
import { Tenant } from "../models/Tenant";
import { assertAdminMobileFree, assertReadyToApprove, assertSchoolPhoneFree, NUMBER_UNAVAILABLE } from "../services/phoneRules";

/**
 * Whose number is whose (2026-12-17, the owner). A school's phone is the school's alone: no other school may have it, and it can never be
 * a parent's number. A school's administrator is one school's: another school's administrator cannot have the same mobile (a parent, a
 * teacher or an administrator of the SAME school may). Only approved schools count: a school that was rejected, or never finished,
 * does not hold its numbers. The branches of one school may share a phone.
 */
const api = "/api/v1/students";
const academics = "/api/v1/academics";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

const PHONE = "7552345678";
const MOBILE = "9876543210";

async function ready(name: string) {
  const s = await createSchool(name);
  await request(app).post(`${academics}/academic-years/initial`).set(auth(s.token)).send({ name: "2026-2027", startDate: "2026-04-01", endDate: "2027-03-31" });
  const klass = (await request(app).post(`${academics}/classes`).set(auth(s.token)).send({ name: "Class 5", capacity: 2000, sectionCount: 0 })).body.data;
  const section = (await request(app).post(`${academics}/classes/${klass.id}/sections`).set(auth(s.token)).send({ name: "A", capacity: 40, room: "5A" })).body.data;
  return { ...s, classId: klass.id as string, sectionId: section.id as string };
}

const admit = (s: Awaited<ReturnType<typeof ready>>, mobile: string, alternateMobile?: string, firstName = "Aarav") =>
  request(app)
    .post(api)
    .set(auth(s.token))
    .send({
      firstName,
      lastName: "Verma",
      gender: "Male",
      dateOfBirth: "2016-05-14",
      address: { line1: "12 MG Road", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
      previousSchool: { name: "Little Flower School" },
      classId: s.classId,
      sectionId: s.sectionId,
      guardians: [{ name: "Ramesh Verma", relation: "Father", isPrimary: true, mobile, ...(alternateMobile ? { alternateMobile } : {}) }],
    });

const phoneOf = (tenantId: string, phone: string) => Tenant.updateOne({ _id: tenantId }, { $set: { contactPhone: phone } });
const refusal = (run: Promise<unknown>) => run.then(() => null, (e: { statusCode?: number; code?: string; details?: unknown }) => e);

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("a school's phone number", () => {
  it("cannot be the phone of another approved school", async () => {
    const a = await createSchool("Alpha School");
    const b = await createSchool("Beta School");
    await phoneOf(a.tenantId, PHONE);
    expect(await refusal(assertSchoolPhoneFree(b.tenantId, PHONE))).toMatchObject({ statusCode: 409, code: "PHONE_UNAVAILABLE", details: [{ path: "schoolPhone" }] });
    expect(await refusal(assertSchoolPhoneFree(b.tenantId, "7559999999"))).toBeNull();
  });

  it("cannot be the phone of another school's branch either", async () => {
    const a = await createSchool("Alpha School");
    const b = await createSchool("Beta School");
    await Tenant.updateOne({ _id: a.tenantId }, { $set: { contactPhone: "7550000001", "profile.otherBranches": [{ key: "b1", name: "North", contactPhone: PHONE }] } });
    expect(await refusal(assertSchoolPhoneFree(b.tenantId, PHONE))).toMatchObject({ code: "PHONE_UNAVAILABLE" });
  });

  it("is free when the other school was never approved (rejected, or still filling the form)", async () => {
    const a = await createSchool("Alpha School");
    const b = await createSchool("Beta School");
    await phoneOf(a.tenantId, PHONE);
    for (const status of ["onboarding", "rejected"] as const) {
      await Tenant.updateOne({ _id: a.tenantId }, { $set: { approvalStatus: status } });
      expect(await refusal(assertSchoolPhoneFree(b.tenantId, PHONE)), status).toBeNull();
    }
  });

  it("may be the school's own number again, in its own branches and mediums", async () => {
    const a = await createSchool("Alpha School");
    await phoneOf(a.tenantId, PHONE);
    // A school that has mediums has its own medium too: that is how its sides are found.
    await Tenant.updateOne({ _id: a.tenantId }, { $set: { medium: { key: "english", label: "English Medium" } } });
    await Tenant.create({
      name: "Alpha School Hindi",
      nameKey: "alpha school hindi",
      slug: "alpha-hindi",
      contactEmail: "h@alpha.example",
      approvalStatus: "approved",
      parentTenantId: new Types.ObjectId(a.tenantId),
      medium: { key: "hindi", label: "Hindi Medium" },
      contactPhone: PHONE,
    });
    expect(await refusal(assertSchoolPhoneFree(a.tenantId, PHONE))).toBeNull();
  });

  it("cannot be a parent's number, in any school", async () => {
    const a = await ready("Alpha School");
    const b = await createSchool("Beta School");
    expect((await admit(a, MOBILE)).status).toBe(201);
    expect(await refusal(assertSchoolPhoneFree(b.tenantId, MOBILE))).toMatchObject({ statusCode: 409, code: "PHONE_UNAVAILABLE", details: [{ path: "schoolPhone" }] });
    // The parent's other number counts too.
    expect((await admit(a, "9123456782", "9123456781", "Diya")).status).toBe(201);
    expect(await refusal(assertSchoolPhoneFree(b.tenantId, "9123456781"))).toMatchObject({ code: "PHONE_UNAVAILABLE" });
  });
});

describe("what a refusal says", () => {
  it("is the same words and the same code whoever has the number, so a stranger learns nothing", async () => {
    const a = await ready("Alpha School");
    const b = await createSchool("Beta School");
    const c = await createSchool("Gamma School");
    await phoneOf(a.tenantId, PHONE);
    expect((await admit(a, MOBILE)).status).toBe(201);
    await User.updateOne({ tenantId: c.tenantId, role: "school_admin" }, { $set: { phone: "9000000001" } });
    const school = await refusal(assertSchoolPhoneFree(b.tenantId, PHONE));
    const parent = await refusal(assertSchoolPhoneFree(b.tenantId, MOBILE));
    const admin = await refusal(assertAdminMobileFree(b.tenantId, new Types.ObjectId(), "9000000001"));
    for (const error of [school, parent, admin] as Array<{ statusCode: number; code: string; message: string } | null>) {
      expect(error).toMatchObject({ statusCode: 409, code: "PHONE_UNAVAILABLE", message: NUMBER_UNAVAILABLE });
    }
  });
});

describe("a number the record already has", () => {
  it("is not asked about again: a school saving its profile, a parent saving their occupation, a sibling admitted to the same parent", async () => {
    const a = await ready("Alpha School");
    const b = await createSchool("Beta School");
    // Older data: the school's phone is also a parent's number, and also another school's.
    const child = (await admit(a, MOBILE)).body.data;
    await phoneOf(a.tenantId, MOBILE);
    await phoneOf(b.tenantId, MOBILE);
    // The school re-saves the phone it already has.
    expect(await refusal(assertSchoolPhoneFree(a.tenantId, MOBILE, "schoolPhone", MOBILE))).toBeNull();
    // A changed phone is asked about.
    expect(await refusal(assertSchoolPhoneFree(a.tenantId, PHONE, "schoolPhone", MOBILE))).toBeNull();
    expect(await refusal(assertSchoolPhoneFree(a.tenantId, MOBILE, "schoolPhone", PHONE))).toMatchObject({ code: "PHONE_UNAVAILABLE" });
    // The parent's other details change with the same mobile sent back.
    const edit = await request(app).patch(`${api}/guardians/${child.guardians[0].id}`).set(auth(a.token)).send({ mobile: MOBILE, occupation: "Farmer" });
    expect(edit.status, JSON.stringify(edit.body)).toBe(200);
    // A second child of the same parent, picked by id.
    const sibling = await request(app)
      .post(api)
      .set(auth(a.token))
      .send({
        firstName: "Diya",
        lastName: "Verma",
        gender: "Female",
        dateOfBirth: "2018-05-14",
        address: { line1: "12 MG Road", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
        previousSchool: { name: "Little Flower School" },
        classId: a.classId,
        sectionId: a.sectionId,
        guardians: [{ guardianId: child.guardians[0].id, name: "Ramesh Verma", relation: "Father", isPrimary: true, mobile: MOBILE }],
      });
    expect(sibling.status, JSON.stringify(sibling.body)).toBe(201);
  });
});

describe("approving a school", () => {
  it("checks the numbers again: two schools that waited together cannot both keep one phone", async () => {
    const a = await createSchool("Alpha School");
    const b = await createSchool("Beta School");
    await Tenant.updateMany({ _id: { $in: [a.tenantId, b.tenantId] } }, { $set: { approvalStatus: "pending", contactPhone: PHONE } });
    // Nobody holds the phone yet: the first may be approved, then the second may not.
    expect(await refusal(assertReadyToApprove(a.tenantId))).toBeNull();
    await Tenant.updateOne({ _id: a.tenantId }, { $set: { approvalStatus: "approved" } });
    const error = await refusal(assertReadyToApprove(b.tenantId));
    expect(error).toMatchObject({ statusCode: 409, code: "PHONE_UNAVAILABLE", message: expect.stringContaining(PHONE) });
  });

  it("also stops a school whose administrator's mobile became another school's, or whose phone became a parent's", async () => {
    const a = await createSchool("Alpha School");
    const b = await createSchool("Beta School");
    await User.updateOne({ tenantId: a.tenantId, role: "school_admin" }, { $set: { phone: MOBILE } });
    await User.updateOne({ tenantId: b.tenantId, role: "school_admin" }, { $set: { phone: MOBILE } });
    await Tenant.updateOne({ _id: b.tenantId }, { $set: { approvalStatus: "pending" } });
    expect(await refusal(assertReadyToApprove(b.tenantId))).toMatchObject({ code: "PHONE_UNAVAILABLE", message: expect.stringContaining("the administrator of another school already has it") });
    await User.updateOne({ tenantId: b.tenantId, role: "school_admin" }, { $set: { phone: "9000000002" } });
    expect(await refusal(assertReadyToApprove(b.tenantId))).toBeNull();
  });
});

describe("a parent's number", () => {
  it("cannot be the phone number of an approved school, on admission", async () => {
    const a = await ready("Alpha School");
    const b = await createSchool("Beta School");
    await phoneOf(b.tenantId, MOBILE);
    const res = await admit(a, MOBILE);
    expect(res.status, JSON.stringify(res.body)).toBe(409);
    expect(res.body.code).toBe("PHONE_UNAVAILABLE");
    expect(res.body.details).toEqual([{ path: "guardians.0.mobile", message: NUMBER_UNAVAILABLE }]);
    expect((await admit(a, "9123456780", MOBILE)).body.details).toEqual([{ path: "guardians.0.alternateMobile", message: NUMBER_UNAVAILABLE }]);
    expect(await Student.countDocuments({ tenantId: a.tenantId })).toBe(0);
    expect((await admit(a, "9123456780")).status).toBe(201);
  });

  it("cannot be changed to a school's phone number later", async () => {
    const a = await ready("Alpha School");
    const b = await createSchool("Beta School");
    const child = (await admit(a, "9123456780")).body.data;
    await phoneOf(b.tenantId, MOBILE);
    const res = await request(app).patch(`${api}/guardians/${child.guardians[0].id}`).set(auth(a.token)).send({ mobile: MOBILE });
    expect(res.status, JSON.stringify(res.body)).toBe(409);
    expect(res.body.code).toBe("PHONE_UNAVAILABLE");
    expect(res.body.details).toEqual([{ path: "mobile", message: NUMBER_UNAVAILABLE }]);
  });
});

describe("a school administrator's mobile number", () => {
  it("cannot be another approved school's administrator's", async () => {
    const a = await createSchool("Alpha School");
    const b = await createSchool("Beta School");
    await User.updateOne({ tenantId: a.tenantId, role: "school_admin" }, { $set: { phone: MOBILE } });
    expect(await refusal(assertAdminMobileFree(b.tenantId, new Types.ObjectId(), MOBILE))).toMatchObject({ statusCode: 409, code: "PHONE_UNAVAILABLE", details: [{ path: "mobile" }] });
  });

  it("is free when that school was never approved", async () => {
    const a = await createSchool("Alpha School");
    const b = await createSchool("Beta School");
    await User.updateOne({ tenantId: a.tenantId, role: "school_admin" }, { $set: { phone: MOBILE } });
    await Tenant.updateOne({ _id: a.tenantId }, { $set: { approvalStatus: "rejected" } });
    expect(await refusal(assertAdminMobileFree(b.tenantId, new Types.ObjectId(), MOBILE))).toBeNull();
  });

  it("may be a parent's, a teacher's, or the same school's own administrator's number", async () => {
    const a = await ready("Alpha School");
    const b = await createSchool("Beta School");
    expect((await admit(a, MOBILE)).status).toBe(201);
    await addColleague(a.tenantId, "teacher");
    await User.updateOne({ tenantId: a.tenantId, role: "teacher" }, { $set: { phone: "9123456780" } });
    expect(await refusal(assertAdminMobileFree(b.tenantId, new Types.ObjectId(), MOBILE))).toBeNull();
    expect(await refusal(assertAdminMobileFree(b.tenantId, new Types.ObjectId(), "9123456780"))).toBeNull();
    await User.updateOne({ tenantId: b.tenantId, role: "school_admin" }, { $set: { phone: "9000000001" } });
    expect(await refusal(assertAdminMobileFree(b.tenantId, new Types.ObjectId(), "9000000001"))).toBeNull();
  });
});

describe("trying number after number (rate limit switched on)", () => {
  beforeEach(() => {
    process.env.DISABLE_RATE_LIMIT = "0";
  });
  afterEach(() => {
    process.env.DISABLE_RATE_LIMIT = "1";
  });

  const mobile = (token: string, number: string) => request(app).put("/api/v1/profile").set(auth(token)).send({ mobile: number });

  it("stops a person who keeps hitting numbers that cannot be used, so the numbers of other schools cannot be listed", async () => {
    const a = await createSchool("Alpha School");
    const b = await createSchool("Beta School");
    await User.updateOne({ tenantId: a.tenantId, role: "school_admin" }, { $set: { phone: MOBILE } });
    const answers: number[] = [];
    for (let i = 0; i < 14; i += 1) answers.push((await mobile(b.token, MOBILE)).status);
    const stoppedAt = answers.indexOf(429);
    expect(stoppedAt).toBeGreaterThan(2);
    expect(stoppedAt).toBeLessThanOrEqual(10);
    expect(answers.slice(0, stoppedAt).every((status) => status === 409)).toBe(true);
  });

  it("does not count numbers that were saved without trouble", async () => {
    const b = await createSchool("Beta School");
    for (let i = 0; i < 14; i += 1) expect((await mobile(b.token, `90000000${String(10 + i)}`)).status).toBe(200);
  });
});
