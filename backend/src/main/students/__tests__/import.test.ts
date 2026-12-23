import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import ExcelJS from "exceljs";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { addColleague, createSchool } from "../../../test/schools";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { Section } from "../../academics/models/Section";
import { Guardian } from "../models/Guardian";
import { Student } from "../models/Student";
import { todayInIndia } from "../schemas/students.schemas";
import { parseCsv } from "../services/sheetReader";
import { letters } from "../../../test/names";

const api = "/api/v1/students";
const academics = "/api/v1/academics";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const YEAR = { name: "2026-2027", startDate: "2026-04-01", endDate: "2027-03-31" };

/** Reads a binary answer (a spreadsheet) into a Buffer. */
const binary = (res: request.Response, done: (err: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on("data", (chunk: Buffer) => chunks.push(chunk));
  res.on("end", () => done(null, Buffer.concat(chunks)));
};
const download = (token: string, path: string) => request(app).get(`${api}${path}`).set(auth(token)).buffer(true).parse(binary);
const workbookOf = async (buffer: Buffer) => {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  return workbook;
};
const upload = (token: string, name: string, content: Buffer) => request(app).post(`${api}/import/read`).set(auth(token)).attach("file", content, name);
const importRows = (token: string, body: object) => request(app).post(`${api}/import`).set(auth(token)).send(body);

async function school(name = "Sunrise Public School") {
  const s = await createSchool(name);
  await request(app).post(`${academics}/academic-years/initial`).set(auth(s.token)).send(YEAR);
  const class5 = (await request(app).post(`${academics}/classes`).set(auth(s.token)).send({ name: "Class 5", capacity: 2000, sectionCount: 0 })).body.data;
  const a = (await request(app).post(`${academics}/classes/${class5.id}/sections`).set(auth(s.token)).send({ name: "A", capacity: 40, room: "5A" })).body.data;
  const b = (await request(app).post(`${academics}/classes/${class5.id}/sections`).set(auth(s.token)).send({ name: "B", capacity: 1, room: "5B" })).body.data;
  const class1 = (await request(app).post(`${academics}/classes`).set(auth(s.token)).send({ name: "Class 1", capacity: 2000, sectionCount: 0 })).body.data;
  return { ...s, class5: class5.id as string, a: a.id as string, b: b.id as string, class1: class1.id as string };
}

/** One row of an import: an admission body (like POST /students) and its row number in the file. */
const row = (n: number, student: Record<string, unknown>, admissionNumber?: string) => ({ row: n, ...(admissionNumber ? { admissionNumber } : {}), student });
const studentBody = (classId: string, sectionId: string | null, over: Record<string, unknown> = {}) => ({
  firstName: "Asha",
  lastName: "Verma",
  gender: "Female",
  dateOfBirth: "2016-05-14",
  admissionDate: "2026-06-01",
  address: { line1: "12 MG Road", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
  // Needed from Class 1 to 12 (a row into Nursery may leave it out).
  previousSchool: { name: "Little Flower School" },
  classId,
  sectionId,
  guardians: [{ name: "Ravi Verma", relation: "Father", isPrimary: true, mobile: "9876543210" }],
  ...over,
});
const family = (name: string, mobile: string) => ({ guardians: [{ name, relation: "Father", isPrimary: true, mobile }] });

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("the sample template", () => {
  it("is a spreadsheet made for this school: coloured titles with notes, dropdowns, its classes, how to fill it", async () => {
    const s = await school();
    const res = await download(s.token, "/import/template");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("spreadsheetml");
    expect(res.headers["content-disposition"]).toContain("students-template-sunrise-public-school.xlsx");

    const workbook = await workbookOf(res.body);
    expect(workbook.worksheets.map((w) => w.name)).toEqual(["Students", "Classes", "Lists", "How to fill"]);
    const sheet = workbook.getWorksheet("Students")!;
    expect(String(sheet.getCell("A1").value)).toContain("Dates as DD-MM-YYYY");
    expect(sheet.getCell("A2").value).toBe("Admission No.");
    expect(sheet.getCell("B2").value).toBe("First Name *");
    expect(sheet.getCell("B2").note).toBeTruthy();
    expect(sheet.getCell("D3").dataValidation).toMatchObject({ type: "list", formulae: ['"Male,Female,Other"'] });
    expect(sheet.getCell("F3").dataValidation).toMatchObject({ type: "list", formulae: ["'Classes'!$A$2:$A$3"] });

    // Green is what every student needs: the five basics and what this school made mandatory (the address, the previous school).
    const header = (title: string) => {
      const cell = (sheet.getRow(2).values as unknown[]).findIndex((v) => String(v).replace(" *", "") === title);
      return sheet.getRow(2).getCell(cell);
    };
    for (const title of ["First Name", "Last Name", "Gender", "Date of Birth", "Class", "Address", "City", "State", "PIN Code", "Previous School"]) {
      expect(String(header(title).value), title).toBe(`${title} *`);
    }
    for (const title of ["Last Class", "TC No.", "Category", "Aadhaar No."]) expect(String(header(title).value), title).toBe(title);
    expect(String(header("Previous School").note)).toContain("Needed for Class 1 to 12");
    const help = workbook.getWorksheet("How to fill")!;
    const lines = help.getColumn(1).values as unknown[];
    const said = (text: string) => lines.some((line) => String(line).includes(text));
    expect(said("Green columns are needed for every student: First Name, Last Name, Gender, Date of Birth, Class, Address, City, State, PIN Code, Previous School")).toBe(true);
    expect(said("Yellow columns can be left empty")).toBe(true);

    const classes = workbook.getWorksheet("Classes")!;
    // Class 1 sits before Class 5 in teaching order.
    expect([classes.getCell("A2").value, classes.getCell("B2").value]).toEqual(["Class 1", "No sections: leave Section empty"]);
    expect([classes.getCell("A3").value, classes.getCell("B3").value, classes.getCell("C3").value]).toEqual(["Class 5", "A, B", 41]);
  });

  it("turns a column green when the school makes it mandatory, and adds a column for a mandatory field of the school's own", async () => {
    const s = await school();
    const saved = await request(app)
      .put(`${api}/settings`)
      .set(auth(s.token))
      .send({
        fields: { aadhaarNumber: "required", category: "required", secondParent: "required" },
        customFields: [
          { key: "c_house1", label: "Club", type: "choice", options: ["Red", "Blue"], mode: "required" },
          { key: "c_bus001", label: "Bus pass no.", type: "text", options: [], mode: "optional" },
        ],
      });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const sheet = (await workbookOf((await download(s.token, "/import/template")).body)).getWorksheet("Students")!;
    const titles = (sheet.getRow(2).values as unknown[]).map(String);
    expect(titles.filter((t) => t.endsWith(" *"))).toEqual([
      "First Name *",
      "Last Name *",
      "Gender *",
      "Date of Birth *",
      "Class *",
      "Father's Name *",
      "Mother's Name *",
      "Address *",
      "City *",
      "State *",
      "PIN Code *",
      "Category *",
      "Previous School *",
      "Aadhaar No. *",
      "Club *",
    ]);
    // Only a mandatory field of the school's own gets a column here.
    expect(titles.some((t) => t.startsWith("Bus pass no."))).toBe(false);
    expect(String(sheet.getRow(2).getCell(titles.indexOf("Club *")).note)).toContain("Red, Blue");
  });

  it("is for the people who admit students only", async () => {
    const s = await school();
    for (const role of ["accountant", "teacher", "parent"] as const) {
      expect((await download(await addColleague(s.tenantId, role), "/import/template")).status).toBe(403);
    }
  });
});

describe("reading an uploaded file", () => {
  async function xlsx(build: (sheet: ExcelJS.Worksheet) => void): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    build(workbook.addWorksheet("Pupils"));
    return Buffer.from(await workbook.xlsx.writeBuffer());
  }

  it("finds the title row under a heading, keeps every digit and turns Excel dates into days", async () => {
    const s = await school();
    const file = await xlsx((sheet) => {
      sheet.mergeCells("A1:E1");
      sheet.getCell("A1").value = "Sunrise School - students 2026";
      sheet.addRow(["Student Name", "Class", "DOB", "Father Mobile", "Section"]);
      sheet.addRow(["Asha Verma", "V", new Date(Date.UTC(2016, 4, 14)), 9876543210, "A"]);
      sheet.addRow([]);
      sheet.addRow(["Kabir Khan", "5-B", "03/02/2015", "+91 98765 43211", { richText: [{ text: "B" }] }]);
    });
    const res = await upload(s.token, "pupils.xlsx", file);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      fileName: "pupils.xlsx",
      sheetName: "Pupils",
      headerRow: 2,
      headers: ["Student Name", "Class", "DOB", "Father Mobile", "Section"],
      rows: [
        { row: 3, cells: ["Asha Verma", "V", "2016-05-14", "9876543210", "A"] },
        { row: 5, cells: ["Kabir Khan", "5-B", "03/02/2015", "+91 98765 43211", "B"] },
      ],
    });
  });

  it("reads a CSV as written (no date guessing), with quotes, commas inside quotes and a byte-order mark", async () => {
    const s = await school();
    const csv = '﻿Name,Class,DOB,Address\r\n"Verma, Asha",5,05-04-2016,"12 ""MG"" Road"\r\n';
    const res = await upload(s.token, "list.csv", Buffer.from(csv, "utf8"));
    expect(res.status).toBe(200);
    expect(res.body.data.headers).toEqual(["Name", "Class", "DOB", "Address"]);
    expect(res.body.data.rows).toEqual([{ row: 2, cells: ["Verma, Asha", "5", "05-04-2016", '12 "MG" Road'] }]);
    expect(parseCsv("a;b;c\n1;2;3")).toEqual([
      ["a", "b", "c"],
      ["1", "2", "3"],
    ]);
  });

  it("reads back the school's own template and export", async () => {
    const s = await school();
    const template = (await download(s.token, "/import/template")).body as Buffer;
    const workbook = await workbookOf(template);
    const sheet = workbook.getWorksheet("Students")!;
    sheet.getRow(3).values = ["", "Asha", "Verma", "Female", "14-05-2016", "Class 5", "A"];
    const res = await upload(s.token, "filled.xlsx", Buffer.from(await workbook.xlsx.writeBuffer()));
    expect(res.status).toBe(200);
    expect(res.body.data.headerRow).toBe(2);
    expect(res.body.data.headers.slice(0, 3)).toEqual(["Admission No.", "First Name *", "Last Name *"]);
    expect(res.body.data.rows).toEqual([{ row: 3, cells: expect.arrayContaining(["Asha", "Verma", "Female", "14-05-2016", "Class 5", "A"]) }]);
  });

  it("refuses what it cannot read, with a sentence for the person", async () => {
    const s = await school();
    const cases: [string, Buffer, string][] = [
      ["old.xls", Buffer.from("x"), "IMPORT_FILE_TYPE"],
      ["notes.txt", Buffer.from("a,b,c"), "IMPORT_FILE_TYPE"],
      ["broken.xlsx", Buffer.from("this is not a zip"), "IMPORT_FILE_UNREADABLE"],
      ["titles.csv", Buffer.from("Name,Class,DOB\n"), "IMPORT_EMPTY"],
      ["one-column.csv", Buffer.from("Name\nAsha\n"), "IMPORT_NO_HEADER"],
      ["big.csv", Buffer.from(`Name,Class,DOB\n${"Asha,5,2016-01-01\n".repeat(1001)}`), "IMPORT_TOO_MANY_ROWS"],
      ["huge.csv", Buffer.alloc(6 * 1024 * 1024, 65), "IMPORT_FILE_TOO_BIG"],
    ];
    for (const [name, content, code] of cases) {
      const res = await upload(s.token, name, content);
      expect(res.status, name).toBe(400);
      expect(res.body.code, name).toBe(code);
      expect(res.body.details[0]).toMatchObject({ path: "file" });
    }
    const none = await request(app).post(`${api}/import/read`).set(auth(s.token)).field("note", "no file");
    expect(none.body.code).toBe("IMPORT_FILE_MISSING");
    expect((await upload(await addColleague(s.tenantId, "teacher"), "x.csv", Buffer.from("a,b,c\n1,2,3"))).status).toBe(403);
  });
});

