import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { clock } from "../../../utils/clock";
import { dayDate, dayText, runningYearOf, type MoneyYear } from "../../accounts/services/yearOf";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { NotificationService } from "../../notifications/services/notification.service";
import { personOf } from "../../users/services/personOf";
import { PAY_MODE_NAMES, UNDO_HOURS, type PayMode, type PersonType } from "../constants";
import { Payslip } from "../models/Payslip";
import { SalaryPayment, type ISalaryPayment } from "../models/SalaryPayment";
import { SalaryStructure } from "../models/SalaryStructure";
import type { SalaryPaymentInput } from "../schemas/payroll.schemas";
import { monthName, peopleOf, reserveNumbers, type PayPerson } from "./payroll.service";

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(id.toString());
const invalid = (path: string, message: string) => ApiError.badRequest("Validation failed", "VALIDATION_ERROR", [{ path, message }]);
const round = (n: number) => Math.round(n * 100) / 100;
const total = (list: { amount: number }[]) => round(list.reduce((s, p) => s + p.amount, 0));
const NOT_FOUND = () => ApiError.notFound("That salary is not here", "SALARY_PAYMENT_NOT_FOUND");
const UNDONE = () => ApiError.conflict("This salary is already undone", "SALARY_UNDONE");
const TOO_LATE = () => ApiError.conflict(`After ${UNDO_HOURS} hours only the school admin can undo a salary`, "UNDO_TIME_OVER");
const inRupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

export const keyOf = (type: PersonType, id: Types.ObjectId | string) => `${type}:${id.toString()}`;

/** The moment until which anyone who changes salaries can still undo a payment, or null when only the school admin can. */
const undoUntil = (p: ISalaryPayment): string | null => {
  const until = p.at.getTime() + UNDO_HOURS * 60 * 60 * 1000;
  return clock.now().getTime() < until ? new Date(until).toISOString() : null;
};
/** The school admin takes a mistake back at any time (2026-12-13); the others within the hours above. */
const mayUndo = (p: ISalaryPayment, anyTime: boolean) => anyTime || undoUntil(p) !== null;

/** A line in the bell of each person paid (or whose payment was taken back) who has a login. It never fails the action itself. */
function tell(school: Types.ObjectId, payments: Pick<ISalaryPayment, "userId" | "month" | "amount" | "mode">[], undone: boolean) {
  const messages = payments
    .filter((p) => p.userId)
    .map((p) => ({
      to: [p.userId!.toString()],
      kind: "salary.paid" as const,
      title: `Salary for ${monthName(p.month)} ${undone ? "taken back" : "paid"}`,
      body: undone ? `The school undid the entry of ${inRupees(p.amount)}` : `${inRupees(p.amount)} by ${p.mode === "upi" ? "UPI" : PAY_MODE_NAMES[p.mode as PayMode].toLowerCase()}`,
      link: "/my-salary",
    }));
  if (messages.length) NotificationService.later(school.toString(), null, async () => messages);
}

/** The months salary can be given for: this session's and the month before it (the last salary of the old session is paid in the new one). */
function monthsOpen(year: MoneyYear) {
  const start = dayText(year.startDate).slice(0, 7);
  const [y, m] = start.split("-").map(Number);
  const first = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  const now = todayInIndia().slice(0, 7);
  const end = dayText(year.endDate).slice(0, 7);
  return { first, last: now < end ? now : end };
}

/** Whether the person had joined by the end of the month. */
const joinedBy = (p: PayPerson, month: string) => !p.joiningDate || p.joiningDate.slice(0, 7) <= month;

export interface PaidSalary {
  /** The latest payment: the one Undo takes back. */
  id: string;
  /** Everything given for the month, and what the latest payment was. */
  amount: number;
  last: number;
  /** What is still to be given; 0 when the month is done. */
  left: number;
  on: string;
  mode: string;
  reference: string | null;
  by: string;
  /** Until when anyone who changes salaries can undo it; null after that (or it was a salary slip). */
  undoUntil: string | null;
  /** Whether the one asking can undo it now. */
  canUndo: boolean;
}

