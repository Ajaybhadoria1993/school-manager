import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import ExcelJS from "exceljs";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { account, admit, auth, day, feeSchool, get, NEW_TOTAL, post } from "../../../test/fees";
import { addColleague } from "../../../test/schools";

/**
 * Bringing the money already paid into the software from an Excel file (docs/fees.md): a sample with the school's students, the file read and
 * checked, then entered; the same file twice adds nothing twice.
 */
const api = "/api/v1/fees/collection";

beforeEach(async () => {
  await seedSuperAdmin();
});

const COLUMNS = ["Admission number", "Student name", "Amount paid", "Paid on (DD-MM-YYYY)", "Payment mode", "Reference", "Note"];
const written = (iso: string) => `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;
async function file(rows: (string | number | Date)[][], headers = COLUMNS) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Paid fees");
  sheet.addRow(headers);
  for (const row of rows) sheet.addRow(row);
  return Buffer.from(await book.xlsx.writeBuffer());
}
const read = async (token: string, buffer: Buffer, name = "paid.xlsx") => request(app).post(`${api}/read`).set(auth(token)).attach("file", buffer, name);
type Row = { row: number; admissionNumber: string; name: string | null; amount: number | null; paidOn: string | null; mode: string | null; status: string; problem: string | null; raw: object };
const raws = (rows: Row[]) => rows.map((r) => r.raw);

async function ready() {
  const s = await feeSchool();
  const asha = await admit(s.token, s.c1, "Asha");
  const bina = await admit(s.token, s.c1, "Bina");
  return { ...s, asha, bina };
}

describe("the sample file", () => {
  it("lists the school's students with what each still owes, ready to fill", async () => {
    const s = await ready();
    const res = await request(app)
      .get(`${api}/template?classId=${s.c1}`)
      .set(auth(s.token))
      .buffer(true)
      .parse((r, done) => {
        const parts: Buffer[] = [];
        r.on("data", (d) => parts.push(d));
        r.on("end", () => done(null, Buffer.concat(parts)));
      });
    expect(res.status).toBe(200);
    expect(res.headers["content-disposition"]).toContain("paid-fees");
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(res.body as unknown as ArrayBuffer);
    const sheet = book.worksheets[0];
    const cells = (n: number) => (sheet.getRow(n).values as unknown[]).slice(1);
    expect(cells(1)).toEqual(expect.arrayContaining(["Admission number", "Student name", "Amount paid", "Paid on (DD-MM-YYYY)", "Payment mode"]));
    expect(cells(2)).toEqual(expect.arrayContaining([s.asha.admissionNumber, "Asha Verma", NEW_TOTAL]));
    expect(sheet.actualRowCount).toBe(3);
    // The sample, sent back unfilled, has nothing to enter.
    const back = await read(s.token, res.body as Buffer);
    expect(back.status).toBe(400);
    expect(back.body.code).toBe("IMPORT_EMPTY");
  });
});

describe("reading a file", () => {
  it("says what each row would enter, and what is wrong with it", async () => {
    const s = await ready();
    const res = await read(
      s.token,
      await file([
        [s.asha.admissionNumber, "Asha", 5000, written(day(-20)), "Cash", "", "April"],
        [s.asha.admissionNumber.toLowerCase(), "Asha", "2,000", new Date(`${day(-10)}T00:00:00.000Z`), "upi", "TX1", ""],
        [s.bina.admissionNumber, "Bina", NEW_TOTAL + 1, written(day(-1)), "cash", "", ""],
        ["ADM-0000-0000", "Nobody", 100, written(day(-1)), "cash", "", ""],
        [s.bina.admissionNumber, "Bina", "abc", written(day(-1)), "cash", "", ""],
        [s.bina.admissionNumber, "Bina", 100, "31-02-2026", "cash", "", ""],
        [s.bina.admissionNumber, "Bina", 100, written(day(2)), "cash", "", ""],
        [s.bina.admissionNumber, "Bina", 100, written(day(-1)), "cheque", "", ""],
        [s.bina.admissionNumber, "Bina", 100, written(day(-1)), "gold", "", ""],
        [s.bina.admissionNumber, "Bina", "", "", "", "", ""],
        [s.bina.admissionNumber, "Bina", 100, "", "", "", ""],
      ])
    );
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const rows = res.body.data.rows as Row[];
    expect(rows[0]).toMatchObject({ row: 2, name: "Asha Verma", amount: 5000, paidOn: day(-20), mode: "cash", status: "ready", problem: null });
    expect(rows[1]).toMatchObject({ amount: 2000, paidOn: day(-10), mode: "upi", status: "ready" });
    expect(rows.slice(2).map((r) => r.problem)).toEqual([
      "The amount is more than the ₹27,600 still to pay",
      "No student has this admission number",
      "Amount must be a number above 0",
      "Write the date as DD-MM-YYYY",
      "The date cannot be in the future",
      "Enter the cheque number",
      "Payment mode: use Cash, UPI, Cheque, Demand draft, Card or Online transfer",
      "Enter the day it was paid",
    ]);
    // A row with no amount is a row the school left empty: it is not listed.
    expect(rows).toHaveLength(10);
    expect(res.body.data.counts).toEqual({ ready: 2, already: 0, problems: 8 });
    expect((await account(s.token, s.asha.id)).payments).toEqual([]);
  });

  it("counts the rows of one student together against what is still to pay", async () => {
    const s = await ready();
    const res = await read(
      s.token,
      await file([
        [s.asha.admissionNumber, "", 20000, written(day(-9)), "cash", "", ""],
        [s.asha.admissionNumber, "", 10000, written(day(-8)), "cash", "", ""],
      ])
    );
    expect((res.body.data.rows as Row[]).map((r) => r.problem)).toEqual([null, "The amount is more than the ₹7,600 still to pay"]);
  });

  it("asks for the columns it needs, and a spreadsheet", async () => {
    const s = await ready();
    const missing = await read(s.token, await file([["x", "y", "z"]], ["Name", "Class", "Roll"]));
    expect(missing.status).toBe(400);
    expect(missing.body.code).toBe("FEE_COLUMNS_MISSING");
    expect((await read(s.token, Buffer.from("hello"), "paid.pdf")).body.code).toBe("IMPORT_FILE_TYPE");
    expect((await post(s.token, "/collection/read")).body.code).toBe("IMPORT_FILE_MISSING");
  });
});

describe("entering a file", () => {
  it("makes a receipt for each ready row, and the same file again adds nothing", async () => {
    const s = await ready();
    const buffer = await file([
      [s.asha.admissionNumber, "", 5000, written(day(-20)), "cash", "", "April"],
      [s.asha.admissionNumber, "", 5000, written(day(-20)), "cash", "", "April, the second"],
      [s.bina.admissionNumber, "", 2000, written(day(-10)), "dd", "DD77", ""],
    ]);
    const rows = (await read(s.token, buffer)).body.data.rows as Row[];
    const res = await post(s.token, "/collection/import", { rows: raws(rows) });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toEqual({ added: 3, skipped: 0, failed: [], amount: 12000 });
    const asha = await account(s.token, s.asha.id);
    expect(asha.payments.map((p) => [p.number, p.amount, p.mode, p.paidOn])).toEqual([
      ["2026-2027/0001", 5000, "cash", day(-20)],
      ["2026-2027/0002", 5000, "cash", day(-20)],
    ]);
    expect((await account(s.token, s.bina.id)).payments[0]).toMatchObject({ mode: "dd", reference: "DD77", number: "2026-2027/0003" });

    const again = (await read(s.token, buffer)).body.data;
    expect(again.counts).toEqual({ ready: 0, already: 3, problems: 0 });
    expect((await post(s.token, "/collection/import", { rows: raws(rows) })).body.data).toEqual({ added: 0, skipped: 3, failed: [], amount: 0 });
    expect((await account(s.token, s.asha.id)).payments).toHaveLength(2);
  });

  it("enters the good rows and says which it could not", async () => {
    const s = await ready();
    const rows = (await read(s.token, await file([
      [s.asha.admissionNumber, "", 100, written(day(-2)), "cash", "", ""],
      ["ADM-0000-0000", "", 100, written(day(-2)), "cash", "", ""],
    ]))).body.data.rows as Row[];
    const res = await post(s.token, "/collection/import", { rows: raws(rows) });
    expect(res.body.data).toEqual({ added: 1, skipped: 0, failed: [{ row: 3, message: "No student has this admission number" }], amount: 100 });
    expect((await post(s.token, "/collection/import", { rows: [] })).status).toBe(400);
  });

  it("is for those who take payments", async () => {
    const s = await ready();
    const teacher = await addColleague(s.tenantId, "teacher");
    expect((await get(teacher, "/collection/template")).status).toBe(403);
    expect((await post(teacher, "/collection/import", { rows: [] })).status).toBe(403);
  });
});
