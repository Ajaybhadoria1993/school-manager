import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { rupees } from "../../fees/services/accountCalc";
import { dayDate, dayText, runningYearOf, type MoneyYear } from "../../accounts/services/yearOf";
import { eachDay, schoolDays, type SchoolDay } from "../../attendance/services/schoolDays";
import { dayStatus, type DayRecord, type TeacherLike } from "../../attendance/services/teacher.service";
import { staffDaysOf } from "../../attendance/services/staffDays";
import { StaffLeave } from "../../attendance/models/StaffLeave";
import { PaidLeaveService } from "../../attendance/services/paidLeave.service";
import { PersonYearService } from "../../attendance/services/personYear.service";
import { TeacherAttendance } from "../../attendance/models/TeacherAttendance";
import { formerTeacherIds } from "../../staff/services/formerTeachers";
import { NotificationService } from "../../notifications/services/notification.service";
import { staffRoleLabel } from "../../staff/constants";
import { StaffMember } from "../../staff/models/StaffMember";
import { Teacher } from "../../staff/models/Teacher";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { personOf } from "../../users/services/personOf";
import { DEFAULT_PAID_LEAVES, MAX_LINES, SLIPS_PAUSED, type PersonType } from "../constants";
import { Payslip, type IPayslip } from "../models/Payslip";
import { PayrollCounter } from "../models/PayrollCounter";
import { SalaryStructure, type ISalaryStructure } from "../models/SalaryStructure";
import type { EditSlipInput, GenerateInput, PayAllInput, PayInput, PeopleQuery, StructureInput } from "../schemas/payroll.schemas";
import { daysIn, daysNotEmployed, slipFigures, tallyMonth } from "./payrollCalc";
import { keyOf, paidOfMonth, SalaryPaymentService } from "./salaryPayment.service";

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(id.toString());
const invalid = (path: string, message: string) => ApiError.badRequest("Validation failed", "VALIDATION_ERROR", [{ path, message }]);
const SLIP_NOT_FOUND = () => ApiError.notFound("That salary slip is not here", "PAYSLIP_NOT_FOUND");
const PERSON_NOT_FOUND = () => ApiError.notFound("This person is not in your school.", "PERSON_NOT_FOUND");
const round = (n: number) => Math.round(n * 100) / 100;

export interface PayPerson {
  type: PersonType;
  id: Types.ObjectId;
  name: string;
  post: string;
  employeeCode: string | null;
  joiningDate: string | null;
  working: boolean;
  userId: Types.ObjectId | null;
  /** When they were added to the app, and the weekdays they do not come: the attendance rules count from the one and skip the other. */
  createdAt: Date;
  offDays: number[];
}

/** Everyone who works or worked here, once each: a staff member who also teaches is the staff member only. */
export async function peopleOf(school: Types.ObjectId): Promise<PayPerson[]> {
  const former = await formerTeacherIds(school);
  const [teachers, staff] = await Promise.all([
    Teacher.find({ tenantId: school, _id: { $nin: former } }).select("name designation employeeCode joiningDate isActive userId createdAt offDays").lean(),
    StaffMember.find({ tenantId: school }).select("name role roleOther designation employeeCode joiningDate status userId teacherId createdAt").lean(),
  ]);
  const onStaff = new Set(staff.flatMap((s) => (s.teacherId ? [s.teacherId.toString()] : [])));
  return [
    ...teachers
      .filter((t) => !onStaff.has(t._id.toString()))
      .map((t): PayPerson => ({ type: "teacher", id: t._id, name: t.name, post: t.designation || "Teacher", employeeCode: t.employeeCode ?? null, joiningDate: t.joiningDate ? dayText(t.joiningDate) : null, working: t.isActive, userId: t.userId ?? null, createdAt: t.createdAt, offDays: t.offDays ?? [] })),
    ...staff.map((s): PayPerson => ({ type: "staff", id: s._id, name: s.name, post: s.designation || staffRoleLabel(s.role, s.roleOther), employeeCode: s.employeeCode ?? null, joiningDate: s.joiningDate ? dayText(s.joiningDate) : null, working: s.status !== "inactive", userId: s.userId ?? null, createdAt: s.createdAt, offDays: [] })),
  ];
}

const structureDto = (s: ISalaryStructure | null) =>
  s
    ? { basic: s.basic, allowances: s.allowances, deductions: s.deductions, paidLeaves: s.paidLeaves, gross: round(s.basic + s.allowances.reduce((t, a) => t + a.amount, 0)), updatedBy: s.updatedBy.name, updatedAt: s.updatedAt.toISOString() }
    : null;

