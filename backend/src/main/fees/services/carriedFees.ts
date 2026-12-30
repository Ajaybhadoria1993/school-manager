import type { Types } from "mongoose";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { RouteRider } from "../../transport/models/RouteRider";
import { BOUNCE_CHARGES, GIVEN_BACK } from "../constants";
import { FeeAccount, type IFeeAccount, type IFeeReview } from "../models/FeeAccount";
import { FeeStructure, type IFeeStructure } from "../models/FeeStructure";
import { amountFor, busLines, isSystemLine, linesOfPart, mergeLines, monthsOf, nameKeyOf, sortLines, splitBy, sumOf, wantedLines, type BusChoice, type Line, type StructureCalc } from "./accountCalc";
import { carriedConcession, dayOf, lineOf, newId, structureCalc, toDate, type FeeYear } from "./accountSync";
import { sameDayIn } from "./yearEnd";

/**
 * What one student has of their own goes on in the next session by itself (2026-12-30, the owner: "bus fees pehle se hai toh continue karo; kisi
 * bacche ki alag fees ya discount ho wahi rahe"): the bus fee, the fees written for them, their concession, and the days they pay the yearly fee
 * on. Everything but the bus fee waits for the school's word (`review`, services/feeConfirm.service.ts), and stays as it is until then.
 */

const ONE_OFF: ReadonlySet<string> = new Set([...Object.values(BOUNCE_CHARGES), GIVEN_BACK]);
/** The fees of an account that are asked every session: not a fine, the bus, an earlier due, what is paid once at admission, or a one-off. */
const goesOn = (l: Line) => !isSystemLine(l) && l.kind !== "admission" && !(l.kind === "own" && ONE_OFF.has(l.name));

type PlanDays = IFeeAccount["planDays"];

/** The class's fees with the yearly fee asked on the family's own days, when it has them: a day takes its part of whatever the fee is now. */
export function askedOf(structure: Pick<IFeeStructure, "items" | "plan"> | null | undefined, type: IFeeAccount["type"], planDays: PlanDays | undefined): StructureCalc {
  const calc = structureCalc(structure);
  if (!planDays?.length) return calc;
  const total = sumOf(calc.items.filter((i) => i.group === "yearly").map((i) => ({ amount: amountFor(i, type) })));
  if (total <= 0) return calc;
  const days = [...planDays].sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());
  const amounts = splitBy(total, days.map((d) => d.amount));
  return { ...calc, plan: { instalments: days.map((d, i) => ({ dueDate: dayOf(d.dueDate), amount: amounts[i] })) } };
}

const FIELDS = "studentId academicYearId classId type custom planDays discount lines bus settlement";
type Earlier = Pick<IFeeAccount, "studentId" | "academicYearId" | "classId" | "type" | "custom" | "planDays" | "discount" | "lines" | "bus" | "settlement">;
interface Joining {
  structure: IFeeStructure | undefined;
  type: IFeeAccount["type"];
  /** The class's own fees for this student, worked out as for anyone. */
  classLines: (asked: StructureCalc) => Line[];
  /** The day they got their place in the session. */
  joined: string;
  today: string;
}
/** What a new account starts with. */
export interface Came {
  lines: Line[];
  custom?: true;
  planDays?: PlanDays;
  discount?: NonNullable<IFeeAccount["discount"]>;
  bus?: NonNullable<IFeeAccount["bus"]>;
  review?: IFeeReview;
}

export class CarriedFees {
  private constructor(
    private readonly year: FeeYear,
    private readonly accounts: Map<string, { account: Earlier; from: FeeYear }>,
    /** The session just before this one: a bus fee comes only from there. */
    private readonly before: FeeYear | null,
    private readonly structures: Map<string, IFeeStructure>,
    private readonly busMonths: readonly string[],
    private readonly riders: ReadonlySet<string>
  ) {}

