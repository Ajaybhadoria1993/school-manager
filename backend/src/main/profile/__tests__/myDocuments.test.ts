import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { LOGIN_PASSWORD, classroomSchool, signInAs } from "../../../test/classroom";
import { emailOf, postStaff } from "../../../test/logins";
import { addColleague } from "../../../test/schools";
import { itKeepsSchoolsApart } from "../../../test/tenantIsolation";
import { auth } from "../../../test/timetable";
import { NotificationService } from "../../notifications/services/notification.service";

/**
 * "Teacher aur staff login karein to unhe Documents dikhe, wahan se upload bhi kar sakein, jisse admin ko dikhe" (2026-12-05): one list of
 * papers per person, the same from their own login and from the school's pages. They upload and replace; removing stays with the school.
 */

const MINE = "/api/v1/profile/documents";
const ofStaff = (id: string) => `/api/v1/staff/members/${id}/documents`;
const ofTeacher = (id: string) => `/api/v1/staff/teachers/${id}/documents`;
const PDF = Buffer.from("%PDF-1.4 a paper");
const get = (path: string, token: string) => request(app).get(path).set(auth(token));
const put = (path: string, token: string, file: Buffer = PDF) => request(app).put(path).set(auth(token)).attach("document", file, "scan.pdf");
const del = (path: string, token: string) => request(app).delete(path).set(auth(token));
type Row = { key: string; label: string; file: { name: string } | null };
const keys = (res: request.Response) => (res.body.data.documents as Row[]).map((d) => d.key);
const received = (res: request.Response) => (res.body.data.documents as Row[]).filter((d) => d.file).map((d) => d.key);