export const slipDto = (p: IPayslip) => ({
  id: p._id.toString(),
  number: p.number,
  month: p.month,
  person: { type: p.personType, id: p.personId.toString(), name: p.name, post: p.post, employeeCode: p.employeeCode },
  daysInMonth: p.daysInMonth,
  presentDays: p.presentDays,
  absentDays: p.absentDays,
  leaveDays: p.leaveDays,
  notEmployedDays: p.notEmployedDays,
  paidLeaves: p.paidLeaves,
  unpaidDaysOverride: p.unpaidDaysOverride,
  unpaidDays: p.unpaidDays,
  basic: p.basic,
  allowances: p.allowances,
  gross: p.gross,
  lossOfPay: p.lossOfPay,
  deductions: p.deductions,
  deducted: round(p.deductions.reduce((s, d) => s + d.amount, 0)),
  adjustments: p.adjustments,
  net: p.net,
  note: p.note,
  status: p.status,
  paid: p.paid ? { on: dayText(p.paid.on), mode: p.paid.mode, reference: p.paid.reference, by: p.paid.by.name } : null,
  reopened: p.reopened.map((r) => ({ at: r.at.toISOString(), by: r.by.name, reason: r.reason })),
});
export type SlipDto = ReturnType<typeof slipDto>;

/** The next `count` salary numbers of a session, taken together. */
export async function reserveNumbers(school: Types.ObjectId, year: MoneyYear, count: number) {
  const take = () => PayrollCounter.findOneAndUpdate({ tenantId: school, academicYearId: year._id }, { $inc: { seq: count } }, { upsert: true, new: true, setDefaultsOnInsert: true }).lean();
  const counter = await take().catch((err: { code?: number }) => {
    if (err.code !== 11000) throw err;
    return take();
  });
  const first = counter!.seq - count + 1;
  return Array.from({ length: count }, (_, i) => ({ seq: first + i, number: `SAL/${year.name}/${String(first + i).padStart(4, "0")}` }));
}
const nextNumber = async (school: Types.ObjectId, year: MoneyYear) => (await reserveNumbers(school, year, 1))[0];

/** The month must be one of the running session that has begun. */
function checkMonth(month: string, year: MoneyYear) {
  if (month > todayInIndia().slice(0, 7)) throw invalid("month", "Salary cannot be made for a month that has not come");
  if (month < dayText(year.startDate).slice(0, 7) || month > dayText(year.endDate).slice(0, 7)) throw invalid("month", `Choose a month of ${year.name}`);
}

export class PayrollService {
  // ---- salary of each person ---------------------------------------------------------------------------------------------------------------
  static async people(tenantId: string, q: PeopleQuery, anyTime = false) {
    const school = asId(tenantId);
    const [all, structures] = await Promise.all([peopleOf(school), SalaryStructure.find({ tenantId: school }).lean<ISalaryStructure[]>()]);
    const of = new Map(structures.map((s) => [`${s.personType}:${s.personId.toString()}`, s]));
    const words = q.q?.toLowerCase();
    // With a month asked: who has its salary, who may be given it, and what is left (docs/accounts.md > Giving salary).
    const salaryOf = new Map(structures.map((s) => [`${s.personType}:${s.personId.toString()}`, structureDto(s)!.gross]));
    const given = q.month ? await SalaryPaymentService.monthOf(school, q.month, all, salaryOf, anyTime) : null;
    const items = all
      .filter((p) => (q.show === "all" ? true : q.show === "working" ? p.working : !p.working))
      .filter((p) => !q.type || p.type === q.type)
      .filter((p) => !words || p.name.toLowerCase().includes(words) || (p.employeeCode ?? "").toLowerCase().includes(words))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((p) => ({
        type: p.type,
        id: p.id.toString(),
        name: p.name,
        post: p.post,
        employeeCode: p.employeeCode,
        working: p.working,
        salary: structureDto(of.get(`${p.type}:${p.id.toString()}`) ?? null),
        ...(given && { paid: given.paid.get(keyOf(p.type, p.id)) ?? null, canPay: given.canPay(p) }),
      }));
    // What the school pays in a month (2026-12-07, owner: "teacher staff ka total monthly kharcha kitna hai"): the gross (basic + allowances) of
    // everyone working who has a salary set, whatever the search or the Teachers / Staff choice shows.
    const sum = (type?: PersonType) => {
      const paid = all.filter((p) => p.working && (!type || p.type === type)).flatMap((p) => structureDto(of.get(`${p.type}:${p.id.toString()}`) ?? null) ?? []);
      return { people: paid.length, monthly: round(paid.reduce((t, s) => t + s.gross, 0)) };
    };
    const totals = { teachers: sum("teacher"), staff: sum("staff"), all: sum() };
    return { items, withSalary: items.filter((i) => i.salary).length, without: items.filter((i) => i.working && !i.salary).length, totals, ...(given && { month: given.summary }) };
  }

