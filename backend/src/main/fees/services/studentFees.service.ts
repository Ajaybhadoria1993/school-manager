import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { Guardian } from "../../students/models/Guardian";
import { Student } from "../../students/models/Student";
import { fullName, STUDENT_NOT_FOUND } from "../../students/services/shared";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { personOf } from "../../users/services/personOf";
import { STUDENTS_PER_PAGE, type StudentType } from "../constants";
import { FeeAccount, type IFeeAccount, type Person } from "../models/FeeAccount";
import type { BusInput, DiscountInput, OwnLinesInput, PlanInput, StudentListQuery } from "../schemas/fees.schemas";
import { busLines, concessionHeads, customLines, isSystemLine, linesOfPart, monthsOf, discountShares, mergeLines, planLines, rupees, settleLines, sortLines, sumOf, wantedLines, type Line } from "./accountCalc";
import { dayOf, lineOf, moneyOfAccount, newId, runningYear, storedLine, syncAccounts, type FeeYear } from "./accountSync";
import { askedOf, CarriedFees, freshLines } from "./carriedFees";
import { accountDto, classLabels, FIGURE_FIELDS, figureOf, offeredTo, STUDENT_FIELDS, structureOf, yearlyItemsOf, type StudentLean } from "./accountView";
import { STUDENT_MARKS } from "../../students/constants";
import { settleAdvance } from "./advance";
import { duesAfterChange } from "./dues";
import { FINE_NOT_FOUND, lateFineRule, settleFines } from "./fines";

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(id.toString());
export const invalid = (details: { path: string; message: string }[]) => ApiError.badRequest("Validation failed", "VALIDATION_ERROR", details);
export const problem = (path: string, message: string) => invalid([{ path, message }]);

const NO_YEAR = () => ApiError.conflict("Set up the school's academic year first", "NO_ACADEMIC_YEAR");
const ACCOUNT_NOT_FOUND = () => ApiError.notFound("This student has no fees for that year", "FEE_ACCOUNT_NOT_FOUND");
const PAST_YEAR = (name: string) => ApiError.conflict(`${name} is over: only payments can be added to it.`, "PAST_YEAR_FEES");
export const CHANGED = () => ApiError.conflict("These fees were changed at the same moment. Please try again.", "FEES_CHANGED");

export type AccountDoc = InstanceType<typeof FeeAccount>;
export interface Held {
  doc: AccountDoc;
  year: FeeYear;
  student: StudentLean;
}

const YEAR_FIELDS = "name status startDate endDate";
const ACCOUNTS_PER_BATCH = 200;

/** The student, when they are the school's own; asked before anything else of a request is looked at (404 before 400). */
export async function studentOf(school: Types.ObjectId, studentId: string): Promise<StudentLean> {
  const student = await Student.findOne({ _id: studentId, tenantId: school }).select(STUDENT_FIELDS).lean<StudentLean>();
  if (!student) throw STUDENT_NOT_FOUND();
  return student;
}

/** The newest account a student has, whatever the year (a student who left before this one). */
async function latestAccount(school: Types.ObjectId, studentId: Types.ObjectId) {
  const accounts = await FeeAccount.find({ tenantId: school, studentId }).select("academicYearId").lean();
  if (accounts.length === 0) return null;
  const year = await AcademicYear.findOne({ tenantId: school, _id: { $in: accounts.map((a) => a.academicYearId) } })
    .sort({ startDate: -1 })
    .select(YEAR_FIELDS)
    .lean<FeeYear>();
  return year;
}

/**
 * A student's account for a year: the one asked for, else the year being looked at (`read`) or the running one. The running year's account is
 * brought in step with the class first.
 */
export async function accountOf(school: Types.ObjectId, studentId: string, yearId?: string, read = false): Promise<Held> {
  const student = await studentOf(school, studentId);
  let year: FeeYear | null;
  if (yearId) year = await AcademicYear.findOne({ _id: yearId, tenantId: school }).select(YEAR_FIELDS).lean<FeeYear>();
  else year = read ? await AcademicYearService.shownYear(school) : await runningYear(school);
  if (!year) throw yearId ? ACCOUNT_NOT_FOUND() : NO_YEAR();
  await syncAccounts(school, year, { studentIds: [student._id] });
  let doc = await FeeAccount.findOne({ tenantId: school, academicYearId: year._id, studentId: student._id });
  if (!doc && read && !yearId) {
    const latest = await latestAccount(school, student._id);
    if (latest) {
      year = latest;
      doc = await FeeAccount.findOne({ tenantId: school, academicYearId: year._id, studentId: student._id });
    }
  }
  if (!doc) throw ACCOUNT_NOT_FOUND();
  return { doc, year, student };
}

