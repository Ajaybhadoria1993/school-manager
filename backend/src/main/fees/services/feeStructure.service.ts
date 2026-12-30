import { Types } from "mongoose";
import { lateFineRule } from "./fines";
import { ApiError } from "../../../utils/ApiError";
import { indiaNow } from "../../../utils/clock";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { Department } from "../../academics/models/Department";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { NOT_INACTIVE } from "../../academics/models/status";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { equalSplit, FEE_GROUPS, MAX_ITEMS, oldAmountOf, type FeeSection } from "../constants";
import { planBase, sharedAmounts } from "./accountCalc";
import { syncAccounts, type FeeYear } from "./accountSync";
import { FeeSectionsService, sectionFor, withMissing } from "./feeSections.service";
import { sameDayIn } from "./yearEnd";
import { FeeStructure, type IFeeItem, type IFeeStructure, type IFullPay, type IPlan } from "../models/FeeStructure";
import type { FeeItemInput, FullPayInput, PlanInput } from "../schemas/fees.schemas";
import { personOf } from "../../users/services/personOf";
import { FeeReminderService } from "./feeReminder.service";

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(id.toString());
const round2 = (n: number) => Math.round(n * 100) / 100;
const dayOf = (d: Date) => d.toISOString().slice(0, 10);
const toDate = (day: string) => new Date(`${day}T00:00:00.000Z`);
const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: n % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;
const keyOf = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();
const validation = (details: { path: string; message: string }[]) => ApiError.badRequest("Validation failed", "VALIDATION_ERROR", details);

const CLASS_NOT_FOUND = () => ApiError.notFound("Class not found", "CLASS_NOT_FOUND");
const ITEM_NOT_FOUND = () => ApiError.notFound("That fee is not on this class", "FEE_ITEM_NOT_FOUND");
const NO_YEAR = () => ApiError.conflict("Set up the school's academic year first", "NO_ACADEMIC_YEAR");
const NO_YEARLY_FEE = () => ApiError.conflict("Add a yearly fee first.", "NO_YEARLY_FEE");
const NAME_TAKEN = (name: string) => ApiError.conflict(`This class already has ${name}.`, "FEE_NAME_TAKEN", [{ path: "name", message: "This class already has a fee with this name" }]);

/** What a class holds for a session: its fees, the instalments of the yearly fee, and the discount for paying it at once. */
interface Held {
  items: IFeeItem[];
  plan: IPlan | null;
  fullPay: IFullPay | null;
  /** When and by whom it was last changed (nothing for a class never set). */
  updatedAt?: Date | null;
  updatedBy?: { name: string } | null;
  /** The session they came along from, while nobody has changed them. */
  copiedFrom?: Types.ObjectId | null;
}
const NOTHING: Held = { items: [], plan: null, fullPay: null };
type Person = { userId: Types.ObjectId; name: string };

interface ClassRecord {
  _id: Types.ObjectId;
  name: string;
  departmentId?: Types.ObjectId | null;
}
type RunningYear = FeeYear;

export interface FeeItemDto {
  id: string;
  name: string;
  group: IFeeItem["group"];
  amount: number;
  oldAmount: number;
  dueDate: string | null;
  optional: boolean;
  refundable: boolean;
  sectionId: string;
}

const NO_SECTION = () => validation([{ path: "sectionId", message: "Choose a section" }]);

const sum = (rows: { amount: number }[]) => round2(rows.reduce((total, r) => total + r.amount, 0));
/** What old students pay, added up. */
const oldSum = (items: IFeeItem[]) => round2(items.reduce((total, i) => total + oldAmountOf(i), 0));
const yearlyOf = (items: IFeeItem[]) => items.filter((i) => i.group === "yearly");
/** What the amounts written on the instalments must add up to (`planBase`). */
const planned = (items: IFeeItem[]) => planBase(sum(yearlyOf(items)), oldSum(yearlyOf(items)));

