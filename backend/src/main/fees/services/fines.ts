import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { Student, type IStudent } from "../../students/models/Student";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { FeeAccount, type IFeeAccount, type IFeePayment } from "../models/FeeAccount";
import { FeeReminder } from "../models/FeeReminder";
import { figure, withFines, type FineRule } from "./accountCalc";
import { dayOf, lineOf, moneyOfAccount, newId, storedLine, type FeeYear } from "./accountSync";

/**
 * Late fines (2026-12-07, owner: "optional rakho; din, mahine ya saal ke hisaab se"). The school switches the fine on and says how it is counted
 * (`FeeReminder.lateFine`); every fee paid late or unpaid after its date then has a fine line ("Late fine: Instalment 2 of 4") that grows until
 * the fee is paid, kept up to date whenever the account is read or changed. A fine is paid like any fee, and the school may waive one.
 */

export async function lateFineRule(school: Types.ObjectId): Promise<FineRule | null> {
  const saved = await FeeReminder.findOne({ tenantId: school }).select("lateFine").lean();
  const f = saved?.lateFine;
  return f ? { per: f.per, amount: f.amount, graceDays: f.graceDays ?? 0, max: f.max ?? null } : null;
}

/** The day each fee was last paid on (a cheque: the day it was cleared). */
function paidDaysOf(payments: readonly IFeePayment[]): Map<string, string> {
  const days = new Map<string, string>();
  for (const p of payments) {
    if (p.cancelled || p.clearance?.status === "pending") continue;
    const day = dayOf(p.clearance?.on ?? p.paidOn);
    for (const a of p.allocations) {
      const id = a.lineId.toString();
      if ((days.get(id) ?? "") < day) days.set(id, day);
    }
  }
  return days;
}

type AccountLike = Pick<IFeeAccount, "lines" | "payments" | "discount" | "settlement" | "waivedFines">;

/** The account's lines with its fines as of today, or null when nothing changes (a settled account keeps what the school decided). */
export function finedLines(account: AccountLike, student: Pick<IStudent, "admissionDate">, rule: FineRule | null, today = todayInIndia()) {
  if (account.settlement) return null;
  const lines = account.lines.map(lineOf);
  if (!rule && !lines.some((l) => l.kind === "fine")) return null;
  const money = moneyOfAccount(account);
  const joinedOn = dayOf(student.admissionDate);
  const views = figure(lines, money, account.discount, today, joinedOn).lines;
  const waived = new Set((account.waivedFines ?? []).map((w) => w.lineId.toString()));
  const next = withFines(lines, { views, money, rule, paidDays: paidDaysOf(account.payments), waived, today, joinedOn, newId });
  return JSON.stringify(next) === JSON.stringify(lines) ? null : next;
}

type AccountDoc = InstanceType<typeof FeeAccount>;

/** Brings the fines of an account being changed up to date, before it is saved. */
export function settleFines(doc: AccountDoc, student: Pick<IStudent, "admissionDate">, rule: FineRule | null) {
  const next = finedLines(doc.toObject<IFeeAccount>(), student, rule);
  if (next) doc.set("lines", next.map(storedLine));
}

/** After a sync of the running year: every account read has its fines of today. Only accounts that change are written. */
export async function finesAfterSync(school: Types.ObjectId, year: FeeYear, studentIds: readonly Types.ObjectId[]) {
  if (studentIds.length === 0) return;
  const rule = await lateFineRule(school);
  const filter = { tenantId: school, academicYearId: year._id, studentId: { $in: [...studentIds] } };
  if (!rule && !(await FeeAccount.exists({ ...filter, "lines.kind": "fine" }))) return;
  const accounts = await FeeAccount.find(filter)
    .select("studentId lines discount settlement waivedFines payments.paidOn payments.cancelled payments.clearance payments.allocations moves.allocations __v")
    .lean<(IFeeAccount & { __v: number })[]>();
  const students = await Student.find({ tenantId: school, _id: { $in: accounts.map((a) => a.studentId) } }).select("admissionDate").lean();
  const joined = new Map(students.map((s) => [s._id.toString(), s]));
  const writes: Parameters<typeof FeeAccount.bulkWrite>[0] = [];
  for (const account of accounts) {
    const student = joined.get(account.studentId.toString());
    const next = student && finedLines(account, student, rule);
    if (next) writes.push({ updateOne: { filter: { _id: account._id, tenantId: school, __v: account.__v }, update: { $set: { lines: next.map(storedLine) }, $inc: { __v: 1 } } } });
  }
  // An account changed since it was read is left; the next read brings it in step.
  if (writes.length > 0) await FeeAccount.bulkWrite(writes);
}

export const FINE_NOT_FOUND = () => ApiError.notFound("That late fine is not on this student", "FEE_FINE_NOT_FOUND");