/** Money that came in today: a cheque on the day it was cleared, never an earlier year's advance brought in. */
const countedToday = (p: IFeeAccount["payments"][number], today: string) =>
  !p.cancelled && p.source !== "carried" && p.clearance?.status !== "pending" && dayOf(p.clearance?.on ?? p.paidOn) === today;

/**
 * Reads the account, applies the change and saves it; again on the fresh record when someone else saved first. Any advance goes on the fees
 * still unpaid before saving (services/advance.ts).
 */
export async function changeAccount(find: () => Promise<Held>, apply: (held: Held) => void | Promise<void>): Promise<Held> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const held = await find();
    await apply(held);
    // Late fines of today first (they may add to what is owed), then the advance on what is owed.
    settleFines(held.doc, held.student, await lateFineRule(held.doc.tenantId));
    settleAdvance(held.doc, held.student);
    try {
      await held.doc.save();
      // An earlier session changed (a receipt cancelled, a cheque bounced): what it owes again moves into the running session.
      if (held.year.status !== "active") {
        await duesAfterChange(held.doc.tenantId, held.student._id);
        held.doc = (await FeeAccount.findOne({ _id: held.doc._id, tenantId: held.doc.tenantId })) ?? held.doc;
      }
      return held;
    } catch (err) {
      if ((err as { name?: string }).name !== "VersionError") throw err;
    }
  }
  throw CHANGED();
}

export const answer = (school: Types.ObjectId, held: Held) => accountDto(school, held.doc.toObject<IFeeAccount>(), held.student, held.year);

/** Fees are changed only in the running year (an earlier year only takes payments). */
export async function editable(school: Types.ObjectId, studentId: string): Promise<Held> {
  const held = await accountOf(school, studentId);
  if (held.year.status !== "active") throw PAST_YEAR(held.year.name);
  return held;
}

/** What the class asks of this student, merged into the fees they have now (`correcting`: see `mergeLines`). */
export async function merged(school: Types.ObjectId, held: Held, type: StudentType, existing: Line[], chosen: { itemId: string | null; name: string }[], correcting = false) {
  const structure = await structureOf(school, held.doc);
  const session = { startDate: dayOf(held.year.startDate), endDate: dayOf(held.year.endDate) };
  const wanted = wantedLines(askedOf(structure, type, held.doc.planDays), { type, ...session, admissionDate: dayOf(held.student.admissionDate) }, chosen);
  const today = todayInIndia();
  return mergeLines(existing, wanted, { money: moneyOfAccount(held.doc.toObject<IFeeAccount>()), today, since: today, newId, correcting });
}

const plain = (held: Held) => held.doc.toObject<IFeeAccount>();
const hasMoney = (held: Held) => {
  const money = moneyOfAccount(plain(held));
  return (line: Line) => {
    const on = money.get(line.id);
    return !!on && on.paid + on.off + (on.moved ?? 0) > 0;
  };
};
const setLines = (held: Held, lines: Line[]) => held.doc.set("lines", lines.map(storedLine));

/** Who changes a student's fees by hand, and whether the word on the fees that came along is theirs to give (services/feeConfirm.service.ts). */
export interface Changer {
  person: Person;
  confirms: boolean;
}

/**
 * Fees that came from the session before, changed by hand: that is the answer, when somebody who may give it did so, and it takes the place of
 * an answer given earlier. Changed by anybody else while nobody has answered: the question stays open.
 */
function noteChange(held: Held, changer?: Changer) {
  const review = held.doc.review;
  if (!changer || !review || (review.state === "waiting" && !changer.confirms)) return;
  held.doc.set("review", { from: review.from, state: "changed", by: changer.person, at: new Date() });
}