function totalsOf(items: IFeeItem[]) {
  const yearly = yearlyOf(items);
  const separate = items.filter((i) => i.group === "separate" && !i.optional);
  const atAdmission = items.filter((i) => i.group === "admission");
  const asked = [...yearly, ...separate, ...atAdmission];
  return {
    /** The yearly fee, the one paid in instalments: a new student's, and an old one's. */
    yearly: sum(yearly),
    oldYearly: oldSum(yearly),
    newStudent: sum(asked),
    existingStudent: oldSum(asked),
    /** The separate fees only some students take. */
    optional: sum(items.filter((i) => i.group === "separate" && i.optional)),
    /** The part of a new student's fees that is given back later. */
    refundable: sum(atAdmission.filter((i) => i.refundable)),
  };
}

function planDto(plan: IPlan | null, yearly: number, oldYearly: number) {
  if (!plan) return null;
  const total = sum(plan.instalments);
  const base = planBase(yearly, oldYearly);
  const old = oldYearly > 0 ? sharedAmounts(plan.instalments.map((i) => i.amount), oldYearly, base) : plan.instalments.map(() => 0);
  return {
    type: plan.type,
    instalments: plan.instalments.map((i, n) => ({ dueDate: dayOf(i.dueDate), amount: i.amount, oldAmount: old[n] })),
    total,
    /** False when the school's own amounts no longer add up to the yearly fee (it changed since). */
    matches: Math.round(total * 100) === Math.round(base * 100),
  };
}

function fullPayDto(fullPay: IFullPay | null, items: IFeeItem[]) {
  if (!fullPay) return null;
  const named = fullPay.itemIds ?? [];
  const chosen = yearlyOf(items).filter((i) => named.length === 0 || named.some((id) => id.equals(i._id)));
  // A discount is a whole rupee: nobody is asked for 19,958.95.
  const off = Math.round((sum(chosen) * fullPay.percent) / 100);
  const oldOff = Math.round((oldSum(chosen) * fullPay.percent) / 100);
  const totals = totalsOf(items);
  return {
    percent: fullPay.percent,
    lastDay: dayOf(fullPay.lastDay),
    /** Empty = every yearly fee. */
    itemIds: named.length === 0 ? [] : chosen.map((i) => i._id.toString()),
    itemNames: named.length === 0 ? [] : chosen.map((i) => i.name),
    off,
    oldOff,
    yearly: round2(totals.yearly - off),
    oldYearly: round2(totals.oldYearly - oldOff),
    newStudent: round2(totals.newStudent - off),
    existingStudent: round2(totals.existingStudent - oldOff),
  };
}

function classDto(klass: ClassRecord, department: string | null, held: Held, sections: readonly FeeSection[], sameAs: string | null = null) {
  // Grouped as the page reads it (yearly, separate by due date, admission); otherwise in the order the school added them.
  const items = [...held.items].sort((a, b) => FEE_GROUPS.indexOf(a.group) - FEE_GROUPS.indexOf(b.group) || (a.dueDate?.getTime() ?? 0) - (b.dueDate?.getTime() ?? 0));
  const totals = totalsOf(items);
  return {
    id: klass._id.toString(),
    name: klass.name,
    department,
    items: items.map(
      (i): FeeItemDto => ({
        id: i._id.toString(),
        name: i.name,
        group: i.group,
        amount: i.amount,
        oldAmount: oldAmountOf(i),
        // A fee saved before the due dates existed has none of these boxes.
        dueDate: i.dueDate ? dayOf(i.dueDate) : null,
        optional: !!i.optional,
        refundable: !!i.refundable,
        sectionId: sectionFor(i, sections) ?? i.group,
      })
    ),
    totals,
    plan: planDto(held.plan ?? null, totals.yearly, totals.oldYearly),
    fullPay: fullPayDto(held.fullPay ?? null, items),
    updatedAt: held.updatedAt ? held.updatedAt.toISOString() : null,
    updatedBy: held.updatedBy?.name ?? null,
    /** The session these fees came along from ("2026-2027"), until somebody changes them. */
    sameAs,
  };
}

