import { Types } from "mongoose";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { Section } from "../../academics/models/Section";
import { DocumentsService } from "../../documents/services/documents.service";
import { Guardian } from "../../students/models/Guardian";
import type { IStudent } from "../../students/models/Student";
import { fullName, placesOf, placeTitle } from "../../students/services/shared";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { FeeAccount, type IFeeAccount } from "../models/FeeAccount";
import { FeeStructure, type IFeeStructure } from "../models/FeeStructure";
import { oldAmountOf } from "../constants";
import { amountFor, discountShares, figure, onceOffer, sumOf, type LineView } from "./accountCalc";
import { dayOf, lineOf, moneyFor, structureCalc, type FeeYear } from "./accountSync";

/** A student's account as the screens and the receipts read it. */

export type StudentLean = Pick<IStudent, "_id" | "firstName" | "lastName" | "admissionNumber" | "status" | "admissionDate" | "guardians">;
export const STUDENT_FIELDS = "firstName lastName admissionNumber status admissionDate guardians";

const validRefunds = (account: Pick<IFeeAccount, "refunds">) => account.refunds.filter((r) => !r.cancelled);

/** The account's fees as they stand today. */
export function figureOf(account: Pick<IFeeAccount, "lines" | "payments" | "discount">, student: Pick<IStudent, "admissionDate">, today = todayInIndia()) {
  return figure(account.lines.map(lineOf), moneyFor(account.payments), account.discount, today, dayOf(student.admissionDate));
}

export const refundedOf = (account: Pick<IFeeAccount, "refunds">) => sumOf(validRefunds(account));

export const structureOf = (school: Types.ObjectId, account: Pick<IFeeAccount, "academicYearId" | "classId">) =>
  FeeStructure.findOne({ tenantId: school, academicYearId: account.academicYearId, classId: account.classId }).lean<IFeeStructure>();

/** What the class's discount for paying at once offers this account now (nothing for a student whose fees the school wrote). */
export function offerOf(structure: IFeeStructure | null, account: Pick<IFeeAccount, "custom" | "type">, lines: LineView[]) {
  if (account.custom || !structure?.fullPay) return null;
  const { percent, lastDay, itemIds } = structure.fullPay;
  const asked = structureCalc(structure).items.map((i) => ({ ...i, amount: amountFor(i, account.type) }));
  return onceOffer({ percent, lastDay: dayOf(lastDay), itemIds: (itemIds ?? []).map(String) }, asked, lines);
}

/** The line an optional fee of the class has on an account, if the student takes it. */
const takenLine = (account: Pick<IFeeAccount, "lines">, item: IFeeStructure["items"][number]) =>
  account.lines.find((l) => l.optional && (l.itemId?.toString() === item._id.toString() || l.name === item.name));

/** The class's optional fees this student can take: the ones that ask something of their kind (new or old), and any they already have. */
export const offeredTo = (structure: IFeeStructure | null, account: Pick<IFeeAccount, "lines" | "type">) =>
  (structure?.items ?? []).filter((i) => i.group === "separate" && i.optional && ((account.type === "old" ? oldAmountOf(i) : i.amount) > 0 || !!takenLine(account, i)));

/** "Class 5", or "Class 5 - A" where the class has two sections or more that year. */
export async function classLabels(school: Types.ObjectId, yearId: Types.ObjectId, studentIds: Types.ObjectId[]): Promise<Map<string, string>> {
  const [places, sections] = await Promise.all([placesOf(school, yearId, studentIds), Section.find({ tenantId: school, academicYearId: yearId }).select("classId").lean()]);
  const count = new Map<string, number>();
  for (const s of sections) count.set(s.classId.toString(), (count.get(s.classId.toString()) ?? 0) + 1);
  return new Map([...places].map(([id, p]) => [id, placeTitle(p.className, (count.get(p.classId) ?? 0) > 1 ? p.sectionName : null)]));
}

