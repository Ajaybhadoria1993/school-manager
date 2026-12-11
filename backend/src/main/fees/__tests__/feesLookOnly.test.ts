import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { admit, auth, feeSchool, get, pay } from "../../../test/fees";
import { emailOf, postStaff } from "../../../test/logins";
import { addColleague } from "../../../test/schools";

/**
 * A student's fees on the student's page (2026-12-07, owner: "reception, accountant, admin, principal, director, vice principal ko dikhe;
 * teacher ko nahi"; chose "sirf dekhna" for the vice principal and the director). fees.view now reads one student's account too; the vice
 * principal and management start with it. Looking only: no payment, and the list of every student's fees stays with fees.collect.
 */
const PASSWORD = "Staff@Desk1";
const signIn = async (email: string) => (await request(app).post("/api/v1/auth/login").send({ identifier: email, password: PASSWORD })).body.data.accessToken as string;

async function staffLogin(token: string, role: string, username: string) {
  const made = await postStaff(token, { name: `The ${role.replace("_", " ")}`, role, login: { username, password: PASSWORD } });
  expect(made.status, JSON.stringify(made.body)).toBe(201);
  return signIn(emailOf(username));
}

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("a student's fees, only to look", () => {
  it("the vice principal and the director read one student's fees but take no payment and do not get the list of all students", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    expect((await pay(s.token, asha.id, 1000)).status).toBe(201);
    for (const [role, username] of [["vice_principal", "vp_look"], ["management", "dir_look"]]) {
      const token = await staffLogin(s.token, role, username);
      const read = await get(token, `/students/${asha.id}`);
      expect(read.status, `${role}: ${JSON.stringify(read.body)}`).toBe(200);
      expect(read.body.data.totals.paid).toBe(1000);
      expect((await pay(token, asha.id, 500)).status, role).toBe(403);
      expect((await get(token, "/students")).status, role).toBe(403);
    }
  });

  it("a teacher never reads a student's fees; the receptionist and the accountant do", async () => {
    const s = await feeSchool();
    const asha = await admit(s.token, s.c1, "Asha");
    expect((await get(await addColleague(s.tenantId, "teacher"), `/students/${asha.id}`)).status).toBe(403);
    expect((await get(await addColleague(s.tenantId, "receptionist"), `/students/${asha.id}`)).status).toBe(200);
    expect((await get(await addColleague(s.tenantId, "accountant"), `/students/${asha.id}`)).status).toBe(200);
    // Another school's student is not found.
    const other = await feeSchool("Green Valley School");
    expect((await request(app).get(`/api/v1/fees/students/${asha.id}`).set(auth(other.token))).status).toBe(404);
  });
});