/** The class's fees in place of the student's own, on the class's days: what is paid stays. */
export async function classFeesAgain(school: Types.ObjectId, held: Held): Promise<void> {
  if (!held.doc.custom && !(held.doc.planDays?.length > 0)) return;
  const paid = hasMoney(held);
  const lines = plain(held).lines.map(lineOf);
  const own = lines.find((l) => l.kind === "own" && paid(l));
  if (held.doc.custom && own) {
    throw ApiError.conflict(`Money is paid on ${own.name}, a fee written for this student, so the class's fees cannot be brought back. Change the fees by hand.`, "FEE_OWN_LINE_PAID");
  }
  // The bus fee and late fines are not the class's: they stay as they are. So does a fee of the student's own beside the class's fees.
  const kept = lines.filter((l) => paid(l) || isSystemLine(l) || (!held.doc.custom && (l.kind === "own" || l.optional)));
  held.doc.custom = false;
  held.doc.set("planDays", []);
  held.doc.set("settlement", null);
  setLines(held, sortLines(await merged(school, held, held.doc.type, kept, kept.filter((l) => l.optional))));
}

/**
 * What came from the session before for this student, once more: the school had gone back to the class's fees by mistake. False: nothing is
 * there to bring back. Fees written for the student cannot take the place of class fees that money is on.
 */
export async function ownFeesAgain(school: Types.ObjectId, held: Held): Promise<boolean> {
  const { doc, year, student } = held;
  const [structure, carried] = await Promise.all([structureOf(school, doc), CarriedFees.before(school, year, [student._id])]);
  const today = todayInIndia();
  const session = { startDate: dayOf(year.startDate), endDate: dayOf(year.endDate) };
  const who = { type: doc.type, ...session, admissionDate: dayOf(student.admissionDate) };
  const came = carried.forStudent(student._id.toString(), { structure: structure ?? undefined, type: doc.type, joined: session.startDate, today, classLines: (asked) => freshLines(asked, who, { today, since: today }) });
  if (!came.review) return false;
  const lines = plain(held).lines.map(lineOf);
  doc.set("planDays", came.planDays ?? []);
  if (came.custom) {
    const paid = lines.find((l) => !isSystemLine(l) && hasMoney(held)(l));
    if (paid) throw ApiError.conflict(`Money is already paid on ${paid.name}, so their own fees cannot take its place. Change the fees by hand.`, "FEE_OWN_LINE_PAID");
    setLines(held, sortLines([...came.lines.filter((l) => !isSystemLine(l)), ...lines.filter(isSystemLine)]));
  } else setLines(held, await merged(school, held, doc.type, lines, lines.filter((l) => l.optional)));
  doc.custom = !!came.custom;
  doc.set("discount", came.discount ?? null);
  return true;
}

/**
 * The final fee of a student who leaves, in place of everything they were asked: their own fees, concession and payment days end with it. Should
 * they come back in the same session they pay the class's fees (`FeeLeavingService.comeBack`), and what came from last session can be brought back.
 */
export function writeFinalFee({ doc }: Held, total: number, note: string, by: Person): void {
  const account = doc.toObject<IFeeAccount>();
  doc.set("lines", settleLines(account.lines.map(lineOf), moneyOfAccount(account), total, todayInIndia(), newId).map(storedLine));
  doc.custom = true;
  doc.set("discount", null);
  doc.set("planDays", []);
  doc.set("settlement", { total, note, by, at: new Date() });
  if (doc.review && doc.review.state !== "stopped") doc.set("review", { from: doc.review.from, state: "stopped", by, at: new Date() });
}

export class StudentFeesService {
  /** One student's account, for the year being looked at (or the one asked for). */
  static async view(tenantId: string, studentId: string, yearId?: string) {
    const school = asId(tenantId);
    return answer(school, await accountOf(school, studentId, yearId, true));
  }

  /** The same for the child's parent (the caller has checked the child is theirs): valid receipts only, nothing to change. */
  static async forFamily(tenantId: string, studentId: string, yearId?: string) {
    const school = asId(tenantId);
    const held = await accountOf(school, studentId, yearId, true);
    return accountDto(school, held.doc.toObject<IFeeAccount>(), held.student, held.year, true);
  }

