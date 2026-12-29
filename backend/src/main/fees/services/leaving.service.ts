import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { Student } from "../../students/models/Student";
import { fullName } from "../../students/services/shared";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { personOf } from "../../users/services/personOf";
import type { PaymentMode } from "../constants";
import { FeeAccount, type IFeeAccount } from "../models/FeeAccount";
import { leavingFee, monthName, monthsOfLeaving, rupees, settleLines, sumOf, type Line } from "./accountCalc";
import { dayOf, lineOf, moneyOfAccount, newId, runningYear, storedLine, syncAccounts, toDate } from "./accountSync";
import { purseOfAccount, settleAdvance } from "./advance";
import { figureOf, refundedOf, STUDENT_FIELDS, type StudentLean } from "./accountView";
import { accountOf, changeAccount, merged, problem, studentOf } from "./studentFees.service";

/**
 * The fees of a student who leaves in the middle of the session (docs/fees.md > A student who leaves): what they are asked for the months
 * they studied, the final fee the school decides, and the rule that nobody leaves with fees due unless the school admin says so.
 */

/** What the person making students inactive sends about their fees. */
export interface LeaveInput {
  /** The session's final fee as the school decided it (one student at a time). */
  finalFee?: number;
  /** The last month charged, "2026-11" (this month when not said); kept in the account's note. */
  upTo?: string;
  /** More than the final fee was paid and the rest is given back now. */
  refund?: { mode: PaymentMode; reference?: string | null };
  /** Why they may leave with fees due. Only the school admin may say it. */
  duesReason?: string;
  /** They passed the last class and were only waiting to be told so: nothing more is asked for the session that has just begun. */
  passedOut?: boolean;
}
export interface Leaver {
  userId: string;
  /** Runs the school (admin, principal): may let a student leave with fees due. */
  isAdmin: boolean;
  mayChangeFees: boolean;
}
/** What a student who left with fees due owed, and why they were let go. */
export type LeftDues = Map<string, { amount: number; reason: string }>;

const GIVEN_BACK = "Money given back earlier";
const asId = (id: string | Types.ObjectId) => new Types.ObjectId(id.toString());
const dueOf = (accounts: IFeeAccount[], student: StudentLean) => sumOf(accounts.map((a) => ({ amount: figureOf(a, student).totals.due })));
/**
 * An earlier session's due moved into this one (2026-12-27, owner): asked apart from this session's final fee, in full, as an earlier year's
 * due was before it moved. What is still due on it, and what was paid on it.
 */
const previousOf = (lines: { kind: string; due: number; paid: number }[]) => {
  const rows = lines.filter((l) => l.kind === "previous");
  return { due: sumOf(rows.map((l) => ({ amount: l.due }))), paid: sumOf(rows.map((l) => ({ amount: l.paid }))) };
};

export class FeeLeavingService {
  /** What the leaving window shows: the months that can be charged, the sum for the one chosen, and what is paid and still owed. */
  static async preview(tenantId: string, studentId: string, upTo?: string) {
    const school = asId(tenantId);
    const student = await studentOf(school, studentId);
    const year = await runningYear(school);
    if (year) await syncAccounts(school, year, { studentIds: [student._id] });
    const accounts = await FeeAccount.find({ tenantId: school, studentId: student._id }).lean<IFeeAccount[]>();
    const current = year ? accounts.find((a) => a.academicYearId.equals(year._id)) : undefined;
    const earlierDue = dueOf(accounts.filter((a) => a !== current), student);
    if (!year || !current || (current.lines.length === 0 && current.payments.length === 0)) return { hasFees: false as const, earlierDue };

    const session = { startDate: dayOf(year.startDate), endDate: dayOf(year.endDate) };
    const joined = dayOf(student.admissionDate);
    const months = monthsOfLeaving(session, joined);
    if (upTo && !months.includes(upTo)) throw problem("upTo", `Choose a month of ${year.name}`);
    const now = todayInIndia().slice(0, 7);
    const month = upTo ?? (now < months[0] ? months[0] : now > months[months.length - 1] ? months[months.length - 1] : now);
    const { lines, totals } = figureOf(current, student);
    const previous = previousOf(lines);
    const fee = leavingFee(lines, session, joined, month);
    return {
      hasFees: true as const,
      year: { id: year._id.toString(), name: year.name },
      months,
      upTo: month,
      monthsCharged: fee.monthsCharged,
      sessionMonths: fee.sessionMonths,
      parts: fee.parts,
      suggested: fee.total,
      // With the advance, money given back from it left out of both: the page works out what is due and what is over the same way.
      paid: sumOf([{ amount: totals.paid }, { amount: -previous.paid }, { amount: purseOfAccount(current).advance }]),
      refunded: sumOf([{ amount: refundedOf(current) }, { amount: -purseOfAccount(current).fromAdvance }]),
      currentDue: sumOf([{ amount: totals.due }, { amount: -previous.due }]),
      earlierDue: sumOf([{ amount: earlierDue }, { amount: previous.due }]),
    };
  }