/** A month's payments of one person, with what the next part needs. */
type Month = PaidSalary & { of: number | null; nextPart: number };

/** One or more payments of one person for one month, as one: the latest speaks for it, and it is done when any payment closed it. */
function monthPayments(list: ISalaryPayment[], anyTime: boolean): Month {
  const inOrder = [...list].sort((a, b) => (a.part ?? 0) - (b.part ?? 0));
  const p = inOrder[inOrder.length - 1];
  const amount = total(inOrder);
  // Payments written before parts have no `of`: they are whole.
  const closed = inOrder.some((x) => x.of === null || x.of === undefined);
  return {
    id: p._id.toString(),
    amount,
    last: p.amount,
    left: closed ? 0 : Math.max(0, round(p.of! - amount)),
    on: dayText(p.paidOn),
    mode: p.mode,
    reference: p.reference,
    by: p.by.name,
    undoUntil: undoUntil(p),
    canUndo: mayUndo(p, anyTime),
    of: p.of ?? null,
    nextPart: (p.part ?? 0) + 1,
  };
}

/** Who has the salary of a month already: given here (whole or in part), or paid on a slip made before slips were paused. */
export async function paidOfMonth(school: Types.ObjectId, month: string, anyTime = false): Promise<Map<string, Month>> {
  const [given, slips] = await Promise.all([SalaryPayment.find({ tenantId: school, month, active: true }).lean<ISalaryPayment[]>(), Payslip.find({ tenantId: school, month, status: "paid" }).lean()]);
  const together = new Map<string, ISalaryPayment[]>();
  for (const p of given) {
    const key = keyOf(p.personType, p.personId);
    together.set(key, [...(together.get(key) ?? []), p]);
  }
  return new Map<string, Month>([
    ...slips.map((s): [string, Month] => [keyOf(s.personType, s.personId), { id: s._id.toString(), amount: s.net, last: s.net, left: 0, on: dayText(s.paid!.on), mode: s.paid!.mode, reference: s.paid!.reference, by: s.paid!.by.name, undoUntil: null, canUndo: false, of: null, nextPart: 1 }]),
    ...[...together].map(([key, list]): [string, Month] => [key, monthPayments(list, anyTime)]),
  ]);
}

export class SalaryPaymentService {
  static async exists(tenantId: string, id: string) {
    if (!(await SalaryPayment.exists({ tenantId: asId(tenantId), _id: id }))) throw NOT_FOUND();
  }
  static async batchExists(tenantId: string, batch: string) {
    if (!(await SalaryPayment.exists({ tenantId: asId(tenantId), batch: asId(batch) }))) throw NOT_FOUND();
  }

  /** The salaries given to the signed-in person (by their record, so a login made later shows the earlier ones too), newest month first. */
  static async mine(tenantId: string, userId: string) {
    const school = asId(tenantId);
    const records = (await peopleOf(school)).filter((p) => p.userId?.toString() === userId);
    const found = await SalaryPayment.find({ tenantId: school, active: true, $or: [{ userId: asId(userId) }, ...records.map((p) => ({ personType: p.type, personId: p.id }))] })
      .sort({ month: -1 })
      .lean<ISalaryPayment[]>();
    return found.map((p) => ({ id: p._id.toString(), number: p.number, month: p.month, amount: p.amount, on: dayText(p.paidOn), mode: p.mode, reference: p.reference }));
  }