/**
 * What follows a change of the fees: equal instalments are split again on the new yearly fee; the instalments and the discount go with the
 * last yearly fee; a discount on named fees loses the ones that are no longer yearly, and goes when none is left.
 */
function settle(next: Held): Pick<Held, "items" | "plan" | "fullPay"> {
  const yearly = yearlyOf(next.items);
  const total = planned(next.items);
  let plan = yearly.length > 0 ? next.plan : null;
  if (plan?.equal) {
    const amounts = equalSplit(total, plan.instalments.length);
    plan = { type: plan.type, equal: true, instalments: plan.instalments.map((i, n) => ({ dueDate: i.dueDate, amount: amounts[n] })) };
  }
  let fullPay = yearly.length > 0 ? next.fullPay : null;
  if (fullPay && (fullPay.itemIds?.length ?? 0) > 0) {
    const left = fullPay.itemIds.filter((id) => yearly.some((i) => i._id.equals(id)));
    fullPay = left.length > 0 ? { percent: fullPay.percent, lastDay: fullPay.lastDay, itemIds: left } : null;
  }
  return { items: next.items, plan, fullPay };
}

/** A class's fees as another class's, or another session's: each fee gets an id of its own, and the discount points at those. */
function ownCopy(source: Pick<IFeeStructure, "items" | "fullPay">): Pick<Held, "items" | "fullPay"> {
  const ids = new Map(source.items.map((i) => [i._id.toString(), new Types.ObjectId()]));
  return {
    items: source.items.map((i) => ({ ...i, _id: ids.get(i._id.toString())! })),
    fullPay: source.fullPay ? { ...source.fullPay, itemIds: (source.fullPay.itemIds ?? []).map((id) => ids.get(id.toString())!) } : null,
  };
}

/** Another save of the same class got in first (or made the record first): read it again and make the change on that. */
const isRace = (err: unknown) => (err as { name?: string }).name === "VersionError" || (err as { code?: number }).code === 11000;

export class FeeStructureService {
  /** Every class with its fees, for the session being looked at (a past one is only read) or the running one, plus the school's reminder. */
  static async get(tenantId: string) {
    const school = asId(tenantId);
    const year = await AcademicYearService.shownYear(school);
    const [classes, departments, held, reminder, own, lateFine] = await Promise.all([
      SchoolClass.find({ tenantId: school, ...NOT_INACTIVE }).sort({ order: 1, nameKey: 1 }).lean(),
      Department.find({ tenantId: school }).select("name").lean(),
      year ? FeeStructure.find({ tenantId: school, academicYearId: year._id }).lean() : Promise.resolve([]),
      FeeReminderService.get(tenantId),
      FeeSectionsService.get(tenantId),
      lateFineRule(school),
    ]);
    const departmentName = new Map(departments.map((d) => [d._id.toString(), d.name]));
    const byClass = new Map(held.map((h) => [h.classId.toString(), h]));
    const sections = withMissing(own, held.flatMap((h) => h.items));
    const cameFrom = held.flatMap((h) => h.copiedFrom ?? []);
    const before = cameFrom.length > 0 ? await AcademicYear.find({ tenantId: school, _id: { $in: cameFrom } }).select("name").lean() : [];
    const yearName = new Map(before.map((y) => [y._id.toString(), y.name]));
    return {
      year: year ? { id: year._id.toString(), name: year.name, status: year.status, startDate: dayOf(year.startDate), endDate: dayOf(year.endDate) } : null,
      sections,
      classes: classes.map((c) => {
        const mine = byClass.get(c._id.toString()) ?? NOTHING;
        const sameAs = mine.copiedFrom ? (yearName.get(mine.copiedFrom.toString()) ?? null) : null;
        return classDto(c, c.departmentId ? (departmentName.get(c.departmentId.toString()) ?? null) : null, mine, sections, sameAs);
      }),
      reminder,
      lateFine,
    };
  }

