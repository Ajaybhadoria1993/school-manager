import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { addColleague } from "../../../test/schools";
import { itKeepsSchoolsApart } from "../../../test/tenantIsolation";
import { auth } from "../../../test/timetable";
import { Tenant } from "../../tenants/models/Tenant";
import { DEFAULT_DESIGN } from "../marksheet.constants";
import { MarksheetTemplate } from "../models/MarksheetTemplate";

/**
 * The marksheet's design, one for the school (2027-01-01, the owner: "setting me bas design select karna hai"): the look, the header and footer, and the lines
 * around the marks. The exams and subjects are the exam timetable's (examMarksheetBreak.test.ts).
 */
const api = "/api/v1/documents/marksheet";
const read = (token: string) => request(app).get(api).set(auth(token));
const saveHead = (token: string, body: object) => request(app).put(`${api}/letterhead`).set(auth(token)).send(body);

const HEAD = { layout: "modern", color: "#c62828", textSize: "large", title: "REPORT CARD", titleColor: "#c62828", showSession: true, fieldStyle: "boxes", signaturesInTable: true, watermarkLogo: true, watermarkName: false, name: "HOLY BUDS INTERNATIONAL SCHOOL", topLine: null, address: "Circular Road, Shivpuri", email: "", phone: "9243426316, 9770400359", showLogo: true, signatures: ["Principal", "Class Teacher", "Parent"], footerNote: "" };
const DESIGN = {
  studentFields: [{ key: "name", label: "Student Name", size: "full" }, { key: "custom", label: "Reg. No.", size: "small" }],
  summary: [{ key: "total", label: "Total marks" }, { key: "custom", label: "Height and weight" }],
  tableTitle: "Statement Of Marks",
  totalColumn: "Grand Total",
  totalRow: "Total",
  percentageRow: null,
  summaryPairs: true,
};

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("a school's marksheet design", () => {
  it("starts with the school's own name in the header and the usual lines, and no class while there is no exam timetable", async () => {
    const s = await classroomSchool();
    await Tenant.updateOne({ _id: s.tenantId }, { $set: { "profile.udiseCode": "23060130204" } });
    const res = await read(s.token);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.design).toEqual(DEFAULT_DESIGN);
    expect(res.body.data.classes).toEqual([]);
    expect(res.body.data.school).toMatchObject({ name: "Sunrise Public School", topLine: expect.stringContaining("DISE CODE - 23060130204") });
    expect(res.body.data.letterhead).toEqual({ layout: "classic", color: "#1e2a6e", textSize: "medium", title: "STUDENT PROGRESS REPORT CARD", titleColor: null, showSession: false, fieldStyle: "lines", signaturesInTable: false, watermarkLogo: false, watermarkName: false, name: null, topLine: null, address: null, email: null, phone: null, showLogo: true, signatures: ["Principal Signature", "Class Teacher Signature"], footerNote: null });
  });

  it("is saved as typed and read back; sent without its lines, they stay", async () => {
    const s = await classroomSchool();
    const res = await saveHead(s.token, { ...HEAD, design: DESIGN });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const saved = (await read(s.token)).body.data;
    expect(saved.letterhead).toEqual(HEAD);
    expect(saved.design).toEqual(DESIGN);
    expect((await saveHead(s.token, { ...HEAD, layout: "frame" })).status).toBe(200);
    expect((await read(s.token)).body.data).toMatchObject({ letterhead: { layout: "frame" }, design: DESIGN });
  });

  it("is taken from the template a school made before, until it saves its design", async () => {
    const s = await classroomSchool();
    await MarksheetTemplate.create({ ...DESIGN, tenantId: s.tenantId, name: "Old", nameKey: "old", classIds: [], columns: [{ label: "TERM - I", counts: 20 }], subjects: [{ name: "EVS", parts: [{ name: "", cells: [50] }] }] });
    expect((await read(s.token)).body.data.design).toEqual(DESIGN);
    expect((await saveHead(s.token, { ...HEAD, design: { ...DESIGN, summary: [] } })).status).toBe(200);
    expect((await read(s.token)).body.data.design.summary).toEqual([]);
  });

  it("refuses a line with no name, naming it", async () => {
    const s = await classroomSchool();
    const res = await saveHead(s.token, { ...HEAD, design: { ...DESIGN, summary: [{ key: "total", label: " " }] } });
    expect(res.status).toBe(400);
    expect(res.body.details[0]).toMatchObject({ path: "design.summary.0.label", message: "Name this line" });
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

  it("is for whoever may set the grading: a teacher is refused", async () => {
    const s = await classroomSchool();
    expect((await read(s.tokens.dev)).status).toBe(403);
    expect((await saveHead(s.tokens.dev, { ...HEAD, design: DESIGN })).status).toBe(403);
    expect((await read(await addColleague(s.tenantId, "accountant"))).status).toBe(403);
  });
});

itKeepsSchoolsApart("marksheet design", {
  seed: async (a) => {
    expect((await saveHead(a.token, { ...HEAD, design: DESIGN })).status).toBe(200);
    return {};
  },
  snapshot: async (a) => (await read(a.token)).body.data.design,
  lists: [{ name: "the marksheet design page", path: api, showsRecords: (body) => body.data.design.tableTitle === DESIGN.tableTitle }],
  probes: [],
});
