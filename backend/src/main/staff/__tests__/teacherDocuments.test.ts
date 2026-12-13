import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { addColleague, createSchool } from "../../../test/schools";
import { itKeepsSchoolsApart } from "../../../test/tenantIsolation";
import { addTeacher, auth } from "../../../test/timetable";

/**
 * A teacher's joining documents (2026-12-05, "uss teacher k saare doc jo diye aur jo nahi diye, jaisa student mein; filhal optional"): the usual
 * ones a school takes, one file each, uploaded now or any time later. Aadhaar, PAN and bank papers are among them, so the files are only for
 * those who may add or change a teacher.
 */

const api = "/api/v1/staff/teachers";
const PDF = Buffer.from("%PDF-1.4 a degree");
const list = (token: string, id: string) => request(app).get(`${api}/${id}/documents`).set(auth(token));
const put = (token: string, id: string, key: string, file: Buffer = PDF, name = "scan.pdf") => request(app).put(`${api}/${id}/documents/${key}`).set(auth(token)).attach("document", file, name);
const file = (token: string, id: string, key: string) => request(app).get(`${api}/${id}/documents/${key}`).set(auth(token));
const remove = (token: string, id: string, key: string) => request(app).delete(`${api}/${id}/documents/${key}`).set(auth(token));
const received = (res: request.Response) => (res.body.data.documents as { key: string; file: object | null }[]).filter((d) => d.file).map((d) => d.key);

async function setUp() {
  const s = await createSchool("Sunrise Public School");
  return { ...s, id: await addTeacher(s.token, "Meena Singh", { mobile: "9876500001" }) };
}

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("a teacher's documents", () => {
  it("lists the usual joining papers, none received", async () => {
    const s = await setUp();
    const res = await list(s.token, s.id);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const keys = (res.body.data.documents as { key: string }[]).map((d) => d.key);
    expect(keys).toEqual(expect.arrayContaining(["aadhaarCard", "panCard", "graduation", "bed", "experience", "relieving", "bankProof", "policeVerification"]));
    expect(received(res)).toEqual([]);
  });

  it("takes a PDF or a picture, gives it back, and removes it", async () => {
    const s = await setUp();
    const saved = await put(s.token, s.id, "panCard");
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(received(saved)).toEqual(["panCard"]);
    expect((saved.body.data.documents as { key: string; file: { name: string } | null }[]).find((d) => d.key === "panCard")!.file!.name).toBe("PAN card Meena Singh.pdf");
    const got = await file(s.token, s.id, "panCard").buffer(true).parse((r, done) => {
      const parts: Buffer[] = [];
      r.on("data", (c: Buffer) => parts.push(c));
      r.on("end", () => done(null, Buffer.concat(parts)));
    });
    expect(got.status).toBe(200);
    expect(got.body.equals(PDF)).toBe(true);
    expect(received(await remove(s.token, s.id, "panCard"))).toEqual([]);
    expect((await file(s.token, s.id, "panCard")).status).toBe(404);
  });

  it("refuses another kind of file, a file too big and a document not on the list", async () => {
    const s = await setUp();
    expect((await put(s.token, s.id, "panCard", Buffer.from("hello"), "x.pdf")).body.code).toBe("DOCUMENT_TYPE");
    expect((await put(s.token, s.id, "panCard", Buffer.concat([PDF, Buffer.alloc(2 * 1024 * 1024)]))).body.code).toBe("DOCUMENT_TOO_BIG");
    expect((await put(s.token, s.id, "passport")).status).toBe(404);
  });

  it("is the school's office's: a teacher may not see another teacher's papers", async () => {
    const s = await setUp();
    await put(s.token, s.id, "panCard");
    const other = await addColleague(s.tenantId, "teacher");
    for (const res of [await list(other, s.id), await file(other, s.id, "panCard"), await put(other, s.id, "panCard"), await remove(other, s.id, "panCard")]) expect(res.status).toBe(403);
  });
});

itKeepsSchoolsApart("teacher documents", {
  seed: async (a) => {
    const id = await addTeacher(a.token, "Meena Singh", { mobile: "9876500001" });
    expect((await put(a.token, id, "panCard")).status).toBe(200);
    return { id };
  },
  snapshot: async (a, ctx) => (await list(a.token, ctx.id)).body.data,
  probes: [
    { name: "reading the list of a teacher's documents", method: "get", path: (c) => `${api}/${c.id}/documents` },
    { name: "downloading a document", method: "get", path: (c) => `${api}/${c.id}/documents/panCard` },
    { name: "removing a document", method: "delete", path: (c) => `${api}/${c.id}/documents/panCard` },
    // The teacher is looked for before the file is read.
    { name: "uploading a document", method: "put", path: (c) => `${api}/${c.id}/documents/panCard` },
  ],
});
