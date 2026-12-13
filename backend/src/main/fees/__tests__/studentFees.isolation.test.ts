import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { account, admit, auth, day, feeSchool, get, pay, post } from "../../../test/fees";
import { itKeepsSchoolsApart } from "../../../test/tenantIsolation";

const api = "/api/v1/fees";

beforeEach(async () => {
  await seedSuperAdmin();
});

/** School A with a fee on its class, one student with a receipt, a return and a discount. */
itKeepsSchoolsApart("student fees", {
  seed: async (a) => {
    await request(app).post("/api/v1/academics/academic-years/initial").set(auth(a.token)).send({ name: "2026-2027", startDate: day(-150), endDate: day(200) });
    const klass = (await request(app).post("/api/v1/academics/classes").set(auth(a.token)).send({ name: "Class 1", capacity: 100, sectionCount: 0 })).body.data.id as string;
    await post(a.token, `/structure/${klass}/items`, { name: "Tuition fee", group: "yearly", amount: 20000 });
    const student = (await admit(a.token, klass, "Asha")).id;
    await request(app).put(`${api}/students/${student}/discount`).set(auth(a.token)).send({ mode: "amount", value: 100, reason: "Sibling" });
    const payment = (await pay(a.token, student, 25000, { advance: true })).body.data.receiptId as string;
    const refund = (await post(a.token, `/students/${student}/refunds`, { amount: 100, paidOn: day(0), mode: "cash", note: "Extra money" })).body.data.refunds[0].id as string;
    return { klass, student, payment, refund };
  },

  snapshot: async (a, c) => ({ account: await account(a.token, c.student), list: (await get(a.token, "/students")).body.data }),

  lists: [{ name: "the student fees", path: `${api}/students`, showsRecords: (body) => body.data.summary.students > 0 }],

  probes: [
    { name: "reading its class's students", method: "get", path: (c) => `${api}/students?classId=${c.klass}` },
    { name: "reading its student's fees", method: "get", path: (c) => `${api}/students/${c.student}` },
    { name: "marking its student old", method: "put", path: () => `${api}/students/type`, body: (c) => ({ studentIds: [c.student], type: "old" }) },
    { name: "choosing optional fees", method: "put", path: (c) => `${api}/students/${c.student}/optional`, body: () => ({ itemIds: [] }) },
    { name: "giving a discount", method: "put", path: (c) => `${api}/students/${c.student}/discount`, body: () => ({ mode: "percent", value: 100, reason: "Hacked" }) },
    { name: "removing the discount", method: "delete", path: (c) => `${api}/students/${c.student}/discount` },
    { name: "writing the student's own fees", method: "put", path: (c) => `${api}/students/${c.student}/lines`, body: () => ({ lines: [{ name: "Hacked", dueDate: day(1), amount: 1 }] }) },
    { name: "bringing the class fees back", method: "delete", path: (c) => `${api}/students/${c.student}/lines` },
    { name: "taking a payment", method: "post", path: (c) => `${api}/students/${c.student}/payments`, body: () => ({ amount: 1, paidOn: day(0), mode: "cash" }) },
    { name: "cancelling its receipt", method: "post", path: (c) => `${api}/students/${c.student}/payments/${c.payment}/cancel`, body: () => ({ reason: "Hacked" }) },
    { name: "settling the account", method: "post", path: (c) => `${api}/students/${c.student}/settle`, body: () => ({ total: 6000, note: "Hacked" }) },
    { name: "giving money back", method: "post", path: (c) => `${api}/students/${c.student}/refunds`, body: () => ({ amount: 1, paidOn: day(0), mode: "cash", note: "Hacked" }) },
    { name: "cancelling its return", method: "post", path: (c) => `${api}/students/${c.student}/refunds/${c.refund}/cancel`, body: () => ({ reason: "Hacked" }) },
  ],
});

describe("another school's receipt under a student of one's own", () => {
  it("is not found, and stays as it was", async () => {
    const a = await feeSchool("Sunrise Public School");
    const b = await feeSchool("Moonrise Public School");
    const theirs = (await admit(a.token, a.c1, "Asha")).id;
    const mine = (await admit(b.token, b.c1, "Bina")).id;
    const receipt = (await pay(a.token, theirs, 500)).body.data.receiptId as string;
    const res = await post(b.token, `/students/${mine}/payments/${receipt}/cancel`, { reason: "Hacked" });
    expect(res.status).toBe(404);
    expect(res.body.code).toBe("FEE_RECEIPT_NOT_FOUND");
    expect((await account(a.token, theirs)).payments[0].status).toBe("valid");
  });
});
