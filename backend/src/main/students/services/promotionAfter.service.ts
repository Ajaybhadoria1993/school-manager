import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { AcademicYear, type IAcademicYear } from "../../academics/models/AcademicYear";
import { classInactive } from "../../academics/services/guards";
import { sectionedName } from "../../academics/sectionName";
import { Exam } from "../../exams/models/Exam";
import { LIVE } from "../../exams/services/live";
import { FeeLeavingService } from "../../fees/services/leaving.service";
import { choosesAnew, forgetChoices } from "../../subjects/services/choicesYear";
import { classAbove, needsStream, type ClassAbove } from "../classNumber";
import { DEFAULT_PASS_PERCENT } from "../constants";
import { Enrolment, type IEnrolment } from "../models/Enrolment";
import { PromotionBatch, type IPromotionBatch, type IPromotionEntry } from "../models/PromotionBatch";
import { Student } from "../models/Student";
import type { BringBackInput, LateResultsInput, PromoteWaitingInput, ResolveResultInput } from "../schemas/students.schemas";
import type { Actor } from "./actor";
import { PROMOTION_NOT_FOUND, TRIES } from "./promotion.service";
import { examsOf, noStayDto } from "./promotionDto";
import { Shares, atOf, blockedBy, choiceOf, placeIn, targetOf, targetsOf, type ClassChoice, type PromotionTarget, type Targets } from "./promotionPlaces";
import { noStayAsked, passRule, readExam, verdictOf, type PassRule } from "./promotionResult";
import { fitClasses, fitSections } from "./seatRaise";
import { StudentStatusService } from "./status.service";
import { StudentService } from "./student.service";

/** A student who is still in last year's class, and where they can go. */
export interface PendingResultDto {
  batchId: string;
  studentId: string;
  name: string;
  admissionNumber: string;
  classId: string;
  className: string;
  sectionName: string | null;
  sectionCount: number;
  /** The class suggested, with its id; null when it has to be chosen, or there is none. */
  nextClassName: string | null;
  nextClassId: string | null;
  /** The class suggested is the one chosen for them on the list that was not approved in time. */
  planned: boolean;
  choices: ClassChoice[];
  blocked: string | null;
  percent: number | null;
  /** The subjects they failed in the exam that was read; `incomplete`: a subject has no marks yet. */
  failed: string[];
  incomplete: boolean;
  /**
   * Why they do not go up with the whole class: their result says stay, or the list that was not approved in time said Stay or Leave.
   * Null for everybody else. The school may still promote them, one by one or by saying so.
   */
  held: "failed" | "stay" | "leave" | null;
}

/** Stays in last year's class this year: it can be taken back while the year runs. */
export interface StayedDto {
  batchId: string;
  studentId: string;
  name: string;
  admissionNumber: string;
  className: string;
  percent: number | null;
  failed: string[];
}

/** The students who are still in the class they were in last year: their result had not come, or nobody had promoted them. */
export interface PendingResultsDto {
  year: { id: string; name: string } | null;
  items: PendingResultDto[];
  /** Those who stay, by the list or because Stay was pressed since; and one who was promoted and is in last year's class again. */
  stayed: StayedDto[];
  /** How many went up, by the list or since (`moved` has their names). */
  promoted: number;
  /** Students in a class of this year who have no roll number. */
  withoutRoll: number;
  /** Last year, its exams to read a late result from, the one last read, and what a pass needs. */
  fromYear: { id: string; name: string } | null;
  exams: { id: string; name: string }[];
  resultExam: { id: string; name: string } | null;
  passPercent: number;
  noStayUpTo: ClassChoice | null;
}

/** One who went up: where from, and where they are now. */
export interface MovedDto {
  studentId: string;
  name: string;
  admissionNumber: string;
  from: { classId: string; className: string };
  now: { classId: string; className: string; sectionName: string | null; sectionCount: number };
}

const ALREADY_IN = (name: string) => ApiError.conflict(`${name}'s result is already in.`, "RESULT_ALREADY_IN");
const NOT_WAITING = () => ApiError.notFound("That student isn't waiting for a result on this list.", "STUDENT_NOT_IN_PROMOTION");
const CLASS_NEEDED = (path: "classId" | "toClassId", message: string) => ApiError.badRequest(message, "CLASS_CHOICE_NEEDED", [{ path, message }]);
const YEAR_OVER = (what: string) => ApiError.conflict(`That academic year is over, so ${what}.`, "PROMOTION_NOT_APPLIED");

