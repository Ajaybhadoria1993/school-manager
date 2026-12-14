import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { Expense } from "../../expenses/models/Expense";
import { FeeAccount } from "../../fees/models/FeeAccount";
import { refundNumber } from "../../fees/services/accountView";
import { Payslip } from "../../payroll/models/Payslip";
import { SalaryPayment } from "../../payroll/models/SalaryPayment";
import { Student } from "../../students/models/Student";
import { eventMoneyBetween } from "../../schoolEvents/services/schoolEvents.service";
import { dayDate, dayText } from "./yearOf";

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(id.toString());
const round = (n: number) => Math.round(n * 100) / 100;
const DAY_MS = 86_400_000;
export const MAX_RANGE_DAYS = 366;
const MAX_ENTRIES = 5000;

export const MODE_LABELS: Record<string, string> = { cash: "Cash", upi: "UPI", cheque: "Cheque", demand_draft: "Demand draft", card: "Card", online: "Online transfer", bank_transfer: "Bank transfer" };

export type EntryType = "fee" | "refund" | "expense" | "salary" | "event";
export interface Entry {
  date: string;
  type: EntryType;
  number: string;
  /** Who paid or was paid, and for what. */
  title: string;
  detail: string;
  mode: string;
  in: number;
  out: number;
  /** The paper of it (a receipt, a voucher, a slip), to download. */
  paper: { kind: "fee-receipt" | "refund-voucher" | "expense-voucher" | "salary-slip" | "event-receipt"; id: string } | null;
  by: string;
  /** An expense's head (Electricity, Rent...): its title is the vendor when there is one. */
  head?: string;
}

