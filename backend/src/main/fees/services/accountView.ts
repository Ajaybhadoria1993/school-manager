import { Types } from "mongoose";
import { lateFineRule } from "./fines";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { Section } from "../../academics/models/Section";
import { RouteRider } from "../../transport/models/RouteRider";
import { TransportRoute } from "../../transport/models/TransportRoute";
import { DocumentsService } from "../../documents/services/documents.service";
import { Guardian } from "../../students/models/Guardian";
import { Student } from "../../students/models/Student";
import type { IStudent } from "../../students/models/Student";
import { fullName, isBrotherOrSister, placesOf, placeTitle, relationBetween } from "../../students/services/shared";
import { staffWardDto } from "../../students/services/staffWard";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { FeeAccount, type IFeeAccount, type IFeePayment } from "../models/FeeAccount";
import { FeeStructure, type IFeeStructure } from "../models/FeeStructure";
import { oldAmountOf } from "../constants";
import { amountFor, concessionHeads, discountShares, dueNext, figure, leftoverOf, onceOffer, sumOf, type LineView } from "./accountCalc";
import { dayOf, lineOf, moneyFor, moneyOfAccount, purseOfAccount, receiptsOf, structureCalc, type FeeYear } from "./accountSync";

/** A student's account as the screens and the receipts read it. */

export type StudentLean = Pick<IStudent, "_id" | "firstName" | "lastName" | "admissionNumber" | "status" | "admissionDate" | "guardians" | "createdAt" | "familyRelation"> & Partial<Pick<IStudent, "staffWard" | "rteSeat" | "bpl" | "hosteler" | "tuitionOnly">>;
export const STUDENT_FIELDS = "firstName lastName admissionNumber status admissionDate guardians staffWard createdAt familyRelation rteSeat bpl hosteler tuitionOnly";

const validRefunds = (account: Pick<IFeeAccount, "refunds">) => account.refunds.filter((r) => !r.cancelled);

/** valid; pending: a cheque not cleared yet; bounced: a cheque that came back (cancelled); cancelled. */
const statusOf = (p: IFeePayment) => (p.clearance?.status === "bounced" ? "bounced" : p.cancelled ? "cancelled" : p.clearance?.status === "pending" ? "pending" : "valid");
const receipt = (p: IFeePayment) => receiptsOf([p])[0];
/** Cheques and drafts not cleared yet: money handed over that pays nothing until the bank does. */
const chequesOf = (account: Pick<IFeeAccount, "payments">) => account.payments.filter((p) => statusOf(p) === "pending").map((p) => ({ number: p.number, amount: p.amount, mode: p.mode }));

/**
 * The parts of an account that its figures (figureOf) and the money of a day come from. What reads many accounts at once loads only these,
 * not the names, notes and keys on every receipt.
 */
export const FIGURE_FIELDS = "studentId academicYearId classId type custom discount lines payments.amount payments.paidOn payments.source payments.cancelled payments.allocations payments.clearance moves.allocations";

/** The account's fees as they stand today. */
export function figureOf(account: Pick<IFeeAccount, "lines" | "payments" | "discount">, student: Pick<IStudent, "admissionDate">, today = todayInIndia()) {
  return figure(account.lines.map(lineOf), moneyOfAccount(account), account.discount, today, dayOf(student.admissionDate));
}

export const refundedOf = (account: Pick<IFeeAccount, "refunds">) => sumOf(validRefunds(account));

/**
 * Where the session stood RIGHT AFTER one payment (2026-12-22, owner): only the receipts up to it count (a cancelled, bounced or
 * waiting cheque never does), so a later payment never changes an earlier receipt. Gives the totals, what is left on each fee, and what
 * comes next.
 */
