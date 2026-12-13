import { beforeEach, vi } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { auth, day } from "../../../test/fees";
import { postTeacher } from "../../../test/logins";
import { itKeepsSchoolsApart } from "../../../test/tenantIsolation";
import { todayInIndia } from "../../students/schemas/students.schemas";

// The slips of a month, paused for the school since 2026-12-07 (SLIPS_PAUSED, payrollPaused.test.ts), are tested as they work when switched on.
vi.mock("../constants", async (original) => ({ ...(await original<typeof import("../constants")>()), SLIPS_PAUSED: false }));

const api = "/api/v1/payroll";
const MONTH = (() => {
  const [y, m] = todayInIndia().split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
})();

beforeEach(async () => {
  await seedSuperAdmin();
});

itKeepsSchoolsApart("payroll", {
  seed: async (a) => {
    await request(app).post("/api/v1/academics/academic-years/initial").set(auth(a.token)).send({ name: "2026-2027", startDate: day(-150), endDate: day(200) });
    const teacher = (await postTeacher(a.token, { name: "Meena Singh", joiningDate: day(-140) })).body.data.id as string;
    await request(app).put(`${api}/people/teacher/${teacher}`).set(auth(a.token)).send({ basic: 20000, allowances: [], deductions: [], paidLeaves: 1 });
    await request(app).post(`${api}/months/${MONTH}/generate`).set(auth(a.token)).send({});
    const slip = (await request(app).get(`${api}/months/${MONTH}`).set(auth(a.token))).body.data.items[0].id as string;
    const now = todayInIndia().slice(0, 7);
    const given = await request(app).post(`${api}/payments`).set(auth(a.token)).send({ month: now, paidOn: day(0), mode: "cash" });
    const payment = (await request(app).get(`${api}/people?month=${now}`).set(auth(a.token))).body.data.items[0].paid.id as string;
    return { teacher, slip, payment, batch: given.body.data.batch as string };
  },
  snapshot: async (a, c) => ({ month: (await request(app).get(`${api}/months/${MONTH}`).set(auth(a.token))).body.data, one: (await request(app).get(`${api}/slips/${c.slip}`).set(auth(a.token))).body.data, person: (await request(app).get(`${api}/people/teacher/${c.teacher}`).set(auth(a.token))).body.data }),
  lists: [{ name: "the people", path: `${api}/people`, showsRecords: (body) => body.data.items.length > 0 }],
  probes: [
    { name: "reading its person's salary", method: "get", path: (c) => `${api}/people/teacher/${c.teacher}` },
    { name: "setting its person's salary", method: "put", path: (c) => `${api}/people/teacher/${c.teacher}`, body: () => ({ basic: 1, allowances: [], deductions: [], paidLeaves: 1 }) },
    { name: "reading its slip", method: "get", path: (c) => `${api}/slips/${c.slip}` },
    { name: "changing its slip", method: "put", path: (c) => `${api}/slips/${c.slip}`, body: () => ({ unpaidDays: 30 }) },
    { name: "paying its slip", method: "post", path: (c) => `${api}/slips/${c.slip}/pay`, body: () => ({ paidOn: day(0), mode: "cash" }) },
    { name: "opening its slip again", method: "post", path: (c) => `${api}/slips/${c.slip}/reopen`, body: () => ({ reason: "Hacked" }) },
    { name: "making a slip for its person", method: "post", path: () => `${api}/months/${MONTH}/generate`, body: (c) => ({ people: [{ type: "teacher", id: c.teacher }] }) },
    { name: "paying its person", method: "post", path: () => `${api}/payments`, body: (c) => ({ month: todayInIndia().slice(0, 7), paidOn: day(0), mode: "cash", people: [{ type: "teacher", id: c.teacher }] }) },
    { name: "undoing its payment", method: "post", path: (c) => `${api}/payments/${c.payment}/undo` },
    { name: "undoing its pay all", method: "post", path: (c) => `${api}/payments/batch/${c.batch}/undo` },
    { name: "a salary slip PDF", method: "get", path: (c) => `/api/v1/accounts/papers/salary-slip/${c.slip}` },
  ],
});
