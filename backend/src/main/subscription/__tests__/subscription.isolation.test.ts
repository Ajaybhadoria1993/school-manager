import { beforeEach } from "vitest";
import request from "supertest";
import { Types } from "mongoose";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { itKeepsSchoolsApart } from "../../../test/tenantIsolation";
import { Student } from "../../students/models/Student";
import { PricingPlan } from "../models/PricingPlan";

const api = "/api/v1/subscription";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

beforeEach(async () => {
  await seedSuperAdmin();
});

itKeepsSchoolsApart("subscription", {
  seed: async (a) => {
    await PricingPlan.create({ key: "default", slabs: [{ upTo: null, rate: 15 }] });
    await Student.collection.insertOne({ tenantId: new Types.ObjectId(a.tenantId), status: "active", admissionNumber: "A1", firstName: "S" });
    // One payment made (school A has a history) and one order still open.
    const first = (await request(app).post(`${api}/orders`).set(auth(a.token)).send({ cycle: "monthly" })).body.data.id as string;
    await request(app).post(`${api}/orders/${first}/confirm`).set(auth(a.token)).send({});
    const open = (await request(app).post(`${api}/orders`).set(auth(a.token)).send({ cycle: "monthly" })).body.data.id as string;
    return { open };
  },

  snapshot: async (a) => (await request(app).get(api).set(auth(a.token))).body.data,

  lists: [{ name: "the payments", path: api, showsRecords: (body) => body.data.payments.length > 0 }],

  probes: [{ name: "paying its order", method: "post", path: (c) => `${api}/orders/${c.open}/confirm`, body: () => ({}) }],
});
