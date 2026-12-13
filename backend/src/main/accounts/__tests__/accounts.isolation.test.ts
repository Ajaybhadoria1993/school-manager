import { beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { admit, auth, day, pay } from "../../../test/fees";
import { itKeepsSchoolsApart } from "../../../test/tenantIsolation";

const api = "/api/v1/accounts";

beforeEach(async () => {
  await seedSuperAdmin();
});

/** School A with a student and a receipt: the other school may not read or make a link to anything of it. */
itKeepsSchoolsApart("accounts papers", {
  seed: async (a) => {
    await request(app).post("/api/v1/academics/academic-years/initial").set(auth(a.token)).send({ name: "2026-2027", startDate: day(-150), endDate: day(200) });
    const klass = (await request(app).post("/api/v1/academics/classes").set(auth(a.token)).send({ name: "Class 1", capacity: 100, sectionCount: 0 })).body.data.id as string;
    await request(app).post(`/api/v1/fees/structure/${klass}/items`).set(auth(a.token)).send({ name: "Tuition fee", group: "yearly", amount: 20000 });
    const student = (await admit(a.token, klass, "Asha")).id;
    const payment = (await pay(a.token, student, 500)).body.data.receiptId as string;
    return { student, payment };
  },
  snapshot: async (a, c) => (await request(app).get(`${api}/papers/fee-receipt/${c.payment}`).set(auth(a.token))).headers["content-length"],
  lists: [{ name: "the day book", path: `${api}/day-book?from=${day(-1)}&to=${day(0)}`, showsRecords: (body) => body.data.entries.length > 0 }],
  probes: [
    { name: "downloading its receipt", method: "get", path: (c) => `${api}/papers/fee-receipt/${c.payment}` },
    { name: "downloading its student's bill", method: "get", path: (c) => `${api}/papers/fee-bill/${c.student}` },
    { name: "making a link to its receipt", method: "post", path: (c) => `${api}/papers/fee-receipt/${c.payment}/share`, body: () => ({ notify: true }) },
  ],
});