/** The days asked: both given, in order, and not more than a year (a day book of a year is the longest the page reads). */
export function checkRange(from: string, to: string) {
  if (from > to) throw ApiError.badRequest("Validation failed", "VALIDATION_ERROR", [{ path: "from", message: "The first day cannot be after the last day" }]);
  if ((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS >= MAX_RANGE_DAYS) throw ApiError.badRequest("Validation failed", "VALIDATION_ERROR", [{ path: "to", message: "Choose at most a year" }]);
}

/** Every rupee that came in or went out between two days (both included): fees taken, event money taken (apart from fees), money given back, expenses and salary paid. */
export async function dayBook(tenantId: string, from: string, to: string) {
  checkRange(from, to);
  const school = asId(tenantId);
  const range = { $gte: dayDate(from), $lte: dayDate(to) };
  const [payments, refunds, expenses, slips, events, salaries] = await Promise.all([
    FeeAccount.aggregate<{ studentId: Types.ObjectId; p: { _id: Types.ObjectId; number: string; paidOn: Date; mode: string; amount: number; receivedBy: { name: string }; allocations: { name: string }[] } }>([
      // A cheque or a demand draft counts on the day it was cleared, not before (2026-12-07, owner); an earlier year's advance brought into
      // this year is no new money.
      { $match: { tenantId: school, $or: [{ "payments.paidOn": range }, { "payments.clearance.on": range }] } },
      { $unwind: "$payments" },
      { $set: { "payments.paidOn": { $ifNull: ["$payments.clearance.on", "$payments.paidOn"] } } },
      { $match: { "payments.paidOn": range, "payments.cancelled": null, "payments.clearance.status": { $ne: "pending" }, "payments.source": { $ne: "carried" } } },
      { $project: { studentId: 1, p: "$payments" } },
    ]),
    FeeAccount.aggregate<{ studentId: Types.ObjectId; academicYearId: Types.ObjectId; at: number; r: { _id: Types.ObjectId; paidOn: Date; mode: string; amount: number; note: string; by: { name: string } } }>([
      { $match: { tenantId: school, "refunds.paidOn": range } },
      // `at` is the return's place among the child's returns of that year: its number.
      { $unwind: { path: "$refunds", includeArrayIndex: "at" } },
      // An advance moved into the next year left nobody's hands.
      { $match: { "refunds.paidOn": range, "refunds.cancelled": null, "refunds.movedTo": { $in: [null, undefined] } } },
      { $project: { studentId: 1, academicYearId: 1, at: 1, r: "$refunds" } },
    ]),
    Expense.find({ tenantId: school, date: range, cancelled: null }).lean(),
    Payslip.find({ tenantId: school, status: "paid", "paid.on": range }).lean(),
    eventMoneyBetween(school, from, to),
    SalaryPayment.find({ tenantId: school, active: true, paidOn: range }).lean(),
  ]);
  const students = await Student.find({ tenantId: school, _id: { $in: [...new Set([...payments, ...refunds].map((x) => x.studentId.toString()))].map(asId) } }).select("firstName lastName admissionNumber").lean();
  const nameOf = new Map(students.map((s) => [s._id.toString(), `${s.firstName} ${s.lastName}`.trim()]));
  const admissionOf = new Map(students.map((s) => [s._id.toString(), s.admissionNumber]));
  const years = refunds.length ? await AcademicYear.find({ tenantId: school, _id: { $in: refunds.map((x) => x.academicYearId) } }).select("name").lean() : [];
  const yearName = new Map(years.map((y) => [y._id.toString(), y.name]));
  const entries: Entry[] = [
    ...payments.map((x): Entry => ({ date: dayText(x.p.paidOn), type: "fee", number: x.p.number, title: nameOf.get(x.studentId.toString()) ?? "Student", detail: x.p.allocations.map((a) => a.name).join(", "), mode: x.p.mode, in: x.p.amount, out: 0, paper: { kind: "fee-receipt", id: x.p._id.toString() }, by: x.p.receivedBy.name })),
    ...refunds.map((x): Entry => ({ date: dayText(x.r.paidOn), type: "refund", number: refundNumber(yearName.get(x.academicYearId.toString()) ?? "", admissionOf.get(x.studentId.toString()) ?? "", x.at), title: nameOf.get(x.studentId.toString()) ?? "Student", detail: x.r.note, mode: x.r.mode, in: 0, out: x.r.amount, paper: { kind: "refund-voucher", id: x.r._id.toString() }, by: x.r.by.name })),
    ...expenses.map((e): Entry => ({ date: dayText(e.date), type: "expense", number: e.number, title: e.vendorName ?? e.head, detail: e.title, mode: e.mode, in: 0, out: e.amount, paper: { kind: "expense-voucher", id: e._id.toString() }, by: e.createdBy.name, head: e.head })),
    ...events.map((r): Entry => ({ date: r.paidOn, type: "event", number: r.number, title: r.studentName, detail: r.eventTitle, mode: r.mode, in: r.amount, out: 0, paper: { kind: "event-receipt", id: r._id.toString() }, by: r.receivedBy.name })),
    ...slips.map((s): Entry => ({ date: dayText(s.paid!.on), type: "salary", number: s.number, title: s.name, detail: `Salary ${s.month}`, mode: s.paid!.mode, in: 0, out: s.net, paper: { kind: "salary-slip", id: s._id.toString() }, by: s.paid!.by.name })),
    // Salary given without a slip (slips are paused): it has no paper.
    ...salaries.map((s): Entry => ({ date: dayText(s.paidOn), type: "salary", number: s.number, title: s.name, detail: `Salary ${s.month}`, mode: s.mode, in: 0, out: s.amount, paper: null, by: s.by.name })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.type.localeCompare(b.type) || a.number.localeCompare(b.number));

  const sum = (type: EntryType, side: "in" | "out") => round(entries.filter((e) => e.type === type).reduce((s, e) => s + e[side], 0));
  const modes = [...new Set(entries.map((e) => e.mode))];
  const byMode = modes.map((m) => ({ mode: m, label: MODE_LABELS[m] ?? m, in: round(entries.filter((e) => e.mode === m).reduce((s, e) => s + e.in, 0)), out: round(entries.filter((e) => e.mode === m).reduce((s, e) => s + e.out, 0)) })).sort((a, b) => b.in + b.out - (a.in + a.out));
  const totals = { fees: sum("fee", "in"), events: sum("event", "in"), refunds: sum("refund", "out"), expenses: sum("expense", "out"), salary: sum("salary", "out"), in: 0, out: 0, net: 0 };
  totals.in = round(totals.fees + totals.events);
  totals.out = round(totals.refunds + totals.expenses + totals.salary);
  totals.net = round(totals.in - totals.out);
  const cashbox = byMode.find((m) => m.mode === "cash");
  return { from, to, totals, byMode, cashInHand: round((cashbox?.in ?? 0) - (cashbox?.out ?? 0)), entries: entries.slice(0, MAX_ENTRIES), truncated: entries.length > MAX_ENTRIES, count: entries.length };
}

/** What came in by who took it, what went out by head, and the month-by-month picture of the same days. */
export async function summary(tenantId: string, from: string, to: string) {
  const book = await dayBook(tenantId, from, to);
  const by = (list: Entry[], key: (e: Entry) => string) => {
    const map = new Map<string, number>();
    for (const e of list) map.set(key(e), round((map.get(key(e)) ?? 0) + e.in + e.out));
    return [...map].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount);
  };
  const school = asId(tenantId);
  const heads = await Expense.aggregate<{ _id: string; amount: number; count: number }>([{ $match: { tenantId: school, date: { $gte: dayDate(from), $lte: dayDate(to) }, cancelled: null } }, { $group: { _id: "$head", amount: { $sum: "$amount" }, count: { $sum: 1 } } }]);
  const months = new Map<string, { month: string; in: number; out: number }>();
  for (const e of book.entries) {
    const m = e.date.slice(0, 7);
    const row = months.get(m) ?? { month: m, in: 0, out: 0 };
    row.in = round(row.in + e.in);
    row.out = round(row.out + e.out);
    months.set(m, row);
  }
  return {
    from,
    to,
    totals: book.totals,
    collectedBy: by(book.entries.filter((e) => e.type === "fee" || e.type === "event"), (e) => e.by),
    expensesByHead: heads.map((h) => ({ head: h._id, amount: round(h.amount), count: h.count })).sort((a, b) => b.amount - a.amount),
    byMode: book.byMode,
    months: [...months.values()].map((m) => ({ ...m, net: round(m.in - m.out) })).sort((a, b) => a.month.localeCompare(b.month)),
  };
}