  /**
   * What the Payroll page shows for a month beside the salaries: who has it, who may be given it, what is left, and the latest Pay all that can
   * still be undone.
   */
  static async monthOf(school: Types.ObjectId, month: string, people: PayPerson[], salaryOf: Map<string, number>, anyTime: boolean) {
    const [paid, year, batches] = await Promise.all([
      paidOfMonth(school, month, anyTime),
      runningYearOf(school).catch(() => null),
      SalaryPayment.find({ tenantId: school, month, active: true, batch: { $ne: null } }).sort({ at: -1 }).lean<ISalaryPayment[]>(),
    ]);
    const range = year ? monthsOpen(year) : { first: month, last: month };
    const open = !!year && month >= range.first && month <= range.last;
    const canPay = (p: PayPerson) => open && salaryOf.has(keyOf(p.type, p.id)) && paid.get(keyOf(p.type, p.id))?.left !== 0 && joinedBy(p, month);
    const due = people.filter((p) => p.working && canPay(p)).map((p) => ({ amount: paid.get(keyOf(p.type, p.id))?.left ?? salaryOf.get(keyOf(p.type, p.id))! }));
    const latest = batches.find((b) => mayUndo(b, anyTime));
    const together = latest ? batches.filter((b) => b.batch!.equals(latest.batch!)) : [];
    return {
      paid: new Map<string, PaidSalary>([...paid].map(([key, { of: _of, nextPart: _next, ...shown }]) => [key, shown])),
      canPay,
      summary: {
        month,
        ...range,
        paid: { people: paid.size, amount: total([...paid.values()]) },
        due: { people: due.length, amount: total(due) },
        batch: latest ? { id: latest.batch!.toString(), people: together.length, amount: total(together), undoUntil: undoUntil(latest) } : null,
      },
    };
  }

  /** Gives a month's salary: to the people named (one button), or to everyone working who has a salary and not this month's yet (Pay all). */
  static async give(tenantId: string, userId: string, input: SalaryPaymentInput) {
    const school = asId(tenantId);
    const all = await peopleOf(school);
    // A person who is not the school's is "not found" before anything else is looked at.
    const named = input.people?.map((want) => {
      const person = all.find((p) => p.type === want.type && p.id.toString() === want.id);
      if (!person) throw ApiError.notFound("This person is not in your school.", "PERSON_NOT_FOUND");
      return { person, amount: want.amount, final: want.final };
    });
    const year = await runningYearOf(school);
    const range = monthsOpen(year);
    if (input.month > todayInIndia().slice(0, 7)) throw invalid("month", "Salary cannot be given for a month that has not come");
    if (input.month < range.first || input.month > range.last) throw invalid("month", `Choose a month of ${year.name}`);
    if (input.paidOn < `${input.month}-01`) throw invalid("paidOn", "The date cannot be before the month of the salary");

    const [structures, paid] = await Promise.all([SalaryStructure.find({ tenantId: school }).lean(), paidOfMonth(school, input.month)]);
    const salaryOf = new Map(structures.map((s) => [keyOf(s.personType, s.personId), round(s.basic + s.allowances.reduce((t, a) => t + a.amount, 0))]));
    // A first payment below the salary leaves the rest to be given; a later part keeps the same month's figure.
    const toGive = (person: PayPerson, value: number, final = false) => {
      const key = keyOf(person.type, person.id);
      const before = paid.get(key);
      const salary = salaryOf.get(key);
      const of = final ? null : before ? before.of : salary && value < salary ? salary : null;
      return { person, amount: value, part: before?.nextPart ?? 0, of };
    };
    const chosen = named
      ? named.map(({ person, amount, final }) => {
          const key = keyOf(person.type, person.id);
          const before = paid.get(key);
          if (before && before.left <= 0) throw ApiError.conflict(`${person.name} already has this month's salary`, "SALARY_ALREADY_PAID");
          if (!joinedBy(person, input.month)) throw ApiError.conflict(`${person.name} had not joined in that month`, "NOT_JOINED_YET");
          const value = amount ?? before?.left ?? salaryOf.get(key);
          if (!value) throw invalid("amount", "Enter the amount");
          if (before && value > before.left) throw invalid("amount", `Only ${inRupees(before.left)} is left for this month`);
          return toGive(person, value, final);
        })
      : all
          .filter((p) => p.working && joinedBy(p, input.month) && salaryOf.has(keyOf(p.type, p.id)) && paid.get(keyOf(p.type, p.id))?.left !== 0)
          .map((person) => toGive(person, paid.get(keyOf(person.type, person.id))?.left ?? salaryOf.get(keyOf(person.type, person.id))!));
    if (chosen.length === 0) throw ApiError.conflict("Nobody is left to pay for this month", "NOTHING_TO_PAY");

    const by = await personOf(userId);
    const numbers = await reserveNumbers(school, year, chosen.length);
    const batch = named ? null : new Types.ObjectId();
    const at = clock.now();
    const docs = chosen.map(({ person, amount, part, of }, i) => ({
      _id: new Types.ObjectId(),
      tenantId: school,
      academicYearId: year._id,
      ...numbers[i],
      month: input.month,
      personType: person.type,
      personId: person.id,
      userId: person.userId,
      name: person.name,
      post: person.post,
      employeeCode: person.employeeCode,
      amount,
      part,
      of,
      paidOn: dayDate(input.paidOn),
      mode: input.mode,
      reference: input.reference ?? null,
      by,
      at,
      batch,
      active: true,
      undone: null,
    }));
    // Given by someone else at the same moment (or a second tap): the unique index keeps one; only what this request wrote is counted.
    await SalaryPayment.insertMany(docs, { ordered: false }).catch((err: { code?: number; writeErrors?: { code?: number; err?: { code?: number } }[] }) => {
      const errors = err.writeErrors ?? [];
      if (err.code !== 11000 && !(errors.length > 0 && errors.every((e) => (e.code ?? e.err?.code) === 11000))) throw err;
    });
    const made = await SalaryPayment.find({ tenantId: school, _id: { $in: docs.map((d) => d._id) } }).lean<ISalaryPayment[]>();
    if (made.length === 0) throw ApiError.conflict("This month's salary is already given", "SALARY_ALREADY_PAID");
    tell(school, made, false);
    return { paid: made.length, amount: total(made), batch: batch?.toString() ?? null };
  }