  /** What each of these students still owes, in every session (only those who owe something). For who leaves by the promotion list. */
  static async owing(tenantId: string, studentIds: string[]): Promise<Map<string, number>> {
    if (studentIds.length === 0) return new Map();
    const { dues } = await FeeLeavingService.check(tenantId, { userId: "", isAdmin: true, mayChangeFees: false }, studentIds, { duesReason: "-" });
    return new Map([...dues].map(([id, due]) => [id, due.amount]));
  }

  /**
   * Asked before students are made inactive, changing nothing: refuses (409 `FEES_DUE`, saying who owes how much) unless everyone's fees are
   * paid or the school admin says why they leave with fees due. `settle` then writes the final fee, once the student has gone.
   */
  static async check(tenantId: string, who: Leaver, studentIds: string[], input: LeaveInput) {
    const school = asId(tenantId);
    const { finalFee, refund, duesReason, passedOut } = input;
    if (finalFee !== undefined && !who.mayChangeFees) throw ApiError.forbidden("You may not change a student's fees. Ask the school admin or the accountant.", "FORBIDDEN");

    const students = await Student.find({ tenantId: school, _id: { $in: studentIds.map(asId) }, status: "active" }).select(STUDENT_FIELDS).lean<StudentLean[]>();
    const ids = students.map((s) => s._id);
    const year = ids.length > 0 ? await runningYear(school) : null;
    if (year) await syncAccounts(school, year, { studentIds: ids });
    const accounts = ids.length > 0 ? await FeeAccount.find({ tenantId: school, studentId: { $in: ids } }).lean<IFeeAccount[]>() : [];

    const owing: { studentId: string; name: string; due: number }[] = [];
    const settling: { studentId: string; finalFee: number; giveBack: number }[] = [];
    for (const student of students) {
      const own = accounts.filter((a) => a.studentId.equals(student._id));
      const current = year ? own.find((a) => a.academicYearId.equals(year._id)) : undefined;
      const figured = current ? figureOf(current, student) : null;
      const previous = figured ? previousOf(figured.lines) : { due: 0, paid: 0 };
      let now = figured ? sumOf([{ amount: figured.totals.due }, { amount: -previous.due }]) : 0;
      if (finalFee !== undefined && current && figured) {
        // The money held for fees: on fees, and the advance (services/advance.ts); money given back from the advance is no longer held.
        const purse = purseOfAccount(current);
        const paid = sumOf([{ amount: figured.totals.paid }, { amount: -previous.paid }, { amount: purse.advance }]);
        now = Math.max(0, sumOf([{ amount: finalFee }, { amount: -paid }]));
        const extra = sumOf([{ amount: paid }, { amount: -purse.refunded }, { amount: purse.fromAdvance }, { amount: -finalFee }]);
        if (refund && extra <= 0) throw problem("refund", "No more than the final fee has been paid, so there is nothing to give back");
        settling.push({ studentId: student._id.toString(), finalFee, giveBack: refund ? extra : 0 });
      } else if (passedOut && figured) {
        // The session's fee is what has been paid of it.
        if (now > 0) settling.push({ studentId: student._id.toString(), finalFee: Math.max(0, sumOf([{ amount: figured.totals.paid }, { amount: -previous.paid }])), giveBack: 0 });
        now = 0;
      }
      const due = sumOf([{ amount: now }, { amount: previous.due }, { amount: dueOf(own.filter((a) => a !== current), student) }]);
      if (due > 0) owing.push({ studentId: student._id.toString(), name: fullName(student), due });
    }

    // Asking somebody for a reason they may not give is no use: said at once.
    if (owing.length > 0 && passedOut && !who.isAdmin) throw ApiError.forbidden("Only the school admin can let a student leave with fees due.", "DUES_NEED_ADMIN");
    if (owing.length > 0 && !duesReason) {
      const message = owing.length === 1 ? `${owing[0].name} still has ${rupees(owing[0].due)} of fees due.` : `${owing.length} students still have fees due.`;
      throw ApiError.conflict(message, "FEES_DUE", owing.map((o) => ({ path: "duesReason", message: `${o.name}: ${rupees(o.due)} due`, ...o })));
    }
    if (owing.length > 0 && !who.isAdmin) throw ApiError.forbidden("Only the school admin can let a student leave with fees due.", "DUES_NEED_ADMIN");

    const dues: LeftDues = new Map(owing.map((o) => [o.studentId, { amount: o.due, reason: duesReason! }]));
    return {
      dues,
      /** `gone`: who did leave, when not everyone asked about did. */
      settle: async (gone?: Set<string>) => {
        const those = settling.filter((x) => !gone || gone.has(x.studentId));
        if (those.length === 0) return;
        const by = await personOf(who.userId);
        const today = todayInIndia();
        const note = passedOut ? "Passed out: nothing more is asked for this session" : `Left school: fee up to ${monthName(input.upTo ?? today)}`;
        for (const { studentId, finalFee: total, giveBack } of those) await changeAccount(
          () => accountOf(school, studentId),
          (held) => {
            const account = held.doc.toObject<IFeeAccount>();
            held.doc.set("lines", settleLines(account.lines.map(lineOf), moneyOfAccount(account), total, today, newId).map(storedLine));
            held.doc.custom = true;
            held.doc.set("discount", null);
            held.doc.set("settlement", { total, note, by, at: new Date() });
            if (giveBack > 0) {
              // Money given back is taken from the advance first (services/advance.ts).
              const advance = settleAdvance(held.doc, held.student);
              held.doc.refunds.push({
                _id: new Types.ObjectId(),
                paidOn: toDate(today),
                mode: refund!.mode,
                reference: refund!.reference ?? null,
                amount: giveBack,
                note: "Given back on leaving",
                fromAdvance: Math.min(giveBack, advance),
                movedTo: null,
                by,
                createdAt: new Date(),
                cancelled: null,
              });
            }
          }
        );
      },
    };
  }