describe("a form number twice in one file (dry run and import)", () => {
  it("the first row keeps it, the second is refused before anything is written, whatever the letters, and a number the school already has is refused too", async () => {
    const s = await school();
    await request(app).post(api).set(auth(s.token)).send(studentBody(s.class5, s.a, { firstName: "Old", formNumber: "7", ...family("Old Parent", "9000000001") }));
    const rows = [
      row(3, studentBody(s.class5, s.a, { firstName: "Kabir", formNumber: "55", ...family("Anil Rao", "9111111111") })),
      row(4, studentBody(s.class5, s.a, { firstName: "Mira", formNumber: "55", ...family("Sunil Das", "9111111112") })),
      row(5, studentBody(s.class5, s.a, { firstName: "Dev", formNumber: "x-9", ...family("Raj Jain", "9111111113") })),
      row(6, studentBody(s.class5, s.a, { firstName: "Eli", formNumber: "X-9", ...family("Om Jain", "9111111114") })),
      row(7, studentBody(s.class5, s.a, { firstName: "Fia", formNumber: "7", ...family("Pat Roy", "9111111115") })),
    ];
    for (const dryRun of [true, false]) {
      const res = await importRows(s.token, { dryRun, allowOverCapacity: true, rows });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      const byRow = Object.fromEntries(res.body.data.results.map((r: { row: number }) => [r.row, r]));
      expect(byRow[3].ok).toBe(true);
      expect(byRow[4]).toMatchObject({ ok: false, code: "FORM_NUMBER_TAKEN" });
      expect(byRow[4].errors[0]).toMatchObject({ path: "formNumber" });
      expect(byRow[4].errors[0].message).toContain("row 3");
      expect(byRow[5].ok).toBe(true);
      expect(byRow[6]).toMatchObject({ ok: false, code: "FORM_NUMBER_TAKEN" });
      expect(byRow[7]).toMatchObject({ ok: false, code: "FORM_NUMBER_TAKEN" });
    }
  });
});

