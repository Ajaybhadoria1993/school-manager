import ExcelJS from "exceljs";
import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { Student } from "../../students/models/Student";
import { readSheet } from "../../students/services/sheetReader";
import { fullName } from "../../students/services/shared";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { personOf } from "../../users/services/personOf";
import { MAX_NOTE, MAX_REFERENCE, MAX_UPLOAD_ROWS, MODE_LABELS, PAY_DAYS_BEFORE_SESSION, PAYMENT_MODES, type PaymentMode } from "../constants";
import { FeeAccount, type IFeeAccount } from "../models/FeeAccount";
import { rupees, sumOf } from "./accountCalc";
import { dayOf, runningYear, syncAccounts, type FeeYear } from "./accountSync";
import { classLabels, figureOf } from "./accountView";
import { FeePaymentsService, PAST_DAY } from "./payments.service";

/**
 * Bringing money already paid into the software from an Excel file (docs/fees.md). The file is read and every row checked first; entering it
 * makes a receipt for each good row. A payment entered from a file before is not entered again.
 */
const asId = (id: string) => new Types.ObjectId(id);
const DAY_MS = 86_400_000;
const NO_YEAR = () => ApiError.conflict("Set up the school's academic year first", "NO_ACADEMIC_YEAR");

/** One row as the file writes it. */
export interface RawRow {
  row: number;
  admissionNumber: string;
  amount: string;
  paidOn: string;
  mode: string;
  reference: string;
  note: string;
}

export interface CheckedRow {
  row: number;
  admissionNumber: string;
  studentId: string | null;
  name: string | null;
  classLabel: string | null;
  amount: number | null;
  paidOn: string | null;
  mode: PaymentMode | null;
  reference: string | null;
  note: string | null;
  status: "ready" | "already" | "problem";
  problem: string | null;
  raw: RawRow;
}

const MODE_WORDS: Record<string, PaymentMode> = {
  "": "cash",
  cash: "cash",
  upi: "upi",
  cheque: "cheque",
  check: "cheque",
  dd: "dd",
  "demand draft": "dd",
  card: "card",
  "debit card": "card",
  "credit card": "card",
  online: "online",
  "online transfer": "online",
  "bank transfer": "online",
  neft: "online",
  rtgs: "online",
  imps: "online",
};
/** The ways a payment can be typed (an earlier year's advance is never typed). */
const TYPED = PAYMENT_MODES.map((m) => MODE_LABELS[m]);
const BAD_MODE = `Payment mode: use ${TYPED.slice(0, -1).join(", ")} or ${MODE_LABELS.online}`;

