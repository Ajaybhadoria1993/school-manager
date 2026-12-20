import request from "supertest";
import app from "../../../app";
import { itKeepsSchoolsApart } from "../../../test/tenantIsolation";

/** A school's request to change its admin's post is that school's alone. */
const get = (token: string) => request(app).get("/api/v1/role-change").set({ Authorization: `Bearer ${token}` });

itKeepsSchoolsApart("role change requests", {
  seed: async (a) => {
    const res = await request(app).post("/api/v1/role-change").set({ Authorization: `Bearer ${a.token}` }).send({ role: "Director", reason: "Board decision" });
    return { id: res.body.data.id as string };
  },
  snapshot: async (a) => (await get(a.token)).body.data,
  lists: [{ name: "the admin's own request", path: "/api/v1/role-change", showsRecords: (body) => !!body.data.request }],
  probes: [],
});