  /** Marks students new or old: every fee is worked out again at that student's amounts (what money is on stays). */
  static async setType(tenantId: string, studentIds: string[], type: StudentType) {
    const school = asId(tenantId);
    const found = await Student.countDocuments({ tenantId: school, _id: { $in: studentIds.map(asId) } });
    if (found !== studentIds.length) throw STUDENT_NOT_FOUND();
    const year = await runningYear(school);
    if (!year) throw NO_YEAR();
    await syncAccounts(school, year, { studentIds: studentIds.map(asId) });
    const todo = await FeeAccount.find({ tenantId: school, academicYearId: year._id, studentId: { $in: studentIds.map(asId) }, type: { $ne: type } }).select("studentId").lean();
    for (const { studentId } of todo) {
      await changeAccount(
        () => editable(school, studentId.toString()),
        async (held) => {
          held.doc.type = type;
          // Fees the school wrote for this student are theirs to change.
          if (held.doc.custom) return;
          const lines = plain(held).lines.map(lineOf);
          setLines(held, await merged(school, held, type, lines, lines.filter((l) => l.optional), true));
        }
      );
    }
    return { changed: todo.length };
  }

  /** Which of the class's optional fees this student takes. */
  static async setOptional(tenantId: string, studentId: string, itemIds: string[]) {
    const school = asId(tenantId);
    const held = await changeAccount(
      () => editable(school, studentId),
      async (now) => {
        if (now.doc.custom) throw ApiError.conflict("This student has their own fees. Change them there.", "CUSTOM_FEES");
        const structure = await structureOf(school, now.doc);
        const offered = offeredTo(structure, plain(now));
        const chosen = offered.filter((i) => itemIds.includes(i._id.toString()));
        if (chosen.length !== itemIds.length) throw problem("itemIds", "Choose from this class's optional fees");
        const picks = chosen.map((i) => ({ itemId: i._id.toString(), name: i.name }));
        const paid = hasMoney(now);
        const kept = plain(now)
          .lines.map(lineOf)
          .filter((line) => {
            if (!line.optional || picks.some((p) => p.itemId === line.itemId || p.name === line.name)) return true;
            if (paid(line)) throw problem("itemIds", `${line.name} has money paid on it, so it stays`);
            return false;
          });
        setLines(now, await merged(school, now, now.doc.type, kept, picks));
      }
    );
    return answer(school, held);
  }