  /** The class, when it is the school's own and in use; asked before a request's body is looked at (404 before 400). */
  static async classOf(school: Types.ObjectId | string, classId: string): Promise<ClassRecord> {
    const klass = await SchoolClass.findOne({ _id: classId, tenantId: asId(school), ...NOT_INACTIVE }).lean();
    if (!klass) throw CLASS_NOT_FOUND();
    return klass;
  }

  /** Changes go to the running session (a past one is refused before this, by `yearView`). */
  private static async runningYear(school: Types.ObjectId): Promise<RunningYear> {
    const year = await AcademicYear.findOne({ tenantId: school, status: "active" }).select("name status startDate endDate").lean<RunningYear>();
    if (!year) throw NO_YEAR();
    return year;
  }

  /** Reads a class's record, applies the change (and what follows from it) and saves it. */
  private static async save(school: Types.ObjectId, yearId: Types.ObjectId, classId: Types.ObjectId, by: Person, change: (now: Held) => Held): Promise<Held> {
    const key = { tenantId: school, academicYearId: yearId, classId };
    for (let attempt = 0; attempt < 8; attempt++) {
      const doc = (await FeeStructure.findOne(key)) ?? new FeeStructure(key);
      const plain = doc.toObject();
      const next = settle(change({ items: plain.items, plan: plain.plan ?? null, fullPay: plain.fullPay ?? null }));
      doc.set({ items: next.items, plan: next.plan, fullPay: next.fullPay, updatedBy: by, copiedFrom: null });
      try {
        await doc.save();
        return { ...next, updatedAt: doc.updatedAt, updatedBy: by };
      } catch (err) {
        if (!isRace(err)) throw err;
      }
    }
    throw ApiError.conflict("These fees were changed at the same moment. Please try again.", "FEES_CHANGED");
  }

  /** One change to one class, answered with the class as it now is. */
  private static async edit(tenantId: string, userId: string, classId: string, change: (now: Held, year: RunningYear, sections: FeeSection[]) => Held) {
    const school = asId(tenantId);
    const klass = await FeeStructureService.classOf(school, classId);
    const year = await FeeStructureService.runningYear(school);
    const sections = await FeeSectionsService.get(tenantId);
    // The students' accounts follow the class: brought up to date with the old fees first (what has fallen due stays), then with the new.
    await syncAccounts(school, year, { classIds: [klass._id] });
    const held = await FeeStructureService.save(school, year._id, klass._id, await personOf(userId), (now) => change(now, year, sections));
    await syncAccounts(school, year, { classIds: [klass._id] });
    const department = klass.departmentId ? await Department.findOne({ _id: klass.departmentId, tenantId: school }).select("name").lean() : null;
    return classDto(klass, department?.name ?? null, held, withMissing(sections, held.items));
  }

  private static inSession(day: string, year: RunningYear): boolean {
    return day >= dayOf(year.startDate) && day <= dayOf(year.endDate);
  }

  /** The fee as it is kept; a due date must be a day of the session, and its section one of the school's that is paid the same way. */
  private static itemOf(input: FeeItemInput, id: Types.ObjectId, year: RunningYear, sections: FeeSection[], was?: IFeeItem): IFeeItem {
    if (input.dueDate && !FeeStructureService.inSession(input.dueDate, year)) throw validation([{ path: "dueDate", message: `Choose a day in ${year.name}` }]);
    const sectionId = input.sectionId
      ? (sections.find((s) => s.id === input.sectionId && s.kind === input.group)?.id ?? null)
      : sectionFor({ group: input.group, sectionId: was?.sectionId }, sections);
    if (!sectionId) throw NO_SECTION();
    return { ...input, oldAmount: oldAmountOf(input), _id: id, dueDate: input.dueDate ? toDate(input.dueDate) : null, sectionId };
  }

