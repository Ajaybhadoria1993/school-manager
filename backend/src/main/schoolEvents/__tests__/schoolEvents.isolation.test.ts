import { beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { admit, auth, day } from "../../../test/fees";
import { itKeepsSchoolsApart } from "../../../test/tenantIsolation";

const api = "/api/v1/school-events";
const EVENT = { title: "Annual Function", startDate: day(10), classIds: [], charge: { amount: 500 }, participation: "optional" };

beforeEach(async () => {
  await seedSuperAdmin();
});

itKeepsSchoolsApart("school events", {
  seed: async (a) => {
    await request(app).post("/api/v1/academics/academic-years/initial").set(auth(a.token)).send({ name: "2026-2027", startDate: day(-150), endDate: day(200) });
    const classId = (await request(app).post("/api/v1/academics/classes").set(auth(a.token)).send({ name: "Class 1", capacity: 50, sectionCount: 0 })).body.data.id as string;
    const student = (await admit(a.token, classId, "Asha")).id;
    const event = (await request(app).post(api).set(auth(a.token)).send(EVENT)).body.data.id as string;
    const receipt = (await request(app).post(`${api}/${event}/students/${student}/payments`).set(auth(a.token)).send({ amount: 200, mode: "cash" })).body.data.id as string;
    return { event, student, receipt, classId };
  },
  snapshot: async (a, c) => ({
    list: (await request(app).get(api).set(auth(a.token))).body.data,
    students: (await request(app).get(`${api}/${c.event}/students`).set(auth(a.token))).body.data,
    receipts: (await request(app).get(`${api}/${c.event}/receipts`).set(auth(a.token))).body.data,
  }),
  lists: [{ name: "the events", path: api, showsRecords: (body) => body.data.items.length > 0 }],
  probes: [
    { name: "reading its event", method: "get", path: (c) => `${api}/${c.event}` },
    { name: "reading its event's children", method: "get", path: (c) => `${api}/${c.event}/students` },
    { name: "reading its event's receipts", method: "get", path: (c) => `${api}/${c.event}/receipts` },
    { name: "changing its event", method: "put", path: (c) => `${api}/${c.event}`, body: () => ({ ...EVENT, title: "Hacked" }) },
    { name: "taking off its event", method: "delete", path: (c) => `${api}/${c.event}` },
    { name: "taking money for its child", method: "post", path: (c) => `${api}/${c.event}/students/${c.student}/payments`, body: () => ({ amount: 100, mode: "cash" }) },
    { name: "saying its child is not joining", method: "post", path: (c) => `${api}/${c.event}/students/${c.student}/choice`, body: () => ({ joining: false }) },
    { name: "cancelling its receipt", method: "post", path: (c) => `${api}/${c.event}/receipts/${c.receipt}/cancel`, body: () => ({ reason: "Hacked" }) },
    { name: "making an event for its class", method: "post", path: () => api, body: (c) => ({ ...EVENT, classIds: [c.classId] }) },
    { name: "downloading its event receipt", method: "get", path: (c) => `/api/v1/accounts/papers/event-receipt/${c.receipt}` },
  ],
});