  /**
   * A concession for this student (2026-12-27, owner: a percent or an amount, on the fees chosen or on all of them), with its reason; on
   * each fee never more than is still to pay of it. Without `parts`: the older discount, on the yearly fee.
   */
  static async setDiscount(tenantId: string, userId: string, studentId: string, input: DiscountInput, changer?: Changer) {
    const school = asId(tenantId);
    const by = await personOf(userId);
    const held = await changeAccount(
      () => editable(school, studentId),
      async (now) => {
        noteChange(now, changer);
        const lines = plain(now).lines.map(lineOf);
        const money = moneyOfAccount(plain(now));
        if (input.parts) {
          const heads = concessionHeads(lines, yearlyItemsOf(await structureOf(school, plain(now)), now.doc.type));
          if (heads.length === 0) throw problem("parts", "There are no fees to give a concession on yet");
          const percent = input.mode === "percent";
          const parts = input.parts.map((p, i) => {
            const head = heads.find((h) => h.key === p.key);
            if (!head) throw problem(`parts.${i}.key`, "This fee is not in the student's fees any more");
            const value = percent ? input.value : p.value!;
            if (!percent && value > head.amount) throw problem(`parts.${i}.value`, `${head.name}: the concession cannot be more than the fee, ${rupees(head.amount)}`);
            return { key: head.key, name: head.name, value, share: head.share };
          });
          // Still to pay of some fees: their amount less what is paid, given off for paying at once, or moved into a later session.
          const roomOf = (of: Line[]) => sumOf(of.map((l) => ({ amount: Math.max(0, l.amount - (money.get(l.id)?.paid ?? 0) - (money.get(l.id)?.off ?? 0) - (money.get(l.id)?.moved ?? 0)) })));
          const yearly = lines.filter((l) => l.kind === "yearly");
          const left = percent && input.on === "left" && yearly.length > 0;
          const given = { mode: input.mode, value: percent ? input.value : sumOf(parts.map((p) => ({ amount: p.value }))), on: left ? ("left" as const) : ("total" as const), of: left ? roomOf(yearly) : null, parts };
          const percentOf = (amount: number) => Math.round((amount * input.value) / 100);
          let onYearly = 0;
          parts.forEach((part, i) => {
            const own = linesOfPart(lines, part.key);
            if (part.key.startsWith("yearly:")) {
              onYearly += percent ? percentOf((given.of ?? sumOf(yearly)) * (part.share ?? 1)) : part.value;
              return;
            }
            const asked = percent ? percentOf(sumOf(own)) : part.value;
            const room = roomOf(own);
            if (asked > room) throw problem(`parts.${i}.value`, `${part.name}: the concession cannot be more than the ${rupees(room)} still to pay`);
          });
          const yearlyRoom = roomOf(yearly);
          if (onYearly > yearlyRoom) throw problem(`parts.${parts.findIndex((p) => p.key.startsWith("yearly:"))}.value`, `The concession on the yearly fee cannot be more than the ${rupees(yearlyRoom)} still to pay`);
          if (sumOf([...discountShares(lines, money, given).values()].map((amount) => ({ amount }))) <= 0) throw problem("value", "That concession is less than a rupee");
          now.doc.set("discount", { ...given, from: null, reason: input.reason, by, at: new Date() });
          return;
        }
        const yearly = lines.filter((l) => l.kind === "yearly");
        const base = yearly.length > 0 ? yearly : lines;
        if (base.length === 0) throw problem("value", "There are no fees to give a discount on yet");
        const room = sumOf(base.map((l) => ({ amount: Math.max(0, l.amount - (money.get(l.id)?.paid ?? 0) - (money.get(l.id)?.off ?? 0)) })));
        // A percent of what is left is fixed on this day: paying more later does not make it smaller.
        const { parts: _none, reason, ...older } = input;
        const given = { ...older, reason, of: input.mode === "percent" && input.on === "left" ? room : null };
        const asked = input.mode === "percent" ? Math.round(((given.of ?? sumOf(base)) * input.value) / 100) : input.value;
        if (asked > room) throw problem("value", `Discount cannot be more than the ${rupees(room)} still to pay`);
        if (sumOf([...discountShares(lines, money, given).values()].map((amount) => ({ amount }))) <= 0) throw problem("value", "That discount is less than a rupee");
        now.doc.set("discount", { ...given, by, at: new Date() });
      }
    );
    return answer(school, held);
  }

  /** A late fine the school lets go: it becomes what was paid of it (nothing, when nothing was), and does not grow again. */
  static async waiveFine(tenantId: string, userId: string, studentId: string, fineId: string, reason: string) {
    const school = asId(tenantId);
    const by = await personOf(userId);
    const held = await changeAccount(
      () => editable(school, studentId),
      (now) => {
        const fine = now.doc.lines.find((l) => l._id.toString() === fineId && l.kind === "fine");
        if (!fine?.itemId) throw FINE_NOT_FOUND();
        if (now.doc.waivedFines.some((w) => w.lineId.equals(fine.itemId!))) throw ApiError.conflict("This fine is already let go", "FEE_FINE_WAIVED");
        now.doc.waivedFines.push({ lineId: fine.itemId, reason, by, at: new Date() });
      }
    );
    return answer(school, held);
  }

