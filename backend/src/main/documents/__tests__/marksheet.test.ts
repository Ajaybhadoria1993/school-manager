import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { addColleague } from "../../../test/schools";
import { itKeepsSchoolsApart } from "../../../test/tenantIsolation";
import { auth } from "../../../test/timetable";
import { Tenant } from "../../tenants/models/Tenant";

/**
 * Marksheet templates (2026-12-20, the owner: "fully customise, school apne hisaab se; LKG UKG ke alag, badon ke alag; header footer same"):
 * one header and footer for the school, and any number of templates, each for the classes it is chosen for.
 */
const api = "/api/v1/documents/marksheet";
const read = (token: string) => request(app).get(api).set(auth(token));
const create = (token: string, body: object) => request(app).post(`${api}/templates`).set(auth(token)).send(body);
const save = (token: string, id: string, body: object) => request(app).put(`${api}/templates/${id}`).set(auth(token)).send(body);
const remove = (token: string, id: string) => request(app).delete(`${api}/templates/${id}`).set(auth(token));
const saveHead = (token: string, body: object) => request(app).put(`${api}/letterhead`).set(auth(token)).send(body);

/** The school's own format from the owner's photo. */
const termWise = (classIds: string[], name = "Class 5 marksheet") => ({
  name,
  classIds,
  studentFields: [
    { key: "name", label: "Student Name", size: "full" },
    { key: "fatherName", label: "Father's Name", size: "half" },
    { key: "custom", label: "Reg. No.", size: "small" },
  ],
  columns: [
    { label: "TERM - I", counts: 20 },
    { label: "MID - TERM", counts: 20 },
    { label: "TERM - II", counts: 20 },
    { label: "ANNUAL EXAM", counts: 80 },
  ],
  subjects: [
    {
      name: "English",
      parts: [
        { name: "Written", cells: [40, 80, 40, 80] },
        { name: "Oral", cells: [10, 20, 10, 20] },
      ],
    },
    { name: "EVS", parts: [{ name: "Oral", cells: [50, 100, 50, 100] }] },
    { name: "Drawing & SUPW", parts: [{ name: "", cells: ["grade", "grade", null, "grade"] }] },
  ],
  summary: [
    { key: "total", label: "Total marks" },
    { key: "custom", label: "Height and weight" },
  ],
  tableTitle: "Statement Of Marks",
  totalColumn: "Grand Total",
  totalRow: "Total",
  percentageRow: null,
  summaryPairs: true,
});

