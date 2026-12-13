import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { admit, auth, feeSchool } from "../../../test/fees";
import { addColleague } from "../../../test/schools";

/**
 * What the accountant reads of a student: everything the school admin does (2026-12-13, owner: "sab dikhao, kuch hide mat karo"). The hiding of the
 * IDs, health, category and religion (QA 2026-12-12) is gone.
 */

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("the accountant reading a student", () => {
  it("gets everything the school admin does: the Aadhaar number, health and category too", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    const edit = await request(app).patch(`/api/v1/students/${asha.id}`).set(auth(s.token)).send({ aadhaarNumber: "123412341234", medicalNotes: "Asthma", bloodGroup: "B+", category: "OBC" });
    expect(edit.status, JSON.stringify(edit.body)).toBe(200);
    const accountant = await addColleague(s.tenantId, "accountant");
    const seen = (await request(app).get(`/api/v1/students/${asha.id}`).set(auth(accountant))).body.data;
    const full = (await request(app).get(`/api/v1/students/${asha.id}`).set(auth(s.token))).body.data;
    expect(seen).toMatchObject({ aadhaarNumber: "123412341234", medicalNotes: "Asthma", bloodGroup: "B+", category: "OBC" });
    expect(seen).toEqual(full);
  });
});