  /**
   * The bus fee (2026-12-07, owner): off, so much a month for the months chosen, or once for the whole year. What is paid of it stays; it is
   * not the class's fee, so the class's changes and Change fees leave it alone, and a discount never falls on it.
   */
  static async setBus(tenantId: string, userId: string, studentId: string, input: BusInput) {
    const school = asId(tenantId);
    const by = await personOf(userId);
    const held = await changeAccount(
      () => editable(school, studentId),
      (now) => {
        const session = { startDate: dayOf(now.year.startDate), endDate: dayOf(now.year.endDate) };
        const choice = input.bus;
        if (choice?.way === "months") {
          const months = monthsOf(session);
          const outside = choice.months!.flatMap((m, i) => (months.includes(m) ? [] : [{ path: `bus.months.${i}`, message: `Choose a month of ${now.year.name}` }]));
          if (outside.length > 0) throw invalid(outside);
        }
        if (choice?.way === "year" && (choice.dueDate! < session.startDate || choice.dueDate! > session.endDate)) throw problem("bus.dueDate", `Choose a day in ${now.year.name}`);
        const picked = choice ? (choice.way === "months" ? { way: "months" as const, amount: choice.amount, months: [...new Set(choice.months!)].sort() } : { way: "year" as const, amount: choice.amount, dueDate: choice.dueDate! }) : null;
        const result = busLines(plain(now).lines.map(lineOf), moneyOfAccount(plain(now)), picked, session, todayInIndia(), newId);
        if (result.problems.length > 0) throw invalid(result.problems);
        setLines(now, result.lines);
        now.doc.set(
          "bus",
          picked ? { way: picked.way, amount: picked.amount, months: picked.way === "months" ? picked.months : [], dueDate: picked.way === "year" ? new Date(`${picked.dueDate}T00:00:00.000Z`) : null, by, at: new Date() } : null
        );
      }
    );
    return answer(school, held);
  }

  static async removeDiscount(tenantId: string, studentId: string, changer?: Changer) {
    const school = asId(tenantId);
    const held = await changeAccount(
      () => editable(school, studentId),
      (now) => {
        now.doc.set("discount", null);
        noteChange(now, changer);
      }
    );
    return answer(school, held);
  }

  /** The school writes this student's fees itself; from then on a change of the class's fees leaves them alone. */
  static async setOwnLines(tenantId: string, studentId: string, input: OwnLinesInput, changer?: Changer) {
    const school = asId(tenantId);
    const held = await changeAccount(
      () => editable(school, studentId),
      (now) => {
        const [start, end] = [dayOf(now.year.startDate), dayOf(now.year.endDate)];
        const existing = plain(now).lines.map(lineOf);
        // A fee that already had its date (an admission fee on the first day) may keep it.
        const outside = input.lines.flatMap((row, i) => {
          const was = existing.find((l) => l.id === row.id);
          return (row.dueDate >= start && row.dueDate <= end) || was?.dueDate === row.dueDate ? [] : [{ path: `lines.${i}.dueDate`, message: `Choose a day in ${now.year.name}` }];
        });
        if (outside.length > 0) throw invalid(outside);
        const result = customLines(existing, moneyOfAccount(plain(now)), input.lines, todayInIndia(), newId);
        if (result.problems.length > 0) throw invalid(result.problems);
        setLines(now, result.lines);
        now.doc.custom = true;
        now.doc.set("planDays", []);
        noteChange(now, changer);
        now.doc.set("settlement", null);
      }
    );
    return answer(school, held);
  }

  /**
   * How this student pays the yearly fee: at once, in instalments or on days of the school's own (2026-12-07, owner). Instalments with money on
   * them stay; what is left of the yearly fee goes on the days given. Like the student's own fees, a change of the class's fees leaves it alone.
   */
  static async setPlan(tenantId: string, studentId: string, input: PlanInput, changer?: Changer) {
    const school = asId(tenantId);
    const held = await changeAccount(
      () => editable(school, studentId),
      (now) => {
        const [start, end] = [dayOf(now.year.startDate), dayOf(now.year.endDate)];
        // Any time in the session (2026-12-27, owner): what is left of the yearly fee, by the session's last day, whatever day was sent.
        const rows = input.type === "anytime" ? [{ dueDate: end, amount: input.instalments[0].amount }] : input.instalments;
        const outside = rows.flatMap((row, i) => (row.dueDate >= start && row.dueDate <= end ? [] : [{ path: `instalments.${i}.dueDate`, message: `Choose a day in ${now.year.name}` }]));
        if (outside.length > 0) throw invalid(outside);
        const result = planLines(plain(now).lines.map(lineOf), moneyOfAccount(plain(now)), rows, todayInIndia(), newId);
        if (result.problems.length > 0) throw invalid(result.problems);
        setLines(now, result.lines);
        now.doc.custom = true;
        now.doc.set("planDays", []);
        noteChange(now, changer);
        now.doc.set("settlement", null);
      }
    );
    return answer(school, held);
  }

