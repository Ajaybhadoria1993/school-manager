import { Types } from "mongoose";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { Enrolment } from "../../students/models/Enrolment";
import { Student } from "../../students/models/Student";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { FeeAccount, type IFeeAccount, type IFeeLine, type IFeeMove, type IFeePayment, type IFeeRefund } from "../models/FeeAccount";
import { FeeStructure, type IFeeStructure } from "../models/FeeStructure";
import { oldAmountOf } from "../constants";
import { advanceAfterSync } from "./advance";
import { duesAfterSync } from "./dues";
import { finesAfterSync } from "./fines";
import { mergeLines, moneyOf, purseOf, sumOf, wantedLines, withMoved, yearlyKeyOf, YEARLY_ALL, type GivenBack, type Line, type Money, type Receipt, type StructureCalc } from "./accountCalc";

/**
 * Keeps the running year's student accounts in step with the classes' fees (docs/fees.md). Done when the fees are read and around every change
 * of a class's fees, never for a year that is over. An account is made for every student with a class that year; a student who left, and a
 * student whose fees the school wrote itself, are left as they are.
 */
export const dayOf = (d: Date) => d.toISOString().slice(0, 10);
export const toDate = (day: string) => new Date(`${day}T00:00:00.000Z`);
const INDIA_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });
/** The calendar day in India of a moment (a record's time of writing). */
export const indiaDayOf = (d: Date) => INDIA_DAY.format(d);
export const newId = () => new Types.ObjectId().toString();

export interface FeeYear {
  _id: Types.ObjectId;
  name: string;
  status: "pending" | "active" | "closed";
  startDate: Date;
  endDate: Date;
}

export const runningYear = (school: Types.ObjectId): Promise<FeeYear | null> =>
  AcademicYear.findOne({ tenantId: school, status: "active" }).select("name status startDate endDate").lean<FeeYear>();

export const lineOf = (l: IFeeLine): Line => ({
  id: l._id.toString(),
  kind: l.kind,
  itemId: l.itemId ? l.itemId.toString() : null,
  name: l.name,
  dueDate: dayOf(l.dueDate),
  amount: l.amount,
  optional: !!l.optional,
  since: dayOf(l.since),
  ...(l.manual ? { manual: true, ...(l.addedBy ? { addedBy: l.addedBy } : {}) } : {}),
  ...(l.key ? { key: l.key } : {}),
});

export const storedLine = (l: Line): IFeeLine => ({
  _id: new Types.ObjectId(l.id),
  kind: l.kind,
  itemId: l.itemId ? new Types.ObjectId(l.itemId) : null,
  name: l.name,
  dueDate: toDate(l.dueDate),
  amount: l.amount,
  optional: l.optional,
  since: toDate(l.since),
  ...(l.manual ? { manual: true, ...(l.addedBy ? { addedBy: l.addedBy } : {}) } : {}),
  ...(l.key ? { key: l.key } : {}),
});

/** The money an account's receipts put on each fee, and what its session moved into a later one (`moves`, services/dues.ts). */
export const moneyFor = (payments: readonly IFeePayment[], moves: readonly IFeeMove[] = []): Money =>
  withMoved(
    moneyOf(
      payments.map((p) => ({
        status: p.cancelled ? ("cancelled" as const) : ("valid" as const),
        allocations: p.allocations.map((a) => ({ lineId: a.lineId.toString(), amount: a.amount, off: a.off ?? 0 })),
      }))
    ),
    moves.map((m) => ({ allocations: m.allocations.map((a) => ({ lineId: a.lineId.toString(), amount: a.amount })) }))
  );

/** The money on an account's fees: its receipts' and what it moved into a later session. */
export const moneyOfAccount = (account: Pick<IFeeAccount, "payments"> & Partial<Pick<IFeeAccount, "moves">>): Money => moneyFor(account.payments, account.moves ?? []);

export const receiptsOf = (payments: readonly IFeePayment[]): Receipt[] =>
  payments.map((p) => ({
    id: p._id.toString(),
    amount: p.amount,
    status: p.cancelled ? "cancelled" : "valid",
    pending: p.clearance?.status === "pending",
    allocations: p.allocations.map((a) => ({ lineId: a.lineId.toString(), amount: a.amount, off: a.off ?? 0 })),
  }));

export const givenBackOf = (refunds: readonly IFeeRefund[]): GivenBack[] =>
  refunds.map((r) => ({ amount: r.amount, fromAdvance: r.fromAdvance ?? 0, status: r.cancelled ? "cancelled" : "valid" }));

export const purseOfAccount = (account: Pick<IFeeAccount, "payments" | "refunds">) => purseOf(receiptsOf(account.payments), givenBackOf(account.refunds));

