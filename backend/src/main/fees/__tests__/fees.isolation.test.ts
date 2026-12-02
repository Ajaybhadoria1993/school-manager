import { beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { itKeepsSchoolsApart } from "../../../test/tenantIsolation";

const api = "/api/v1/fees";
const academics = "/api/v1/academics";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

beforeEach(async () => {
  await seedSuperAdmin();
});

const TUITION = { name: "Tuition fee", group: "yearly", amount: 1000 };
const ONCE = { type: "once", instalments: [{ dueDate: "2026-04-10", amount: 1000 }] };

itKeepsSchoolsApart("fees", {
  seed: async (a) => {
    await request(app).post(`${academics}/academic-years/initial`).set(auth(a.token)).send({ name: "2026-2027", startDate: "2026-04-01", endDate: "2027-03-31" });
    const klass = async (name: string) => (await request(app).post(`${academics}/classes`).set(auth(a.token)).send({ name, capacity: 100, sectionCount: 0 })).body.data.id as string;
    const one = await klass("Class 1");
    const two = await klass("Class 2");
    const made = await request(app).post(`${api}/structure/${one}/items`).set(auth(a.token)).send(TUITION);
    const item = made.body.data.items[0].id as string;
    await request(app).put(`${api}/structure/${one}/plan`).set(auth(a.token)).send(ONCE);
    await request(app).put(`${api}/structure/${one}/full-pay`).set(auth(a.token)).send({ percent: 5, lastDay: "2026-04-30" });
    await request(app).put(`${api}/reminder`).set(auth(a.token)).send({ beforeDays: 12, everyDays: 20 });
    await request(app).put(`${api}/sections`).set(auth(a.token)).send({ sections: [{ id: "yearly", name: "Sunrise tuition", kind: "yearly" }] });
    return { one, two, item };
  },

  snapshot: async (a) => (await request(app).get(`${api}/structure`).set(auth(a.token))).body.data,

  lists: [
    { name: "the fee structure", path: `${api}/structure`, showsRecords: (body) => body.data.classes.some((c: { items: unknown[] }) => c.items.length > 0) },
    { name: "the fee reminder", path: `${api}/structure`, showsRecords: (body) => body.data.reminder.beforeDays === 12 },
    { name: "the fee sections", path: `${api}/structure`, showsRecords: (body) => body.data.sections.some((s: { name: string }) => s.name === "Sunrise tuition") },
  ],

  probes: [
    { name: "adding a fee to its class", method: "post", path: (c) => `${api}/structure/${c.one}/items`, body: () => ({ name: "Hacked", group: "admission", amount: 1 }) },
    { name: "changing its fee", method: "put", path: (c) => `${api}/structure/${c.one}/items/${c.item}`, body: () => ({ ...TUITION, amount: 1 }) },
    { name: "removing its fee", method: "delete", path: (c) => `${api}/structure/${c.one}/items/${c.item}` },
    { name: "changing its instalments", method: "put", path: (c) => `${api}/structure/${c.one}/plan`, body: () => ONCE },
    { name: "setting a discount on its class", method: "put", path: (c) => `${api}/structure/${c.one}/full-pay`, body: () => ({ percent: 99, lastDay: "2026-04-30" }) },
    { name: "removing its discount", method: "delete", path: (c) => `${api}/structure/${c.one}/full-pay` },
    { name: "copying from its class", method: "post", path: (c) => `${api}/structure/${c.one}/copy`, body: (c) => ({ toClassIds: [c.two] }) },
  ],
});