/** Waits to be promoted: the list left them for later, the year started without a decision, or a decision was taken back. */
const waits = (e: IPromotionEntry) => e.resolution === "waiting" || (e.outcome === "pending" && !e.resolution);
/** Stays in the class this year, by the list or by what was pressed since. */
const stays = (e: IPromotionEntry) => e.resolution === "failed" || (e.outcome === "retain" && !e.resolution);
/** Went up (or passed out), with the list or since. */
const wentUp = (e: IPromotionEntry) => e.resolution === "passed" || (e.outcome === "promote" && !e.resolution);

type Place = Pick<IEnrolment, "studentId" | "classId" | "sectionId" | "rollNumber">;
type Year = Pick<IAcademicYear, "_id" | "name">;
type Resolution = NonNullable<IPromotionEntry["resolution"]>;
/** Where a student was sent. */
type Moved = { className: string; classId: string; sectionId: string | null };
type Way = ClassAbove<Targets[number]> & { planned: boolean };
/** Who moves students, in which year, and the classes and sections it has. */
interface Mover {
  tenantId: string;
  actor: Actor;
  yearId: Types.ObjectId;
  targets: Targets;
  shares: Shares;
}

/** A student who waits, with the class they are in and the way up from it. */
interface Waiting {
  e: IPromotionEntry;
  target: PromotionTarget;
  sectionId: Types.ObjectId | null;
  way: Way;
  held: PendingResultDto["held"];
}

/** The year that runs with the list it started with, and where everybody is now. */
interface Started {
  school: Types.ObjectId;
  year: Year;
  batch: IPromotionBatch;
  targets: Targets;
  places: Place[];
  placeOf: Map<string, Place>;
}

/** Where one who waits goes when they pass: the class chosen for them on a list that was not approved in time, else the one above theirs. */
function wayUp(targets: Targets, e: IPromotionEntry, classId: { toString(): string }): Way {
  const above = classAbove(targets, atOf(targets, classId));
  const chosen = e.plan && (e.plan.outcome === "promote" || e.plan.outcome === "pending") ? targetOf(targets, e.plan.classId) : undefined;
  if (above.last || !chosen || chosen.classId === classId.toString() || needsStream(chosen.className)) return { ...above, planned: false };
  // Another class than those above: it can still be changed to the usual one.
  const usual = above.next && !above.choices.includes(above.next) ? [above.next, ...above.choices] : above.choices;
  const choices = chosen === above.next || above.choices.includes(chosen) ? above.choices : [chosen, ...usual];
  return { next: chosen, choices, last: false, planned: true };
}

/** Why one who waits is not sent up with the whole class. */
function heldBack(e: IPromotionEntry, rule: PassRule, last: boolean): PendingResultDto["held"] {
  if (e.plan?.outcome === "retain") return "stay";
  if (e.plan?.outcome === "leave" && !last) return "leave";
  return e.plan?.outcome !== "promote" && verdictOf(e, rule) === "stay" ? "failed" : null;
}

/** Sending up and passing out are not taken for each other: a class above may have been opened or closed since the screen was read. */
function asAsked(className: string, isLast: boolean, passedOut: boolean | undefined): void {
  if (isLast && !passedOut) throw ApiError.conflict(`${className} is the last class, so nobody can be promoted from it. Reload the page and press Passed.`, "LAST_CLASS");
  if (!isLast && passedOut) throw ApiError.conflict(`${className} is no longer the last class. Reload the page and promote the students.`, "NOT_LAST_CLASS");
}

const students = (n: number) => (n === 1 ? "1 student" : `${n} students`);

/**
 * Promotion once the next year runs: the students who still wait in last year's class (their result had not come, nobody had promoted
 * them, or the list was not approved in time) are promoted one by one or a class at a time, or stay; a decision made by mistake is taken
 * back, Stay as well as a promotion, and whoever it was about waits again. What the list says about a student (`entries`) is claimed
 * before anything else is changed, as it was read, so of two people who press at once only one does it.
 */
export class PromotionAfterService {
  /** The year that runs, and the list it started with (null: it started with none). */
  private static async started(school: Types.ObjectId): Promise<{ year: Year | null; now: Started | null }> {
    const year = await AcademicYear.findOne({ tenantId: school, status: "active" }).select("name").lean();
    const batch = year && (await PromotionBatch.findOne({ tenantId: school, toAcademicYearId: year._id, status: "applied" }).lean());
    if (!year || !batch) return { year, now: null };
    const [targets, places] = await Promise.all([
      targetsOf(school, year._id),
      Enrolment.find({ tenantId: school, academicYearId: year._id, status: "active" }).select("studentId classId sectionId rollNumber").lean(),
    ]);
    return { year, now: { school, year, batch, targets, places, placeOf: new Map(places.map((p) => [p.studentId.toString(), p])) } };
  }