  /**
   * Students active again: a final fee of the running year gives way to the class's fees. Money paid stays on the account; money that was
   * given back is asked again.
   */
  static async comeBack(school: Types.ObjectId, studentIds: Types.ObjectId[]) {
    const year = studentIds.length > 0 ? await runningYear(school) : null;
    if (!year) return;
    const settled = await FeeAccount.find({ tenantId: school, academicYearId: year._id, studentId: { $in: studentIds }, settlement: { $ne: null } }).select("studentId").lean();
    for (const { studentId } of settled) {
      await changeAccount(
        () => accountOf(school, studentId.toString()),
        async (held) => {
          const account = held.doc.toObject<IFeeAccount>();
          if (!account.settlement) return;
          const money = moneyOfAccount(account);
          const paid = account.lines.map(lineOf).filter((l) => {
            const on = money.get(l.id);
            return !!on && on.paid + on.off > 0;
          });
          const today = todayInIndia();
          const askedBefore = sumOf(paid.filter((l) => l.name === GIVEN_BACK));
          const returned = sumOf([{ amount: refundedOf(account) }, { amount: -askedBefore }]);
          const again: Line[] = returned > 0 ? [{ id: newId(), kind: "own", itemId: null, name: GIVEN_BACK, dueDate: today, amount: returned, optional: false, since: today }] : [];
          held.doc.custom = false;
          held.doc.set("settlement", null);
          const lines = await merged(school, held, held.doc.type, [...paid, ...again], paid.filter((l) => l.optional));
          held.doc.set("lines", lines.map(storedLine));
        }
      );
    }
  }
}