describe("two children on one number with different fathers (2026-12-22)", () => {
  it("links the number once and keeps each child's own father's name from the file", async () => {
    const s = await school();
    const res = await importRows(s.token, {
      dryRun: false,
      rows: [
        row(3, studentBody(s.class5, s.a, { firstName: "Aman", ...family("Ravi Rawat", "9876500077") })),
        row(4, studentBody(s.class5, s.a, { firstName: "Kabir", ...family("Suresh Rawat", "9876500077") })),
        row(5, studentBody(s.class5, s.a, { firstName: "Mira", ...family("ravi  rawat", "9876500077") })),
      ],
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const byRow = Object.fromEntries(res.body.data.results.map((r: { row: number }) => [r.row, r]));
    expect(byRow[4].warnings[0]).toContain("Suresh Rawat is kept as this child's own father");
    expect(byRow[5].warnings[0]).not.toContain("kept as this child's own");
    expect(await Guardian.countDocuments({ tenantId: s.tenantId, mobile: "9876500077" })).toBe(1);
    const fatherOf = async (n: number) => (await request(app).get(`${api}/${byRow[n].student.id}`).set(auth(s.token))).body.data.guardians[0].name;
    expect([await fatherOf(3), await fatherOf(4), await fatherOf(5)]).toEqual(["Ravi Rawat", "Suresh Rawat", "Ravi Rawat"]);
  });
});

describe("checking the rows (dry run)", () => {
  it("judges each row like an admission, says what is wrong by box, and writes nothing", async () => {
    const s = await school();
    await request(app).post(api).set(auth(s.token)).send(studentBody(s.class5, s.a));
    const res = await importRows(s.token, {
      dryRun: true,
      rows: [
        row(3, studentBody(s.class5, s.a, { firstName: "Kabir", dateOfBirth: "2017-01-01" })),
        row(4, studentBody(s.class5, s.a, { gender: "Boy", ...family("Anil Rao", "9111111111") })),
        row(5, studentBody(s.class5, null, family("Anil Rao", "9111111112"))),
        row(6, studentBody(s.class5, s.a)),
        row(7, studentBody(s.class1, null, family("Mira Das", "9222222222")), "bad#number"),
        row(8, studentBody(s.class1, null, { ...family("Mira Das", "9222222223"), firstName: "Mira" }), "ADM-2026-0001"),
        row(9, studentBody(s.class1, null, { ...family("Sunil Das", "9333333333"), firstName: "Dev" }), "2019/45"),
      ],
    });
    expect(res.status).toBe(200);
    const byRow = Object.fromEntries(res.body.data.results.map((r: { row: number }) => [r.row, r]));
    // A brother through the same parent's number: linked, with a warning that says so.
    expect(byRow[3]).toMatchObject({ ok: true, errors: [] });
    expect(byRow[3].warnings[0]).toContain("Ravi Verma (9876543210) is already in your school: linked as saved.");
    // A wrong gender or a number that cannot be used does not stop the row: it is said, and left out.
    expect(byRow[4]).toMatchObject({ ok: true, errors: [] });
    expect(byRow[4].warnings.join(" ")).toContain("Choose the gender");
    expect(byRow[4].missing).toContain("Gender");
    expect(byRow[5]).toMatchObject({ ok: false, errors: [{ path: "sectionId", message: "Choose the section" }] });
    expect(byRow[6].ok).toBe(false);
    expect(byRow[6].errors[0].message).toContain("Asha Verma, born on 2016-05-14, is already in your school");
    expect(byRow[7]).toMatchObject({ ok: true, errors: [] });
    expect(byRow[7].warnings.join(" ")).toContain("Use letters, digits and / - . _ in the admission number (up to 30)");
    // A number that is another student's is a real clash, still refused.
    expect(byRow[8]).toMatchObject({ ok: false, errors: [{ path: "admissionNumber", message: "Admission number ADM-2026-0001 is already Asha Verma's" }] });
    expect(byRow[9]).toMatchObject({ ok: true });
    expect(res.body.data).toMatchObject({ dryRun: true, ok: 4, failed: 3 });

    expect(await Student.countDocuments({ tenantId: s.tenantId })).toBe(1);
    expect(await Guardian.countDocuments({ tenantId: s.tenantId })).toBe(1);
  });

  it("a row that gives a child two fathers or two mothers is admitted: the second one is saved as a guardian, and the row says so", async () => {
    const s = await school();
    const parents = (...relations: string[]) => ({ guardians: relations.map((relation, i) => ({ name: `Parent ${letters(i)}`, relation, isPrimary: i === 0, mobile: `98000000${i}0` })) });
    const res = await importRows(s.token, {
      dryRun: false,
      rows: [
        row(3, studentBody(s.class1, null, { firstName: "Aman", ...parents("Father", "Father") })),
        row(4, studentBody(s.class1, null, { firstName: "Bani", ...parents("Mother", "Father", "Mother") })),
        row(5, studentBody(s.class1, null, { firstName: "Chirag", ...parents("Father", "Mother", "Guardian") })),
      ],
    });
    const byRow = Object.fromEntries(res.body.data.results.map((r: { row: number }) => [r.row, r]));
    expect(byRow[3]).toMatchObject({ ok: true, errors: [] });
    expect(byRow[3].warnings.join(" ")).toContain("A child has only one father: choose Guardian or Other for this one");
    expect(byRow[4]).toMatchObject({ ok: true, errors: [] });
    expect(byRow[4].warnings.join(" ")).toContain("A child has only one mother");
    expect(byRow[5]).toMatchObject({ ok: true });
    expect(await Student.countDocuments({ tenantId: s.tenantId })).toBe(3);
    const aman = await Student.findOne({ tenantId: s.tenantId, firstName: "Aman" }).lean();
    expect(aman?.guardians.map((g) => g.relation)).toEqual(["Father", "Guardian"]);
  });

  it("is refused as a whole for a school with no academic year, and for anyone who may not admit", async () => {
    const old = await createSchool("Old Public School");
    const res = await importRows(old.token, { dryRun: true, rows: [row(3, {})] });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("NO_ACTIVE_YEAR");
    const s = await school();
    expect((await importRows(await addColleague(s.tenantId, "accountant"), { dryRun: true, rows: [row(3, {})] })).status).toBe(403);
    const tooMany = await importRows(s.token, { dryRun: true, rows: Array.from({ length: 101 }, (_, i) => row(i + 3, {})) });
    expect(tooMany.status).toBe(400);
    expect(tooMany.body.details).toEqual([{ path: "rows", message: "Send up to 100 rows at a time" }]);
  });
});

describe("importing the rows", () => {
  it("admits every good row, keeps the school's own numbers, links brothers and sisters to one parent, and reports the rest", async () => {
    const s = await school();
    const res = await importRows(s.token, {
      dryRun: false,
      rows: [
        row(3, studentBody(s.class5, s.a, { firstName: "Asha" }), "2019/45"),
        // A sister later in the same file, through the same (new) mobile number.
        row(4, studentBody(s.class1, null, { firstName: "Kabir", dateOfBirth: "2020-08-01" })),
        row(5, studentBody(s.class5, s.a, { firstName: "Zoya", ...family("Imran Ali", "9111111111") }), "ADM-2026-0450"),
        row(6, studentBody(s.class5, s.a, { firstName: "", ...family("Anil Rao", "9222222222") })),
        row(7, studentBody(s.class5, s.a, { firstName: "Neel", ...family("Anil Rao", "9222222223") })),
      ],
    });
    expect(res.status).toBe(200);
    const results = res.body.data.results as { row: number; ok: boolean; student?: { admissionNumber: string } }[];
    expect(results.map((r) => [r.row, r.ok, r.student?.admissionNumber ?? null])).toEqual([
      [3, true, "2019/45"],
      [4, true, "ADM-2026-0001"],
      [5, true, "ADM-2026-0450"],
      [6, false, null],
      // The counter moved past the school's ADM-2026-0450.
      [7, true, "ADM-2026-0451"],
    ]);
    expect(res.body.data).toMatchObject({ dryRun: false, ok: 4, failed: 1 });
    expect(await Student.countDocuments({ tenantId: s.tenantId })).toBe(4);
    // Ravi Verma once, for Asha and Kabir.
    expect(await Guardian.countDocuments({ tenantId: s.tenantId, mobile: "9876543210" })).toBe(1);
    const lookup = await request(app).post(`${api}/guardians/lookup`).set(auth(s.token)).send({ mobile: "9876543210" });
    expect(lookup.body.data.guardian.children.map((c: { name: string }) => c.name)).toEqual(["Asha Verma", "Kabir Verma"]);

    // The same file again: everyone is already there, nobody is admitted twice.
    const again = await importRows(s.token, { dryRun: false, rows: [row(3, studentBody(s.class5, s.a, { firstName: "Asha" }), "2019/45")] });
    expect(again.body.data.results[0]).toMatchObject({ ok: false });
    expect(await Student.countDocuments({ tenantId: s.tenantId })).toBe(4);
  });

  it("admits rows whose Aadhaar numbers are any 12 digits (a file of made-up or old numbers is not stopped); a wrong number of digits is left out with a warning", async () => {
    const s = await school();
    const numbers = ["999900000003", "999900000004", "123456789012", "000000000000", "9999 0000 0008"];
    const rows = numbers.map((aadhaarNumber, i) => row(i + 3, studentBody(s.class5, s.a, { firstName: `Kid${String.fromCharCode(65 + i)}`, aadhaarNumber, ...family(`Parent ${letters(i)}`, `91000000${10 + i}`) })));
    const bad = row(10, studentBody(s.class5, s.a, { firstName: "Short", aadhaarNumber: "99990000", ...family("Parent X", "9100000099") }));
    const res = await importRows(s.token, { dryRun: false, rows: [...rows, bad] });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ ok: 6, failed: 0 });
    expect(res.body.data.results[5]).toMatchObject({ row: 10, ok: true });
    expect(JSON.stringify(res.body.data.results[5].warnings)).toContain("The Aadhaar number has 12 digits");
    const kept = (await Student.find({ tenantId: s.tenantId }).select("aadhaarNumber").lean()).map((x) => x.aadhaarNumber);
    expect(kept.filter(Boolean).sort()).toEqual(["000000000000", "123456789012", "999900000003", "999900000004", "999900000008"]);
    expect(kept).toContain(null);
  });

  it("keeps a full section full unless the person said to go over, and then goes over", async () => {
    const s = await school();
    const rows = [1, 2, 3].map((i) => row(i + 2, studentBody(s.class5, s.b, { firstName: `Kid${String.fromCharCode(64 + i)}`, ...family(`Parent ${letters(i)}`, `900000000${i}`) })));
    const strict = await importRows(s.token, { dryRun: false, rows });
    expect(strict.body.data.results.map((r: { ok: boolean }) => r.ok)).toEqual([true, false, false]);
    expect(strict.body.data.results[1].errors).toEqual([{ path: "sectionId", message: "Class 5B is full (1 of 1 seats taken)" }]);
    // The refusal's code, so the screen can offer "admit them anyway" for exactly these rows.
    expect(strict.body.data.results[1].code).toBe("SECTION_FULL");

    const anyway = await importRows(s.token, { dryRun: false, allowOverCapacity: true, rows: rows.slice(1) });
    expect(anyway.body.data.ok).toBe(2);
    expect(await Student.countDocuments({ tenantId: s.tenantId })).toBe(3);
  });

  const seatsOf = async (tenantId: string, id: string) => (await Section.findOne({ _id: id, tenantId }).select("capacity").lean())?.capacity;
  const classSeatsOf = async (tenantId: string, id: string) => (await SchoolClass.findOne({ _id: id, tenantId }).select("capacity").lean())?.capacity;
  /** `count` different children (and parents) for one section; `from` makes another set of them. */
  const kids = (classId: string, sectionId: string, count: number, from = 0) =>
    Array.from({ length: count }, (_, k) => {
      const i = from + k;
      return row(i + 2, studentBody(classId, sectionId, { firstName: `Kid${String.fromCharCode(65 + i)}`, ...family(`Parent ${letters(i)}`, `90000001${String(i).padStart(2, "0")}`) }));
    });

  it("students past the last seat are admitted and the section's seats grow to hold them; the answer says what was raised", async () => {
    const s = await school();
    // Class 5 - B has 1 seat; three students come. Class 5 has its sections' 41 seats, so it grows with B.
    const res = await importRows(s.token, { dryRun: false, allowOverCapacity: true, rows: kids(s.class5, s.b, 3) });
    expect(res.body.data).toMatchObject({ ok: 3, failed: 0 });
    expect(res.body.data.seatsRaised).toEqual([
      { classId: s.class5, className: "Class 5", sectionId: s.b, sectionName: "B", sectionCount: 2, from: 1, to: 3, classFrom: 41, classTo: 43 },
    ]);
    expect(await seatsOf(s.tenantId, s.b)).toBe(3);
    expect(await classSeatsOf(s.tenantId, s.class5)).toBe(43);
  });

  it("the seats of the class grow too when its sections no longer fit in them", async () => {
    const s = await school();
    const six = (await request(app).post(`${academics}/classes`).set(auth(s.token)).send({ name: "Class 6", capacity: 3, sectionCount: 0 })).body.data;
    const a = (await request(app).post(`${academics}/classes/${six.id}/sections`).set(auth(s.token)).send({ name: "A", capacity: 2, room: "6A" })).body.data;
    await request(app).post(`${academics}/classes/${six.id}/sections`).set(auth(s.token)).send({ name: "B", capacity: 1, room: "6B" });
    // A holds 2 and takes 3 students: A needs 3 seats, and A + B (3 + 1) no longer fit in the class's 3.
    const res = await importRows(s.token, { dryRun: false, allowOverCapacity: true, rows: kids(six.id, a.id, 3) });
    expect(res.body.data.ok).toBe(3);
    expect(res.body.data.seatsRaised).toEqual([
      { classId: six.id, className: "Class 6", sectionId: a.id, sectionName: "A", sectionCount: 2, from: 2, to: 3, classFrom: 3, classTo: 4 },
    ]);
    expect(await seatsOf(s.tenantId, a.id)).toBe(3);
    expect(await classSeatsOf(s.tenantId, six.id)).toBe(4);
  });

  it("raises nothing when everyone fits, in a check, or when the person did not say to go over", async () => {
    const s = await school();
    const fits = await importRows(s.token, { dryRun: false, allowOverCapacity: true, rows: kids(s.class5, s.a, 2) });
    expect(fits.body.data).toMatchObject({ ok: 2, seatsRaised: [] });
    expect(await seatsOf(s.tenantId, s.a)).toBe(40);

    const check = await importRows(s.token, { dryRun: true, allowOverCapacity: true, rows: kids(s.class5, s.b, 3, 5) });
    expect(check.body.data.seatsRaised).toEqual([]);
    // Without the person's yes only the one seat is taken (the other two are refused, as before) and no seat is added.
    const strict = await importRows(s.token, { dryRun: false, rows: kids(s.class5, s.b, 3, 10) });
    expect(strict.body.data).toMatchObject({ ok: 1, failed: 2, seatsRaised: [] });
    expect(await seatsOf(s.tenantId, s.b)).toBe(1);
  });
});