  /** Those of these who are in the school and still in last year's class: one moved to another class since is past it. */
  private static async inOldClass(now: Started, entries: IPromotionEntry[]): Promise<IPromotionEntry[]> {
    const there = entries.filter((e) => now.placeOf.get(e.studentId.toString())?.classId.equals(e.fromClassId));
    if (there.length === 0) return [];
    const active = await Student.find({ tenantId: now.school, _id: { $in: there.map((e) => e.studentId) }, status: "active" }).select("_id").lean();
    const here = new Set(active.map((s) => s._id.toString()));
    return there.filter((e) => here.has(e.studentId.toString()));
  }

  private static async waiting(now: Started): Promise<Waiting[]> {
    const rule = passRule(now.targets, now.batch);
    return (await PromotionAfterService.inOldClass(now, now.batch.entries.filter(waits))).flatMap((e) => {
      const place = now.placeOf.get(e.studentId.toString())!;
      const target = targetOf(now.targets, place.classId);
      if (!target) return [];
      const way = wayUp(now.targets, e, place.classId);
      return [{ e, target, sectionId: place.sectionId ?? null, way, held: heldBack(e, rule, way.last) }];
    });
  }

  /** The students of the running year who wait, those who stay, and what the promotion page needs beside them. */
  static async pending(tenantId: string): Promise<PendingResultsDto> {
    const school = new Types.ObjectId(tenantId);
    const { year, now } = await PromotionAfterService.started(school);
    const named = (y: Year) => ({ id: y._id.toString(), name: y.name });
    if (!now) {
      return { year: year && named(year), items: [], stayed: [], promoted: 0, withoutRoll: 0, fromYear: null, exams: [], resultExam: null, passPercent: DEFAULT_PASS_PERCENT, noStayUpTo: null };
    }
    const { batch, targets } = now;
    const [waiting, staying, from, exams] = await Promise.all([
      PromotionAfterService.waiting(now),
      PromotionAfterService.inOldClass(now, batch.entries.filter((e) => stays(e) || wentUp(e))),
      AcademicYear.findOne({ _id: batch.academicYearId, tenantId: school }).select("name").lean(),
      examsOf(school, batch.academicYearId),
    ]);
    const batchId = batch._id.toString();
    return {
      year: named(now.year),
      items: waiting.map(({ e, target, sectionId, way, held }) => ({
        batchId,
        studentId: e.studentId.toString(),
        name: e.name,
        admissionNumber: e.admissionNumber,
        classId: target.classId,
        className: target.className,
        sectionName: target.sections.find((s) => s.id === sectionId?.toString())?.name ?? null,
        sectionCount: target.sections.length,
        nextClassName: way.next?.className ?? null,
        nextClassId: way.next?.classId ?? null,
        planned: way.planned,
        choices: way.choices.map(choiceOf),
        blocked: blockedBy(way.withoutStreams),
        percent: e.percent ?? null,
        failed: [...(e.failedSubjects ?? [])],
        incomplete: !!e.incomplete,
        held,
      })),
      stayed: staying.map((e) => ({ batchId, studentId: e.studentId.toString(), name: e.name, admissionNumber: e.admissionNumber, className: e.fromClassName, percent: e.percent ?? null, failed: [...(e.failedSubjects ?? [])] })),
      promoted: PromotionAfterService.up(now).length,
      withoutRoll: now.places.filter((p) => p.rollNumber == null && targetOf(targets, p.classId)).length,
      fromYear: from && named(from),
      exams,
      resultExam: batch.resultExam ? { id: batch.resultExam.examId.toString(), name: batch.resultExam.name } : null,
      passPercent: batch.passPercent ?? DEFAULT_PASS_PERCENT,
      noStayUpTo: noStayDto(targets, batch),
    };
  }

  /** Those who went up and are in the school, in another class than last year's. */
  private static up(now: Started): { e: IPromotionEntry; place: Place }[] {
    return now.batch.entries.filter(wentUp).flatMap((e) => {
      const place = now.placeOf.get(e.studentId.toString());
      return place && !place.classId.equals(e.fromClassId) ? [{ e, place }] : [];
    });
  }

  /** How many students wait to be promoted, for the dashboard: nothing but the lines of the list and their places is read. */
  static async waitingCount(tenantId: string): Promise<number> {
    const school = new Types.ObjectId(tenantId);
    const year = await AcademicYear.findOne({ tenantId: school, status: "active" }).select("_id").lean();
    const batch =
      year &&
      (await PromotionBatch.findOne({ tenantId: school, toAcademicYearId: year._id, status: "applied" }).select("entries.studentId entries.fromClassId entries.outcome entries.resolution").lean());
    const waiting = (batch?.entries ?? []).filter(waits);
    if (!year || waiting.length === 0) return 0;
    const places = await Enrolment.find({ tenantId: school, academicYearId: year._id, status: "active", studentId: { $in: waiting.map((e) => e.studentId) } }).select("studentId classId").lean();
    const placeOf = new Map(places.map((p) => [p.studentId.toString(), p.classId]));
    return waiting.filter((e) => placeOf.get(e.studentId.toString())?.equals(e.fromClassId)).length;
  }