export const structureCalc = (s: Pick<IFeeStructure, "items" | "plan"> | null | undefined): StructureCalc => ({
  items: (s?.items ?? []).map((i) => ({ id: i._id.toString(), name: i.name, group: i.group, amount: i.amount, oldAmount: oldAmountOf(i), dueDate: i.dueDate ? dayOf(i.dueDate) : null, optional: !!i.optional })),
  plan: s?.plan ? { instalments: s.plan.instalments.map((i) => ({ dueDate: dayOf(i.dueDate), amount: i.amount })) } : null,
});

/** The class's yearly fees at this student's amounts (new or old): the yearly heads of a concession (services/accountCalc.ts concessionHeads). */
export const yearlyItemsOf = (structure: Pick<IFeeStructure, "items"> | null | undefined, type: IFeeAccount["type"]) =>
  (structure?.items ?? []).filter((i) => i.group === "yearly" && !i.optional).map((i) => ({ name: i.name, amount: type === "old" ? oldAmountOf(i) : i.amount }));

type Concession = NonNullable<IFeeAccount["discount"]>;

/**
 * A student's concession of an earlier session, for the new one (2026-12-27, owner: it goes on by itself until the school takes it off): on
 * the fees of the same names; a yearly fee takes its part of the new yearly fee. A percent of what was left becomes a percent of the whole.
 * Nothing when none of its fees is in the new session's class fees.
 */
export function carriedConcession(old: Concession, structure: Pick<IFeeStructure, "items"> | null | undefined, type: IFeeAccount["type"], fromYear: string): Concession | null {
  const items = yearlyItemsOf(structure, type).filter((i) => i.amount > 0);
  const sum = items.reduce((s, i) => s + i.amount, 0);
  const parts = old.parts?.flatMap((p) => {
    if (!p.key.startsWith("yearly:")) return [{ ...p }];
    if (p.key === YEARLY_ALL) return [{ ...p, share: 1 }];
    const item = items.find((i) => yearlyKeyOf(i.name) === p.key);
    return item ? [{ ...p, name: item.name, share: items.length > 1 && sum > 0 ? item.amount / sum : 1 }] : [];
  });
  if (old.parts && old.parts.length > 0 && (!parts || parts.length === 0)) return null;
  const value = old.mode === "amount" && parts && parts.length > 0 ? sumOf(parts.map((p) => ({ amount: p.value }))) : old.value;
  return { mode: old.mode, value, on: "total", of: null, ...(parts && parts.length > 0 ? { parts } : {}), from: fromYear, reason: old.reason, by: old.by, at: old.at };
}

/** The last concession each of these students had in an earlier session, with that session's name. */
async function earlierConcessions(school: Types.ObjectId, year: FeeYear, studentIds: Types.ObjectId[]): Promise<Map<string, { discount: Concession; yearName: string }>> {
  if (studentIds.length === 0) return new Map();
  const held = await FeeAccount.find({ tenantId: school, studentId: { $in: studentIds }, academicYearId: { $ne: year._id }, discount: { $ne: null } })
    .select("studentId academicYearId discount")
    .lean<Pick<IFeeAccount, "studentId" | "academicYearId" | "discount">[]>();
  if (held.length === 0) return new Map();
  const years = await AcademicYear.find({ tenantId: school, _id: { $in: held.map((a) => a.academicYearId) }, startDate: { $lt: year.startDate } }).select("name startDate").lean();
  const yearOf = new Map(years.map((y) => [y._id.toString(), y]));
  const out = new Map<string, { discount: Concession; yearName: string; start: number }>();
  for (const a of held) {
    const y = yearOf.get(a.academicYearId.toString());
    if (!y || !a.discount) continue;
    const now = out.get(a.studentId.toString());
    if (!now || y.startDate.getTime() > now.start) out.set(a.studentId.toString(), { discount: a.discount, yearName: y.name, start: y.startDate.getTime() });
  }
  return out;
}

const same = (a: Line[], b: Line[]) => a.length === b.length && a.every((line, i) => JSON.stringify(line) === JSON.stringify(b[i]));

/** Students who were in a class in a year that is over: they are old students, not new ones. */
async function fromEarlierYears(school: Types.ObjectId, studentIds: Types.ObjectId[]): Promise<Set<string>> {
  const closed = await AcademicYear.find({ tenantId: school, status: "closed" }).select("_id").lean();
  if (closed.length === 0) return new Set();
  const found = await Enrolment.find({ tenantId: school, studentId: { $in: studentIds }, academicYearId: { $in: closed.map((y) => y._id) } }).select("studentId").lean();
  return new Set(found.map((e) => e.studentId.toString()));
}

export interface SyncOnly {
  classIds?: Types.ObjectId[];
  studentIds?: Types.ObjectId[];
}