/** Everything about one account; `family` leaves out what only the school sees (cancelled receipts, the choices it can change). */
export async function accountDto(school: Types.ObjectId, account: IFeeAccount, student: StudentLean, year: FeeYear, family = false) {
  const today = todayInIndia();
  const [header, guardians, labels, all, structure] = await Promise.all([
    DocumentsService.header(school),
    Guardian.find({ tenantId: school, _id: { $in: student.guardians.map((g) => g.guardianId) } }).select("name mobile").lean(),
    classLabels(school, year._id, [student._id]),
    FeeAccount.find({ tenantId: school, studentId: student._id }).lean<IFeeAccount[]>(),
    structureOf(school, account),
  ]);
  const years = await AcademicYear.find({ tenantId: school, _id: { $in: all.map((a) => a.academicYearId) } }).select("name startDate").sort({ startDate: -1 }).lean();
  const { lines, totals } = figureOf(account, student, today);
  const money = moneyFor(account.payments);
  const shares = discountShares(account.lines.map(lineOf), money, account.discount);
  const optional = offeredTo(structure, account).map((item) => {
    const held = takenLine(account, item);
    const on = held ? money.get(held._id.toString()) : undefined;
    const amount = (account.type === "old" ? oldAmountOf(item) : item.amount) || (held?.amount ?? 0);
    return { itemId: item._id.toString(), name: item.name, amount, dueDate: item.dueDate ? dayOf(item.dueDate) : null, chosen: !!held, locked: !!on && on.paid + on.off > 0 };
  });
  const guardianOf = new Map(guardians.map((g) => [g._id.toString(), g]));
  const links = [...student.guardians].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
  const cancelled = (c: IFeeAccount["payments"][number]["cancelled"]) => (c ? { at: c.at.toISOString(), by: c.by.name, reason: c.reason } : null);

  return {
    student: {
      id: student._id.toString(),
      name: fullName(student),
      admissionNumber: student.admissionNumber,
      classLabel: labels.get(student._id.toString()) ?? null,
      status: student.status,
      admissionDate: dayOf(student.admissionDate),
      guardians: links.flatMap((link) => {
        const g = guardianOf.get(link.guardianId.toString());
        return g ? [{ name: g.name, relation: link.relation, mobile: g.mobile ?? null }] : [];
      }),
    },
    school: header,
    year: { id: year._id.toString(), name: year.name, status: year.status, startDate: dayOf(year.startDate), endDate: dayOf(year.endDate) },
    years: years.map((y) => {
      const held = all.find((a) => a.academicYearId.equals(y._id))!;
      return { id: y._id.toString(), name: y.name, due: figureOf(held, student, today).totals.due };
    }),
    today,
    classId: account.classId.toString(),
    type: account.type,
    custom: account.custom,
    discount: account.discount
      ? { mode: account.discount.mode, value: account.discount.value, reason: account.discount.reason, amount: sumOf([...shares.values()].map((amount) => ({ amount }))), by: account.discount.by.name, at: account.discount.at.toISOString() }
      : null,
    optional: family ? [] : optional,
    lines: lines.map((l) => ({ id: l.id, kind: l.kind, name: l.name, dueDate: l.dueDate, amount: l.amount, discount: l.discount, off: l.off, net: l.net, paid: l.paid, due: l.due, status: l.status, optional: l.optional })),
    totals: { ...totals, refunded: refundedOf(account) },
    onceOffer: offerOf(structure, account, lines),
    payments: account.payments
      .filter((p) => !family || !p.cancelled)
      .map((p) => ({
        id: p._id.toString(),
        number: p.number,
        paidOn: dayOf(p.paidOn),
        mode: p.mode,
        reference: p.reference,
        amount: p.amount,
        off: sumOf(p.allocations.map((a) => ({ amount: a.off ?? 0 }))),
        note: p.note,
        status: p.cancelled ? ("cancelled" as const) : ("valid" as const),
        receivedBy: p.receivedBy.name,
        createdAt: p.createdAt.toISOString(),
        lines: p.allocations.map((a) => ({ name: a.name, amount: a.amount, off: a.off ?? 0 })),
        cancelled: cancelled(p.cancelled),
      })),
    refunds: account.refunds
      .filter((r) => !family || !r.cancelled)
      .map((r) => ({
        id: r._id.toString(),
        paidOn: dayOf(r.paidOn),
        mode: r.mode,
        reference: r.reference,
        amount: r.amount,
        note: r.note,
        by: r.by.name,
        status: r.cancelled ? ("cancelled" as const) : ("valid" as const),
        cancelled: cancelled(r.cancelled),
      })),
    settlement: account.settlement ? { total: account.settlement.total, note: account.settlement.note, by: account.settlement.by.name, at: account.settlement.at.toISOString() } : null,
  };
}

export type AccountDto = Awaited<ReturnType<typeof accountDto>>;