  /**
   * Those who wait and may not be in the school at all: in the last class, where whoever passed has left, or marked Leave on a list that was
   * not approved in time. Their parents are not reminded of the new year's fees until the result is in (`FeeReminderJob`).
   */
  static async maybeGone(tenantId: string): Promise<Set<string>> {
    const { now } = await PromotionAfterService.started(new Types.ObjectId(tenantId));
    const waiting = now ? await PromotionAfterService.waiting(now) : [];
    return new Set(waiting.filter((w) => w.way.last || w.held === "leave").map((w) => w.e.studentId.toString()));
  }

  /** Those who went up, by the list or since: who may be brought back. */
  static async moved(tenantId: string): Promise<{ items: MovedDto[] }> {
    const { now } = await PromotionAfterService.started(new Types.ObjectId(tenantId));
    if (!now) return { items: [] };
    const items = PromotionAfterService.up(now).map(({ e, place }) => {
      const target = targetOf(now.targets, place.classId);
      return {
        studentId: e.studentId.toString(),
        name: e.name,
        admissionNumber: e.admissionNumber,
        from: { classId: e.fromClassId.toString(), className: e.fromClassName },
        now: {
          classId: place.classId.toString(),
          className: target?.className ?? "Another class",
          sectionName: target?.sections.find((s) => s.id === place.sectionId?.toString())?.name ?? null,
          sectionCount: target?.sections.length ?? 0,
        },
      };
    });
    return { items };
  }

  /**
   * Writes what was decided about a student, only on their line as it was read: false when somebody else was quicker. `extra`: what else is
   * written on the line (the percent that came with it).
   */
  private static async claim(batch: Pick<IPromotionBatch, "_id" | "tenantId">, e: IPromotionEntry, resolution: Resolution, extra: Partial<IPromotionEntry> = {}): Promise<boolean> {
    const set = Object.fromEntries(Object.entries({ ...extra, resolution }).map(([key, value]) => [`entries.$.${key}`, value]));
    const { modifiedCount } = await PromotionBatch.updateOne(
      { _id: batch._id, tenantId: batch.tenantId, status: "applied", entries: { $elemMatch: { studentId: e.studentId, outcome: e.outcome, resolution: e.resolution ?? null } } },
      { $set: set, $inc: { __v: 1 } }
    );
    return modifiedCount > 0;
  }

  /** What followed a claim failed: the line is as it was. */
  private static async unclaim(batch: Pick<IPromotionBatch, "_id" | "tenantId">, e: IPromotionEntry, resolution: Resolution): Promise<void> {
    const was = { resolution: e.resolution ?? null, percent: e.percent ?? null, failedSubjects: e.failedSubjects ?? [], incomplete: !!e.incomplete, resultFrom: e.resultFrom ?? null };
    await PromotionBatch.updateOne(
      { _id: batch._id, tenantId: batch.tenantId, entries: { $elemMatch: { studentId: e.studentId, resolution } } },
      { $set: Object.fromEntries(Object.entries(was).map(([key, value]) => [`entries.$.${key}`, value])), $inc: { __v: 1 } }
    );
  }

  /** The students of each section of a class now, without those who are only there until they are promoted. */
  private static async sharesIn(school: Types.ObjectId, yearId: Types.ObjectId, classId: string, waiting: ReadonlySet<string> = new Set()): Promise<Shares> {
    const shares = new Shares();
    const places = await Enrolment.find({ tenantId: school, academicYearId: yearId, classId, status: "active", sectionId: { $ne: null } }).select("studentId sectionId").lean();
    for (const p of places) if (!waiting.has(p.studentId.toString())) shares.put(p.sectionId!);
    return shares;
  }

