import { beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { emailOf, postTeacher } from "../../../test/logins";
import { itKeepsSchoolsApart } from "../../../test/tenantIsolation";
import { auth } from "../../../test/timetable";
import type { SchoolSession } from "../../../test/schools";

const api = "/api/v1";
const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
const range = () => `from=${today()}&to=${today()}`;

beforeEach(async () => {
  await seedSuperAdmin();
});

itKeepsSchoolsApart("login activity", {
  seed: async (a: SchoolSession) => {
    await postTeacher(a.token, { name: "Poonam Jain", mobile: "9810000001", login: { username: "poonam", password: "Teach3r@Pass" } });
    const signedIn = await request(app).post(`${api}/auth/login`).send({ identifier: emailOf("poonam"), password: "Teach3r@Pass" });
    await request(app).post(`${api}/login-activity/ping`).set(auth(signedIn.body.data.accessToken)).send({ platform: "web" });
    return { userId: signedIn.body.data.user.id as string };
  },

  snapshot: async (a) => (await request(app).get(`${api}/login-activity?${range()}`).set(auth(a.token))).body.data.people,

  lists: [{ name: "the login activity", path: `${api}/login-activity?${range()}`, showsRecords: (body) => body.data.people.length > 0 }],

  probes: [{ name: "reading one person's days", method: "get", path: (c) => `${api}/login-activity/${c.userId}?${range()}` }],
});