  private static async person(school: Types.ObjectId, type: PersonType, id: string): Promise<PayPerson> {
    const found = (await peopleOf(school)).find((p) => p.type === type && p.id.toString() === id);
    if (!found) throw PERSON_NOT_FOUND();
    return found;
  }

  static async personExists(tenantId: string, type: PersonType, id: string) {
    await PayrollService.person(asId(tenantId), type, id);
  }

  static async structure(tenantId: string, type: PersonType, id: string) {
    const school = asId(tenantId);
    const person = await PayrollService.person(school, type, id);
    const s = await SalaryStructure.findOne({ tenantId: school, personType: type, personId: asId(id) }).lean<ISalaryStructure>();
    return { person: { type, id, name: person.name, post: person.post, employeeCode: person.employeeCode }, salary: structureDto(s) };
  }

  static async setStructure(tenantId: string, userId: string, type: PersonType, id: string, input: StructureInput) {
    const school = asId(tenantId);
    const person = await PayrollService.person(school, type, id);
    const gross = input.basic + input.allowances.reduce((s, a) => s + a.amount, 0);
    if (gross <= 0) throw invalid("basic", "Enter the basic pay");
    // What is taken off cannot be more than the pay (a percentage is of the basic pay, as the slip takes it).
    const taken = input.deductions.reduce((s, d) => s + (d.kind === "percent" ? (input.basic * d.value) / 100 : d.value), 0);
    if (taken > gross) throw invalid("deductions", `The deductions (${rupees(taken)}) are more than the pay (${rupees(gross)})`);
    if (input.allowances.length + input.deductions.length > MAX_LINES * 2) throw invalid("allowances", "Too many lines");
    const names = [...input.allowances, ...input.deductions].map((l) => l.name.toLowerCase());
    if (new Set(names).size !== names.length) throw invalid("allowances", "Each allowance and deduction needs its own name");
    const saved = await SalaryStructure.findOneAndUpdate(
      { tenantId: school, personType: type, personId: asId(id) },
      { $set: { basic: input.basic, allowances: input.allowances, deductions: input.deductions, paidLeaves: input.paidLeaves, updatedBy: await personOf(userId) } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean<ISalaryStructure>();
    return { person: { type, id, name: person.name, post: person.post, employeeCode: person.employeeCode }, salary: structureDto(saved) };
  }

  // ---- a month ---------------------------------------------------------------------------------------------------------------------------
  /** The slips of a month, with what they come to. */
  static async month(tenantId: string, month: string) {
    const school = asId(tenantId);
    const slips = await Payslip.find({ tenantId: school, month }).collation({ locale: "en" }).sort({ name: 1 }).lean<IPayslip[]>();
    const sum = (list: IPayslip[]) => round(list.reduce((s, p) => s + p.net, 0));
    const paid = slips.filter((s) => s.status === "paid");
    return {
      month,
      items: slips.map(slipDto),
      totals: { slips: slips.length, gross: round(slips.reduce((s, p) => s + p.gross, 0)), net: sum(slips), paid: sum(paid), toPay: sum(slips.filter((s) => s.status === "draft")), paidCount: paid.length, draftCount: slips.length - paid.length },
    };
  }

  /**
   * The leave days of the month that are paid. With the school's paid leave rule (2026-12-23) they are the first days of leave of the session, up to the
   * days a year the rule gives the person (the attendance page says the same); without a rule, the paid leaves a month of the person's salary.
   */
  private static async paidLeavesOf(tenantId: string, p: PayPerson, month: string, usual: number) {
    const rule = await PaidLeaveService.rule(tenantId);
    if (!rule) return { paidLeaves: usual, halfDaysUncovered: 0, halfDayCut: 0 };
    const year = p.type === "teacher" ? await PersonYearService.teacher(tenantId, p.id.toString()) : await PersonYearService.staff(tenantId, p.id.toString());
    const m = year.months.find((x) => x.month === month);
    // The half days that took half a day of leave are paid; the others cost what the school says. Full days of leave first, as the attendance page counts.
    const halvesPaid = m?.halvesPaid ?? 0;
    return { paidLeaves: (m?.paidLeave ?? 0) - halvesPaid * 0.5, halfDaysUncovered: (m?.halfDays ?? 0) - halvesPaid, halfDayCut: rule.halfDayCut ?? 0 };
  }

  /** The attendance of a person for a month, as the sums of the slip need it. */
  private static async attendance(school: Types.ObjectId, p: PayPerson, month: string, days: SchoolDay[]) {
    const from = dayDate(`${month}-01`);
    const to = dayDate(`${month}-${String(daysIn(month)).padStart(2, "0")}`);
    let recordOf: Map<string, DayRecord>;
    let onLeave: Set<string>;
    let teacher: TeacherLike = { _id: p.id, offDays: p.offDays, joiningDate: p.joiningDate ? dayDate(p.joiningDate) : null, createdAt: p.createdAt, userId: p.userId };
    if (p.type === "teacher") {
      const [records, leaves] = await Promise.all([
        TeacherAttendance.find({ tenantId: school, teacherId: p.id, date: { $gte: from, $lte: to } }).select("date mark lateByMinutes halfDay").lean(),
        StaffLeave.find({ tenantId: school, status: "approved", teacherId: p.id, fromDate: { $lte: dayText(to) }, toDate: { $gte: dayText(from) } }).select("fromDate toDate").lean(),
      ]);
      recordOf = new Map(records.map((r) => [dayText(r.date), r as unknown as DayRecord]));
      onLeave = new Set(leaves.flatMap((l) => eachDay(l.fromDate, l.toDate)));
    } else {
      // One of the Staff list: the same days the staff's sheet shows (one who teaches marks as a teacher).
      const member = await StaffMember.findOne({ tenantId: school, _id: p.id }).select("userId teacherId formerTeacherId joiningDate createdAt").lean();
      const all = await staffDaysOf(String(school), member ? [member] : [], dayText(from), dayText(to));
      const id = p.id.toString();
      recordOf = new Map([...all.records].map(([key, record]) => [key.slice(id.length + 1), record]));
      onLeave = all.leaves.get(id) ?? new Set();
      teacher = all.people.get(id) ?? teacher;
    }
    const today = todayInIndia();
    // The school's own rule for a day (the attendance pages use it too); today and days to come are not counted yet.
    return tallyMonth(days.filter((d) => d.date < today).map((d) => dayStatus({ date: d.date, today, nowMinutes: 0, school: d, teacher, record: recordOf.get(d.date) ?? null, onLeave: onLeave.has(d.date) })));
  }

  /**
   * Makes the draft slips of a month: for each working person with a salary structure, one slip from the structure and the attendance. A draft is
   * worked out again (the attendance may have changed; the accountant's own unpaid days and lines stay); a paid slip is left alone. Someone with no
   * structure is listed as "without salary". `people` adds named people (one who left this month).
   */
  static async generate(tenantId: string, month: string, input: GenerateInput) {
    if (SLIPS_PAUSED) throw ApiError.conflict("Salary slips are paused for now: set each person's salary to see the monthly total", "SLIPS_PAUSED");
    const school = asId(tenantId);
    // A person who is not the school's is "not found" before anything else is looked at.
    const all = await peopleOf(school);
    const extra = new Set((input.people ?? []).map((p) => `${p.type}:${p.id}`));
    for (const key of extra) if (!all.some((p) => `${p.type}:${p.id.toString()}` === key)) throw PERSON_NOT_FOUND();
    const year = await runningYearOf(school);
    checkMonth(month, year);
    const chosen = all.filter((p) => p.working || extra.has(`${p.type}:${p.id.toString()}`));
    const [structures, existing, days] = await Promise.all([
      SalaryStructure.find({ tenantId: school }).lean<ISalaryStructure[]>(),
      Payslip.find({ tenantId: school, month }).lean<IPayslip[]>(),
      schoolDays(tenantId, `${month}-01`, `${month}-${String(daysIn(month)).padStart(2, "0")}`),
    ]);
    const structureOf = new Map(structures.map((s) => [`${s.personType}:${s.personId.toString()}`, s]));
    const slipOf = new Map(existing.map((s) => [`${s.personType}:${s.personId.toString()}`, s]));
    const given = await paidOfMonth(school, month);
    const dim = daysIn(month);
    const result = { made: 0, updated: 0, kept: 0, without: [] as string[] };
    for (const p of chosen) {
      const key = `${p.type}:${p.id.toString()}`;
      const structure = structureOf.get(key);
      const slip = slipOf.get(key);
      if (!structure) {
        if (!slip) result.without.push(p.name);
        continue;
      }
      if (slip?.status === "paid" || given.has(key)) {
        result.kept++;
        continue;
      }
      const att = await PayrollService.attendance(school, p, month, days);
      const { paidLeaves, halfDaysUncovered, halfDayCut } = await PayrollService.paidLeavesOf(tenantId, p, month, structure.paidLeaves ?? DEFAULT_PAID_LEAVES);
      const figures = slipFigures({
        basic: structure.basic,
        allowances: structure.allowances,
        deductions: structure.deductions,
        daysInMonth: dim,
        notEmployedDays: daysNotEmployed(month, dim, p.joiningDate, null),
        absentDays: att.absent,
        leaveDays: att.leave,
        paidLeaves,
        halfDaysUncovered,
        halfDayCut,
        unpaidDaysOverride: slip?.unpaidDaysOverride ?? null,
        adjustments: slip?.adjustments ?? [],
      });
      const fields = {
        userId: p.userId,
        name: p.name,
        post: p.post,
        employeeCode: p.employeeCode,
        daysInMonth: dim,
        presentDays: att.present,
        absentDays: att.absent,
        leaveDays: att.leave,
        notEmployedDays: daysNotEmployed(month, dim, p.joiningDate, null),
        paidLeaves,
        unpaidDays: figures.unpaidDays,
        basic: structure.basic,
        allowances: structure.allowances.map((a) => ({ name: a.name, amount: a.amount })),
        gross: figures.gross,
        lossOfPay: figures.lossOfPay,
        deductions: figures.deductions,
        net: figures.net,
      };
      if (slip) {
        await Payslip.updateOne({ tenantId: school, _id: slip._id, status: "draft" }, { $set: fields });
        result.updated++;
      } else {
        const { seq, number } = await nextNumber(school, year);
        await Payslip.create({ tenantId: school, academicYearId: year._id, seq, number, month, personType: p.type, personId: p.id, ...fields, unpaidDaysOverride: null, adjustments: [], note: null, status: "draft", paid: null, reopened: [] });
        result.made++;
      }
    }
    return { ...result, ...(await PayrollService.month(tenantId, month)) };
  }

  static async slip(tenantId: string, id: string) {
    const found = await Payslip.findOne({ tenantId: asId(tenantId), _id: id }).lean<IPayslip>();
    if (!found) throw SLIP_NOT_FOUND();
    return slipDto(found);
  }
  static async slipExists(tenantId: string, id: string) {
    if (!(await Payslip.exists({ tenantId: asId(tenantId), _id: id }))) throw SLIP_NOT_FOUND();
  }

  /** The unpaid days and the lines (a bonus, an advance taken back) of a draft; the figures are worked out again. */
  static async edit(tenantId: string, id: string, input: EditSlipInput) {
    const school = asId(tenantId);
    const slip = await Payslip.findOne({ tenantId: school, _id: id }).lean<IPayslip>();
    if (!slip) throw SLIP_NOT_FOUND();
    if (slip.status === "paid") throw ApiError.conflict("This salary is paid. Open it again to change it.", "PAYSLIP_PAID");
    const structure = await SalaryStructure.findOne({ tenantId: school, personType: slip.personType, personId: slip.personId }).lean<ISalaryStructure>();
    const override = input.unpaidDays === undefined ? slip.unpaidDaysOverride : input.unpaidDays;
    const adjustments = input.adjustments ?? slip.adjustments;
    const figures = slipFigures({
      basic: slip.basic,
      allowances: slip.allowances,
      deductions: structure?.deductions ?? slip.deductions.map((d) => ({ name: d.name, kind: "amount" as const, value: d.amount })),
      daysInMonth: slip.daysInMonth,
      notEmployedDays: slip.notEmployedDays,
      absentDays: slip.absentDays,
      leaveDays: slip.leaveDays,
      paidLeaves: slip.paidLeaves,
      unpaidDaysOverride: override,
      adjustments,
    });
    const note = input.note === undefined ? slip.note : input.note || null;
    const done = await Payslip.findOneAndUpdate(
      { tenantId: school, _id: id, status: "draft" },
      { $set: { unpaidDaysOverride: override, adjustments, note, unpaidDays: figures.unpaidDays, lossOfPay: figures.lossOfPay, deductions: figures.deductions, net: figures.net } },
      { new: true }
    ).lean<IPayslip>();
    if (!done) throw ApiError.conflict("This salary is paid. Open it again to change it.", "PAYSLIP_PAID");
    return slipDto(done);
  }

  private static async markPaid(school: Types.ObjectId, by: { userId: Types.ObjectId; name: string }, filter: Record<string, unknown>, input: PayInput) {
    const when = new Date();
    return Payslip.updateMany({ tenantId: school, status: "draft", ...filter }, { $set: { status: "paid", paid: { on: dayDate(input.paidOn), mode: input.mode, reference: input.reference ?? null, by, at: when } } });
  }

  private static async tell(school: Types.ObjectId, slips: IPayslip[]) {
    const messages = slips.filter((s) => s.userId).map((s) => ({ to: [s.userId!.toString()], kind: "salary.slip" as const, title: `Salary slip for ${monthName(s.month)} is ready`, body: `Net pay ${s.net.toLocaleString("en-IN")}`, link: "/my-salary" }));
    if (messages.length) await NotificationService.send(school.toString(), null, messages);
  }

  static async pay(tenantId: string, userId: string, id: string, input: PayInput) {
    const school = asId(tenantId);
    const by = await personOf(userId);
    const draft = await Payslip.findOne({ tenantId: school, _id: id, status: "draft" }).lean<IPayslip>();
    if (draft && (await paidOfMonth(school, draft.month)).has(keyOf(draft.personType, draft.personId))) throw ApiError.conflict("This salary is already paid", "PAYSLIP_PAID");
    const done = await PayrollService.markPaid(school, by, { _id: asId(id) }, input);
    if (done.modifiedCount === 0) {
      if (!(await Payslip.exists({ tenantId: school, _id: id }))) throw SLIP_NOT_FOUND();
      throw ApiError.conflict("This salary is already paid", "PAYSLIP_PAID");
    }
    const slip = await Payslip.findOne({ tenantId: school, _id: id }).lean<IPayslip>();
    await PayrollService.tell(school, [slip!]);
    return slipDto(slip!);
  }

  /** Pays every draft of the month (or the ones named). */
  static async payAll(tenantId: string, userId: string, month: string, input: PayAllInput) {
    const school = asId(tenantId);
    const by = await personOf(userId);
    const filter: Record<string, unknown> = { month };
    if (input.slipIds) filter._id = { $in: input.slipIds.map(asId) };
    const given = await paidOfMonth(school, month);
    const before = (await Payslip.find({ tenantId: school, status: "draft", ...filter }).lean<IPayslip[]>()).filter((s) => !given.has(keyOf(s.personType, s.personId)));
    if (before.length === 0) throw ApiError.conflict("There is no unpaid salary to pay", "NOTHING_TO_PAY");
    await PayrollService.markPaid(school, by, { ...filter, _id: { $in: before.map((s) => s._id) } }, input);
    await PayrollService.tell(school, before);
    return { paid: before.length, ...(await PayrollService.month(tenantId, month)) };
  }

  /** A paid slip opened again (a wrong figure, a transfer that failed): kept in its history with the reason. */
  static async reopen(tenantId: string, userId: string, id: string, reason: string) {
    const school = asId(tenantId);
    const by = await personOf(userId);
    const done = await Payslip.findOneAndUpdate({ tenantId: school, _id: id, status: "paid" }, { $set: { status: "draft", paid: null }, $push: { reopened: { at: new Date(), by, reason } } }, { new: true }).lean<IPayslip>();
    if (!done) {
      if (!(await Payslip.exists({ tenantId: school, _id: id }))) throw SLIP_NOT_FOUND();
      throw ApiError.conflict("This salary is not paid", "PAYSLIP_NOT_PAID");
    }
    return slipDto(done);
  }

  /** The signed-in person's own paid slips (their login is on the slip) and the salaries given to them. */
  static async mine(tenantId: string, userId: string) {
    const slips = await Payslip.find({ tenantId: asId(tenantId), userId: asId(userId), status: "paid" }).sort({ month: -1 }).lean<IPayslip[]>();
    return { items: slips.map(slipDto), given: await SalaryPaymentService.mine(tenantId, userId) };
  }
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const monthName = (month: string) => `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