  /** A salary given by mistake: it leaves the day book and can be given again. The record stays, with who undid it. */
  static async undo(tenantId: string, userId: string, id: string, anyTime: boolean) {
    const school = asId(tenantId);
    const found = await SalaryPayment.findOne({ tenantId: school, _id: id }).lean<ISalaryPayment>();
    if (!found) throw NOT_FOUND();
    if (!found.active) throw UNDONE();
    if (!mayUndo(found, anyTime)) throw TOO_LATE();
    const done = await SalaryPayment.updateOne({ tenantId: school, _id: id, active: true }, { $set: { active: false, undone: { at: clock.now(), by: await personOf(userId) } } });
    if (done.modifiedCount === 0) throw UNDONE();
    tell(school, [found], true);
    return { undone: 1, amount: found.amount };
  }

  /** A whole Pay all undone at once (those of it undone one by one already are left as they are). */
  static async undoBatch(tenantId: string, userId: string, batch: string, anyTime: boolean) {
    const school = asId(tenantId);
    const found = await SalaryPayment.find({ tenantId: school, batch: asId(batch) }).lean<ISalaryPayment[]>();
    if (found.length === 0) throw NOT_FOUND();
    const active = found.filter((p) => p.active);
    if (active.length === 0) throw UNDONE();
    if (!mayUndo(active[0], anyTime)) throw TOO_LATE();
    const done = await SalaryPayment.updateMany({ tenantId: school, batch: asId(batch), active: true }, { $set: { active: false, undone: { at: clock.now(), by: await personOf(userId) } } });
    tell(school, active, true);
    return { undone: done.modifiedCount, amount: total(active) };
  }
}
