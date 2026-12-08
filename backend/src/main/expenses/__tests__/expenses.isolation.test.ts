import { beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { auth, day } from "../../../test/fees";
import { itKeepsSchoolsApart } from "../../../test/tenantIsolation";

const api = "/api/v1/expenses";

beforeEach(async () => {
  await seedSuperAdmin();
});

itKeepsSchoolsApart("expenses", {
  seed: async (a) => {
    await request(app).post("/api/v1/academics/academic-years/initial").set(auth(a.token)).send({ name: "2026-2027", startDate: day(-150), endDate: day(200) });
    const vendor = (await request(app).post(`${api}/vendors`).set(auth(a.token)).send({ name: "Gupta Stationers" })).body.data.id as string;
    const expense = (await request(app).post(api).set(auth(a.token)).send({ date: day(-1), head: "Electricity", title: "Bill", amount: 500, mode: "cash", vendorId: vendor })).body.data.id as string;
    return { vendor, expense };
  },
  snapshot: async (a, c) => ({ list: (await request(app).get(api).set(auth(a.token))).body.data, one: (await request(app).get(`${api}/${c.expense}`).set(auth(a.token))).body.data, vendors: (await request(app).get(`${api}/vendors?show=all`).set(auth(a.token))).body.data }),
  lists: [
    { name: "the expenses", path: api, showsRecords: (body) => body.data.items.length > 0 },
    { name: "the vendors", path: `${api}/vendors`, showsRecords: (body) => body.data.items.length > 0 },
  ],
  probes: [
    { name: "reading its expense", method: "get", path: (c) => `${api}/${c.expense}` },
    { name: "cancelling its expense", method: "post", path: (c) => `${api}/${c.expense}/cancel`, body: () => ({ reason: "Hacked" }) },
    { name: "changing its vendor", method: "put", path: (c) => `${api}/vendors/${c.vendor}`, body: () => ({ name: "Hacked" }) },
    { name: "stopping its vendor", method: "post", path: (c) => `${api}/vendors/${c.vendor}/deactivate` },
    { name: "making its vendor active", method: "post", path: (c) => `${api}/vendors/${c.vendor}/reactivate` },
    { name: "writing an expense to its vendor", method: "post", path: () => api, body: (c) => ({ date: day(-1), head: "Electricity", title: "Hacked", amount: 1, mode: "cash", vendorId: c.vendor }) },
  ],
});