  /**
   * These students' last accounts before `year`: the last one says what they have now, so a concession the school took off does not come back
   * from the session before it.
   */
  static async before(school: Types.ObjectId, year: FeeYear, studentIds: Types.ObjectId[]): Promise<CarriedFees> {
    const none = new CarriedFees(year, new Map(), null, new Map(), [], new Set());
    if (studentIds.length === 0) return none;
    const years = await AcademicYear.find({ tenantId: school, startDate: { $lt: year.startDate } }).sort({ startDate: -1 }).select("name status startDate endDate").lean<FeeYear[]>();
    if (years.length === 0) return none;
    const at = new Map(years.map((y, i) => [y._id.toString(), i]));
    const held = await FeeAccount.find({ tenantId: school, studentId: { $in: studentIds }, academicYearId: { $in: years.map((y) => y._id) } }).select("studentId academicYearId").lean();
    const last = new Map<string, { id: Types.ObjectId; at: number }>();
    for (const a of held) {
      const place = at.get(a.academicYearId.toString())!;
      const now = last.get(a.studentId.toString());
      if (!now || place < now.at) last.set(a.studentId.toString(), { id: a._id, at: place });
    }
    const found = await FeeAccount.find({
      tenantId: school,
      _id: { $in: [...last.values()].map((x) => x.id) },
      settlement: null,
      $or: [{ custom: true }, { discount: { $ne: null } }, { bus: { $ne: null } }, { "planDays.0": { $exists: true } }],
    })
      .select(FIELDS)
      .lean<Earlier[]>();
    if (found.length === 0) return none;
    const accounts = new Map(found.map((account) => [account.studentId.toString(), { account, from: years[at.get(account.academicYearId.toString())!] }]));
    const own = found.filter((a) => a.custom);
    const riding = found.filter((a) => a.bus && a.academicYearId.equals(years[0]._id));
    const [structures, busMonths, riders] = await Promise.all([
      own.length > 0 ? FeeStructure.find({ tenantId: school, academicYearId: { $in: own.map((a) => a.academicYearId) }, classId: { $in: own.map((a) => a.classId) } }).lean<IFeeStructure[]>() : [],
      riding.length > 0 ? (FeeAccount.distinct("bus.months", { tenantId: school, academicYearId: years[0]._id }) as Promise<string[]>) : [],
      riding.length > 0 ? RouteRider.find({ tenantId: school, studentId: { $in: riding.map((a) => a.studentId) } }).select("studentId").lean() : [],
    ]);
    return new CarriedFees(year, accounts, years[0], new Map(structures.map((s) => [`${s.academicYearId}:${s.classId}`, s])), busMonths, new Set(riders.map((r) => r.studentId.toString())));
  }

  /** The same day of this session; the session's last day stays the last, and one that has passed when the session starts late is today. */
  private dayHere(day: Date, from: FeeYear, today: string): string {
    const there = day.getTime() === from.endDate.getTime() ? dayOf(this.year.endDate) : dayOf(sameDayIn(day, from, this.year));
    const last = dayOf(this.year.endDate);
    return there >= today ? there : today < last ? today : last;
  }

  /** What this student's new account starts with: the class's fees, or their own, and what else is theirs. */
  forStudent(studentId: string, who: Joining): Came {
    const earlier = this.accounts.get(studentId);
    const asked = (days?: PlanDays) => who.classLines(askedOf(who.structure, who.type, days));
    if (!earlier) return { lines: asked() };
    const { account, from } = earlier;
    const plan = account.custom ? this.ownDays(account, from) : (account.planDays ?? []);
    const planDays = (plan ?? []).map((d) => ({ dueDate: toDate(this.dayHere(d.dueDate, from, who.today)), amount: d.amount }));
    const custom = account.custom && plan === null;
    const lines = custom ? this.ownLines(account, from, who.today) : asked(planDays);

    const came: Came = { lines, ...(custom ? { custom: true as const } : {}), ...(planDays.length > 0 ? { planDays } : {}) };
    const discount = this.concession(account, from, who, lines, custom);
    if (discount) came.discount = discount;
    if (custom || discount || planDays.length > 0) came.review = { from: from.name, state: "waiting", by: null, at: null };
    const bus = account.bus && this.before && account.academicYearId.equals(this.before._id) ? this.busChoice(studentId, account.bus, from, who) : null;
    if (bus) {
      came.bus = { way: bus.way, amount: bus.amount, months: bus.way === "months" ? bus.months : [], dueDate: bus.way === "year" ? toDate(bus.dueDate) : null, by: account.bus!.by, at: account.bus!.at };
      came.lines = busLines(came.lines, new Map(), bus, this.session, who.joined, newId).lines.map((l) => (l.kind === "bus" && l.dueDate < who.today ? { ...l, dueDate: who.today } : l));
    }
    return came;
  }

  private get session() {
    return { startDate: dayOf(this.year.startDate), endDate: dayOf(this.year.endDate) };
  }