  /** Back to the class's fees: what is paid stays. */
  static async resetLines(tenantId: string, studentId: string, changer?: Changer) {
    const school = asId(tenantId);
    const held = await changeAccount(
      () => editable(school, studentId),
      async (now) => {
        await classFeesAgain(school, now);
        noteChange(now, changer);
      }
    );
    return answer(school, held);
  }

  /**
   * Every student's fees for the year being looked at: the school's totals, class by class, and (for a class, a search or a filter) the
   * students. What earlier years still owe travels with each student.
   */
  static async list(tenantId: string, query: StudentListQuery) {
    const school = asId(tenantId);
    const year = await AcademicYearService.shownYear(school);
    const today = todayInIndia();
    const empty = { total: 0, paid: 0, due: 0, dueNow: 0, late: 0, today: 0, students: 0, previousDue: 0 };
    const page = query.page;
    if (query.classId && !(await SchoolClass.exists({ _id: query.classId, tenantId: school }))) throw ApiError.notFound("Class not found", "CLASS_NOT_FOUND");
    if (!year) return { year: null, today, summary: empty, classes: [], items: null, count: 0, page, pageSize: STUDENTS_PER_PAGE };
    await syncAccounts(school, year);

    const before = await AcademicYear.find({ tenantId: school, startDate: { $lt: year.startDate } }).select("startDate").lean();
    const ofThese = { tenantId: school, academicYearId: { $in: [year._id, ...before.map((y) => y._id)] } };
    const [ids, classes] = await Promise.all([
      FeeAccount.distinct("studentId", ofThese),
      SchoolClass.find({ tenantId: school }).sort({ order: 1, nameKey: 1 }).select("name status").lean(),
    ]);
    const students = await Student.find({ tenantId: school, _id: { $in: ids } }).select(STUDENT_FIELDS).lean<StudentLean[]>();
    const guardians = await Guardian.find({ tenantId: school, _id: { $in: students.flatMap((s) => s.guardians.map((g) => g.guardianId)) } })
      .select("name mobile")
      .lean();
    const guardianOf = new Map(guardians.map((g) => [g._id.toString(), g]));
    const yearStart = new Map(before.map((y) => [y._id.toString(), y.startDate.getTime()]));
    const classOrder = new Map(classes.map((c, i) => [c._id.toString(), i]));
    const studentById = new Map(students.map((s) => [s._id.toString(), s]));

    // One account at a time, keeping only its figures: every receipt of every year would not fit in memory at once for a big school.
    const currentOf = new Map<string, { classId: string; type: StudentType; custom: boolean; totals: ReturnType<typeof figureOf>["totals"] }>();
    const earlierOf = new Map<string, { classId: string; due: number; from: number }[]>();
    const todayOf = new Map<string, number>();
    const classesNow = new Set<string>();
    const accounts = FeeAccount.find(ofThese).select(FIGURE_FIELDS).lean<IFeeAccount>().cursor({ batchSize: ACCOUNTS_PER_BATCH });
    for await (const account of accounts as AsyncIterable<IFeeAccount>) {
      const id = account.studentId.toString();
      const classId = account.classId.toString();
      const current = account.academicYearId.equals(year._id);
      if (current) classesNow.add(classId);
      const student = studentById.get(id);
      if (!student) continue;
      const paidToday = account.payments.filter((p) => countedToday(p, today));
      if (paidToday.length > 0) todayOf.set(id, sumOf([{ amount: todayOf.get(id) ?? 0 }, ...paidToday]));
      const { totals } = figureOf(account, student, today);
      if (current) currentOf.set(id, { classId, type: account.type, custom: account.custom, totals });
      else earlierOf.set(id, [...(earlierOf.get(id) ?? []), { classId, due: totals.due, from: yearStart.get(account.academicYearId.toString()) ?? 0 }]);
    }

    let collected = 0;
    const rows = students.flatMap((student) => {
      const id = student._id.toString();
      const account = currentOf.get(id) ?? null;
      // The latest earlier year first: its class is the student's when they have no account this year.
      const old = (earlierOf.get(id) ?? []).sort((a, b) => b.from - a.from);
      const classId = (account ?? old[0])?.classId;
      if (!classId || (query.classId && classId !== query.classId)) return [];
      collected = sumOf([{ amount: collected }, { amount: todayOf.get(id) ?? 0 }]);
      const previousDue = sumOf(old.map((a) => ({ amount: a.due })));
      if (!account && previousDue <= 0) return [];
      const totals = account ? account.totals : { total: 0, paid: 0, due: 0, dueNow: 0, late: 0 };
      const links = [...student.guardians].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
      const firstLink = links.find((l) => guardianOf.has(l.guardianId.toString()));
      const found = firstLink ? guardianOf.get(firstLink.guardianId.toString()) : undefined;
      const guardian = found ? { ...found, name: firstLink?.name || found.name } : undefined;
      return [{ student, account, classId, previousDue, totals, guardian, mobiles: links.map((l) => guardianOf.get(l.guardianId.toString())?.mobile ?? "") }];
    });

    const total = (pick: (r: (typeof rows)[number]) => number, over = rows) => sumOf(over.map((r) => ({ amount: pick(r) })));
    const summary = {
      total: total((r) => r.totals.total),
      paid: total((r) => r.totals.paid),
      due: total((r) => r.totals.due),
      dueNow: total((r) => r.totals.dueNow),
      late: total((r) => r.totals.late),
      today: collected,
      students: rows.filter((r) => r.account).length,
      previousDue: total((r) => r.previousDue),
    };
    const byClass = classes
      .filter((c) => c.status !== "inactive" || classesNow.has(c._id.toString()))
      .map((c) => {
        const here = rows.filter((r) => r.account && r.classId === c._id.toString());
        return {
          id: c._id.toString(),
          name: c.name,
          students: here.length,
          total: total((r) => r.totals.total, here),
          paid: total((r) => r.totals.paid, here),
          due: total((r) => r.totals.due, here),
          dueNow: total((r) => r.totals.dueNow, here),
        };
      });

    let items = null;
    let count = 0;
    if (query.classId || query.q || query.mark || query.show !== "all" || query.all) {
      const q = query.q?.toLowerCase() ?? "";
      const matches = rows.filter((r) => {
        if (q && !fullName(r.student).toLowerCase().includes(q) && !r.student.admissionNumber.toLowerCase().includes(q) && !r.mobiles.some((m) => m.includes(q))) return false;
        if (query.mark && !(query.mark === "any" ? r.student.rteSeat || r.student.bpl : r.student[STUDENT_MARKS[query.mark]])) return false;
        if (query.show === "due") return r.totals.dueNow > 0 || r.previousDue > 0;
        if (query.show === "late") return r.totals.late > 0 || r.previousDue > 0;
        if (query.show === "paid") return r.totals.total > 0 && r.totals.due <= 0 && r.previousDue <= 0;
        if (query.show === "left") return r.student.status === "inactive";
        return true;
      });
      matches.sort((a, b) => (classOrder.get(a.classId) ?? 0) - (classOrder.get(b.classId) ?? 0) || fullName(a.student).localeCompare(fullName(b.student)) || a.student.admissionNumber.localeCompare(b.student.admissionNumber));
      count = matches.length;
      const shown = query.all ? matches : matches.slice((page - 1) * STUDENTS_PER_PAGE, page * STUDENTS_PER_PAGE);
      const labels = await classLabels(school, year._id, shown.map((r) => r.student._id));
      const className = new Map(classes.map((c) => [c._id.toString(), c.name]));
      items = shown.map((r) => ({
        studentId: r.student._id.toString(),
        name: fullName(r.student),
        admissionNumber: r.student.admissionNumber,
        classId: r.classId,
        classLabel: labels.get(r.student._id.toString()) ?? className.get(r.classId) ?? "",
        type: r.account?.type ?? null,
        custom: r.account?.custom ?? false,
        ...r.totals,
        previousDue: r.previousDue,
        left: r.student.status === "inactive",
        guardian: r.guardian ? { name: r.guardian.name, mobile: r.guardian.mobile ?? null } : null,
      }));
    }

    return {
      year: { id: year._id.toString(), name: year.name, status: year.status, startDate: dayOf(year.startDate), endDate: dayOf(year.endDate) },
      today,
      summary,
      classes: byClass,
      items,
      count,
      page,
      pageSize: STUDENTS_PER_PAGE,
    };
  }
}