  /**
   * Moves a student from the class they are in (`from`, by name) to another one of this year: the section with the name of theirs, else the
   * emptiest. Seats follow (`fit`), they never stop it. In another stream they choose their subjects anew.
   */
  private static async moveTo(at: Mover, e: IPromotionEntry, from: string, classId: string, reason: string): Promise<Moved> {
    const wanted = e.plan?.classId?.toString() === classId ? e.plan.sectionId?.toString() : undefined;
    const place = (wanted && placeIn(at.targets, classId, e.fromSectionName, wanted)) || placeIn(at.targets, classId, e.fromSectionName, undefined, at.shares);
    if (!place) throw ApiError.conflict("That class isn't taught any more. Reload the page and choose another one.", "CLASS_NOT_FOUND");
    const sectionId = place.toSectionId?.toString() ?? null;
    await StudentService.moveTo(at.tenantId, e.studentId.toString(), { classId, sectionId, allowOverCapacity: true, reason }, at.actor);
    if (choosesAnew(from, place.toClassName!)) await forgetChoices(new Types.ObjectId(at.tenantId), at.yearId, e.studentId);
    if (sectionId) at.shares.put(sectionId);
    return { className: place.toClassName!, classId, sectionId };
  }

  /** Nobody sits beyond the seats: a full place grows to its students. Says each that grew ("Class 6 now has 45 seats"). */
  private static async fit(school: Types.ObjectId, yearId: Types.ObjectId, moved: Moved[]): Promise<string[]> {
    const sections = [...new Set(moved.flatMap((m) => (m.sectionId ? [m.sectionId] : [])))];
    const classes = [...new Set(moved.flatMap((m) => (m.sectionId ? [] : [m.classId])))];
    const grown = [...(await fitSections(school, yearId, sections)), ...(await fitClasses(school, yearId, classes))];
    return grown.map((g) => `${sectionedName(g.className, g.sectionName, g.sectionCount)} now has ${g.to} seats`);
  }

  /** One student's line of a list (which may hold thousands) with the year it started, for a step after the start. */
  private static async lineOf(school: Types.ObjectId, batchId: string, studentId: string, over: string) {
    const batch = await PromotionBatch.findOne({ _id: batchId, tenantId: school })
      .select({ tenantId: 1, status: 1, academicYearId: 1, toAcademicYearId: 1, entries: { $elemMatch: { studentId: new Types.ObjectId(studentId) } } })
      .lean();
    if (!batch) throw PROMOTION_NOT_FOUND();
    const entry = batch.entries?.[0];
    if (!entry) throw NOT_WAITING();
    const early = batch.status !== "applied";
    const year = early ? null : await AcademicYear.findOne({ _id: batch.toAcademicYearId, tenantId: school, status: "active" }).select("name").lean();
    return { batch, entry, year, early, over: () => YEAR_OVER(over) };
  }

  /**
   * The result of a student who was waiting has come. Passed: they move to the next class (the same section by name, else the emptiest),
   * with its history kept, and a full place gets one more seat; a student already moved by hand is not moved. Passed the last class
   * (`passedOut`): they leave (`passOut`). Failed: they stay. The line is claimed first, so it is entered once; a refused move takes the
   * claim back.
   */
  static async resolve(tenantId: string, actor: Actor, batchId: string, studentId: string, input: ResolveResultInput): Promise<{ message: string; pending: PendingResultsDto }> {
    const school = new Types.ObjectId(tenantId);
    const { batch, entry, year, early, over } = await PromotionAfterService.lineOf(school, batchId, studentId, "this result can't move the student any more");
    if (!waits(entry) && !entry.resolution) throw NOT_WAITING();
    if (early) throw ApiError.conflict("The next academic year hasn't started yet. You can enter this result once it does.", "PROMOTION_NOT_APPLIED");
    if (!year) throw over();
    if (!waits(entry)) throw ALREADY_IN(entry.name);
    const place = await Enrolment.findOne({ tenantId: school, academicYearId: year._id, studentId: entry.studentId, status: "active" }).lean();
    if (!place) throw ApiError.conflict(`${entry.name} has no class this year.`, "ENROLMENT_NOT_FOUND");
    const targets = await targetsOf(school, year._id);
    const now = targetOf(targets, place.classId)?.className ?? entry.fromClassName;
    const done = async (message: string, moved: Moved[] = []) => ({
      message: [message, ...(await PromotionAfterService.fit(school, year._id, moved))].join(". "),
      pending: await PromotionAfterService.pending(tenantId),
    });
    const typed: Partial<IPromotionEntry> = typeof input.percent === "number" ? { percent: input.percent, failedSubjects: [], incomplete: false, resultFrom: "manual" } : {};

    // Where the next class is not clear, the school says which one: none is picked for the student. Checked before anything is written.
    if (input.passed && place.classId.equals(entry.fromClassId)) {
      const { next: suggested, choices, withoutStreams, last } = wayUp(targets, entry, place.classId);
      const blocked = blockedBy(withoutStreams);
      if (blocked) throw ApiError.badRequest(blocked, "STREAM_REQUIRED", [{ path: "classId", message: blocked }]);
      const chosen = choices.find((c) => c.classId === input.classId);
      if (choices.length > 0 && !chosen && (input.classId || !suggested)) throw CLASS_NEEDED("classId", `Choose which class ${entry.name} moves to.`);
      asAsked(entry.fromClassName, last, input.passedOut);
      if (last) {
        if ((await PromotionAfterService.passOut(tenantId, actor, batch, [{ e: entry, typed }], input.duesReason)) === 0) throw ALREADY_IN(entry.name);
        return done(`${entry.name} passed out and left the school`);
      }
      const next = chosen ?? suggested;
      if (next) {
        const shares = await PromotionAfterService.sharesIn(school, year._id, next.classId);
        const moved = await PromotionAfterService.send({ tenantId, actor, yearId: year._id, targets, shares }, batch, entry, next.classId, typed);
        if (!moved) throw ALREADY_IN(entry.name);
        return done(`${entry.name} moved to ${moved.className}`, [moved]);
      }
    }
    if (!(await PromotionAfterService.claim(batch, entry, input.passed ? "passed" : "failed", typed))) throw ALREADY_IN(entry.name);
    // Passed, and somebody changed their class by hand since: they are not sent one more up.
    return done(input.passed ? `${entry.name} is already in ${now}` : `${entry.name} stays in ${now}`);
  }

