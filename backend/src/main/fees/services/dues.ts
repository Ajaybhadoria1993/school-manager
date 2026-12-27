import { Types } from "mongoose";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { Student } from "../../students/models/Student";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { FeeAccount, type IFeeAccount } from "../models/FeeAccount";
import { allocate, previousName } from "./accountCalc";
import { dayOf, newId, runningYear, storedLine, type FeeYear } from "./accountSync";
import { FIGURE_FIELDS, figureOf } from "./accountView";
import { changeSaved } from "./advance";

/**
 * An earlier session's unpaid fees move into the running one (2026-12-27, owner, choice A: "bacha hua agle session ki fees mein jude, aur record
 * rahe ki is session ki fees nahi di"). The earlier session keeps its fees and writes a move: they are settled there as "Moved to 2027-2028",
 * not paid. The running session gets one fee "Previous year's due (2026-2027)" of the same amount, due from its first day, paid first.
 *
 * It happens when the student's account of the running session is made (the new year's first read), and again for a student whose earlier
 * session owes again (a receipt there cancelled, a cheque bounced). A student with no account this session (one who left) keeps the due where
 * it is. Without transactions, like the advance (services/advance.ts): first the running session gets the fee, keyed by the earlier account
 * and how many moves it had; then the earlier session writes the move. If the second step fails, the next run finds the key and only writes
 * the move.
 */

export const dueKey = (accountId: Types.ObjectId, moves: number) => `due-${accountId.toString()}-${moves}`;

async function moveOne(school: Types.ObjectId, earlier: Types.ObjectId, year: FeeYear) {
  const old = await FeeAccount.findOne({ _id: earlier, tenantId: school }).lean<IFeeAccount>();
  if (!old) return;
  const [from, target, student] = await Promise.all([
    AcademicYear.findOne({ _id: old.academicYearId, tenantId: school }).select("name startDate").lean(),
    FeeAccount.findOne({ tenantId: school, academicYearId: year._id, studentId: old.studentId }).select("_id").lean(),
    Student.findOne({ _id: old.studentId, tenantId: school }).select("admissionDate").lean(),
  ]);
  if (!from || !target || !student || from.startDate >= year.startDate) return;
  const due = figureOf(old, student).totals.due;
  if (due <= 0) return;
  const moves = (old.moves ?? []).length;
  const key = dueKey(old._id, moves);
  let amount = due;
  await changeSaved(school, target._id, (doc) => {
    const done = doc.lines.find((l) => l.key === key);
    if (done) {
      amount = done.amount;
      return false;
    }
    const today = todayInIndia();
    doc.lines.push(storedLine({ id: newId(), kind: "previous", itemId: null, name: previousName(from.name), dueDate: dayOf(year.startDate), amount, optional: false, since: today, key }));
  });
  await changeSaved(school, old._id, (doc) => {
    if ((doc.moves ?? []).length !== moves) return false;
    // On the fees still unpaid there, the oldest first, as a payment would go.
    const rows = allocate(figureOf(doc.toObject<IFeeAccount>(), student).lines, amount);
    doc.moves.push({ _id: new Types.ObjectId(), key, to: year._id, toName: year.name, amount, allocations: rows.map((a) => ({ lineId: new Types.ObjectId(a.lineId), amount: a.amount })), at: new Date() });
  });
}

/** After a sync of the running year: what these students' earlier sessions still owe moves into it, the oldest session first. */
export async function duesAfterSync(school: Types.ObjectId, year: FeeYear, studentIds: readonly Types.ObjectId[]) {
  if (year.status !== "active" || studentIds.length === 0) return;
  const earlier = await AcademicYear.find({ tenantId: school, startDate: { $lt: year.startDate } }).select("_id startDate").sort({ startDate: 1 }).lean();
  if (earlier.length === 0) return;
  const order = new Map(earlier.map((y, i) => [y._id.toString(), i]));
  const students = await Student.find({ tenantId: school, _id: { $in: [...studentIds] } }).select("admissionDate").lean();
  const joined = new Map(students.map((s) => [s._id.toString(), s]));
  // One account at a time, keeping only those that owe: every receipt of every year would not fit in memory at once for a big school.
  const owing: { id: Types.ObjectId; at: number }[] = [];
  const accounts = FeeAccount.find({ tenantId: school, studentId: { $in: [...studentIds] }, academicYearId: { $in: earlier.map((y) => y._id) } })
    .select(FIGURE_FIELDS)
    .lean<IFeeAccount>()
    .cursor({ batchSize: 200 });
  for await (const account of accounts as AsyncIterable<IFeeAccount>) {
    const student = joined.get(account.studentId.toString());
    if (student && figureOf(account, student).totals.due > 0) owing.push({ id: account._id, at: order.get(account.academicYearId.toString()) ?? 0 });
  }
  owing.sort((a, b) => a.at - b.at);
  for (const account of owing) await moveOne(school, account.id, year);
}

/** An earlier session's account changed (it may owe again): its due moves into the running session, when the student has one. */
export async function duesAfterChange(school: Types.ObjectId, studentId: Types.ObjectId) {
  const year = await runningYear(school);
  if (year) await duesAfterSync(school, year, [studentId]);
}