  static addItem(tenantId: string, userId: string, classId: string, input: FeeItemInput) {
    const id = new Types.ObjectId();
    return FeeStructureService.edit(tenantId, userId, classId, (now, year, sections) => {
      const item = FeeStructureService.itemOf(input, id, year, sections);
      if (now.items.some((i) => keyOf(i.name) === keyOf(input.name))) throw NAME_TAKEN(input.name);
      if (now.items.length >= MAX_ITEMS) throw ApiError.badRequest(`A class can have ${MAX_ITEMS} fees.`, "TOO_MANY_FEES");
      return { ...now, items: [...now.items, item] };
    });
  }

  static updateItem(tenantId: string, userId: string, classId: string, itemId: string, input: FeeItemInput) {
    return FeeStructureService.edit(tenantId, userId, classId, (now, year, sections) => {
      const current = now.items.find((i) => i._id.toString() === itemId);
      if (!current) throw ITEM_NOT_FOUND();
      const item = FeeStructureService.itemOf(input, current._id, year, sections, current);
      if (now.items.some((i) => i !== current && keyOf(i.name) === keyOf(input.name))) throw NAME_TAKEN(input.name);
      return { ...now, items: now.items.map((i) => (i === current ? item : i)) };
    });
  }

  static removeItem(tenantId: string, userId: string, classId: string, itemId: string) {
    return FeeStructureService.edit(tenantId, userId, classId, (now) => {
      const items = now.items.filter((i) => i._id.toString() !== itemId);
      if (items.length === now.items.length) throw ITEM_NOT_FOUND();
      return { ...now, items };
    });
  }

  /** The instalments of the yearly fee: days of the session, adding up to it exactly. */
  static setPlan(tenantId: string, userId: string, classId: string, input: PlanInput) {
    return FeeStructureService.edit(tenantId, userId, classId, (now, year) => {
      const yearly = yearlyOf(now.items);
      if (yearly.length === 0) throw NO_YEARLY_FEE();
      // Any time in the session (2026-12-27, owner): one amount, due by the session's last day, whatever day was sent.
      const given = input.type === "anytime" ? [{ dueDate: dayOf(year.endDate), amount: input.instalments[0].amount }] : input.instalments;
      const outside = given.flatMap((i, n) => (FeeStructureService.inSession(i.dueDate, year) ? [] : [{ path: `instalments.${n}.dueDate`, message: `Choose a day in ${year.name}` }]));
      if (outside.length > 0) throw validation(outside);
      const total = planned(now.items);
      const written = sum(given);
      if (Math.round(written * 100) !== Math.round(total * 100)) {
        throw validation([{ path: "instalments", message: `The instalments add up to ${rupees(written)}, but the yearly fee is ${rupees(total)}` }]);
      }
      const rows = [...given].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
      const equal = equalSplit(total, rows.length).every((amount, n) => amount === rows[n].amount);
      return { ...now, plan: { type: input.type, equal, instalments: rows.map((i) => ({ dueDate: toDate(i.dueDate), amount: i.amount })) } };
    });
  }

  static setFullPay(tenantId: string, userId: string, classId: string, input: FullPayInput) {
    return FeeStructureService.edit(tenantId, userId, classId, (now, year) => {
      const yearly = new Set(yearlyOf(now.items).map((i) => i._id.toString()));
      if (yearly.size === 0) throw NO_YEARLY_FEE();
      if (!FeeStructureService.inSession(input.lastDay, year)) throw validation([{ path: "lastDay", message: `Choose a day in ${year.name}` }]);
      if (input.itemIds.some((id) => !yearly.has(id))) throw validation([{ path: "itemIds", message: "Choose from the yearly fees" }]);
      return { ...now, fullPay: { percent: input.percent, lastDay: toDate(input.lastDay), itemIds: input.itemIds.map(asId) } };
    });
  }

  static removeFullPay(tenantId: string, userId: string, classId: string) {
    return FeeStructureService.edit(tenantId, userId, classId, (now) => ({ ...now, fullPay: null }));
  }