describe("the details every school has, in a bulk upload", () => {
  const nursery = async (token: string) => (await request(app).post(`${academics}/classes`).set(auth(token)).send({ name: "Nursery", capacity: 2000, sectionCount: 0 })).body.data.id as string;

  it("a row without the address, or into Class 1 to 12 without the previous school, is admitted and lists them as missing", async () => {
    const s = await school();
    const small = await nursery(s.token);
    const rows = [
      row(3, studentBody(s.class1, null, { previousSchool: undefined, ...family("Anil Rao", "9111111111") })),
      row(4, studentBody(small, null, { previousSchool: undefined, firstName: "Mira", ...family("Imran Ali", "9222222222") })),
      row(5, studentBody(small, null, { address: undefined, firstName: "Tara", ...family("Sunil Das", "9333333333") })),
      row(6, studentBody(s.class1, null, { firstName: "Kabir", ...family("Anil Mishra", "9444444444") })),
    ];
    // A check says the same as the import: nobody is stopped.
    const check = await importRows(s.token, { dryRun: true, rows });
    expect(check.body.data.ok).toBe(4);

    const res = await importRows(s.token, { dryRun: false, rows });
    const byRow = Object.fromEntries(res.body.data.results.map((r: { row: number }) => [r.row, r])) as Record<number, { ok: boolean; errors: { path: string }[]; warnings: string[]; missing: string[] }>;
    expect(res.body.data).toMatchObject({ ok: 4, failed: 0 });
    // Class 1 needs a previous school; Nursery does not; the address is needed for everyone. (These rows have no roll number.)
    expect(byRow[3].missing).toEqual(["Roll number", "Previous school"]);
    expect(byRow[4].missing).toEqual(["Roll number"]);
    expect(byRow[5].missing).toEqual(["Roll number", "House and street", "City or village", "State", "PIN code"]);
    expect(byRow[6]).toMatchObject({ ok: true, warnings: [], missing: ["Roll number"] });
    expect(await Student.countDocuments({ tenantId: s.tenantId })).toBe(4);
  });

  it("an address that is given and wrong is left out with a warning: a PIN code of 5 digits", async () => {
    const s = await school();
    const res = await importRows(s.token, { dryRun: false, rows: [row(3, studentBody(s.class1, null, { address: { line1: "12 MG Road", city: "Bhopal", state: "Madhya Pradesh", pincode: "4620" } }))] });
    expect(res.body.data.results[0]).toMatchObject({ ok: true, missing: ["Roll number", "PIN code"] });
    expect(res.body.data.results[0].warnings.join(" ")).toContain("PIN code is 6 digits");
    expect((await Student.findOne({ tenantId: s.tenantId }).lean())?.address).toMatchObject({ line1: "12 MG Road", pincode: null });
  });
});