  /** Claims a student who waits and moves them up; null when somebody else entered their result a moment ago. */
  private static async send(at: Mover, batch: Pick<IPromotionBatch, "_id" | "tenantId">, e: IPromotionEntry, classId: string, typed: Partial<IPromotionEntry> = {}): Promise<Moved | null> {
    if (!(await PromotionAfterService.claim(batch, e, "passed", typed))) return null;
    try {
      return await PromotionAfterService.moveTo(at, e, e.fromClassName, classId, "Promoted");
    } catch (err) {
      await PromotionAfterService.unclaim(batch, e, "passed");
      throw err;
    }
  }

  /**
   * Everyone of one class who is still waiting goes to the next class together, except those who are held back (`held`): they failed, or the
   * list that was not approved in time said Stay or Leave. They go too when that is what was asked (`withHeld`). A class chosen for one
   * student on that list is theirs, whatever class the others go to. What could stop them is checked before anybody is moved, and seats
   * do not: the class gets as many as it needs. The last class is not sent anywhere: they leave the school when that is what was asked
   * (`passedOut`).
   */
  static async promoteWaiting(tenantId: string, actor: Actor, input: PromoteWaitingInput): Promise<{ message: string; pending: PendingResultsDto }> {
    const school = new Types.ObjectId(tenantId);
    const { now } = await PromotionAfterService.started(school);
    const everyone = now ? await PromotionAfterService.waiting(now) : [];
    const mine = everyone.filter((w) => w.target.classId === input.classId);
    if (!now || mine.length === 0) throw ApiError.notFound("Nobody in that class is waiting to be promoted.", "STUDENT_NOT_IN_PROMOTION");
    const { batch, targets, year } = now;
    const { className } = mine[0].target;
    const { next, choices, withoutStreams, last } = classAbove(targets, atOf(targets, input.classId));
    const going = input.withHeld ? mine : mine.filter((w) => !w.held);
    const left = mine.length - going.length;
    const stillWait = left > 0 ? [`${students(left)} of ${className} still ${left === 1 ? "waits" : "wait"}`] : [];
    asAsked(className, last, input.passedOut);
    if (going.length === 0) {
      throw ApiError.conflict(`Everyone still waiting in ${className} has failed or is marked Stay or Leave. Decide about them one by one.`, "NOBODY_TO_PROMOTE");
    }
    if (last) {
      const gone = await PromotionAfterService.passOut(tenantId, actor, batch, going.map(({ e }) => ({ e, typed: {} })), input.duesReason);
      const message = gone === 0 ? "They're already done" : `${students(gone)} from ${className} passed out and left the school`;
      return { message: [message, ...stillWait].join(". "), pending: await PromotionAfterService.pending(tenantId) };
    }

    // One who has a class of their own needs none for the whole class.
    const wayOf = (w: Waiting) => (w.way.planned ? w.way.next!.classId : null);
    const needed = going.some((w) => !wayOf(w));
    const blocked = blockedBy(withoutStreams);
    if (needed && blocked) throw ApiError.badRequest(blocked, "STREAM_REQUIRED", [{ path: "toClassId", message: blocked }]);
    const asked = [...(next ? [next] : []), ...choices].find((c) => c.classId === input.toClassId);
    if ((input.toClassId && !asked) || (needed && !asked && !next)) throw CLASS_NEEDED("toClassId", `Choose which class the students in ${className} move to.`);
    const usual = (asked ?? next)?.classId;

    // The classes are read once for all of them, and the seats grow once, when everyone (or everyone before a failure) is in.
    const waitingIds = new Set(everyone.map((w) => w.e.studentId.toString()));
    const shares = new Shares();
    for (const p of now.places) if (p.sectionId && !waitingIds.has(p.studentId.toString())) shares.put(p.sectionId);
    const moved: Moved[] = [];
    let seats: string[] = [];
    try {
      for (const w of going) {
        const to = await PromotionAfterService.send({ tenantId, actor, yearId: year._id, targets, shares }, batch, w.e, wayOf(w) ?? usual!);
        if (to) moved.push(to);
      }
    } finally {
      seats = await PromotionAfterService.fit(school, year._id, moved);
    }
    const counts = new Map<string, number>();
    for (const m of moved) counts.set(m.className, (counts.get(m.className) ?? 0) + 1);
    const where = counts.size === 1 ? ` to ${moved[0].className}` : `: ${[...counts].map(([name, n]) => `${n} to ${name}`).join(", ")}`;
    const message = moved.length > 0 ? `${students(moved.length)} moved${where}` : "They've already been promoted";
    return { message: [message, ...stillWait, ...seats].join(". "), pending: await PromotionAfterService.pending(tenantId) };
  }

