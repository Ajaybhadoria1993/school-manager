import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { addColleague, createSchool } from "../../../test/schools";
import { StudentFile } from "../models/StudentFile";

/** The admission documents of a student and how complete their record is (2026-11-30). */

const api = "/api/v1/students";
const academics = "/api/v1/academics";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const PDF = Buffer.from("%PDF-1.4\n1 0 obj <<>> endobj\n%%EOF");
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

beforeEach(async () => {
  await seedSuperAdmin();
});

/** A school with Class 5 and LKG, and one student in each: Asha (Class 5, General) and Bina (LKG, OBC). */
async function setUp(name = "Sunrise Public School", mobile = "98765000") {
  const s = await createSchool(name);
  await request(app).post(`${academics}/academic-years/initial`).set(auth(s.token)).send({ name: "2026-2027", startDate: "2026-04-01", endDate: "2027-03-31" });
  const admit = async (className: string, firstName: string, extra: object, parent: string) => {
    const klass = (await request(app).post(`${academics}/classes`).set(auth(s.token)).send({ name: className, capacity: 40, sectionCount: 0 })).body.data;
    const res = await request(app)
      .post(api)
      .set(auth(s.token))
      .send({
        firstName,
        lastName: "Verma",
        gender: "Female",
        dateOfBirth: className === "LKG" ? "2021-05-14" : "2016-05-14",
        address: { line1: "12 MG Road", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
        previousSchool: { name: "Little Flower School" },
        classId: klass.id,
        guardians: [{ name: "Ravi Verma", relation: "Father", isPrimary: true, mobile: parent }],
        ...extra,
      });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body.data.id as string;
  };
  const asha = await admit("Class 5", "Asha", { category: "General" }, `${mobile}01`);
  const bina = await admit("LKG", "Bina", { category: "OBC" }, `${mobile}02`);
  return { ...s, asha, bina };
}

const profile = (token: string, id: string) => request(app).get(`${api}/${id}/profile`).set(auth(token));
const upload = (token: string, id: string, key: string, file: Buffer, name = "scan.pdf") => request(app).put(`${api}/${id}/files/${key}`).set(auth(token)).attach("document", file, name);
const keys = (res: request.Response) => res.body.data.documents.map((d: { key: string }) => d.key);

describe("a student's documents", () => {
  it("asks each student the documents that apply: a TC and marksheet from Class 1, a caste certificate of SC, ST or OBC", async () => {
    const s = await setUp();
    const asha = await profile(s.token, s.asha);
    expect(asha.status, JSON.stringify(asha.body)).toBe(200);
    expect(keys(asha)).toEqual(["birthCertificate", "aadhaarCard", "parentAadhaar", "addressProof", "transferCertificate", "marksheet", "medicalRecord"]);
    expect(keys(await profile(s.token, s.bina))).toEqual(["birthCertificate", "aadhaarCard", "parentAadhaar", "addressProof", "casteCertificate", "medicalRecord"]);
    expect(asha.body.data).toMatchObject({ photo: false });
  });

  it("says which details of the record are there and which are not", async () => {
    const s = await setUp();
    const details = (await profile(s.token, s.asha)).body.data.details as { key: string; done: boolean }[];
    const done = Object.fromEntries(details.map((d) => [d.key, d.done]));
    expect(done).toMatchObject({ address: true, category: true, previousSchool: true, rollNumber: false, bothParents: false, parentLogin: false, aadhaarNumber: false });
    // LKG has no previous school to ask about.
    expect((await profile(s.token, s.bina)).body.data.details.map((d: { key: string }) => d.key)).not.toContain("previousSchool");
  });

  it("keeps one file a document (a new one replaces it), gives it back under a clear name and removes it", async () => {
    const s = await setUp();
    const first = await upload(s.token, s.asha, "birthCertificate", PDF);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    const received = () => first.body.data.documents.find((d: { key: string }) => d.key === "birthCertificate");
    expect(received().file).toMatchObject({ contentType: "application/pdf", size: PDF.length });
    expect(received().file.name).toMatch(/^Birth certificate ADM-\d{4}-\d{4}\.pdf$/);

    await upload(s.token, s.asha, "birthCertificate", PNG, "photo.png");
    expect(await StudentFile.countDocuments({ tenantId: s.tenantId })).toBe(1);
    const got = await request(app).get(`${api}/${s.asha}/files/birthCertificate`).set(auth(s.token));
    expect(got.headers["content-type"]).toContain("image/png");
    expect(got.headers["content-disposition"]).toContain(".png");

    const removed = await request(app).delete(`${api}/${s.asha}/files/birthCertificate`).set(auth(s.token));
    expect(removed.body.data.documents.find((d: { key: string }) => d.key === "birthCertificate").file).toBeNull();
    expect((await request(app).get(`${api}/${s.asha}/files/birthCertificate`).set(auth(s.token))).status).toBe(404);
  });

  it("refuses what is no PDF or picture, a file over 2 MB, no file, and a document not on the list", async () => {
    const s = await setUp();
    expect((await upload(s.token, s.asha, "birthCertificate", Buffer.from("hello"), "a.pdf")).body.code).toBe("DOCUMENT_TYPE");
    expect((await upload(s.token, s.asha, "birthCertificate", Buffer.alloc(2 * 1024 * 1024 + 1), "big.pdf")).body.code).toBe("DOCUMENT_TOO_BIG");
    expect((await request(app).put(`${api}/${s.asha}/files/birthCertificate`).set(auth(s.token))).body.code).toBe("DOCUMENT_MISSING");
    expect((await upload(s.token, s.asha, "somethingElse", PDF)).body.code).toBe("DOCUMENT_NOT_FOUND");
    expect(await StudentFile.countDocuments({ tenantId: s.tenantId })).toBe(0);
  });

  it("follows the school's own list: switched off ones are not asked (a file already received stays), its own are asked of all", async () => {
    const s = await setUp();
    await upload(s.token, s.asha, "medicalRecord", PDF);
    const list = (await request(app).get(`${api}/document-list`).set(auth(s.token))).body.data.items as { key: string; label: string; on: boolean }[];
    expect(list.every((d) => d.on)).toBe(true);
    const items = [...list.map((d) => ({ key: d.key, label: d.label, on: !["medicalRecord", "addressProof"].includes(d.key) })), { key: "d_samagra1", label: "Samagra card", on: true }];
    const saved = await request(app).put(`${api}/document-list`).set(auth(s.token)).send({ items });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body.data.items.at(-1)).toMatchObject({ key: "d_samagra1", label: "Samagra card", custom: true, applies: "all" });

    expect(keys(await profile(s.token, s.asha))).toEqual(["birthCertificate", "aadhaarCard", "parentAadhaar", "transferCertificate", "marksheet", "medicalRecord", "d_samagra1"]);
    expect(keys(await profile(s.token, s.bina))).not.toContain("medicalRecord");
    expect((await upload(s.token, s.bina, "addressProof", PDF)).status).toBe(404);
    expect((await upload(s.token, s.bina, "d_samagra1", PDF)).status).toBe(200);
  });

  it("refuses a list with a document twice, a made-up key or a name already used", async () => {
    const s = await setUp();
    const put = (items: object[]) => request(app).put(`${api}/document-list`).set(auth(s.token)).send({ items });
    for (const items of [
      [{ key: "birthCertificate", label: "Birth certificate", on: true }, { key: "birthCertificate", label: "Birth certificate", on: false }],
      [{ key: "../x", label: "Hack", on: true }],
      [{ key: "d_abcd", label: "birth certificate", on: true }],
      [{ key: "d_abcd", label: "x", on: true }],
    ]) {
      expect((await put(items)).status, JSON.stringify(items)).toBe(400);
    }
  });

  it("never reaches another school's student, and a teacher without the permission cannot upload or change the list", async () => {
    const s = await setUp();
    const other = await setUp("Moonlight School", "91234000");
    expect((await upload(other.token, s.asha, "birthCertificate", PDF)).status).toBe(404);
    expect((await profile(other.token, s.asha)).status).toBe(404);
    const teacher = await addColleague(s.tenantId, "teacher");
    expect((await upload(teacher, s.asha, "birthCertificate", PDF)).status).toBe(403);
    expect((await request(app).put(`${api}/document-list`).set(auth(teacher)).send({ items: [] })).status).toBe(403);
  });
});