describe("an upload is never stopped by a missing or wrong detail (2026-12-17)", () => {
  const detail = (token: string, id: string) => request(app).get(`${api}/${id}`).set(auth(token));

  it("admits a row that has only a name and a class: no gender, birthday or parent, and says what is still missing", async () => {
    const s = await school();
    const res = await importRows(s.token, { dryRun: false, rows: [row(3, { firstName: "Asha", classId: s.class1 })] });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ ok: 1, failed: 0 });
    const made = res.body.data.results[0];
    expect(made).toMatchObject({ ok: true, errors: [] });
    expect(made.missing).toEqual(expect.arrayContaining(["Gender", "Date of birth", "Parent's mobile number"]));

    const student = await Student.findOne({ tenantId: s.tenantId }).lean();
    expect(student).toMatchObject({ firstName: "Asha", lastName: "", gender: null, dateOfBirth: null, guardians: [] });
    // The student's page says the same, and the list marks the student.
    const page = await detail(s.token, made.student.id);
    expect(page.status).toBe(200);
    expect(page.body.data.missing).toEqual(made.missing);
    expect(page.body.data).toMatchObject({ gender: null, dateOfBirth: null, guardians: [] });
    const list = await request(app).get(api).set(auth(s.token));
    expect(list.body.data.items[0]).toMatchObject({ name: "Asha", missingCount: made.missing.length });
  });

  it("leaves out a wrong value and says so, instead of refusing the row", async () => {
    const s = await school();
    const res = await importRows(s.token, {
      dryRun: false,
      rows: [
        row(3, studentBody(s.class5, s.a, { gender: "Robot", bloodGroup: "Z+", category: "Rich", address: { line1: "12 MG Road", city: "Bhopal", state: "Narnia", pincode: "4620" } })),
        row(4, studentBody(s.class5, s.a, { firstName: "Kabir", dateOfBirth: "1990-01-01", guardians: [{ name: "Anil Rao", relation: "Father", isPrimary: true, mobile: "12345" }] }), "bad#number"),
      ],
    });
    expect(res.body.data).toMatchObject({ ok: 2, failed: 0 });
    const [first, second] = res.body.data.results;
    expect(first.warnings.join(" ")).toContain("Choose the gender");
    // A wrong blood group or category is said in a warning; it is "missing" only where the school made it mandatory.
    expect(first.warnings.join(" ")).toContain("Choose a blood group from the list");
    expect(first.warnings.join(" ")).toContain("Choose a category from the list");
    expect(first.missing).toEqual(expect.arrayContaining(["Gender", "State", "PIN code"]));
    expect(second.missing).toEqual(expect.arrayContaining(["Date of birth", "Parent's mobile number"]));
    const asha = await Student.findOne({ tenantId: s.tenantId, firstName: "Asha" }).lean();
    expect(asha).toMatchObject({ gender: null, bloodGroup: null, category: null, address: { line1: "12 MG Road", state: null, pincode: null } });
    const kabir = await Student.findOne({ tenantId: s.tenantId, firstName: "Kabir" }).lean();
    expect(kabir?.dateOfBirth).toBeNull();
    expect(kabir?.admissionNumber).toMatch(/^ADM-/);
  });

  it("does not hold a row to what the school made mandatory: it is listed as missing", async () => {
    const s = await school();
    const res = await importRows(s.token, { dryRun: false, rows: [row(3, studentBody(s.class1, null, { address: undefined, previousSchool: undefined }))] });
    expect(res.body.data.results[0]).toMatchObject({ ok: true, errors: [] });
    expect(res.body.data.results[0].missing).toEqual(expect.arrayContaining(["House and street", "City or village", "State", "PIN code", "Previous school"]));
  });

  it("still refuses a row with no name or no class, and a student who is already in the school", async () => {
    const s = await school();
    await request(app).post(api).set(auth(s.token)).send(studentBody(s.class5, s.a));
    const res = await importRows(s.token, {
      dryRun: false,
      rows: [row(3, { classId: s.class1 }), row(4, { firstName: "Mira" }), row(5, studentBody(s.class5, s.a))],
    });
    const byRow = Object.fromEntries(res.body.data.results.map((r: { row: number }) => [r.row, r]));
    expect(byRow[3]).toMatchObject({ ok: false, errors: [{ path: "firstName" }] });
    expect(byRow[4]).toMatchObject({ ok: false, errors: [{ path: "classId" }] });
    expect(byRow[5]).toMatchObject({ ok: false, code: "DUPLICATE_STUDENT" });
  });

  it("a parent can be added later to a student who came without one: the first becomes primary, a known number is linked, a second father is refused", async () => {
    const s = await school();
    const res = await importRows(s.token, { dryRun: false, rows: [row(3, { firstName: "Asha", classId: s.class1 }), row(4, { firstName: "Kabir", classId: s.class1 })] });
    const [asha, kabir] = res.body.data.results.map((r: { student: { id: string } }) => r.student.id) as string[];
    const add = (id: string, body: object) => request(app).post(`${api}/${id}/guardians`).set(auth(s.token)).send(body);

    const first = await add(asha, { name: "Ravi Verma", relation: "Father", mobile: "9876543210" });
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    expect(first.body.data.guardians).toMatchObject([{ name: "Ravi Verma", relation: "Father", isPrimary: true, mobile: "9876543210" }]);
    expect(first.body.data.missing).not.toContain("Parent's mobile number");
    expect(first.body.data.missing).not.toContain("Parent's name");

    // The same number for another student: refused until the person says how the two are related.
    const refused = await add(kabir, { name: "Someone Else", relation: "Father", mobile: "9876543210" });
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe("GUARDIAN_EXISTS");
    expect(refused.body.details).toMatchObject([{ path: "mobile", message: "This number is already Ravi Verma's, parent of Asha. If they are not related, enter another number for the parent login" }]);
    expect((await detail(s.token, kabir)).body.data.guardians).toEqual([]);

    // The same number for a brother: the parent is linked, not copied.
    const brother = await add(kabir, { name: "Someone Else", relation: "Father", mobile: "9876543210", familyRelation: "Brother" });
    expect(brother.status).toBe(201);
    expect(await Guardian.countDocuments({ tenantId: s.tenantId, mobile: "9876543210" })).toBe(1);
    // The number is the same parent record, but this child keeps the father's name it was given (2026-12-22).
    expect(brother.body.data.guardians[0]).toMatchObject({ name: "Someone Else", own: true });
    expect((await detail(s.token, asha)).body.data.guardians[0]).toMatchObject({ name: "Ravi Verma", own: false });
    // Each page names the other with the relation; the other direction is turned round by the gender of the one named.
    expect(brother.body.data.siblings).toMatchObject([{ name: "Asha", familyRelation: "Brother or sister" }]);
    expect((await detail(s.token, asha)).body.data.siblings).toMatchObject([{ name: "Kabir", familyRelation: "Brother" }]);

    // Another father for the same child; the same parent twice.
    expect((await add(asha, { name: "Anil Rao", relation: "Father", mobile: "9111111111" })).status).toBe(400);
    expect((await add(asha, { name: "Ravi Verma", relation: "Guardian", mobile: "9876543210" })).status).toBe(409);
    // A mother with no mobile number is saved with her name.
    const mother = await add(asha, { name: "Sita Verma", relation: "Mother" });
    expect(mother.status).toBe(201);
    expect(mother.body.data.guardians.map((g: { isPrimary: boolean }) => g.isPrimary)).toEqual([true, false]);
  });

  it("a detail filled in later shortens the list, and a complete student has none", async () => {
    const s = await school();
    const res = await importRows(s.token, { dryRun: false, rows: [row(3, { firstName: "Asha", classId: s.class1 })] });
    const id = res.body.data.results[0].student.id as string;
    const before = (await detail(s.token, id)).body.data.missing as string[];
    const patch = await request(app).patch(`${api}/${id}`).set(auth(s.token)).send({ gender: "Female", dateOfBirth: "2016-05-14" });
    expect(patch.status).toBe(200);
    const after = (await detail(s.token, id)).body.data.missing as string[];
    expect(before).toEqual(expect.arrayContaining(["Gender", "Date of birth"]));
    expect(after).not.toContain("Gender");
    expect(after).not.toContain("Date of birth");
    const whole = await request(app).post(api).set(auth(s.token)).send(studentBody(s.class5, s.a, { firstName: "Zoya", rollNumber: 1, ...family("Imran Ali", "9222222222") }));
    expect((await detail(s.token, whole.body.data.id)).body.data.missing).toEqual([]);
  });
});