/** A school with a receptionist who has a login. */
async function withStaff() {
  const s = await classroomSchool();
  const made = await postStaff(s.token, { name: "Asha Rao", role: "receptionist", mobile: "9876500009", login: { username: "sun.desk", password: LOGIN_PASSWORD } });
  expect(made.status, JSON.stringify(made.body)).toBe(201);
  const list = await get("/api/v1/staff/members", s.token);
  const staffId = (list.body.data.items as { id: string; name: string }[]).find((m) => m.name === "Asha Rao")!.id;
  return { ...s, staffId, desk: await signInAs(emailOf("sun.desk")) };
}

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("my documents", () => {
  it("a teacher uploads from their login and the school sees it, and the other way round", async () => {
    const s = await classroomSchool();
    const mine = await get(MINE, s.tokens.meena);
    expect(mine.status, JSON.stringify(mine.body)).toBe(200);
    expect(keys(mine)).toEqual(expect.arrayContaining(["aadhaarCard", "bed", "tet"]));

    const saved = await put(`${MINE}/panCard`, s.tokens.meena);
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(received(saved)).toEqual(["panCard"]);
    expect(received(await get(ofTeacher(s.meena), s.token))).toEqual(["panCard"]);

    await put(`${ofTeacher(s.meena)}/bed`, s.token);
    expect(received(await get(MINE, s.tokens.meena)).sort()).toEqual(["bed", "panCard"]);
    expect((await get(`${MINE}/bed`, s.tokens.meena)).status).toBe(200);
    // Their own file again: locked once given (docs/requests.md), changed only with a request the admin accepted.
    expect((await put(`${MINE}/bed`, s.tokens.meena)).body.code).toBe("CHANGE_NEEDS_REQUEST");
    // Another teacher sees their own papers only.
    expect(received(await get(MINE, s.tokens.kiran))).toEqual([]);
    expect((await get(`${MINE}/panCard`, s.tokens.kiran)).status).toBe(404);
    // A parent has no such page.
    expect((await get(MINE, s.tokens.ravi)).status).toBe(403);
  });

  it("a staff member has a staff list, and the school sees and opens what they upload", async () => {
    const s = await withStaff();
    const mine = await get(MINE, s.desk);
    expect(mine.status, JSON.stringify(mine.body)).toBe(200);
    expect(keys(mine)).toEqual(expect.arrayContaining(["aadhaarCard", "panCard", "bankProof", "drivingLicence"]));
    expect(keys(mine)).not.toContain("bed");
    expect((await put(`${MINE}/bed`, s.desk)).status).toBe(404);

    expect((await put(`${MINE}/aadhaarCard`, s.desk)).status).toBe(200);
    const seen = await get(ofStaff(s.staffId), s.token);
    expect(seen.status, JSON.stringify(seen.body)).toBe(200);
    expect(received(seen)).toEqual(["aadhaarCard"]);
    expect((seen.body.data.documents as Row[]).find((d) => d.key === "aadhaarCard")!.file!.name).toBe("Aadhaar card Asha Rao.pdf");
    expect((await get(`${ofStaff(s.staffId)}/aadhaarCard`, s.token)).status).toBe(200);
    expect(received(await del(`${ofStaff(s.staffId)}/aadhaarCard`, s.token))).toEqual([]);
    expect(received(await get(MINE, s.desk))).toEqual([]);
  });

  it("removing is the school's; a person without a teacher or staff record has no list", async () => {
    const s = await withStaff();
    await put(`${MINE}/panCard`, s.desk);
    expect((await del(`${MINE}/panCard`, s.desk)).status).toBe(404);
    expect(received(await get(MINE, s.desk))).toEqual(["panCard"]);
    const admin = await get(MINE, s.token);
    expect(admin.status).toBe(404);
    expect(admin.body.code).toBe("PERSON_NOT_FOUND");
    expect((await request(app).get(MINE)).status).toBe(401);
    // The school's pages for staff stay closed to a teacher.
    expect((await get(ofStaff(s.staffId), s.tokens.meena)).status).toBe(403);
    expect((await get(`${ofStaff(s.staffId)}/panCard`, s.tokens.meena)).status).toBe(403);
  });

  it("the school's bell says who uploaded, with a way to their page", async () => {
    const s = await withStaff();
    const principal = await addColleague(s.tenantId, "principal");
    const bell = async () => {
      await NotificationService.idle();
      return (await get("/api/v1/notifications", s.token)).body.data.items as { title: string; body: string; link: string }[];
    };
    await put(`${MINE}/panCard`, s.tokens.meena);
    expect((await bell())[0]).toMatchObject({ title: "Meena Singh uploaded their document", body: "PAN card", link: `/teachers/${s.meena}` });
    await put(`${MINE}/panCard`, s.desk);
    expect((await bell())[0]).toMatchObject({ title: "Asha Rao uploaded their document", link: `/staff?documents=${s.staffId}` });
    await put(`${ofTeacher(s.meena)}/bed`, principal);
    expect((await bell())[0]).toMatchObject({ title: "Colleague uploaded a teacher's document", link: `/teachers/${s.meena}` });
    await put(`${ofStaff(s.staffId)}/bankProof`, principal);
    expect((await bell())[0]).toMatchObject({ title: "Colleague uploaded a staff member's document", link: `/staff?documents=${s.staffId}` });
  });
});

itKeepsSchoolsApart("staff documents", {
  seed: async (a) => {
    const made = await postStaff(a.token, { name: "Asha Rao", role: "receptionist", mobile: "9876500009" });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const id = (await get("/api/v1/staff/members", a.token)).body.data.items[0].id as string;
    expect((await put(`${ofStaff(id)}/panCard`, a.token)).status).toBe(200);
    return { id };
  },
  snapshot: async (a, ctx) => (await get(ofStaff(ctx.id), a.token)).body.data,
  probes: [
    { name: "reading the list of a staff member's documents", method: "get", path: (c) => ofStaff(c.id) },
    { name: "downloading a document", method: "get", path: (c) => `${ofStaff(c.id)}/panCard` },
    { name: "removing a document", method: "delete", path: (c) => `${ofStaff(c.id)}/panCard` },
    // The staff member is looked for before the file is read.
    { name: "uploading a document", method: "put", path: (c) => `${ofStaff(c.id)}/panCard` },
  ],
});
