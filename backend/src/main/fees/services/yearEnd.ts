import type { Types } from "mongoose";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { FeeAccount, type IFeeAccount } from "../models/FeeAccount";
import { FeeStructure } from "../models/FeeStructure";
import { dayOf, moneyOfAccount, type FeeYear } from "./accountSync";

/** How often the accounts are read again because a receipt was taken on one of them at the same moment. */
const TRIES = 5;

/**
 * A day of one session in another, as many months after its start: 10 April 2026 is 10 April 2027 (29 February is the month's last day). When
 * the other session starts a month later than usual, so does what is asked in it: a fee asked at the start is never asked at the end. A day
 * that session does not have is its first day or its last.
 */
export function sameDayIn(day: Date, from: Pick<FeeYear, "startDate">, to: Pick<FeeYear, "startDate" | "endDate">): Date {
  const years = to.startDate.getUTCFullYear() - from.startDate.getUTCFullYear();
  const [year, month] = [day.getUTCFullYear() + years, day.getUTCMonth() + to.startDate.getUTCMonth() - from.startDate.getUTCMonth()];
  const monthEnd = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const there = new Date(Date.UTC(year, month, Math.min(day.getUTCDate(), monthEnd)));
  return there < to.startDate ? to.startDate : there > to.endDate ? to.endDate : there;
}

/**
 * The fees that came along into a session when it started (`FeeStructureService.carryToYear`), for whoever is told of it: the name of the
 * session they are from. Null: none came.
 */
export async function feesThatCame(school: Types.ObjectId, yearId: Types.ObjectId): Promise<{ from: string } | null> {
  const one = await FeeStructure.findOne({ tenantId: school, academicYearId: yearId, copiedFrom: { $ne: null } }).select("copiedFrom").lean();
  const from = one?.copiedFrom && (await AcademicYear.findOne({ _id: one.copiedFrom, tenantId: school }).select("name").lean());
  return from ? { from: from.name } : null;
}

/** The classes whose own fees of the year have a date after `day` (a separate fee, an instalment, the last day to pay at once), with the latest. */
export async function feesAfter(school: Types.ObjectId, yearId: Types.ObjectId, day: Date): Promise<{ classId: Types.ObjectId; until: Date }[]> {
  const structures = await FeeStructure.find({ tenantId: school, academicYearId: yearId }).select("classId items.dueDate plan fullPay.lastDay").lean();
  return structures.flatMap((s) => {
    // "Any time in the session" is by the session's last day, whichever that is.
    const instalments = s.plan && s.plan.type !== "anytime" ? s.plan.instalments : [];
    const days = [...s.items, ...instalments].flatMap((x) => (x.dueDate ? [x.dueDate.getTime()] : []));
    if (s.fullPay?.lastDay) days.push(s.fullPay.lastDay.getTime());
    const last = Math.max(0, ...days);
    return last > day.getTime() ? [{ classId: s.classId, until: new Date(last) }] : [];
  });
}

/**
 * The running year ends on another day (2026-12-29), and the fees that hang on that day follow it: a yearly fee to be paid any time in the
 * session is due on its new last day (for a family with fees of its own, one that was due on the old last day). With a shorter session, a
 * student's own fee due after it is due on the last day, and the bus fee of the months after it is not asked. A fee that is paid stays as
 * it is. The class's own dates were looked at before (`feesAfter`). May run twice.
 */
export async function moveLastDay(school: Types.ObjectId, yearId: Types.ObjectId, from: Date, to: Date): Promise<void> {
  const inYear = { tenantId: school, academicYearId: yearId };
  const anytime = { ...inYear, "plan.type": "anytime" };
  const classIds = await FeeStructure.distinct("classId", anytime);
  // Not a change of the fees by a person: "Last updated" stays.
  await FeeStructure.updateMany(anytime, { $set: { "plan.instalments.0.dueDate": to }, $inc: { __v: 1 } }, { timestamps: false });
  await FeeAccount.updateMany(
    { ...inYear, $or: [{ custom: true }, { classId: { $in: classIds } }], lines: { $elemMatch: { kind: "yearly", dueDate: from } } },
    { $set: { "lines.$[last].dueDate": to }, $inc: { __v: 1 } },
    { arrayFilters: [{ "last.kind": "yearly", "last.dueDate": from }] }
  );
  // The days a family brought from the session before: its fees are written again from them on the next read.
  await FeeAccount.updateMany({ ...inYear, "planDays.dueDate": from }, { $set: { "planDays.$[last].dueDate": to }, $inc: { __v: 1 } }, { arrayFilters: [{ "last.dueDate": from }] });
  if (to >= from) return;
  await FeeAccount.updateMany({ ...inYear, "planDays.dueDate": { $gt: to } }, { $set: { "planDays.$[late].dueDate": to }, $inc: { __v: 1 } }, { arrayFilters: [{ "late.dueDate": { $gt: to } }] });

  const lastMonth = dayOf(to).slice(0, 7);
  for (let left = TRIES; left > 0; left -= 1) {
    const accounts = await FeeAccount.find({ ...inYear, "lines.dueDate": { $gt: to } })
      .select("lines bus payments.cancelled payments.allocations moves.allocations __v")
      .lean<(IFeeAccount & { __v: number })[]>();
    const writes = accounts.flatMap((account) => {
      const money = moneyOfAccount(account);
      const on = (id: Types.ObjectId) => money.get(id.toString());
      const settled = (l: IFeeAccount["lines"][number]) => (on(l._id)?.paid ?? 0) + (on(l._id)?.off ?? 0) + (on(l._id)?.moved ?? 0) >= l.amount;
      const late = (l: IFeeAccount["lines"][number]) => l.dueDate > to && !settled(l);
      if (!account.lines.some(late)) return [];
      const lines = account.lines
        .filter((l) => !(late(l) && l.kind === "bus" && !on(l._id) && dayOf(l.dueDate).slice(0, 7) > lastMonth))
        .map((l) => (late(l) ? { ...l, dueDate: to } : l));
      const bus = account.bus && { ...account.bus, months: account.bus.months.filter((m) => m <= lastMonth), dueDate: account.bus.dueDate && account.bus.dueDate > to ? to : account.bus.dueDate };
      return [{ updateOne: { filter: { _id: account._id, tenantId: school, __v: account.__v }, update: { $set: { lines, ...(bus ? { bus } : {}) }, $inc: { __v: 1 } } } }];
    });
    if (writes.length === 0) return;
    const { modifiedCount } = await FeeAccount.bulkWrite(writes);
    if (modifiedCount === writes.length) return;
  }
}