describe("the school's own fields in a bulk upload", () => {
  const settingsOf = async (token: string) => (await request(app).get(`${api}/settings`).set(auth(token))).body.data;  const putSettings = (token: string, body: object) => request(app).put(`${api}/settings`).set(auth(token)).send(body);
  const OWN = [
    { key: "c_house1", label: "Club", type: "choice", options: ["Red", "Blue"], mode: "optional" },
    { key: "c_bus001", label: "Bus pass no.", type: "text", options: [], mode: "optional" },
    { key: "c_fee001", label: "Fee paid", type: "yesNo", options: [], mode: "optional" },
    { key: "c_hgt001", label: "Height (cm)", type: "number", options: [], mode: "optional" },
    { key: "c_join01", label: "Hostel from", type: "date", options: [], mode: "optional" },
  ];

  it("a field made from the upload's table is saved in one request, at the end of the file, and the rows' answers to it are admitted", async () => {
    const s = await school();
    const before = await settingsOf(s.token);
    // What the table's "Create a new field" sends: the school's fields plus the new one, and its column after the layout's last.
    const saved = await putSettings(s.token, { customFields: [...before.customFields, OWN[0]], exportColumns: [...before.exportColumns, { key: "c_house1", heading: "Club" }] });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body.data.customFields).toEqual([OWN[0]]);
    expect(saved.body.data.exportColumns).toEqual([...before.exportColumns, { key: "c_house1", heading: "Club" }]);
    // Nothing else about the school's fields changes.
    expect(saved.body.data.fields).toEqual(before.fields);

    const res = await importRows(s.token, {
      dryRun: false,
      rows: [
        row(3, studentBody(s.class5, s.a, { custom: { c_house1: "Red" } })),
        row(4, studentBody(s.class5, s.a, { firstName: "Kabir", ...family("Anil Rao", "9111111111"), custom: { c_house1: "Green" } })),
      ],
    });
    // An answer that is not one of the field's choices is left out with a warning; the student is admitted.
    expect(res.body.data.results.map((r: { ok: boolean }) => r.ok)).toEqual([true, true]);
    expect(res.body.data.results[1].warnings).toEqual(["Club: Choose the Club from the list (left empty)"]);
    const asha = await request(app).get(`${api}/${res.body.data.results[0].student.id}`).set(auth(s.token));
    expect(asha.body.data.custom).toEqual({ c_house1: "Red" });

    const sheet = (await workbookOf((await download(s.token, "/export")).body)).getWorksheet("Students")!;
    const headings = (sheet.getRow(1).values as unknown[]).slice(1);
    expect(headings.at(-1)).toBe("Club");
    expect((sheet.getRow(2).values as unknown[]).slice(1).at(-1)).toBe("Red");
  });

  it("keeps every kind of answer as its kind, and its export is read back with the same headings and values", async () => {
    const s = await school();
    // The columns every export has (the details every school keeps), then the school's own fields.
    const fixed = (await settingsOf(s.token)).exportColumns as { key: string; heading: string }[];
    const layout = [...fixed, ...OWN.map((f) => ({ key: f.key, heading: f.label }))];
    expect((await putSettings(s.token, { customFields: OWN, exportColumns: layout })).status).toBe(200);
    const res = await importRows(s.token, {
      dryRun: false,
      rows: [row(3, studentBody(s.class5, s.a, { custom: { c_house1: "Blue", c_bus001: "  BP   12 ", c_fee001: true, c_hgt001: 132, c_join01: "2026-04-01" } }))],
    });
    expect(res.body.data.results[0], JSON.stringify(res.body.data.results[0])).toMatchObject({ ok: true });
    const student = await request(app).get(`${api}/${res.body.data.results[0].student.id}`).set(auth(s.token));
    expect(student.body.data.custom).toEqual({ c_house1: "Blue", c_bus001: "BP 12", c_fee001: true, c_hgt001: 132, c_join01: "2026-04-01" });

    const file = (await download(s.token, "/export")).body as Buffer;
    const sheet = (await workbookOf(file)).getWorksheet("Students")!;
    const exported = Object.fromEntries(layout.map((c, i) => [c.heading, (sheet.getRow(2).values as unknown[])[i + 1]]));
    expect(exported).toMatchObject({ "Student Name": "Asha Verma", Class: "Class 5", Section: "A", Club: "Blue", "Bus pass no.": "BP 12", "Fee paid": "Yes", "Height (cm)": 132, "Hostel from": "01-04-2026" });

    // The same file uploaded back: the school's headings and the values as text, for the table to read them again.
    const read = await upload(s.token, "export.xlsx", file);
    expect(read.status).toBe(200);
    expect(read.body.data.headers).toEqual(layout.map((c) => c.heading));
    const cells = Object.fromEntries(layout.map((c, i) => [c.heading, read.body.data.rows[0].cells[i]]));
    expect(cells).toMatchObject({ "Student Name": "Asha Verma", Class: "Class 5", Section: "A", Club: "Blue", "Bus pass no.": "BP 12", "Fee paid": "Yes", "Height (cm)": "132", "Hostel from": "01-04-2026" });
    expect(read.body.data.rows).toHaveLength(1);
  });

  it("never keeps an answer to a field that is another school's: it is left out, with a warning", async () => {
    const a = await school("Sunrise Public School");
    const b = await school("Moonrise Public School");
    expect((await putSettings(a.token, { customFields: [OWN[0]] })).status).toBe(200);
    const res = await importRows(b.token, { dryRun: false, rows: [row(3, studentBody(b.class5, b.a, { custom: { c_house1: "Red" } }))] });
    expect(res.body.data.results[0]).toMatchObject({ ok: true, errors: [] });
    expect(res.body.data.results[0].warnings.join(" ")).toContain("This is not one of your school's fields");
    expect((await Student.findOne({ tenantId: b.tenantId }).lean())?.custom ?? {}).toEqual({});
  });

  it("leaves out values outside the form's lists that a sheet can carry (gender, state, blood group, category), with the form's words", async () => {
    const s = await school();
    const res = await importRows(s.token, {
      dryRun: true,
      rows: [
        row(3, studentBody(s.class5, s.a, { gender: "Robot" })),
        row(4, studentBody(s.class5, s.a, { address: { line1: "12 MG Road", city: "Bhopal", state: "Narnia", pincode: "462001" } })),
        row(5, studentBody(s.class5, s.a, { bloodGroup: "Z+", category: "Rich" })),
      ],
    });
    const byRow = Object.fromEntries(res.body.data.results.map((r: { row: number }) => [r.row, r]));
    expect(byRow[3]).toMatchObject({ ok: true, errors: [], warnings: ["Gender: Choose the gender (left empty)"] });
    expect(byRow[4]).toMatchObject({ ok: true, errors: [], warnings: ["State: Choose the state (left empty)"] });
    expect(byRow[5]).toMatchObject({ ok: true, errors: [] });
    expect(byRow[5].warnings).toEqual(expect.arrayContaining(["Blood group: Choose a blood group from the list (left empty)", "Category: Choose a category from the list (left empty)"]));
  });
});

