import { beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { itKeepsSchoolsApart } from "../../../test/tenantIsolation";
import { addTeacher, auth } from "../../../test/timetable";
import type { SchoolSession } from "../../../test/schools";

const api = "/api/v1/letters";
const letter = { kind: "joining", post: "Teacher", joiningDate: "2026-04-01", body: "Dear Meena," };
const read = async (token: string, path: string) => (await request(app).get(`${api}${path}`).set(auth(token))).body.data;

beforeEach(async () => {
  await seedSuperAdmin();
});

itKeepsSchoolsApart("letters", {
  seed: async (a: SchoolSession) => {
    await request(app).post("/api/v1/academics/academic-years/initial").set(auth(a.token)).send({ name: "2026-2027", startDate: "2026-04-01", endDate: "2027-03-31" });
    const teacherId = await addTeacher(a.token, "Meena Singh");
    const staffId = (await request(app).post("/api/v1/staff/members").set(auth(a.token)).send({ name: "Rita Das", role: "receptionist", mobile: "9876500041" })).body.data.id as string;
    const letterId = (await request(app).post(`${api}/people/teacher/${teacherId}`).set(auth(a.token)).send(letter)).body.data.id as string;
    const made = await request(app).post(`${api}/templates`).set(auth(a.token)).send({ kind: "joining", name: "Ours", body: "Dear {name}" });
    const key = made.body.data.templates.find((t: { name: string }) => t.name === "Ours").key as string;
    return { teacherId, staffId, letterId, key };
  },

  snapshot: async (a, c) => ({ list: await read(a.token, ""), letter: await read(a.token, `/${c.letterId}`), templates: await read(a.token, "/templates") }),

  lists: [
    { name: "the list of people", path: api, showsRecords: (body) => body.data.people.length > 0 },
    { name: "the school's own wording", path: `${api}/templates`, showsRecords: (body) => body.data.templates.some((t: { ready: boolean }) => !t.ready) },
  ],

  probes: [
    { name: "reading its letter", method: "get", path: (c) => `${api}/${c.letterId}` },
    { name: "cancelling its letter", method: "post", path: (c) => `${api}/${c.letterId}/cancel`, body: () => ({ reason: "Not ours" }) },
    { name: "making a letter for its teacher", method: "post", path: (c) => `${api}/people/teacher/${c.teacherId}`, body: () => letter },
    { name: "making a letter for its staff member", method: "post", path: (c) => `${api}/people/staff/${c.staffId}`, body: () => letter },
    { name: "changing its wording", method: "put", path: (c) => `${api}/templates/${c.key}`, body: () => ({ name: "Theirs", body: "Hello" }) },
    { name: "selecting its wording", method: "put", path: (c) => `${api}/templates/${c.key}/select` },
    { name: "removing its wording", method: "delete", path: (c) => `${api}/templates/${c.key}` },
  ],
});
