import { beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { itKeepsSchoolsApart } from "../../../test/tenantIsolation";
import { auth } from "../../../test/timetable";

const api = "/api/v1/phone-uploads";

beforeEach(async () => {
  await seedSuperAdmin();
});

itKeepsSchoolsApart("phoneUpload", {
  seed: async (a) => {
    const { id, link } = (await request(app).post(api).set(auth(a.token))).body.data as { id: string; link: string };
    // The phone has sent its picture, so there is a file to try to take.
    await request(app).post(`${api}/phone`).set("X-Upload-Link", link).attach("file", Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1]), "page.jpg");
    return { id };
  },
  snapshot: async (a, c) => (await request(app).get(`${api}/${c.id}`).set(auth(a.token))).body.data.status,
  probes: [
    { name: "asking about its phone upload", method: "get", path: (c) => `${api}/${c.id}` },
    { name: "taking its phone upload's file", method: "get", path: (c) => `${api}/${c.id}/file` },
  ],
});