  /** Gives other classes the fees, the instalments and the discount of one class; what they had is replaced. */
  static async copy(tenantId: string, userId: string, fromClassId: string, toClassIds: string[]) {
    const school = asId(tenantId);
    const from = await FeeStructureService.classOf(school, fromClassId);
    const to = toClassIds.filter((id) => id !== fromClassId);
    if (to.length === 0) throw validation([{ path: "toClassIds", message: "Choose a class other than the one you copy from" }]);
    const found = await SchoolClass.countDocuments({ tenantId: school, _id: { $in: to.map(asId) }, ...NOT_INACTIVE });
    if (found !== to.length) throw ApiError.badRequest("A class you chose is not in your school", "CLASS_NOT_FOUND", [{ path: "toClassIds", message: "Choose classes of your school" }]);
    const year = await FeeStructureService.runningYear(school);
    const source = await FeeStructure.findOne({ tenantId: school, academicYearId: year._id, classId: from._id }).lean();
    if (!source || source.items.length === 0) throw ApiError.conflict(`${from.name} has no fees yet, so there is nothing to copy.`, "NOTHING_TO_COPY");

    const by = await personOf(userId);
    const classIds = to.map(asId);
    await syncAccounts(school, year, { classIds });
    for (const classId of to) {
      const own = ownCopy(source);
      await FeeStructureService.save(school, year._id, asId(classId), by, () => ({ ...own, plan: source.plan ?? null }));
    }
    await syncAccounts(school, year, { classIds });
    return { copied: to.length };
  }

  /**
   * A new session starts with the fees of the one before (2026-12-30, the owner: "jo session ki fees default hai wahi rehne do, baad mein
   * school chahe toh change kar sakta hai"): each class's fees, the instalments and the discount for paying at once, every date on the same
   * day of the new session. The school changes them afterwards like any others. Called before the new session is switched on, so the first
   * account made in it has them. A class that has fees there already keeps those, so this may run again.
   *
   * A day that has passed when the session starts late (the school was switched off for some weeks) is today: nobody is late for a fee
   * they were never asked. A session that is over already gets none: the school was away the whole time, and nobody owes for it.
   */
  static async carryToYear(school: Types.ObjectId, from: FeeYear, to: FeeYear): Promise<void> {
    const today = indiaNow().date;
    if (dayOf(to.endDate) < today) return;
    const held = await FeeStructure.find({ tenantId: school, academicYearId: from._id, "items.0": { $exists: true } }).lean();
    if (held.length === 0) return;
    const onDay = (day: Date): Date => {
      const there = sameDayIn(day, from, to);
      return dayOf(there) < today ? toDate(today) : there;
    };
    const planThere = (plan: IPlan): IPlan => {
      if (plan.type === "anytime") return { ...plan, instalments: [{ dueDate: to.endDate, amount: sum(plan.instalments) }] };
      // Two instalments that fall on one day there are asked together: each instalment has a day of its own.
      const onDays = new Map<number, number>();
      for (const i of plan.instalments) {
        const at = onDay(i.dueDate).getTime();
        onDays.set(at, round2((onDays.get(at) ?? 0) + i.amount));
      }
      return { ...plan, instalments: [...onDays].sort(([a], [b]) => a - b).map(([at, amount]) => ({ dueDate: new Date(at), amount })) };
    };
    // Written with its own dates: Mongoose would put today on the fees that are there already ("Last changed on").
    const now = new Date();
    await FeeStructure.bulkWrite(
      held.map((s) => {
        const own = ownCopy(s);
        const there = settle({
          items: own.items.map((i) => ({ ...i, dueDate: i.dueDate ? onDay(i.dueDate) : null })),
          plan: s.plan ? planThere(s.plan) : null,
          fullPay: own.fullPay ? { ...own.fullPay, lastDay: sameDayIn(own.fullPay.lastDay, from, to) } : null,
        });
        return {
          updateOne: {
            filter: { tenantId: school, academicYearId: to._id, classId: s.classId },
            update: { $setOnInsert: { ...there, updatedBy: null, copiedFrom: from._id, createdAt: now, updatedAt: now } },
            upsert: true,
            timestamps: false,
          },
        };
      })
    );
  }
}
