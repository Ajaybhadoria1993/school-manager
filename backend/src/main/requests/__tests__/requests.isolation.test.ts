import { Types } from "mongoose";
import { beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { itKeepsSchoolsApart } from "../../../test/tenantIsolation";
import { auth } from "../../../test/timetable";
import type { SchoolSession } from "../../../test/schools";
import { ChangeRequest } from "../models/ChangeRequest";

const api = "/api/v1/requests";

beforeEach(async () => {
  await seedSuperAdmin();
});

itKeepsSchoolsApart("change requests", {
  seed: async (a: SchoolSession) => {
    const asked = await ChangeRequest.create({
      tenantId: a.tenantId,
      kind: "person_document",
      targetId: new Types.ObjectId(),
      part: "panCard",
      title: "PAN card of Kavita Rao",
      reason: "Wrong file",
      requestedBy: { userId: new Types.ObjectId(), name: "Rita Das", role: "receptionist" },
    });
    return { requestId: asked._id.toString() };
  },

  snapshot: async (a) => ({ list: (await request(app).get(`${api}?status=all`).set(auth(a.token))).body.data }),

  lists: [{ name: "the requests", path: `${api}?status=all`, showsRecords: (body) => body.data.items.length > 0 }],

  probes: [{ name: "answering its request", method: "post", path: (c) => `${api}/${c.requestId}/decide`, body: () => ({ approve: true }) }],
});