  /**
   * The days of a family that paid the class's own fees, only on days of its own; null when the fees themselves were the student's. None (an
   * empty list) when the days were the class's too.
   */
  private ownDays(account: Earlier, from: FeeYear): PlanDays | null {
    const structure = this.structures.get(`${account.academicYearId}:${account.classId}`);
    const lines = account.lines.map(lineOf).filter(goesOn);
    if (!structure || lines.length === 0) return null;
    const session = { startDate: dayOf(from.startDate), endDate: dayOf(from.endDate) };
    const wanted = wantedLines(structureCalc(structure), { type: account.type, ...session, admissionDate: session.startDate }, lines.filter((l) => l.optional)).filter((w) => w.kind !== "admission");
    const split = <T extends Pick<Line, "kind" | "name" | "amount" | "dueDate">>(all: T[]) => ({
      yearly: all.filter((l) => l.kind === "yearly"),
      rest: all.filter((l) => l.kind !== "yearly").map((l) => `${nameKeyOf(l.name)}|${l.amount}`).sort().join("\n"),
    });
    const [has, asks] = [split(lines), split(wanted)];
    if (has.yearly.length === 0 || sumOf(has.yearly) !== sumOf(asks.yearly) || has.rest !== asks.rest) return null;
    const days = (rows: { dueDate: string; amount: number }[]) => rows.map((r) => `${r.dueDate}|${r.amount}`).sort().join("\n");
    if (days(has.yearly) === days(asks.yearly)) return [];
    const onDay = new Map<string, number>();
    for (const l of has.yearly) onDay.set(l.dueDate, sumOf([{ amount: onDay.get(l.dueDate) ?? 0 }, l]));
    return [...onDay].sort(([a], [b]) => a.localeCompare(b)).map(([d, amount]) => ({ dueDate: toDate(d), amount }));
  }

  /** The fees written for the student, the same amounts on the same days of this session. None: they were asked nothing, and are asked nothing. */
  private ownLines(account: Earlier, from: FeeYear, today: string): Line[] {
    const lines = account.lines.map(lineOf).filter(goesOn);
    return sortLines(lines.map((l): Line => ({ id: newId(), kind: l.kind, itemId: null, name: l.name, dueDate: this.dayHere(toDate(l.dueDate), from, today), amount: l.amount, optional: l.optional, since: today })));
  }

  private concession(account: Earlier, from: FeeYear, who: Joining, lines: Line[], custom: boolean) {
    const old = account.discount;
    if (!old) return null;
    // On fees that are the student's own its parts stay as they were; on the class's fees each takes its part of what the class asks now.
    const here = custom ? { ...old, on: "total" as const, of: null, from: from.name } : carriedConcession(old, who.structure, who.type, from.name);
    // One that was only on a fee asked once (the admission fee) has nothing here to be taken off.
    const nothingToTake = lines.length > 0 && !!here?.parts?.length && here.parts.every((p) => linesOfPart(lines, p.key).length === 0);
    return nothingToTake ? null : here;
  }

  /**
   * The bus fee here: the same amount for the same months of the year. One who started in the middle of the session rides from the first month
   * now, but not in a month nobody in the school was charged for (the holidays). Null for one who had stopped before the others and is on no
   * route, and for months before they had a place in this session.
   */
  private busChoice(studentId: string, old: NonNullable<IFeeAccount["bus"]>, from: FeeYear, who: Joining): BusChoice | null {
    if (old.way === "year") return { way: "year", amount: old.amount, dueDate: this.dayHere(old.dueDate ?? from.startDate, from, who.today) };
    const months = [...old.months].sort();
    if (months.length === 0) return null;
    const lastOfAll = [...this.busMonths].sort().pop() ?? "";
    if (months[months.length - 1] < lastOfAll && !this.riders.has(studentId)) return null;
    const missed = this.busMonths.filter((m) => m < months[0]);
    const ofYear = new Set([...months, ...missed].map((m) => m.slice(5, 7)));
    const here = monthsOf(this.session).filter((m) => ofYear.has(m.slice(5, 7)) && m >= who.joined.slice(0, 7));
    return here.length > 0 ? { way: "months", amount: old.amount, months: here } : null;
  }
}

/** The fees a new account asks, from what the class asks. */
export const freshLines = (asked: StructureCalc, who: Parameters<typeof wantedLines>[1], ctx: { today: string; since: string }) =>
  mergeLines([], wantedLines(asked, who, []), { money: new Map(), today: ctx.today, since: ctx.since, newId });
