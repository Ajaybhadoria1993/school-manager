import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { addColleague, createSchool } from "../../../test/schools";
import { itKeepsSchoolsApart } from "../../../test/tenantIsolation";
import { addTeacher, auth } from "../../../test/timetable";

/**
 * Whose papers have come (2026-12-06, "kon se student ke kon se doc nahi aaye, ya aa gaye; same teacher aur staff ke"): one list each for the students,
 * the teachers and the staff, with what is still to come, for whoever may see that kind of person (the receptionist from the start).
 */
const api = "/api/v1/documents/status";
const PDF = Buffer.from("%PDF-1.4 a paper");
const status = (token: string, kind: string, query = "") => request(app).get(`${api}/${kind}${query}`).set(auth(token));
const names = (res: request.Response) => (res.body.data.items as { name: string }[]).map((p) => p.name);
const person = (res: request.Response, name: string) => (res.body.data.items as { name: string; received: number; asked: number; missing: string[]; sub: string }[]).find((p) => p.name === name)!;

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("students' papers", () => {
  it("asks each active student what the school's list asks, and says what is still to come", async () => {
    const s = await classroomSchool();
    const res = await status(s.token, "students");
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(names(res)).toEqual(["Asha Verma", "Kabir Rao", "Mira Shah"]);
    expect(res.body.data.counts).toEqual({ all: 3, complete: 0, missing: 3 });
    const asha = person(res, "Asha Verma");
    expect(asha.sub).toBe("Class 5");
    expect(asha.asked).toBe(7);
    expect(asha.missing).toContain("Birth certificate");
    expect(asha.missing).toContain("Transfer certificate (TC)");

    const given = await request(app).put(`/api/v1/students/${s.asha.id}/files/birthCertificate`).set(auth(s.token)).attach("document", PDF, "birth.pdf");
    expect(given.status, JSON.stringify(given.body)).toBe(200);
    const after = person(await status(s.token, "students"), "Asha Verma");
    expect(after.received).toBe(1);
    expect(after.missing).not.toContain("Birth certificate");
    expect(after.missing).toHaveLength(6);
  });

  it("tabs, a search, a class and pages", async () => {
    const s = await classroomSchool();
    expect(names(await status(s.token, "students", "?search=kab"))).toEqual(["Kabir Rao"]);
    expect(names(await status(s.token, "students", `?classId=${s.class1.id}`))).toEqual(["Mira Shah"]);
    expect(names(await status(s.token, "students", "?show=complete"))).toEqual([]);
    expect(names(await status(s.token, "students", "?show=missing"))).toHaveLength(3);
    const first = await status(s.token, "students", "?limit=2&page=1");
    expect(first.body.data).toMatchObject({ total: 3, hasMore: true });
    expect(names(first)).toEqual(["Asha Verma", "Kabir Rao"]);
    expect(names(await status(s.token, "students", "?limit=2&page=2"))).toEqual(["Mira Shah"]);
  });

  it("a student whose every asked paper has come is complete", async () => {
    const s = await classroomSchool();
    const kinds = ["birthCertificate", "aadhaarCard", "parentAadhaar", "addressProof", "transferCertificate", "marksheet", "medicalRecord"];
    for (const key of kinds) expect((await request(app).put(`/api/v1/students/${s.mira.id}/files/${key}`).set(auth(s.token)).attach("document", PDF, "a.pdf")).status).toBe(200);
    const res = await status(s.token, "students");
    expect(res.body.data.counts).toEqual({ all: 3, complete: 1, missing: 2 });
    expect(names(await status(s.token, "students", "?show=complete"))).toEqual(["Mira Shah"]);
    expect(person(res, "Mira Shah").missing).toEqual([]);
  });

  it("a paper the school switched off is not asked", async () => {
    const s = await classroomSchool();
    const list = (await request(app).get("/api/v1/students/document-list").set(auth(s.token))).body.data.items as { key: string; label: string; on: boolean }[];
    const saved = await request(app)
      .put("/api/v1/students/document-list")
      .set(auth(s.token))
      .send({ items: list.map((item) => ({ key: item.key, label: item.label, on: item.key !== "medicalRecord" })) });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const asha = person(await status(s.token, "students"), "Asha Verma");
    expect(asha.asked).toBe(6);
    expect(asha.missing).not.toContain("Medical / vaccination record");
  });
});