function standingAfter(account: IFeeAccount, student: StudentLean, payment: IFeePayment, today: string) {
  // As on the day the money counted (a cheque: the day it was cleared), never later than today: so "due now" and "next payment" do not move as days pass,
  // and a cheque cleared after this receipt is not in its total.
  const asOn = dayOf(payment.clearance?.on ?? payment.paidOn);
  const day = asOn < today ? asOn : today;
  const counted = account.payments.filter((q) => q.seq <= payment.seq && statusOf(q) === "valid" && (!q.clearance?.on || dayOf(q.clearance.on) <= day || q === payment));
  const moved = (account.moves ?? []).filter((m) => m.at <= payment.createdAt);
  const { lines, totals } = figure(account.lines.map(lineOf), moneyFor(counted, moved), account.discount, day, dayOf(student.admissionDate));
  const given = account.refunds.filter((r) => r.createdAt <= payment.createdAt);
  const purse = purseOfAccount({ payments: counted, refunds: given });
  return {
    paid: totals.paid,
    due: totals.due,
    advance: purse.advance,
    ...dueNext(lines),
    left: new Map(lines.map((l) => [l.id, l.due])),
  };
}

export { yearlyItemsOf } from "./accountSync";
import { yearlyItemsOf } from "./accountSync";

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

/** "Class 5", or "Class 5A" where the class has two sections or more that year (`placeTitle`). */
export async function classLabels(school: Types.ObjectId, yearId: Types.ObjectId, studentIds: Types.ObjectId[]): Promise<Map<string, string>> {
  const places = await placesOf(school, yearId, studentIds);
  return new Map([...places].map(([id, p]) => [id, placeTitle(p.className, p.sectionName, p.sectionCount)]));
}

/** The bus the student rides (Transport), and the monthly fee of their stop when it has one: where the bus fee starts from. */
async function busStopOf(school: Types.ObjectId, studentId: Types.ObjectId) {
  const rider = await RouteRider.findOne({ tenantId: school, studentId }).select("routeId stopName").lean();
  if (!rider) return null;
  const route = await TransportRoute.findOne({ tenantId: school, _id: rider.routeId }).select("name stops").lean();
  if (!route) return null;
  const stop = route.stops.find((s) => s.name === rider.stopName);
  return { route: route.name, stop: stop?.name ?? null, fee: stop?.fee ?? null };
}

/**
 * Brothers and sisters in the school (2026-12-07, owner: when a parent has more than one child here, the fees show a sibling discount): the
 * other active students who share a parent with this one (parents are linked by mobile number, so one Guardian is one family). A cousin or
 * another relative on the same number is not one.
 */
async function siblingsOf(school: Types.ObjectId, yearId: Types.ObjectId, student: StudentLean) {
  const parents = student.guardians.map((g) => g.guardianId);
  if (parents.length === 0) return [];
  const found = await Student.find({ tenantId: school, _id: { $ne: student._id }, status: "active", "guardians.guardianId": { $in: parents } })
    .select("firstName lastName gender familyRelation createdAt")
    .sort({ firstName: 1 })
    .limit(10)
    .lean();
  const own = found.filter((s) => isBrotherOrSister(relationBetween(student, s)));
  const labels = await classLabels(school, yearId, own.map((s) => s._id));
  return own.map((s) => ({ id: s._id.toString(), name: fullName(s), classLabel: labels.get(s._id.toString()) ?? null }));
}

