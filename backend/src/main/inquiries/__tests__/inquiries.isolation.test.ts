import { beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { itKeepsSchoolsApart } from "../../../test/tenantIsolation";
import { auth } from "../../../test/timetable";
import { addColleague, type SchoolSession } from "../../../test/schools";

const api = "/api/v1/inquiries";
const family = { parentName: "Rohit Sharma", mobile: "9876500001", childName: "Aarav Sharma", source: "walk_in" };
const read = async (token: string, path: string) => (await request(app).get(`${api}${path}`).set(auth(token))).body.data;

beforeEach(async () => {
  await seedSuperAdmin();
});

itKeepsSchoolsApart("inquiries", {
  seed: async (a: SchoolSession) => {
    const desk = await addColleague(a.tenantId, "receptionist");
    const inquiryId = (await request(app).post(api).set(auth(desk)).send(family)).body.data.id as string;
    const personId = (await request(app).post(`${api}/people`).set(auth(desk)).send({ kind: "teacher", name: "Kavita Rao", mobile: "9876500011" })).body.data.id as string;
    await request(app).put(`${api}/people/${personId}/resume`).set(auth(desk)).attach("resume", Buffer.from("%PDF-1.7 cv"), "cv.pdf");
    return { inquiryId, personId };
  },

  snapshot: async (a, c) => ({ list: await read(a.token, ""), one: await read(a.token, `/${c.inquiryId}`), people: await read(a.token, "/people?kind=teacher") }),

  lists: [
    { name: "the list of inquiries", path: api, showsRecords: (body) => body.data.items.length > 0 },
    { name: "the teachers who came", path: `${api}/people?kind=teacher`, showsRecords: (body) => body.data.items.length > 0 },
  ],

  // Only reads are probed here: an admin never writes an inquiry (403 for both schools). The other school's RECEPTIONIST writing is tried in inquiries.test.ts.
  probes: [
    { name: "reading its inquiry", method: "get", path: (c) => `${api}/${c.inquiryId}` },
    { name: "downloading the resume of a teacher who came", method: "get", path: (c) => `${api}/people/${c.personId}/resume/file` },
  ],
});
