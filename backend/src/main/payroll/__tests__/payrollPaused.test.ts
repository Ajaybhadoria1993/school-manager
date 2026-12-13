import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { auth, day, feeSchool } from "../../../test/fees";
import { postTeacher } from "../../../test/logins";
import { Payslip } from "../models/Payslip";
import { todayInIndia } from "../../students/schemas/students.schemas";

/**
 * Salary slips paused (2026-12-07, owner: "salary ka abhi koi slip waghera generate nahi karo, abhi staff teacher ka salary daal do, jisse idea rahe
 * ki total monthly kharcha kitna hai"): a salary can be set and the monthly total is read; no slip is made, from the website or the app.
 */

const api = "/api/v1/payroll";
const MONTH = todayInIndia().slice(0, 7);

let school: Awaited<ReturnType<typeof feeSchool>>;

beforeEach(async () => {
  await seedSuperAdmin();
  school = await feeSchool();
});

describe("while salary slips are paused", () => {
  it("a salary is set and counted in the month's total, but no slip is made", async () => {
    const meena = (await postTeacher(school.token, { name: "Meena Singh", joiningDate: day(-140) })).body.data.id;
    expect((await request(app).put(`${api}/people/teacher/${meena}`).set(auth(school.token)).send({ basic: 25000 })).status).toBe(200);
    expect((await request(app).get(`${api}/people`).set(auth(school.token))).body.data.totals.all).toEqual({ people: 1, monthly: 25000 });

    const made = await request(app).post(`${api}/months/${MONTH}/generate`).set(auth(school.token)).send({});
    expect(made.status).toBe(409);
    expect(made.body.code).toBe("SLIPS_PAUSED");
    expect(await Payslip.countDocuments({ tenantId: school.tenantId })).toBe(0);
  });
});