/** Everything about one account; `family` leaves out what only the school sees (cancelled receipts, the choices it can change). */
export async function accountDto(school: Types.ObjectId, account: IFeeAccount, student: StudentLean, year: FeeYear, family = false) {
  const today = todayInIndia();
  const [header, guardians, labels, all, structure, busStop, siblings, lateFine] = await Promise.all([
    DocumentsService.header(school),
    Guardian.find({ tenantId: school, _id: { $in: student.guardians.map((g) => g.guardianId) } }).select("name mobile").lean(),
    classLabels(school, year._id, [student._id]),
    FeeAccount.find({ tenantId: school, studentId: student._id }).lean<IFeeAccount[]>(),
    structureOf(school, account),
    family ? null : busStopOf(school, student._id),
    family ? [] : siblingsOf(school, year._id, student),
    // The school's late-fine rule: the Collect fee window starts its late fee from it (the cashier may type her own).
    family ? null : lateFineRule(school),
  ]);
  const years = await AcademicYear.find({ tenantId: school, _id: { $in: all.map((a) => a.academicYearId) } }).select("name startDate").sort({ startDate: -1 }).lean();
  const { lines, totals } = figureOf(account, student, today);
  const sessions = years.map((y) => {
    const held = all.find((a) => a.academicYearId.equals(y._id))!;
    return { y, held, ...figureOf(held, student, today) };
  });
  // What the family is still asked for, over every session: an earlier year's unpaid fee is still owed. A fee of another session says which.
  const everyLine = sessions.flatMap((s) => s.lines.map((l) => (s.y._id.equals(year._id) ? l : { ...l, name: `${l.name} (${s.y.name})` })));
  const coming = { due: sumOf(everyLine.map((l) => ({ amount: l.due }))), ...dueNext(everyLine), cheques: sessions.flatMap((s) => chequesOf(s.held)) };
  const purse = purseOfAccount(account);
  const money = moneyOfAccount(account);
  const shares = discountShares(account.lines.map(lineOf), money, account.discount);
  const optional = offeredTo(structure, account).map((item) => {
    const held = takenLine(account, item);
    const on = held ? money.get(held._id.toString()) : undefined;
    const amount = (account.type === "old" ? oldAmountOf(item) : item.amount) || (held?.amount ?? 0);
    return { itemId: item._id.toString(), name: item.name, amount, dueDate: item.dueDate ? dayOf(item.dueDate) : null, chosen: !!held, locked: !!on && on.paid + on.off > 0 };
  });
  const guardianOf = new Map(guardians.map((g) => [g._id.toString(), g]));
  const links = [...student.guardians].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
  // 2026-12-27 (owner): how much of each fee the advance paid, so the page says so ("₹25,000 from advance").
  const fromAdvance = new Map<string, number>();
  for (const p of account.payments.filter((x) => !x.cancelled))
    for (const a of p.allocations.filter((x) => x.fromAdvance)) fromAdvance.set(a.lineId.toString(), sumOf([{ amount: fromAdvance.get(a.lineId.toString()) ?? 0 }, { amount: a.amount }]));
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
        return g ? [{ name: link.name || g.name, relation: link.relation, mobile: g.mobile ?? null }] : [];
      }),
    },
    school: header,
    year: { id: year._id.toString(), name: year.name, status: year.status, startDate: dayOf(year.startDate), endDate: dayOf(year.endDate) },
    years: sessions.map((s) => ({ id: s.y._id.toString(), name: s.y.name, due: s.totals.due })),
    coming,
    today,
    classId: account.classId.toString(),
    type: account.type,
    custom: account.custom,
    // The family pays the class's yearly fee on days of its own, brought from the session before.
    ownDays: (account.planDays ?? []).length > 0,
    // Their own fees came from the session `from`: waiting for the school's word, or what it said (services/feeConfirm.service.ts).
    review:
      !family && account.review && (account.review.state !== "waiting" || account.custom || account.discount || (account.planDays ?? []).length > 0)
        ? { from: account.review.from, state: account.review.state, by: account.review.by?.name ?? null, at: account.review.at?.toISOString() ?? null }
        : null,
    lateFine,
    discount: account.discount
      ? {
          mode: account.discount.mode,
          value: account.discount.value,
          on: account.discount.on ?? "total",
          of: account.discount.of ?? null,
          // The fees it is on (a concession); null: an older discount, on the yearly fee.
          parts: account.discount.parts && account.discount.parts.length > 0 ? account.discount.parts.map((p) => ({ key: p.key, name: p.name, value: p.value })) : null,
          from: account.discount.from ?? null,
          reason: account.discount.reason,
          amount: sumOf([...shares.values()].map((amount) => ({ amount }))),
          by: account.discount.by.name,
          at: account.discount.at.toISOString(),
        }
      : null,
    // The fees a concession can be given on (the Concession window): the school only.
    concessionHeads: family ? [] : concessionHeads(account.lines.map(lineOf), yearlyItemsOf(structure, account.type)),
    optional: family ? [] : optional,
    lines: lines.map((l) => ({ id: l.id, kind: l.kind, name: l.name, dueDate: l.dueDate, amount: l.amount, discount: l.discount, off: l.off, net: l.net, paid: l.paid, fromAdvance: fromAdvance.get(l.id) ?? 0, moved: l.moved, due: l.due, status: l.status, optional: l.optional, addedBy: family ? null : (l.addedBy ?? null) })),
    // What this session left unpaid and moved into a later one (services/dues.ts): "Moved to 2027-2028".
    moves: (account.moves ?? []).map((m) => ({ to: m.toName, amount: m.amount, at: m.at.toISOString() })),
    // received: money counted; advance: paid and on no fee yet; pending: cheques not cleared (services/advance.ts).
    totals: { ...totals, refunded: purse.refunded, received: purse.received, advance: purse.advance, pending: purse.pending },
    onceOffer: offerOf(structure, account, lines),
    payments: account.payments
      .filter((p) => !family || !p.cancelled)
      .map((p) => ({ p, standing: standingAfter(account, student, p, today) }))
      .map(({ p, standing }) => ({
        id: p._id.toString(),
        number: p.number,
        paidOn: dayOf(p.paidOn),
        mode: p.mode,
        reference: p.reference,
        amount: p.amount,
        off: sumOf(p.allocations.map((a) => ({ amount: a.off ?? 0 }))),
        note: p.note,
        status: statusOf(p),
        clearance: p.clearance ? { status: p.clearance.status, on: p.clearance.on ? dayOf(p.clearance.on) : null, by: p.clearance.by?.name ?? null } : null,
        source: p.source,
        // Its money on no fee: kept as advance.
        advance: leftoverOf(receipt(p)),
        receivedBy: p.receivedBy.name,
        createdAt: p.createdAt.toISOString(),
        // `left`: what is still due on that fee right after this receipt.
        lines: p.allocations.map((a) => ({ name: a.name, amount: a.amount, off: a.off ?? 0, fromAdvance: !!a.fromAdvance, left: standing.left.get(a.lineId.toString()) ?? 0 })),
        // The session as it stood right after this payment (a later one does not change it).
        after: { paid: standing.paid, due: standing.due, advance: standing.advance, now: standing.now, next: standing.next },
        cancelled: cancelled(p.cancelled),
      })),
    refunds: account.refunds
      .map((r, at) => ({ r, number: refundNumber(year.name, student.admissionNumber, at) }))
      .filter(({ r }) => !family || !r.cancelled)
      .map(({ r, number }) => ({
        id: r._id.toString(),
        number,
        paidOn: dayOf(r.paidOn),
        mode: r.mode,
        reference: r.reference,
        amount: r.amount,
        note: r.note,
        fromAdvance: r.fromAdvance ?? 0,
        moved: !!r.movedTo,
        by: r.by.name,
        status: r.cancelled ? ("cancelled" as const) : ("valid" as const),
        cancelled: cancelled(r.cancelled),
      })),
    bus: account.bus ? { way: account.bus.way, amount: account.bus.amount, months: account.bus.months, dueDate: account.bus.dueDate ? dayOf(account.bus.dueDate) : null } : null,
    busStop,
    siblings,
    // A child or relative of the school's own teacher or staff member (chosen on the student's details).
    staffWard: family ? null : staffWardDto(student.staffWard),
    // Late fines the school let go: the fee each was on, why, and who.
    waivedFines: (account.waivedFines ?? []).map((w) => ({ lineId: w.lineId.toString(), reason: w.reason, by: w.by.name, at: w.at.toISOString() })),
    settlement: account.settlement ? { total: account.settlement.total, note: account.settlement.note, by: account.settlement.by.name, at: account.settlement.at.toISOString() } : null,
  };
}

export type AccountDto = Awaited<ReturnType<typeof accountDto>>;

/** The number of money given back: the n-th return of a child in a session (returns are never removed, so it never changes). */
export const refundNumber = (yearName: string, admissionNumber: string, at: number) => `RF/${yearName}/${admissionNumber}/${at + 1}`;