describe("teachers' and staff papers", () => {
  it("lists the active teachers with the joining papers still to come", async () => {
    const s = await classroomSchool();
    const before = await status(s.token, "teachers");
    expect(before.status, JSON.stringify(before.body)).toBe(200);
    expect(names(before)).toEqual(["Dev Patel", "Kiran Rao", "Meena Singh"]);
    expect(person(before, "Meena Singh").asked).toBe(17);
    expect(person(before, "Meena Singh").missing).toContain("PAN card");

    const put = await request(app).put(`/api/v1/staff/teachers/${s.meena}/documents/panCard`).set(auth(s.token)).attach("document", PDF, "pan.pdf");
    expect(put.status, JSON.stringify(put.body)).toBe(200);
    const after = await status(s.token, "teachers");
    expect(person(after, "Meena Singh")).toMatchObject({ received: 1 });
    expect(person(after, "Meena Singh").missing).not.toContain("PAN card");
    expect(person(after, "Dev Patel").received).toBe(0);
    expect(names(await status(s.token, "teachers", "?show=complete"))).toEqual([]);
  });

  it("lists the staff with their post, and leaves out the teaching certificates", async () => {
    const s = await createSchool("Sunrise Public School");
    const added = await request(app).post("/api/v1/staff/members").set(auth(s.token)).send({ name: "Ravi Menon", role: "librarian", mobile: "9800099999" });
    expect(added.status, JSON.stringify(added.body)).toBe(201);
    const res = await status(s.token, "staff");
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const ravi = person(res, "Ravi Menon");
    expect(ravi.sub).toBe("Librarian");
    expect(ravi.asked).toBe(16);
    expect(ravi.missing).not.toContain("B.Ed / D.El.Ed certificate");
    expect(ravi.missing).toContain("Driving licence (for drivers)");
  });
});

describe("who may ask", () => {
  it("the receptionist reads all three from the start; a teacher or a parent reads none", async () => {
    const s = await classroomSchool();
    const receptionist = await addColleague(s.tenantId, "receptionist");
    for (const kind of ["students", "teachers", "staff"]) {
      expect((await status(receptionist, kind)).status, kind).toBe(200);
      expect((await status(s.tokens.meena, kind)).status, kind).toBe(403);
      expect((await status(s.tokens.ravi, kind)).status, kind).toBe(403);
    }
  });

  it("a role with no pages (management) reads none until the school ticks them", async () => {
    const s = await createSchool("Sunrise Public School");
    const management = await addColleague(s.tenantId, "management");
    for (const kind of ["students", "teachers", "staff"]) expect((await status(management, kind)).status, kind).toBe(403);
  });

  it("refuses a wrong query", async () => {
    const s = await createSchool("Sunrise Public School");
    expect((await status(s.token, "students", "?show=nobody")).status).toBe(400);
    expect((await status(s.token, "students", "?classId=abc")).status).toBe(400);
    expect((await status(s.token, "students", "?limit=500")).status).toBe(400);
  });
});

itKeepsSchoolsApart("documents status", {
  seed: async (a) => {
    await addTeacher(a.token, "Meena Singh", { mobile: "9876500001" });
    await request(app).post("/api/v1/staff/members").set(auth(a.token)).send({ name: "Ravi Menon", role: "librarian", mobile: "9800099999" });
    return {};
  },
  snapshot: async (a) => ({
    teachers: (await status(a.token, "teachers")).body.data,
    staff: (await status(a.token, "staff")).body.data,
  }),
  probes: [],
  lists: [
    { name: "the teachers' papers", path: `${api}/teachers`, showsRecords: (body) => body.data.items.length > 0 },
    { name: "the staff's papers", path: `${api}/staff`, showsRecords: (body) => body.data.items.length > 0 },
  ],
});