  /**
   * Students who waited in the last class have passed: they leave the school ("Passed out after 2026-2027"), inactive with their records
   * kept. Nothing is asked for the year that has begun; what they owe from before is, and stops all of them until the school admin says
   * why they may leave (409 `FEES_DUE`). Each is claimed first, so one whose result somebody else enters meanwhile is left alone.
   * Answers how many left.
   */
  private static async passOut(
    tenantId: string,
    actor: Actor,
    batch: Pick<IPromotionBatch, "_id" | "tenantId" | "academicYearId">,
    who: { e: IPromotionEntry; typed: Partial<IPromotionEntry> }[],
    duesReason?: string
  ): Promise<number> {
    const year = await AcademicYear.findOne({ _id: batch.academicYearId, tenantId: batch.tenantId }).select("name").lean();
    const leaver = { userId: actor.userId, isAdmin: actor.role === "school_admin", mayChangeFees: true };
    const fees = await FeeLeavingService.check(tenantId, leaver, who.map(({ e }) => e.studentId.toString()), { passedOut: true, duesReason });

    const claimed: IPromotionEntry[] = [];
    for (const { e, typed } of who) if (await PromotionAfterService.claim(batch, e, "passed", typed)) claimed.push(e);
    if (claimed.length === 0) return 0;
    const ids = claimed.map((e) => e.studentId.toString());
    let left: number;
    try {
      left = (await StudentStatusService.deactivate(tenantId, actor, ids, `Passed out after ${year?.name ?? "the last year"}`, null, undefined, fees.dues)).deactivated;
    } catch (err) {
      for (const e of claimed) await PromotionAfterService.unclaim(batch, e, "passed");
      throw err;
    }
    await fees.settle(new Set(ids));
    return left;
  }

  /**
   * One who stays waits again: Stay was pressed by mistake, or they passed a second exam. The same for one who was promoted and was put
   * back in last year's class by hand. Nobody is moved by it.
   */
  static async undoStay(tenantId: string, batchId: string, studentId: string): Promise<{ message: string; pending: PendingResultsDto }> {
    const school = new Types.ObjectId(tenantId);
    const { batch, entry, year, over } = await PromotionAfterService.lineOf(school, batchId, studentId, "this can't be changed any more");
    const back = wentUp(entry) && !!year && !!(await Enrolment.exists({ tenantId: school, academicYearId: year._id, studentId: entry.studentId, classId: entry.fromClassId, status: "active" }));
    if (!stays(entry) && !back) throw ApiError.notFound("That student isn't marked Stay.", "STUDENT_NOT_IN_PROMOTION");
    if (!year) throw over();
    if (!(await PromotionAfterService.claim(batch, entry, "waiting"))) throw ALREADY_IN(entry.name);
    return { message: `${entry.name} is back under Not promoted yet`, pending: await PromotionAfterService.pending(tenantId) };
  }

