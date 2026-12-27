import { Types } from "mongoose";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { Student, type IStudent } from "../../students/models/Student";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { FeeAccount, type IFeeAccount } from "../models/FeeAccount";
import { placeAdvance } from "./accountCalc";
import { purseOfAccount, receiptsOf, toDate, type FeeYear } from "./accountSync";
import { figureOf } from "./accountView";

export { purseOfAccount, receiptsOf };

/**
 * The advance (2026-12-07, owner: "advance rakho"): money paid over what is owed stays on its receipt, on no fee. The next fee the student gets
 * (a fee added, a receipt cancelled, next year's fees) is paid from it by itself, the oldest fee first. Money given back is taken from it first.
 */

type AccountDoc = InstanceType<typeof FeeAccount>;

/**
 * Puts the account's advance on its unpaid fees and keeps `advance` up to date. Run on every change before it is saved; running it twice changes
 * nothing more.
 */
export function settleAdvance(doc: AccountDoc, student: Pick<IStudent, "admissionDate">) {
  const account = doc.toObject<IFeeAccount>();
  const purse = purseOfAccount(account);
  if (purse.advance < 0) throw new Error(`Fee account ${account._id.toString()}: the advance is below zero (${purse.advance})`);
  if (purse.advance > 0) {
    const placed = placeAdvance(figureOf(account, student).lines, receiptsOf(account.payments), purse.advance);
    for (const [id, rows] of placed) {
      const payment = doc.payments.find((p) => p._id.toString() === id)!;
      payment.allocations.push(...rows.map((a) => ({ ...a, lineId: new Types.ObjectId(a.lineId), fromAdvance: true })));
    }
  }
  const advance = purseOfAccount(doc.toObject<IFeeAccount>()).advance;
  if (doc.advance !== advance) doc.advance = advance;
  return advance;
}

/** Who brought an earlier year's advance into a later one: the software itself, nobody's hand. */
const CARRIED_BY = (school: Types.ObjectId) => ({ userId: school, name: "Carried forward" });

/** Reads an account, changes it, puts its advance on its fees and saves it; again on the fresh record when someone else saved first. */
export async function changeSaved(school: Types.ObjectId, accountId: Types.ObjectId, apply: (doc: AccountDoc) => boolean | void): Promise<AccountDoc | null> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const doc = await FeeAccount.findOne({ _id: accountId, tenantId: school });
    if (!doc) return null;
    const student = await Student.findOne({ _id: doc.studentId, tenantId: school }).select("admissionDate").lean();
    if (!student) return null;
    if (apply(doc) === false) return doc;
    settleAdvance(doc, student);
    if (!doc.isModified()) return doc;
    try {
      await doc.save();
      return doc;
    } catch (err) {
      if ((err as { name?: string }).name !== "VersionError") throw err;
    }
  }
  throw new Error(`Fee account ${accountId.toString()} kept changing`);
}

/**
 * An earlier year's advance brought into this year's account (2026-12-07, owner: "agle saal ki fees bhi isi se kategi"). Without transactions:
 * first this year gets a receipt keyed by the earlier account and how many moves it had, then the earlier year writes the move out. If the
 * second step fails, the next sync finds the key and only writes the move.
 */
async function carry(school: Types.ObjectId, earlier: Types.ObjectId, year: FeeYear) {
  const old = await FeeAccount.findOne({ _id: earlier, tenantId: school }).lean<IFeeAccount>();
  const target = old && (await FeeAccount.findOne({ tenantId: school, academicYearId: year._id, studentId: old.studentId }).select("_id").lean());
  const from = old && (await AcademicYear.findOne({ _id: old.academicYearId, tenantId: school }).select("name startDate").lean());
  if (!old || !target || !from || from.startDate >= year.startDate || old.advance <= 0) return;
  const moves = old.refunds.filter((r) => r.movedTo).length;
  const key = `carry-${old._id.toString()}-${moves}`;
  let amount = old.advance;
  await changeSaved(school, target._id, (doc) => {
    const done = doc.payments.find((p) => p.key === key);
    if (done) {
      amount = done.amount;
      return false;
    }
    doc.payments.push({
      _id: new Types.ObjectId(),
      seq: 0,
      number: `Advance of ${from.name}`,
      paidOn: toDate(todayInIndia()),
      mode: "advance",
      reference: null,
      amount,
      note: null,
      allocations: [],
      clearance: null,
      once: false,
      source: "carried",
      key,
      receivedBy: CARRIED_BY(school),
      createdAt: new Date(),
      cancelled: null,
    });
  });
  await changeSaved(school, old._id, (doc) => {
    if (doc.refunds.filter((r) => r.movedTo).length !== moves) return false;
    doc.refunds.push({
      _id: new Types.ObjectId(),
      paidOn: toDate(todayInIndia()),
      mode: "advance",
      reference: null,
      amount,
      note: `Moved to ${year.name}`,
      fromAdvance: amount,
      movedTo: year._id,
      by: CARRIED_BY(school),
      createdAt: new Date(),
      cancelled: null,
    });
  });
}

/**
 * After the class's fees came into some accounts (services/accountSync.ts): an advance goes on the new fees, and an earlier year's advance comes
 * into the running year. Only accounts with advance are read.
 */
export async function advanceAfterSync(school: Types.ObjectId, year: FeeYear, studentIds: readonly Types.ObjectId[]) {
  if (studentIds.length === 0) return;
  const wanted = new Set(studentIds.map(String));
  const found = await FeeAccount.find({ tenantId: school, advance: { $gt: 0 } }).select("_id studentId academicYearId").lean();
  for (const a of found.filter((x) => wanted.has(x.studentId.toString()))) {
    if (a.academicYearId.equals(year._id)) await changeSaved(school, a._id, () => true);
    else await carry(school, a._id, year);
  }
}
