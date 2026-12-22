import { Types } from "mongoose";
import { Student } from "../../students/models/Student";
import { FeeAccount } from "../models/FeeAccount";
import { FIGURE_FIELDS, figureOf } from "./accountView";

/** Where a child's fees stand today, for a screen that decides something by it (sending a result home). */
export interface FeeStanding {
  /** Fees whose day has come and are not paid: what the school means by "due". 0 when nothing is. */
  dueNow: number;
  /** Everything still to pay this year, those not yet due too. */
  due: number;
  /** False when the child has no fee account this year (nothing was ever asked of them). */
  hasAccount: boolean;
}

/** The fees of many children for one year, as of today (the ones with no account owe nothing). */
export async function feeStandingOf(school: Types.ObjectId, yearId: Types.ObjectId, studentIds: Types.ObjectId[]): Promise<Map<string, FeeStanding>> {
  const out = new Map<string, FeeStanding>(studentIds.map((id) => [id.toString(), { dueNow: 0, due: 0, hasAccount: false }]));
  if (studentIds.length === 0) return out;
  const [accounts, students] = await Promise.all([
    FeeAccount.find({ tenantId: school, academicYearId: yearId, studentId: { $in: studentIds } }).select(FIGURE_FIELDS).lean(),
    Student.find({ tenantId: school, _id: { $in: studentIds } }).select("admissionDate").lean(),
  ]);
  const joined = new Map(students.map((s) => [s._id.toString(), s]));
  for (const account of accounts) {
    const student = joined.get(account.studentId.toString());
    if (!student) continue;
    const { totals } = figureOf(account, student);
    out.set(account.studentId.toString(), { dueNow: totals.dueNow, due: totals.due, hasAccount: true });
  }
  return out;
}