describe("the export", () => {
  it("is every student of this year in the template's columns, in class order, with the list's filters", async () => {
    const s = await school();
    await request(app)
      .post(api)
      .set(auth(s.token))
      .send(
        studentBody(s.class5, s.a, {
          guardians: [
            { name: "Ravi Verma", relation: "Father", isPrimary: true, mobile: "9876543210", email: "ravi@example.com" },
            { name: "Sita Verma", relation: "Mother", isPrimary: false, mobile: "9876543211" },
          ],
          rollNumber: 7,
          bloodGroup: "B+",
        })
      );
    await request(app).post(api).set(auth(s.token)).send(studentBody(s.class1, null, { firstName: "Kabir", dateOfBirth: "2020-08-01", ...family("Anil Rao", "9111111111") }));

    const res = await download(s.token, "/export");
    expect(res.status).toBe(200);
    expect(res.headers["content-disposition"]).toMatch(/students-sunrise-public-school-\d{4}-\d{2}-\d{2}\.xlsx/);
    const sheet = (await workbookOf(res.body)).getWorksheet("Students")!;
    // A new school's layout: the details schools ask for most, in this order.
    expect((sheet.getRow(1).values as unknown[]).slice(1)).toEqual([
      "Admission No.", "Student Name", "Gender", "Date of Birth", "Age", "Category", "Class", "Section", "Father's Name", "Father's Mobile",
      "Father's Occupation", "Mother's Name", "Mother's Mobile", "Mother's Occupation", "Address", "Area or Landmark", "City or Village",
      "State", "PIN Code", "Previous School", "Last Class", "TC No.", "TC Date", "Blood Group", "Aadhaar No.",
    ]);
    const values = (n: number) => (sheet.getRow(n).values as unknown[]).slice(1);
    const age = (dob: string) => {
      const [y, m, d] = dob.split("-").map(Number);
      const [ty, tm, td] = todayInIndia().split("-").map(Number);
      return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
    };
    // Class 1 first (teaching order).
    expect(values(2).slice(0, 8)).toEqual(["ADM-2026-0002", "Kabir Verma", "Female", "01-08-2020", age("2020-08-01"), "", "Class 1", ""]);
    expect(values(3)).toEqual([
      "ADM-2026-0001", "Asha Verma", "Female", "14-05-2016", age("2016-05-14"), "", "Class 5", "A", "Ravi Verma", "9876543210", "",
      "Sita Verma", "9876543211", "", "12 MG Road", "", "Bhopal", "Madhya Pradesh", "462001", "Little Flower School", "", "", "", "B+", "",
    ]);

    const filtered = await workbookOf((await download(s.token, `/export?classId=${s.class1}`)).body);
    expect(filtered.getWorksheet("Students")!.rowCount).toBe(2);
    const searched = await workbookOf((await download(s.token, "/export?q=kabir")).body);
    expect(searched.getWorksheet("Students")!.getRow(2).getCell(2).value).toBe("Kabir Verma");

    // The accountant downloads it too (2026-12-13, owner), and still does not choose the school's columns.
    const accountant = await addColleague(s.tenantId, "accountant");
    expect((await download(accountant, "/export")).status).toBe(200);
    expect((await request(app).put("/api/v1/students/settings").set(auth(accountant)).send({ fields: { category: "optional" } })).status).toBe(403);
    expect((await download(await addColleague(s.tenantId, "teacher"), "/export")).status).toBe(403);
  });

  it("holds only the caller's school", async () => {
    const a = await school("Sunrise Public School");
    const b = await school("Moonrise Public School");
    await request(app).post(api).set(auth(a.token)).send(studentBody(a.class5, a.a));
    const theirs = await workbookOf((await download(b.token, "/export")).body);
    // Nobody of school A is in it: school B has no student, so its file holds the headings and the one sample row.
    const sheet = theirs.getWorksheet("Students")!;
    expect(sheet.rowCount).toBe(2);
    expect(sheet.getRow(2).getCell(2).value).toBe("Sample Student");

    // School B cannot put a student into school A's class through an import either.
    const res = await importRows(b.token, { dryRun: false, rows: [row(3, studentBody(a.class5, a.a, family("Anil Rao", "9111111111")))] });
    expect(res.body.data.results[0]).toMatchObject({ ok: false, errors: [{ path: "classId" }] });
    expect(await Student.countDocuments({ tenantId: b.tenantId })).toBe(0);
  });
});

describe("reading the files schools really have (2026-11-30)", () => {
  /** One school for a test, made at its first read. */
  let token: string | null = null;
  beforeEach(() => {
    token = null;
  });
  const read = async (name: string, content: Buffer) => {
    token ??= (await school()).token;
    return upload(token, name, content);
  };
  const book = async (sheets: [string, string[][]][]) => {
    const workbook = new ExcelJS.Workbook();
    for (const [name, rows] of sheets) workbook.addWorksheet(name).addRows(rows);
    return Buffer.from(await workbook.xlsx.writeBuffer());
  };

  it("reads a CSV saved by Excel in Windows or UTF-16 text, with its letters kept", async () => {
    const windows = Buffer.concat([Buffer.from("Name,Class,DOB\nJos"), Buffer.from([0xe9]), Buffer.from(" Mathew,5,14-05-2016\n")]);
    expect((await read("win.csv", windows)).body.data.rows[0].cells[0]).toBe("José Mathew");
    const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("नाम\tकक्षा\tजन्म तिथि\nप्रिया शर्मा\t5\t14-05-2016\n", "utf16le")]);
    const res = await read("hindi.csv", utf16);
    expect(res.body.data.headers).toEqual(["नाम", "कक्षा", "जन्म तिथि"]);
    expect(res.body.data.rows[0].cells[0]).toBe("प्रिया शर्मा");
  });

  it("finds the row of column titles under a title block, and leaves out repeated titles, serial-only lines and totals", async () => {
    const csv = ["Sunrise School,Session 2026-27,Class list", "S.No,Student Name,Class,DOB,Father Name,Mobile", "1,Asha Verma,5,14-05-2016,Ravi,9876543210", "S.No,Student Name,Class,DOB,Father Name,Mobile", "2,,,,,", "3,Bina Rao,5,15-05-2016,Anil,9111111111", "Total students: 2,,,,,"].join("\n");
    const res = await read("register.csv", Buffer.from(csv));
    expect(res.body.data.headerRow).toBe(2);
    expect(res.body.data.rows.map((r: { cells: string[] }) => r.cells[1])).toEqual(["Asha Verma", "Bina Rao"]);
  });

  it("reads every sheet of a workbook that keeps a class on each, and takes the class from the sheet's name", async () => {
    const file = await book([
      ["Class 5", [["Student Name", "DOB", "Father Name", "Mobile"], ["Asha Verma", "14-05-2016", "Ravi", "9876543210"]]],
      ["Notes", [["Remember to collect forms"]]],
      ["6", [["DOB", "Student Name", "Mobile No"], ["15-05-2015", "Bina Rao", "9111111111"]]],
    ]);
    const res = await read("school.xlsx", file);
    expect(res.status).toBe(200);
    const { headers, rows } = res.body.data;
    const column = (title: string) => headers.indexOf(title);
    expect(headers.slice(0, 1)).toEqual(["Sheet"]);
    expect(rows.map((r: { cells: string[] }) => [r.cells[column("Sheet")], r.cells[column("Class")], r.cells[column("Student Name")], r.cells[column("DOB")]])).toEqual([
      ["Class 5", "Class 5", "Asha Verma", "14-05-2016"],
      ["6", "6", "Bina Rao", "15-05-2015"],
    ]);
    // Each row has its own number.
    expect(new Set(rows.map((r: { row: number }) => r.row)).size).toBe(2);
  });

  it("puts first and last names, and a Parent Name, into the same columns as the other sheets", async () => {
    const file = await book([
      ["Class 5", [["Student Name", "DOB", "Father Name", "Mobile"], ["Asha Verma", "14-05-2016", "Ravi", "9876543210"]]],
      ["Class 6", [["First", "Last", "Birth Date", "Parent Name", "Contact Number"], ["Bina", "Rao", "15-05-2015", "Anil", "9111111111"]]],
    ]);
    const { headers, rows } = (await read("mixed.xlsx", file)).body.data;
    expect(headers).toEqual(["Sheet", "Student Name", "DOB", "Father Name", "Mobile", "Class"]);
    expect(rows[1].cells).toEqual(["Class 6", "Bina Rao", "15-05-2015", "Anil", "9111111111", "Class 6"]);
  });

  it("reads a class sheet whose names are a First and a Last column, and says which sheet it could not read", async () => {
    const file = await book([
      ["Class 5", [["First", "Last", "Birth Date", "Father", "Phone Number"], ["Asha", "Verma", "14-05-2016", "Ravi", "9876543210"]]],
      ["Class 6", [["First", "Last", "Birth Date", "Father", "Phone Number"], ["Bina", "Rao", "15-05-2015", "Anil", "9111111111"]]],
      ["Bus list", [["Route", "Driver", "Stop"], ["1", "Mohan", "Chowk"], ["2", "Sohan", "Bazaar"]]],
    ]);
    const res = await read("split.xlsx", file);
    expect(res.body.data.rows).toHaveLength(2);
    expect(res.body.data.skippedSheets).toEqual(["Bus list"]);
  });

  it("takes the class from the name of the only sheet when the sheet has no class column", async () => {
    const file = await book([["Class 5 - A", [["Student Name", "DOB", "Mobile"], ["Asha Verma", "14-05-2016", "9876543210"]]]]);
    const res = await read("one.xlsx", file);
    expect(res.body.data.headers).toContain("Class");
    expect(res.body.data.rows[0].cells[res.body.data.headers.indexOf("Class")]).toBe("Class 5 - A");
  });
});

