import { beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { itKeepsSchoolsApart } from "../../../test/tenantIsolation";
import { auth } from "../../../test/timetable";
import type { SchoolSession } from "../../../test/schools";
import { HistoryService } from "../services/history.service";

const api = "/api/v1";

beforeEach(async () => {
  await seedSuperAdmin();
});

itKeepsSchoolsApart("history", {
  seed: async (a: SchoolSession) => {
    const subject = await request(app).post(`${api}/subjects`).set(auth(a.token)).send({ name: "Mathematics" });
    await HistoryService.idle();
    return { subjectId: subject.body.data.id as string };
  },

  snapshot: async (a) => {
    await HistoryService.idle();
    return (await request(app).get(`${api}/history`).set(auth(a.token))).body.data.items.map((i: { id: string }) => i.id);
  },

  lists: [{ name: "the school's history", path: `${api}/history`, showsRecords: (body) => body.data.items.length > 0 }],

  // The log has no route that takes one record's id to change: only the list. Asking for school A's record by id finds nothing for B.
  probes: [],
});
