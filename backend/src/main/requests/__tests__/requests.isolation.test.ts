import { beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { itKeepsSchoolsApart } from "../../../test/tenantIsolation";
import { auth } from "../../../test/timetable";
import { addColleague, type SchoolSession } from "../../../test/schools";

const api = "/api/v1/requests";
const PDF = Buffer.from("%PDF-1.7 cv");

beforeEach(async () => {
  await seedSuperAdmin();
});

itKeepsSchoolsApart("change requests", {
  seed: async (a: SchoolSession) => {
    const desk = await addColleague(a.tenantId, "receptionist");
    const personId = (await request(app).post("/api/v1/inquiries/people").set(auth(desk)).send({ kind: "teacher", name: "Kavita Rao", mobile: "9876500011" })).body.data.id as string;
    await request(app).put(`/api/v1/inquiries/people/${personId}/resume`).set(auth(desk)).attach("resume", PDF, "cv.pdf");
    const requestId = (await request(app).post(api).set(auth(desk)).send({ kind: "inquiry_resume", targetId: personId, part: "resume", reason: "Wrong file" })).body.data.id as string;
    return { requestId, personId };
  },

  snapshot: async (a) => ({ list: (await request(app).get(`${api}?status=all`).set(auth(a.token))).body.data }),

  lists: [{ name: "the requests", path: `${api}?status=all`, showsRecords: (body) => body.data.items.length > 0 }],

  probes: [{ name: "answering its request", method: "post", path: (c) => `${api}/${c.requestId}/decide`, body: () => ({ approve: true }) }],
});