describe("the same child, a sibling, and a child of another school (2026-12-17)", () => {
  const father = (name: string, mobile?: string) => ({ guardians: [{ name, relation: "Father", isPrimary: true, ...(mobile ? { mobile } : {}) }] });
  const bare = (place: [string, string | null], firstName: string, lastName: string, fatherName: string, mobile?: string) => ({ firstName, lastName, classId: place[0], sectionId: place[1], ...father(fatherName, mobile) });

  it("takes the same name and the same father as the same child, even with no birthday, another class or another mobile, and says so", async () => {
    const s = await school();
    const first = await importRows(s.token, { dryRun: false, rows: [row(3, bare([s.class5, s.a], "Rohan", "Verma", "Ravi Verma"))] });
    expect(first.body.data).toMatchObject({ ok: 1, failed: 0 });
    // The file goes in again, and the same child comes from another class with the father's name written differently.
    const again = await importRows(s.token, {
      dryRun: false,
      rows: [row(3, bare([s.class5, s.a], "Rohan", "Verma", "Ravi Verma")), row(4, bare([s.class1, null], "ROHAN", "verma", "  ravi   verma ", "9876543210"))],
    });
    expect(again.body.data).toMatchObject({ ok: 0, failed: 2 });
    for (const r of again.body.data.results) {
      expect(r).toMatchObject({ ok: false, code: "DUPLICATE_STUDENT" });
      expect(r.errors[0].message).toContain("already in your school");
      expect(r.errors[0].message).toContain("same father");
    }
    expect(await Student.countDocuments({ tenantId: s.tenantId })).toBe(1);
  });

  it("lets the same name come with another father: they are two children", async () => {
    const s = await school();
    const res = await importRows(s.token, {
      dryRun: false,
      rows: [row(3, bare([s.class5, s.a], "Rohan", "Verma", "Ravi Verma")), row(4, bare([s.class5, s.a], "Rohan", "Verma", "Anil Verma")), row(5, bare([s.class5, s.a], "Rohan", "Verma", "Sunil Verma", "9111111111"))],
    });
    expect(res.body.data).toMatchObject({ ok: 3, failed: 0 });
    expect(await Student.countDocuments({ tenantId: s.tenantId })).toBe(3);
  });

  it("does not take two children of the same father and the same name for one when their birthdays differ", async () => {
    const s = await school();
    const res = await importRows(s.token, {
      dryRun: false,
      rows: [row(3, { ...bare([s.class5, s.a], "Rohan", "Verma", "Ravi Verma"), dateOfBirth: "2016-05-14" }), row(4, { ...bare([s.class1, null], "Rohan", "Verma", "Ravi Verma"), dateOfBirth: "2019-02-01" })],
    });
    expect(res.body.data).toMatchObject({ ok: 2, failed: 0 });
  });

  it("admits a brother or sister (the same father, another name) and says whose sibling they are", async () => {
    const s = await school();
    const res = await importRows(s.token, {
      dryRun: false,
      rows: [row(3, bare([s.class5, s.a], "Rohan", "Verma", "Ravi Verma", "9876543210")), row(4, bare([s.class1, null], "Mira", "Verma", "Ravi Verma", "9876543210"))],
    });
    expect(res.body.data).toMatchObject({ ok: 2, failed: 0 });
    const warnings = res.body.data.results[1].warnings.join(" ");
    expect(warnings).toContain("Sibling of Rohan Verma");
    expect(res.body.data.results[0].warnings.join(" ")).not.toContain("Sibling");
  });

  it("refuses a child who is active in another school even with no birthday, when a parent's mobile and the name are the same", async () => {
    const a = await school("Sunrise Public School");
    const b = await school("Moonrise Public School");
    expect((await importRows(a.token, { dryRun: false, rows: [row(3, bare([a.class5, a.a], "Rohan", "Verma", "Ravi Verma", "9876543210"))] })).body.data).toMatchObject({ ok: 1 });
    const res = await importRows(b.token, { dryRun: false, rows: [row(3, bare([b.class5, b.a], "Rohan", "Verma", "Ravi Verma", "9876543210")), row(4, bare([b.class5, b.a], "Rohan", "Verma", "Other Verma", "9222222222"))] });
    expect(res.body.data.results[0]).toMatchObject({ ok: false, code: "PERSON_IN_OTHER_SCHOOL" });
    expect(res.body.data.results[0].errors[0].message).toContain("already active in another school");
    // Another family with the same name is another child.
    expect(res.body.data.results[1]).toMatchObject({ ok: true });
    expect(await Student.countDocuments({ tenantId: b.tenantId })).toBe(1);
  });

  it("says in the preview that a row is the same child, from the name and the father alone", async () => {
    const s = await school();
    await importRows(s.token, { dryRun: false, rows: [row(3, bare([s.class5, s.a], "Rohan", "Verma", "Ravi Verma"))] });
    const res = await request(app)
      .post(`${api}/import/match`)
      .set(auth(s.token))
      .send({
        rows: [
          { row: 3, firstName: "Rohan", lastName: "Verma", fatherName: "ravi verma" },
          { row: 4, firstName: "Rohan", lastName: "Verma", fatherName: "Anil Verma" },
          { row: 5, firstName: "Rohan", lastName: "Verma", dateOfBirth: "2016-05-14", fatherName: "Ravi Verma" },
        ],
      });
    expect(res.status).toBe(200);
    expect(res.body.data.matches.map((m: { row: number; kind: string }) => [m.row, m.kind])).toEqual([
      [3, "same"],
      [5, "same"],
    ]);
  });
});
