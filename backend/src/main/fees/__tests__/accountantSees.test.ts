import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { admit, auth, feeSchool } from "../../../test/fees";
import { addColleague } from "../../../test/schools";

/** What the accountant reads of a student (QA 2026-12-12): the name, class and the parent's number for the fees, not the child's IDs, health or category. */
const SENSITIVE = ["aadhaarNumber", "samagraId", "apaarId", "pen", "medicalNotes", "disability", "bpl", "category", "religion", "rteSeat", "bloodGroup", "emergencyMobile", "feeConcession"];

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("the accountant reading a student", () => {
  it("gets the name, class and parents, but not the Aadhaar, health, category or IDs; the school admin gets everything", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const edit = await request(app).patch(`/api/v1/students/${asha.id}`).set(auth(s.token)).send({ aadhaarNumber: "123412341234", medicalNotes: "Asthma", bloodGroup: "B+", category: "OBC" });
    expect(edit.status, JSON.stringify(edit.body)).toBe(200);
    const accountant = await addColleague(s.tenantId, "accountant");
    const seen = (await request(app).get(`/api/v1/students/${asha.id}`).set(auth(accountant))).body.data;
    expect(seen).toMatchObject({ name: expect.stringContaining("Asha"), admissionNumber: expect.any(String) });
    expect(seen.guardians.length).toBeGreaterThan(0);
    for (const key of SENSITIVE) expect(seen, key).not.toHaveProperty(key);
    const full = (await request(app).get(`/api/v1/students/${asha.id}`).set(auth(s.token))).body.data;
    expect(full).toMatchObject({ aadhaarNumber: "123412341234", medicalNotes: "Asthma", bloodGroup: "B+", category: "OBC" });
  });
});