  /**
   * Students who were promoted by mistake, one or a whole class, go back to last year's class (its section with the name of theirs) and
   * wait there again. Their attendance and fees go along as with any change of class. Refused before anybody is moved when their old class
   * is closed.
   */
  static async bringBack(tenantId: string, actor: Actor, input: BringBackInput): Promise<{ message: string; pending: PendingResultsDto }> {
    const school = new Types.ObjectId(tenantId);
    const { now } = await PromotionAfterService.started(school);
    const ids = new Set(input.studentIds);
    const wanted = now ? PromotionAfterService.up(now).filter(({ e }) => ids.has(e.studentId.toString())) : [];
    if (!now || wanted.length === 0) throw ApiError.notFound("None of these students were promoted this year.", "STUDENT_NOT_IN_PROMOTION");
    const { batch, targets, year } = now;
    const closed = wanted.find(({ e }) => atOf(targets, e.fromClassId) < 0);
    if (closed) throw classInactive(closed.e.fromClassName);

    const shares = new Shares();
    for (const p of now.places) if (p.sectionId) shares.put(p.sectionId);
    const moved: Moved[] = [];
    let seats: string[] = [];
    try {
      for (const { e, place } of wanted) {
        if (!(await PromotionAfterService.claim(batch, e, "waiting"))) continue;
        const from = targetOf(targets, place.classId)?.className ?? "";
        try {
          moved.push(await PromotionAfterService.moveTo({ tenantId, actor, yearId: year._id, targets, shares }, { ...e, plan: null }, from, e.fromClassId.toString(), "Promotion undone"));
        } catch (err) {
          await PromotionAfterService.unclaim(batch, e, "waiting");
          throw err;
        }
      }
    } finally {
      seats = await PromotionAfterService.fit(school, year._id, moved);
    }
    const names = [...new Set(moved.map((m) => m.className))];
    const who = wanted.length === 1 ? wanted[0].e.name : students(moved.length);
    const message = moved.length === 0 ? "They're already back" : `${who} ${moved.length === 1 ? "is" : "are"} back in ${names.join(", ")} and waiting to be promoted`;
    return { message: [message, ...seats].join(". "), pending: await PromotionAfterService.pending(tenantId) };
  }

  /**
   * Last year's result, read when the new year runs already: from one of last year's exams, and the percents typed by hand (`percents`),
   * which go before the exam. Nobody is moved by it; whoever waits and failed is not sent up with the whole class (`held`). Where it says
   * something else than before, it goes before what the list that was not approved had said.
   */
  static async results(tenantId: string, input: LateResultsInput): Promise<{ message: string; pending: PendingResultsDto }> {
    const school = new Types.ObjectId(tenantId);
    const typed = new Map((input.percents ?? []).map((p) => [p.studentId, p.percent]));
    for (let left = TRIES; ; left -= 1) {
      const { now } = await PromotionAfterService.started(school);
      if (!now) throw ApiError.conflict("Nobody is waiting to be promoted this year.", "PROMOTION_NOT_APPLIED");
      const { batch, targets } = now;
      const exam = input.examId ? await Exam.findOne({ ...LIVE, _id: input.examId, tenantId: school, academicYearId: batch.academicYearId }).select("name").lean() : null;
      if (input.examId && !exam) throw ApiError.notFound("That exam is not one of last year's exams.", "EXAM_NOT_FOUND");
      const noStayUpTo = noStayAsked(targets, input.noStayUpTo, batch);
      const before = passRule(targets, batch);
      const rule = passRule(targets, { passPercent: input.passPercent, noStayUpTo });

      const entries = batch.entries.map((e) => ({ ...e }));
      const them = entries.filter((e) => waits(e) || stays(e));
      const said = new Map(them.map((e) => [e, verdictOf(e, before)]));
      if (exam) await readExam(school, exam._id, them, input.passPercent);
      for (const e of them) {
        const percent = typed.get(e.studentId.toString());
        if (percent !== undefined) Object.assign(e, { percent, failedSubjects: [], incomplete: false, resultFrom: percent === null ? null : "manual" });
        const verdict = verdictOf(e, rule);
        if (!e.plan || verdict === null || verdict === said.get(e)) continue;
        if (verdict === "up" && e.plan.outcome === "retain") e.plan = null;
        else if (verdict === "stay" && e.plan.outcome === "promote") e.plan = { ...e.plan, outcome: "pending" };
      }
      const saved = await PromotionBatch.updateOne(
        { _id: batch._id, tenantId: school, status: "applied", __v: batch.__v },
        { $set: { entries, ...(exam ? { resultExam: { examId: exam._id, name: exam.name } } : {}), passPercent: input.passPercent, noStayUpTo }, $inc: { __v: 1 } }
      );
      if (saved.modifiedCount > 0) {
        const pending = await PromotionAfterService.pending(tenantId);
        const failed = pending.items.filter((i) => i.held === "failed").length;
        const message = failed > 0 ? `Results checked. ${students(failed)} failed and won't move up with the class` : "Results checked";
        return { message, pending };
      }
      if (left <= 1) throw ApiError.conflict("Someone else is entering results right now. Please try again.", "PROMOTION_CHANGED");
    }
  }
}