export async function syncAccounts(school: Types.ObjectId, year: FeeYear, only: SyncOnly = {}): Promise<void> {
  if (year.status !== "active") return;
  const enrolments = await Enrolment.find({
    tenantId: school,
    academicYearId: year._id,
    ...(only.classIds ? { classId: { $in: only.classIds } } : {}),
    ...(only.studentIds ? { studentId: { $in: only.studentIds } } : {}),
  })
    .select("studentId classId enrolledAt studentType")
    .lean();
  if (enrolments.length === 0) return;
  const ids = enrolments.map((e) => e.studentId);
  const [students, structures, accounts] = await Promise.all([
    Student.find({ tenantId: school, _id: { $in: ids } }).select("status admissionDate").lean(),
    FeeStructure.find({ tenantId: school, academicYearId: year._id }).lean(),
    FeeAccount.find({ tenantId: school, academicYearId: year._id, studentId: { $in: ids } })
      .select("studentId classId type custom lines payments.cancelled payments.allocations moves.allocations __v")
      .lean<(IFeeAccount & { __v: number })[]>(),
  ]);
  const studentOf = new Map(students.map((s) => [s._id.toString(), s]));
  const structureOf = new Map(structures.map((s) => [s.classId.toString(), s]));
  const accountOf = new Map(accounts.map((a) => [a.studentId.toString(), a]));
  const missing = enrolments.filter((e) => !accountOf.has(e.studentId.toString()));
  const [old, concessions] =
    missing.length > 0
      ? await Promise.all([fromEarlierYears(school, missing.map((e) => e.studentId)), earlierConcessions(school, year, missing.map((e) => e.studentId))])
      : [new Set<string>(), new Map<string, { discount: Concession; yearName: string }>()];

  const today = todayInIndia();
  const session = { startDate: dayOf(year.startDate), endDate: dayOf(year.endDate) };
  const inserts: object[] = [];
  const writes: Parameters<typeof FeeAccount.bulkWrite>[0] = [];

  for (const enrolment of enrolments) {
    const id = enrolment.studentId.toString();
    const student = studentOf.get(id);
    if (!student) continue;
    const account = accountOf.get(id);
    const moved = !!account && account.classId.toString() !== enrolment.classId.toString();
    const update = (set: object) =>
      writes.push({ updateOne: { filter: { _id: account!._id, tenantId: school, __v: account!.__v }, update: { $set: set, $inc: { __v: 1 } } } });
    if (account && (account.custom || student.status !== "active")) {
      if (moved) update({ classId: enrolment.classId });
      continue;
    }
    const structure = structureOf.get(enrolment.classId.toString());
    // The account's own once it is there; else old for a student of an earlier year, else what the school said while adding them.
    const type = account?.type ?? (old.has(id) ? "old" : (enrolment.studentType ?? "new"));
    const existing = account?.lines.map(lineOf) ?? [];
    const chosen = existing.filter((l) => l.optional);
    const wanted = wantedLines(structureCalc(structure), { type, ...session, admissionDate: dayOf(student.admissionDate) }, chosen);
    const written = structure?.updatedAt ? indiaDayOf(structure.updatedAt) : "";
    const joined = indiaDayOf(enrolment.enrolledAt);
    const since = written > joined ? written : joined;
    const lines = mergeLines(existing, wanted, { money: account ? moneyOfAccount(account) : new Map(), today, since, newId });
    if (!account) {
      const earlier = concessions.get(id);
      const discount = earlier ? carriedConcession(earlier.discount, structure, type, earlier.yearName) : null;
      inserts.push({ tenantId: school, academicYearId: year._id, studentId: enrolment.studentId, classId: enrolment.classId, type, lines: lines.map(storedLine), ...(discount ? { discount } : {}) });
    }
    else if (moved || !same(existing, lines)) update({ classId: enrolment.classId, lines: lines.map(storedLine) });
  }

  // Someone else may make the same account at the same moment: the unique index keeps one.
  if (inserts.length > 0) {
    await FeeAccount.insertMany(inserts, { ordered: false }).catch((err: { code?: number; writeErrors?: { code?: number; err?: { code?: number } }[] }) => {
      const errors = err.writeErrors ?? [];
      const onlyDuplicates = err.code === 11000 || (errors.length > 0 && errors.every((e) => (e.code ?? e.err?.code) === 11000));
      if (!onlyDuplicates) throw err;
    });
  }
  // An account changed since it was read (a receipt taken just now) is left; the next read brings it in step.
  if (writes.length > 0) await FeeAccount.bulkWrite(writes);
  // An advance goes on the fees just added, and an earlier year's advance comes into this year (only functions cross between the two files).
  await finesAfterSync(school, year, enrolments.map((e) => e.studentId));
  await advanceAfterSync(school, year, enrolments.map((e) => e.studentId));
  // What earlier sessions left unpaid moves in (services/dues.ts): every student on a read of the whole school (so a first read of the new
  // year that stopped halfway is finished by the next), the students asked for by name (one student's page, a payment), and an account made
  // just now by a change of one class's fees.
  const owingFrom = only.classIds && !only.studentIds ? missing : enrolments;
  await duesAfterSync(school, year, owingFrom.map((e) => e.studentId));
}

/** Before a year is closed: every student of it has an account, so what they owe is not lost with the year. */
export async function syncRunningYear(school: Types.ObjectId): Promise<void> {
  const year = await runningYear(school);
  if (year) await syncAccounts(school, year);
}