const amountOf = (text: string): number | null => {
  const cleaned = text.replace(/[,\s₹]/g, "").replace(/^rs\.?/i, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return value > 0 ? value : null;
};

/** "10-04-2026", "10/04/2026" or "2026-04-10" (a date cell) as a day; null when it is not a real one. */
const dayWritten = (text: string): string | null => {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  const dmy = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(text);
  const [y, m, d] = iso ? [iso[1], iso[2], iso[3]] : dmy ? [dmy[3], dmy[2].padStart(2, "0"), dmy[1].padStart(2, "0")] : [];
  if (!y) return null;
  const day = `${y}-${m}-${d}`;
  const date = new Date(`${day}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && dayOf(date) === day ? day : null;
};

/** What makes two payments the same one: the money, the day and how it was paid. */
const keyOf = (studentId: string, amount: number, paidOn: string, mode: string) => `${studentId}|${amount}|${paidOn}|${mode}`;

/** The columns the sample file has, and the titles each is known by. */
const COLUMNS = {
  admissionNumber: ["admission number", "admission no", "admission no.", "adm no"],
  amount: ["amount paid", "amount"],
  paidOn: ["paid on (dd-mm-yyyy)", "paid on", "payment date", "date"],
  mode: ["payment mode", "mode"],
  reference: ["reference", "reference number", "cheque number", "cheque / transaction number"],
  note: ["note", "remarks"],
} as const;

export class FeeUploadService {
  private static async year(school: Types.ObjectId): Promise<FeeYear> {
    const year = await runningYear(school);
    if (!year) throw NO_YEAR();
    return year;
  }

  /** The sample: every student who owes something this year (of one class, when asked), with the columns to fill. */
  static async template(tenantId: string, classId?: string) {
    const school = asId(tenantId);
    if (classId && !(await SchoolClass.exists({ _id: classId, tenantId: school }))) throw ApiError.notFound("Class not found", "CLASS_NOT_FOUND");
    const year = await FeeUploadService.year(school);
    await syncAccounts(school, year);
    const accounts = await FeeAccount.find({ tenantId: school, academicYearId: year._id, ...(classId ? { classId: asId(classId) } : {}) }).lean<IFeeAccount[]>();
    const students = await Student.find({ tenantId: school, _id: { $in: accounts.map((a) => a.studentId) } }).select("firstName lastName admissionNumber admissionDate").lean();
    const labels = await classLabels(school, year._id, students.map((s) => s._id));
    const studentOf = new Map(students.map((s) => [s._id.toString(), s]));
    const rows = accounts
      .flatMap((account) => {
        const student = studentOf.get(account.studentId.toString());
        if (!student) return [];
        const { totals } = figureOf(account, student);
        return totals.due > 0 ? [{ student, totals, label: labels.get(student._id.toString()) ?? "" }] : [];
      })
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }) || fullName(a.student).localeCompare(fullName(b.student)));

    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet("Paid fees");
    sheet.columns = [
      { header: "Admission number", width: 20 },
      { header: "Student name", width: 26 },
      { header: "Class", width: 14 },
      { header: "Total fee", width: 12 },
      { header: "Paid so far", width: 12 },
      { header: "Still to pay", width: 12 },
      { header: "Amount paid", width: 14 },
      { header: "Paid on (DD-MM-YYYY)", width: 22 },
      { header: "Payment mode", width: 18 },
      { header: "Reference", width: 18 },
      { header: "Note", width: 24 },
    ];
    for (const r of rows) sheet.addRow([r.student.admissionNumber, fullName(r.student), r.label, r.totals.total, r.totals.paid, r.totals.due]);
    sheet.getRow(1).font = { bold: true };
    sheet.views = [{ state: "frozen", ySplit: 1, xSplit: 2 }];
    // The five columns the school fills are marked, and the day is kept as the text typed.
    for (let column = 7; column <= 11; column++) sheet.getCell(1, column).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFD966" } };
    sheet.getColumn(8).numFmt = "@";
    for (let row = 2; row <= rows.length + 1; row++) {
      sheet.getCell(row, 9).dataValidation = { type: "list", allowBlank: true, formulae: [`"${TYPED.join(",")}"`] };
    }
    return { buffer: Buffer.from(await book.xlsx.writeBuffer()), fileName: `paid-fees-${year.name}.xlsx` };
  }

  /** The file as rows with what each would enter. Nothing is saved. */
  static async read(tenantId: string, fileName: string, buffer: Buffer, anyDay: boolean) {
    const sheet = await readSheet(fileName, buffer, { noun: "payments", titleExamples: "Admission number, Amount paid, Paid on", maxRows: MAX_UPLOAD_ROWS });
    const titles = sheet.headers.map((h) => h.toLowerCase().replace(/\s+/g, " ").trim());
    const at = Object.fromEntries(Object.entries(COLUMNS).map(([key, names]) => [key, titles.findIndex((t) => (names as readonly string[]).includes(t))])) as Record<keyof typeof COLUMNS, number>;
    if (at.admissionNumber < 0 || at.amount < 0) {
      const message = "The file needs the columns Admission number and Amount paid. Download the sample file.";
      throw ApiError.badRequest(message, "FEE_COLUMNS_MISSING", [{ path: "file", message }]);
    }
    const cell = (cells: string[], index: number) => (index < 0 ? "" : (cells[index] ?? "").trim());
    const raw = sheet.rows
      .map((r): RawRow => ({
        row: r.row,
        admissionNumber: cell(r.cells, at.admissionNumber),
        amount: cell(r.cells, at.amount),
        paidOn: cell(r.cells, at.paidOn),
        mode: cell(r.cells, at.mode),
        reference: cell(r.cells, at.reference),
        note: cell(r.cells, at.note),
      }))
      // A row left without an amount is a student nothing was written for.
      .filter((r) => r.amount !== "");
    if (raw.length === 0) throw ApiError.badRequest("No row has an amount in it. Write what was paid in the Amount paid column.", "IMPORT_EMPTY", [{ path: "file", message: "No amounts in the file" }]);
    const rows = await FeeUploadService.check(asId(tenantId), raw, anyDay);
    const count = (status: CheckedRow["status"]) => rows.filter((r) => r.status === status).length;
    return { fileName, rows, counts: { ready: count("ready"), already: count("already"), problems: count("problem") } };
  }

  /** Every row against the school's students, this year's fees and what was entered from a file before. */
  static async check(school: Types.ObjectId, raw: RawRow[], anyDay: boolean): Promise<CheckedRow[]> {
    const year = await FeeUploadService.year(school);
    await syncAccounts(school, year);
    const numbers = [...new Set(raw.map((r) => r.admissionNumber.trim().toUpperCase()).filter(Boolean))];
    const students = await Student.find({ tenantId: school, admissionNumber: { $in: numbers } }).select("firstName lastName admissionNumber admissionDate").lean();
    const byNumber = new Map(students.map((s) => [s.admissionNumber.toUpperCase(), s]));
    const accounts = await FeeAccount.find({ tenantId: school, academicYearId: year._id, studentId: { $in: students.map((s) => s._id) } }).lean<IFeeAccount[]>();
    const accountOfStudent = new Map(accounts.map((a) => [a.studentId.toString(), a]));
    const labels = await classLabels(school, year._id, students.map((s) => s._id));

    // How many payments like each one a file has already entered: that many rows of this file are those.
    const entered = new Map<string, number>();
    for (const account of accounts) {
      for (const p of account.payments) {
        if (p.cancelled || p.source !== "upload") continue;
        const key = keyOf(account.studentId.toString(), p.amount, dayOf(p.paidOn), p.mode);
        entered.set(key, (entered.get(key) ?? 0) + 1);
      }
    }
    const today = todayInIndia();
    const earliest = dayOf(new Date(year.startDate.getTime() - PAY_DAYS_BEFORE_SESSION * DAY_MS));
    const left = new Map<string, number>();

    return raw.map((r): CheckedRow => {
      const student = byNumber.get(r.admissionNumber.trim().toUpperCase());
      const id = student?._id.toString() ?? null;
      const amount = amountOf(r.amount);
      const paidOn = r.paidOn ? dayWritten(r.paidOn.trim()) : null;
      const mode = MODE_WORDS[r.mode.toLowerCase().replace(/\s+/g, " ").trim()] ?? null;
      const reference = r.reference.trim() || null;
      const row: CheckedRow = {
        row: r.row,
        admissionNumber: student?.admissionNumber ?? r.admissionNumber,
        studentId: id,
        name: student ? fullName(student) : null,
        classLabel: id ? (labels.get(id) ?? null) : null,
        amount,
        paidOn,
        mode,
        reference,
        note: r.note.trim() || null,
        status: "problem",
        problem: null,
        raw: r,
      };
      const refuse = (problem: string) => ({ ...row, problem });
      if (!student || !id) return refuse("No student has this admission number");
      if (amount === null) return refuse("Amount must be a number above 0");
      if (!r.paidOn) return refuse("Enter the day it was paid");
      if (!paidOn) return refuse("Write the date as DD-MM-YYYY");
      if (paidOn > today) return refuse("The date cannot be in the future");
      if (paidOn < today && !anyDay) return refuse(PAST_DAY);
      if (paidOn < earliest) return refuse(`Choose a day nearer to ${year.name}`);
      if (!mode) return refuse(BAD_MODE);
      if (mode === "cheque" && !reference) return refuse("Enter the cheque number");
      if (mode === "dd" && !reference) return refuse("Enter the demand draft number");
      if ((reference?.length ?? 0) > MAX_REFERENCE) return refuse(`Keep the reference under ${MAX_REFERENCE} characters`);
      if ((row.note?.length ?? 0) > MAX_NOTE) return refuse(`Keep the note under ${MAX_NOTE} characters`);
      const key = keyOf(id, amount, paidOn, mode);
      const before = entered.get(key) ?? 0;
      if (before > 0) {
        entered.set(key, before - 1);
        return { ...row, status: "already" };
      }
      const account = accountOfStudent.get(id);
      if (!account) return refuse("This student has no fees this year");
      const due = left.get(id) ?? figureOf(account, student).totals.due;
      if (amount > due) return refuse(`The amount is more than the ${rupees(due)} still to pay`);
      left.set(id, sumOf([{ amount: due }, { amount: -amount }]));
      return { ...row, status: "ready" };
    });
  }

  /** Enters the good rows, one receipt each, in the order of the file. */
  static async enter(tenantId: string, userId: string, raw: RawRow[], anyDay: boolean) {
    const school = asId(tenantId);
    const rows = await FeeUploadService.check(school, raw, anyDay);
    const by = await personOf(userId);
    const failed: { row: number; message: string }[] = rows.filter((r) => r.status === "problem").map((r) => ({ row: r.row, message: r.problem! }));
    const done: number[] = [];
    for (const row of rows.filter((r) => r.status === "ready")) {
      try {
        await FeePaymentsService.record(school, by, row.studentId!, { amount: row.amount!, paidOn: row.paidOn!, mode: row.mode!, reference: row.reference, note: row.note }, anyDay, "upload");
        done.push(row.amount!);
      } catch (err) {
        if (!(err instanceof ApiError)) throw err;
        const details = err.details as { message: string }[] | undefined;
        failed.push({ row: row.row, message: details?.[0]?.message ?? err.message });
      }
    }
    return { added: done.length, skipped: rows.filter((r) => r.status === "already").length, failed: failed.sort((a, b) => a.row - b.row), amount: sumOf(done.map((amount) => ({ amount }))) };
  }
}