/** One subject line under one exam. */
const oneExam = (parts: object[]) => ({ columns: [{ label: "Annual", counts: 100 }], subjects: [{ name: "English", parts }] });

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("a school's marksheet templates", () => {
  it("start empty, with the school's own name in the header, its classes and what each studies", async () => {
    const s = await classroomSchool();
    await Tenant.updateOne({ _id: s.tenantId }, { $set: { "profile.udiseCode": "23060130204" } });
    const res = await read(s.token);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.templates).toEqual([]);
    expect(res.body.data.school).toMatchObject({ name: "Sunrise Public School", topLine: expect.stringContaining("DISE CODE - 23060130204") });
    expect(res.body.data.letterhead).toEqual({ layout: "classic", color: "#1e2a6e", textSize: "medium", title: "STUDENT PROGRESS REPORT CARD", titleColor: null, showSession: false, fieldStyle: "lines", signaturesInTable: false, watermarkLogo: false, watermarkName: false, name: null, topLine: null, address: null, email: null, phone: null, showLogo: true, signatures: ["Principal Signature", "Class Teacher Signature"], footerNote: null });
    const five = res.body.data.classes.find((c: { name: string }) => c.name === "Class 5");
    expect(five.subjects).toEqual(["Mathematics", "English"]);
    expect(res.body.data.subjects).toEqual(expect.arrayContaining(["English", "Mathematics"]));
  });

  it("are saved as typed and read back, then changed", async () => {
    const s = await classroomSchool();
    const made = await create(s.token, termWise([s.class5.id]));
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    expect(made.body.data).toMatchObject(termWise([s.class5.id]));
    const changed = await save(s.token, made.body.data.id, { ...termWise([s.class5.id, s.class1.id]), summary: [] });
    expect(changed.status, JSON.stringify(changed.body)).toBe(200);
    const list = (await read(s.token)).body.data.templates;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: made.body.data.id, summary: [], classIds: [s.class5.id, s.class1.id] });
  });

  it("take any mix in the boxes: marks of its own for every line, a grade, or nothing for an exam", async () => {
    const s = await classroomSchool();
    const body = { ...termWise([s.class1.id]), ...oneExam([{ name: "", cells: ["grade"] }]) };
    const made = await create(s.token, body);
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    expect(made.body.data.subjects).toEqual([{ name: "English", parts: [{ name: "", cells: ["grade"] }] }]);
  });

  it("give a class only one template, and say which has it", async () => {
    const s = await classroomSchool();
    await create(s.token, termWise([s.class5.id], "Seniors"));
    const res = await create(s.token, termWise([s.class5.id], "Another"));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("MARKSHEET_CLASS_TAKEN");
    expect(res.body.details).toEqual([{ path: "classIds", message: 'Class 5 already uses "Seniors"' }]);
    const named = await create(s.token, termWise([s.class1.id], "seniors"));
    expect(named.status).toBe(409);
    expect(named.body.code).toBe("MARKSHEET_NAME_TAKEN");
  });

  it("refuse a half filled one, naming the box", async () => {
    const s = await classroomSchool();
    const res = await create(s.token, { ...termWise([s.class5.id]), name: " ", subjects: [] });
    expect(res.status).toBe(400);
    const paths = res.body.details.map((d: { path: string }) => d.path);
    expect(paths).toEqual(expect.arrayContaining(["name", "subjects"]));
    const marks = await create(s.token, { ...termWise([s.class5.id]), ...oneExam([{ name: "", cells: [0] }]) });
    expect(marks.body.details[0]).toMatchObject({ path: "subjects.0.parts.0.cells.0", message: "A number from 1 to 1000, G or empty" });
    const short = await create(s.token, { ...termWise([s.class5.id]), ...oneExam([{ name: "", cells: [] }]) });
    expect(short.body.details[0]).toMatchObject({ path: "subjects.0.parts.0.cells", message: "Fill a box for every exam" });
    const unnamed = await create(s.token, { ...termWise([s.class5.id]), ...oneExam([{ name: "Written", cells: [80] }, { name: "", cells: [20] }]) });
    expect(unnamed.body.details[0]).toMatchObject({ path: "subjects.0.parts.1.name", message: "Name this line" });
  });

  it("can be removed", async () => {
    const s = await classroomSchool();
    const id = (await create(s.token, termWise([s.class5.id]))).body.data.id;
    expect((await remove(s.token, id)).status).toBe(200);
    expect((await read(s.token)).body.data.templates).toEqual([]);
    expect((await remove(s.token, id)).status).toBe(404);
  });

  it("share one header and footer: nothing typed is the school's own, an emptied line is not printed", async () => {
    const s = await classroomSchool();
    const res = await saveHead(s.token, { layout: "modern", color: "#c62828", textSize: "large", title: "REPORT CARD", titleColor: "#c62828", showSession: true, fieldStyle: "boxes", signaturesInTable: true, watermarkLogo: true, watermarkName: false, name: "HOLY BUDS INTERNATIONAL SCHOOL", topLine: null, address: "Circular Road, Shivpuri", email: "", phone: "9243426316, 9770400359", showLogo: true, signatures: ["Principal", "Class Teacher", "Parent"], footerNote: "" });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((await read(s.token)).body.data.letterhead).toEqual({ layout: "modern", color: "#c62828", textSize: "large", title: "REPORT CARD", titleColor: "#c62828", showSession: true, fieldStyle: "boxes", signaturesInTable: true, watermarkLogo: true, watermarkName: false, name: "HOLY BUDS INTERNATIONAL SCHOOL", topLine: null, address: "Circular Road, Shivpuri", email: "", phone: "9243426316, 9770400359", showLogo: true, signatures: ["Principal", "Class Teacher", "Parent"], footerNote: "" });
  });

  it("take each of the designs, and no other", async () => {
    const s = await classroomSchool();
    const head = { color: "#7a1f2b", textSize: "medium", title: "REPORT CARD", titleColor: null, showSession: false, fieldStyle: "lines", signaturesInTable: false, watermarkLogo: false, watermarkName: false, name: null, topLine: null, address: null, email: null, phone: null, showLogo: true, signatures: [], footerNote: null };
    for (const layout of ["classic", "modern", "compact", "frame", "stripe", "cream"]) {
      const res = await saveHead(s.token, { ...head, layout });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect((await read(s.token)).body.data.letterhead.layout).toBe(layout);
    }
    expect((await saveHead(s.token, { ...head, layout: "poster" })).status).toBe(400);
  });

  it("say the running session, and keep a second logo (the board's) that comes inside the answer", async () => {
    const s = await classroomSchool();
    const before = (await read(s.token)).body.data;
    expect(before.school.session).toEqual(expect.any(String));
    expect(before.boardLogo).toBeNull();
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWkpgQAAAABJRU5ErkJggg==", "base64");
    const put = await request(app).put(`${api}/logo`).set(auth(s.token)).attach("logo", png, "board.png");
    expect(put.status, JSON.stringify(put.body)).toBe(200);
    expect(put.body.data.boardLogo).toBe(`data:image/png;base64,${png.toString("base64")}`);
    expect((await read(s.token)).body.data.boardLogo).toBe(put.body.data.boardLogo);
    const notPicture = await request(app).put(`${api}/logo`).set(auth(s.token)).attach("logo", Buffer.from("hello"), "x.png");
    expect(notPicture.body.code).toBe("LOGO_NOT_IMAGE");
    expect((await request(app).put(`${api}/logo`).set(auth(s.tokens.dev)).attach("logo", png, "board.png")).status).toBe(403);
    expect((await request(app).delete(`${api}/logo`).set(auth(s.token))).status).toBe(200);
    expect((await read(s.token)).body.data.boardLogo).toBeNull();
  });

  it("are for whoever may set the grading: a teacher is refused", async () => {
    const s = await classroomSchool();
    expect((await read(s.tokens.dev)).status).toBe(403);
    expect((await create(s.tokens.dev, termWise([s.class5.id]))).status).toBe(403);
    expect((await read(await addColleague(s.tenantId, "accountant"))).status).toBe(403);
  });
});

itKeepsSchoolsApart("marksheet templates", {
  seed: async (a) => {
    const year = await request(app).post("/api/v1/academics/academic-years/initial").set(auth(a.token)).send({ name: "2026-2027", startDate: "2026-04-01", endDate: "2027-03-31" });
    expect(year.status).toBeLessThan(300);
    const klass = (await request(app).post("/api/v1/academics/classes").set(auth(a.token)).send({ name: "Class 5", capacity: 40, sectionCount: 0 })).body.data;
    const made = await create(a.token, termWise([klass.id]));
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    return { id: made.body.data.id as string, classId: klass.id as string };
  },
  snapshot: async (a) => (await read(a.token)).body.data.templates,
  lists: [{ name: "the marksheet page", path: api, showsRecords: (body) => body.data.templates.length > 0 }],
  probes: [
    { name: "changing a template", method: "put", path: (c) => `${api}/templates/${c.id}`, body: () => termWise([]) },
    { name: "removing a template", method: "delete", path: (c) => `${api}/templates/${c.id}` },
    { name: "making a template for another school's class", method: "post", path: () => `${api}/templates`, body: (c) => termWise([c.classId]) },
  ],
});
