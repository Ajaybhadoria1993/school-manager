import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { admit, auth, feeSchool } from "../../../test/fees";

/**
 * Brothers and sisters (2026-12-07, owner: "kisi parent ke 1 se zyada bachche hain to wahan discount ka option dikhe"). A student's account
 * names the other active students who share a parent with them; the screen offers the sibling discount from it. Nothing is given by itself.
 */
const view = async (token: string, id: string) => (await request(app).get(`/api/v1/fees/students/${id}`).set(auth(token))).body.data;
const father = (mobile: string) => ({ guardians: [{ name: "Suresh Verma", relation: "Father", isPrimary: true, mobile }] });

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("siblings on a student's fees", () => {
  it("names the other children of the same parent, not anyone else's, and gives no discount by itself", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha", undefined, father("9811100000"));
    // The same father, found by his number: linked by his id.
    const kabir = await admit(s.token, s.c1, "Kabir", undefined, { guardians: [{ guardianId: asha.guardians[0].id, name: "Suresh Verma", relation: "Father", isPrimary: true, mobile: "9811100000" }] });
    const other = await admit(s.token, s.c1, "Meera");

    const a = await view(s.token, asha.id);
    expect(a.siblings).toEqual([{ id: kabir.id, name: "Kabir Verma", classLabel: expect.any(String) }]);
    expect(a.discount).toBeNull();
    expect((await view(s.token, kabir.id)).siblings).toEqual([expect.objectContaining({ id: asha.id, name: "Asha Verma" })]);
    expect((await view(s.token, other.id)).siblings).toEqual([]);

    // A child who left is no longer counted.
    const left = await request(app).post("/api/v1/students/deactivate").set(auth(s.token)).send({ ids: [kabir.id], reason: "Moved away", duesReason: "Will pay later" });
    expect(left.status, JSON.stringify(left.body)).toBe(200);
    expect((await view(s.token, asha.id)).siblings).toEqual([]);
  });
});
