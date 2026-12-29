import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { AcademicYear, type IAcademicYear } from "../../academics/models/AcademicYear";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { Exam } from "../../exams/models/Exam";
import { LIVE } from "../../exams/services/live";
import { examVerdicts } from "../../exams/services/verdicts";
import { NOT_INACTIVE } from "../../academics/models/status";
import { Section } from "../../academics/models/Section";
import { sectionCounts, sectionedName } from "../../academics/sectionName";
import { FeeLeavingService } from "../../fees/services/leaving.service";
import { rupees } from "../../fees/services/accountCalc";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { isDuplicateKey } from "../../academics/services/shared";
import { DEFAULT_PASS_PERCENT, MAX_PROMOTION_ENTRIES, type PromotionOutcome, type PromotionStatus } from "../constants";
import { Enrolment } from "../models/Enrolment";
import { PromotionBatch, type IPromotionBatch, type IPromotionEntry } from "../models/PromotionBatch";
import { Student } from "../models/Student";
import type { CheckResultsInput, PromoteWaitingInput, ResolveResultInput, UpdatePromotionInput } from "../schemas/students.schemas";
import { classAbove, classRanks, needsStream } from "../classNumber";
import { actorRecord, type Actor } from "./actor";
import { fitClasses, fitSections } from "./seatRaise";
import { fullName } from "./shared";
import { StudentStatusService } from "./status.service";
import { StudentService } from "./student.service";

/** The classes of the next year with the sections it has, in teaching order: where a student of the list can be put. */
export interface PromotionTarget {
  classId: string;
  className: string;
  /** The class's own seats (they count when it has no sections); null when not set. */
  capacity: number | null;
  sections: { id: string; name: string; capacity: number | null }[];
}

type ClassChoice = { classId: string; className: string };

/** A class of the list, with where its students go when they pass (`classAbove`). */
export interface PromotionTargetDto extends PromotionTarget {
  /** The class suggested; null when the school has to choose it, or there is none. */
  nextId: string | null;
  /** The classes to choose from: another stream than the one suggested, or, with none suggested, one of them must be chosen. */
  choices: ClassChoice[];
  /** How high the class stands (`classRanks`), to point out a student sent to a lower class or past one; null: neither above nor below. */
  rank: number | null;
  /** Nothing above it: who passes leaves. */
  last: boolean;
  /** Why nobody can go on from here yet (Class 11 has no streams); null when they can. */
  blocked: string | null;
}

export interface PromotionEntryDto {
  studentId: string;
  name: string;
  admissionNumber: string;
  from: { classId: string; className: string; sectionId: string | null; sectionName: string | null; sectionCount: number };
  outcome: PromotionOutcome;
  to: { classId: string; className: string; sectionId: string | null; sectionName: string | null; sectionCount: number } | null;
  /** Null while there is no result of theirs. */
  result: { percent: number | null; failed: string[]; incomplete: boolean; from: "exam" | "manual" } | null;
  resolution: "passed" | "failed" | null;
  /** Joined after the list was made, and nobody has said yet what happens to them. */
  newcomer: boolean;
  /** Marked Leave because theirs was the last class, and the school has a class above it now. */
  couldGoOn: boolean;
}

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
  choices: ClassChoice[];
  blocked: string | null;
  percent: number | null;
}

/** The students who are still in the class they were in last year: their result had not come, or nobody had promoted them. */
export interface PendingResultsDto {
  year: { id: string; name: string } | null;
  items: PendingResultDto[];
  /** Of them, those Stay was pressed for: it can be taken back while the year runs. */
  stayed: { batchId: string; studentId: string; name: string; admissionNumber: string; className: string }[];
}

export interface PromotionDto {
  id: string;
  status: PromotionStatus;
  fromYear: { id: string; name: string };
  toYear: { id: string; name: string };
  summary: { total: number; promote: number; retain: number; pending: number; leave: number };
  /** The running year's exams, to read results from; the one last read; and the percent a subject needs. */
  exams: { id: string; name: string }[];
  resultExam: { id: string; name: string } | null;
  passPercent: number;
  createdBy: { name: string; role: string };
  createdAt: string;
  submitted: { by: { name: string; role: string }; at: string } | null;
  decision: { outcome: "approved" | "rejected"; by: { name: string; role: string }; at: string; note: string | null } | null;
  appliedAt: string | null;
  entries: PromotionEntryDto[];
  /** Joined the school after the list was approved: not on it, so they stay in their class until somebody promotes them. */
  joined: { studentId: string; name: string; className: string }[];
  /** Said when the list was approved with students who leave owing fees. */
  dues: { students: number; reason: string; by: string } | null;
  targets: PromotionTargetDto[];
}

const NOT_FOUND = () => ApiError.notFound("This promotion list was not found.", "PROMOTION_NOT_FOUND");
const WRONG_STATE = (wanted: string, status: PromotionStatus) =>
  ApiError.conflict(`This promotion list is ${status}, so it cannot be ${wanted} now.`, status === "draft" ? "PROMOTION_NOT_SUBMITTED" : "PROMOTION_NOT_DRAFT");

const ALREADY_IN = (name: string) => ApiError.conflict(`The result of ${name} is in already.`, "RESULT_ALREADY_IN");

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });

/** No class (yet): the student leaves, or the school has still to choose one. */
const NO_PLACE = { toClassId: null, toClassName: null, toSectionId: null, toSectionName: null };

type Targets = (PromotionTarget & { order: number; nameKeys: Map<string, string> })[];

/** Where a student who waited was sent. */
type Moved = { className: string; classId: string; sectionId: string | null };

const atOf = (targets: Targets, classId: { toString(): string }) => targets.findIndex((t) => t.classId === classId.toString());
const choice = (t: PromotionTarget): ClassChoice => ({ classId: t.classId, className: t.className });
const blockedBy = (className: string | undefined) =>
  className ? `${className} is taught in streams, and your school has none yet: add them (for example ${className} Science) in Classes & Sections.` : null;

/**
 * Promotion: who goes to which class of the next academic year, decided as a list that the school admin approves. A list is made for
 * the year that waits (`pending`) with a suggestion for every student of the running year (the next class, the same section by name;
 * from the last class: leave), changed by whoever admits students (promote to a class, stay in the class, or leave), sent for
 * approval, and approved only by the school admin, who may also send it back with a note. Approval gives each student who goes on a
 * place (an enrolment) in the next year; the running year is not touched. The students who leave are made inactive when the next
 * year is switched on (`YearActivationService`). A student who changes class or leaves the school after the list was made is followed
 * (`inStep`), one who joined is added to it, and nobody is put in a class the school did not choose when the next one is not clear
 * (`classAbove`). Seats never stop a promotion: they grow to the students (`fitYear`, when the year starts). No transactions: a step that fails after approval is taken back (see `approve`).
 */
export class PromotionService {
  /** The running year and the year that waits, or the reason there is no promotion to make. */
  private static async years(school: Types.ObjectId, toYearId: string): Promise<{ running: IAcademicYear; to: IAcademicYear }> {
    const running = await AcademicYear.findOne({ tenantId: school, status: "active" }).lean();
    if (!running) throw ApiError.conflict("Your school has no running academic year yet.", "NO_ACTIVE_YEAR");
    const to = await AcademicYear.findOne({ _id: toYearId, tenantId: school }).lean();
    if (!to) throw ApiError.notFound("That academic year is not in your school.", "ACADEMIC_YEAR_NOT_FOUND");
    if (to.status !== "pending") {
      throw ApiError.conflict(`${to.name} is not the next year: students are promoted into a year that is waiting.`, "NEXT_YEAR_NOT_WAITING");
    }
    return { running, to };
  }

  /** The classes of the school in teaching order, each with the sections it has in the year that waits. */
  private static async targets(school: Types.ObjectId, toYearId: Types.ObjectId): Promise<Targets> {
    const [classes, sections] = await Promise.all([
      // A class a school made inactive is not a place to promote anyone into.
      SchoolClass.find({ tenantId: school, ...NOT_INACTIVE }).sort({ order: 1, _id: 1 }).select("name order capacity").lean(),
      Section.find({ tenantId: school, academicYearId: toYearId }).select("classId name nameKey capacity").lean(),
    ]);
    return classes.map((c) => {
      const mine = sections.filter((s) => s.classId.equals(c._id)).sort((a, b) => byName(a, b));
      return {
        classId: c._id.toString(),
        className: c.name,
        capacity: c.capacity ?? null,
        order: c.order,
        sections: mine.map((s) => ({ id: s._id.toString(), name: s.name, capacity: s.capacity ?? null })),
        nameKeys: new Map(mine.map((s) => [s.nameKey, s._id.toString()])),
      };
    });
  }

  /** A class of the next year for an entry, with its section: the one with the same name as the section it comes from, else the first. */
  private static place(targets: Targets, classId: string, fromSectionName: string | null, sectionId?: string | null) {
    const target = targets.find((t) => t.classId === classId);
    if (!target) return null;
    const wanted = sectionId ?? (target.nameKeys.get((fromSectionName ?? "").trim().toLowerCase()) ?? target.sections[0]?.id ?? null);
    const section = wanted ? target.sections.find((s) => s.id === wanted) : undefined;
    if (wanted && !section) return null;
    if (!wanted && target.sections.length > 0) return null;
    return { toClassId: new Types.ObjectId(target.classId), toClassName: target.className, toSectionId: section ? new Types.ObjectId(section.id) : null, toSectionName: section?.name ?? null };
  }

  /** What a new list says for a student of a class: the next class, no class yet when the school has to choose it, or leave from the last class. */
  private static suggestion(targets: Targets, classId: string, sectionName: string | null): Pick<IPromotionEntry, "outcome" | "lastClass" | keyof typeof NO_PLACE> {
    const { next, last } = classAbove(targets, atOf(targets, classId));
    if (last) return { outcome: "leave", lastClass: true, ...NO_PLACE };
    return { outcome: "promote", lastClass: false, ...((next && PromotionService.place(targets, next.classId, sectionName)) ?? NO_PLACE) };
  }

  /**
   * The list as the running year is now (nothing is written), with the names the classes and sections have today. `gone`: students who are
   * not in the school any more. `moved`: students whose class or section changed since the list was made, or whose section of the next year
   * was deleted; what the list said is kept and worked out again from where they are now.
   * On an approved list nobody is asked again, so one whose next class is not clear (a class to choose, or now in the last class)
   * waits in their class (`pending`). `joined`: students admitted (or made active) since. Nobody has decided about them, so they are
   * not promoted by themselves: they are on an open list as `pending` (a February admission may be for the next session).
   */
  private static async inStep(school: Types.ObjectId, batch: IPromotionBatch, targets: Targets): Promise<{ entries: IPromotionEntry[]; gone: Set<string>; moved: IPromotionEntry[]; joined: IPromotionEntry[] }> {
    const [enrolments, classes, sections] = await Promise.all([
      Enrolment.find({ tenantId: school, academicYearId: batch.academicYearId, status: "active" }).select("studentId classId sectionId").lean(),
      SchoolClass.find({ tenantId: school }).select("name").lean(),
      Section.find({ tenantId: school, academicYearId: batch.academicYearId }).select("name").lean(),
    ]);
    const here = new Map(enrolments.map((e) => [e.studentId.toString(), e]));
    const className = new Map(classes.map((c) => [c._id.toString(), c.name]));
    const sectionName = new Map(sections.map((s) => [s._id.toString(), s.name]));
    const nextName = new Map(targets.flatMap((t) => t.sections.map((s) => [s.id, s.name] as const)));
    const gone = new Set<string>();
    const moved: IPromotionEntry[] = [];
    const entries = batch.entries.map((was) => {
      const e: IPromotionEntry = {
        ...was,
        fromClassName: className.get(was.fromClassId.toString()) ?? was.fromClassName,
        fromSectionName: sectionName.get(String(was.fromSectionId)) ?? was.fromSectionName ?? null,
        toClassName: className.get(String(was.toClassId)) ?? was.toClassName,
        toSectionName: nextName.get(String(was.toSectionId)) ?? was.toSectionName ?? null,
      };
      const now = here.get(e.studentId.toString());
      if (!now) {
        gone.add(e.studentId.toString());
        return { ...e };
      }
      const sameClass = now.classId.equals(e.fromClassId);
      // One who had no class yet, and there is one clear answer by now (the school made the stream): it is suggested, as on a new list.
      if (sameClass && batch.status !== "approved" && e.outcome === "promote" && (!e.toClassId || needsStream(e.toClassName ?? ""))) {
        return { ...e, ...PromotionService.suggestion(targets, e.fromClassId.toString(), e.fromSectionName) };
      }
      if (sameClass && String(now.sectionId ?? null) === String(e.fromSectionId ?? null)) {
        // Their next class had no sections when it was chosen and has some by now, or theirs was deleted since: they get one.
        const next = e.toClassId ? targets[atOf(targets, e.toClassId)] : undefined;
        const settled = !next || (e.toSectionId ? nextName.has(e.toSectionId.toString()) : next.sections.length === 0);
        if (settled) return { ...e };
        const entry: IPromotionEntry = { ...e, ...PromotionService.place(targets, e.toClassId!.toString(), e.fromSectionName) };
        moved.push(entry);
        return entry;
      }
      const from = {
        fromClassId: now.classId,
        fromClassName: className.get(now.classId.toString()) ?? e.fromClassName,
        fromSectionId: now.sectionId ?? null,
        fromSectionName: now.sectionId ? (sectionName.get(now.sectionId.toString()) ?? null) : null,
      };
      const entry: IPromotionEntry = { ...e, ...from, ...PromotionService.moveOn(targets, e, from, sameClass, batch.status === "approved") };
      moved.push(entry);
      return entry;
    });

    const listed = new Set(batch.entries.map((e) => e.studentId.toString()));
    const since = enrolments.filter((e) => !listed.has(e.studentId.toString()));
    const students = since.length === 0 ? [] : await Student.find({ tenantId: school, _id: { $in: since.map((e) => e.studentId) }, status: "active" }).select("firstName lastName admissionNumber").lean();
    const joined = students.flatMap((s): IPromotionEntry[] => {
      const at = here.get(s._id.toString())!;
      const name = className.get(at.classId.toString());
      if (!name) return [];
      const fromSectionName = at.sectionId ? (sectionName.get(at.sectionId.toString()) ?? null) : null;
      return [
        {
          studentId: s._id,
          name: fullName(s),
          admissionNumber: s.admissionNumber,
          fromEnrolmentId: at._id,
          fromClassId: at.classId,
          fromClassName: name,
          fromSectionId: at.sectionId ?? null,
          fromSectionName,
          outcome: "pending",
          ...(PromotionService.place(targets, at.classId.toString(), fromSectionName) ?? NO_PLACE),
          newcomer: true,
        },
      ];
    });
    if (batch.status !== "approved") {
      entries.push(...joined);
      if (joined.length > 0) PromotionService.sort(entries, targets);
    }
    return { entries, gone, moved, joined };
  }

  /** In teaching order, then by section and name. */
  private static sort(entries: IPromotionEntry[], targets: Targets) {
    const order = new Map(targets.map((t) => [t.classId, t.order]));
    entries.sort(
      (a, b) =>
        (order.get(a.fromClassId.toString()) ?? 0) - (order.get(b.fromClassId.toString()) ?? 0) ||
        (a.fromSectionName ?? "").localeCompare(b.fromSectionName ?? "", undefined, { numeric: true }) ||
        a.name.localeCompare(b.name)
    );
  }

  /** What the list says for a student whose place changed from `e.from...` to `from` (see `inStep`). */
  private static moveOn(
    targets: Targets,
    e: IPromotionEntry,
    from: Pick<IPromotionEntry, "fromClassId" | "fromSectionName">,
    sameClass: boolean,
    approved: boolean
  ): Partial<IPromotionEntry> {
    const classId = from.fromClassId.toString();
    if (sameClass) {
      // Another section of the class: the next year's section follows it, unless one was chosen for them.
      const toClassId = e.toClassId?.toString();
      if (!toClassId) return {};
      const followed = PromotionService.place(targets, toClassId, e.fromSectionName ?? null);
      const there = targets[atOf(targets, toClassId)]?.sections.some((s) => s.id === e.toSectionId?.toString());
      const chosen = there && String(followed?.toSectionId ?? null) !== String(e.toSectionId) ? e.toSectionId?.toString() : undefined;
      return PromotionService.place(targets, toClassId, from.fromSectionName, chosen) ?? {};
    }
    const stay = PromotionService.place(targets, classId, from.fromSectionName) ?? NO_PLACE;
    if (e.outcome === "retain" || e.outcome === "pending") return stay;
    // Leave was somebody's choice, unless it was only because they were in the last class.
    if (e.outcome === "leave" && !e.lastClass && !classAbove(targets, atOf(targets, e.fromClassId)).last) return {};
    const suggested = PromotionService.suggestion(targets, classId, from.fromSectionName);
    return approved && !suggested.toClassId ? { outcome: "pending", ...stay } : suggested;
  }

  /**
   * An approved list just before its year is switched on: students who changed class or section since the approval go on from where
   * they are now, their place in the next year included, and one whose place was never made (the server went down during the approval)
   * gets it. The places are written first, so a run that stops half way is done again.
   */
  static async followMoves(school: Types.ObjectId, batch: IPromotionBatch, to: Pick<IAcademicYear, "_id" | "startDate">): Promise<IPromotionEntry[]> {
    const { entries, moved, gone } = await PromotionService.inStep(school, batch, await PromotionService.targets(school, to._id));
    const placed = new Set((await Enrolment.find({ tenantId: school, academicYearId: to._id, studentId: { $in: entries.map((e) => e.studentId) } }).select("studentId").lean()).map((e) => e.studentId.toString()));
    const missing = entries.filter((e) => e.outcome !== "leave" && e.toClassId && !gone.has(e.studentId.toString()) && !placed.has(e.studentId.toString()) && !moved.includes(e));
    for (const e of [...moved, ...missing]) {
      const place = { tenantId: school, academicYearId: to._id, studentId: e.studentId };
      if (e.outcome === "leave" || !e.toClassId) await Enrolment.deleteOne({ ...place, promotionBatchId: batch._id });
      else {
        await Enrolment.updateOne(
          place,
          { $set: { classId: e.toClassId, sectionId: e.toSectionId ?? null }, $setOnInsert: { rollNumber: null, status: "active", promotionBatchId: batch._id, enrolledAt: to.startDate } },
          { upsert: true }
        );
      }
    }
    await PromotionBatch.updateOne({ _id: batch._id, tenantId: school, status: "approved" }, { $set: { entries } });
    return entries;
  }

  private static async dto(batch: IPromotionBatch, running: Pick<IAcademicYear, "_id" | "name">, to: Pick<IAcademicYear, "_id" | "name">): Promise<PromotionDto> {
    const [targets, exams, runningSections] = await Promise.all([
      PromotionService.targets(batch.tenantId, to._id),
      Exam.find({ ...LIVE, tenantId: batch.tenantId, academicYearId: running._id }).sort({ startDate: -1, _id: -1 }).select("name").lean(),
      Section.find({ tenantId: batch.tenantId, academicYearId: running._id }).select("classId").lean(),
    ]);
    // An open list is shown as the running year is now; one that is done, as it was.
    const open = batch.status === "draft" || batch.status === "submitted" || batch.status === "approved";
    const now = open ? await PromotionService.inStep(batch.tenantId, batch, targets) : { entries: batch.entries, gone: new Set<string>(), joined: [] };
    const entries = batch.status === "approved" ? now.entries : now.entries.filter((e) => !now.gone.has(e.studentId.toString()));
    // A class with one section is not named with it (`sectionedName`): how many each class has, this year and the next.
    const sectionsNow = sectionCounts(runningSections);
    const sectionsNext = (classId: string) => targets.find((t) => t.classId === classId)?.sections.length ?? 0;
    const count = (outcome: PromotionOutcome) => entries.filter((e) => e.outcome === outcome).length;
    const who = (p: { name: string; role: string }) => ({ name: p.name, role: p.role });
    const ranks = classRanks(targets);
    const goesOn = (classId: Types.ObjectId) => {
      const { next, choices } = classAbove(targets, atOf(targets, classId));
      return !!next || choices.length > 0;
    };
    return {
      id: batch._id.toString(),
      status: batch.status,
      fromYear: { id: running._id.toString(), name: running.name },
      toYear: { id: to._id.toString(), name: to.name },
      summary: { total: entries.length, promote: count("promote"), retain: count("retain"), pending: count("pending"), leave: count("leave") },
      exams: exams.map((e) => ({ id: e._id.toString(), name: e.name })),
      resultExam: batch.resultExam ? { id: batch.resultExam.examId.toString(), name: batch.resultExam.name } : null,
      passPercent: batch.passPercent ?? DEFAULT_PASS_PERCENT,
      createdBy: who(batch.createdBy),
      createdAt: batch.createdAt.toISOString(),
      submitted: batch.submitted ? { by: who(batch.submitted.by), at: batch.submitted.at.toISOString() } : null,
      decision: batch.decision ? { outcome: batch.decision.outcome, by: who(batch.decision.by), at: batch.decision.at.toISOString(), note: batch.decision.note ?? null } : null,
      appliedAt: batch.appliedAt ? batch.appliedAt.toISOString() : null,
      entries: entries.map((e) => ({
        studentId: e.studentId.toString(),
        name: e.name,
        admissionNumber: e.admissionNumber,
        from: { classId: e.fromClassId.toString(), className: e.fromClassName, sectionId: e.fromSectionId ? e.fromSectionId.toString() : null, sectionName: e.fromSectionName ?? null, sectionCount: sectionsNow.get(e.fromClassId.toString()) ?? 0 },
        outcome: e.outcome,
        to: e.toClassId && e.toClassName ? { classId: e.toClassId.toString(), className: e.toClassName, sectionId: e.toSectionId ? e.toSectionId.toString() : null, sectionName: e.toSectionName ?? null, sectionCount: sectionsNext(e.toClassId.toString()) } : null,
        result: e.resultFrom ? { percent: e.percent ?? null, failed: [...(e.failedSubjects ?? [])], incomplete: !!e.incomplete, from: e.resultFrom } : null,
        resolution: e.resolution ?? null,
        newcomer: !!e.newcomer,
        couldGoOn: e.outcome === "leave" && !!e.lastClass && goesOn(e.fromClassId),
      })),
      joined: batch.status === "approved" ? now.joined.map((e) => ({ studentId: e.studentId.toString(), name: e.name, className: e.fromClassName })) : [],
      dues: batch.dues ? { students: batch.dues.students.length, reason: batch.dues.reason, by: batch.dues.by.name } : null,
      targets: targets.map((t, at) => {
        const above = classAbove(targets, at);
        return {
          classId: t.classId,
          className: t.className,
          capacity: t.capacity,
          sections: t.sections,
          nextId: above.next?.classId ?? null,
          choices: above.choices.map(choice),
          rank: ranks[at],
          last: above.last,
          blocked: blockedBy(above.withoutStreams),
        };
      }),
    };
  }

  /** The open list for the year that waits (the one being made, waiting for approval or approved), or null. */
  static async get(tenantId: string, toYearId: string): Promise<PromotionDto | null> {
    const school = new Types.ObjectId(tenantId);
    const batch = await PromotionBatch.findOne({ tenantId: school, toAcademicYearId: toYearId, openKey: "open" }).lean();
    if (!batch) return null;
    const [running, to] = await Promise.all([
      AcademicYear.findOne({ _id: batch.academicYearId, tenantId: school }).select("name").lean(),
      AcademicYear.findOne({ _id: batch.toAcademicYearId, tenantId: school }).select("name").lean(),
    ]);
    if (!running || !to) return null;
    return PromotionService.dto(batch, running, to);
  }

  /** Makes the draft list with a suggestion for every student of the running year (into the next year, made here if there is none). */
  static async start(tenantId: string, actor: Actor, wanted?: string): Promise<PromotionDto> {
    const school = new Types.ObjectId(tenantId);
    const toYearId = wanted ?? (await AcademicYearService.ensureNext(tenantId)).next._id.toString();
    const { running, to } = await PromotionService.years(school, toYearId);
    if (await PromotionBatch.exists({ tenantId: school, toAcademicYearId: to._id, openKey: "open" })) throw EXISTS();

    const enrolments = await Enrolment.find({ tenantId: school, academicYearId: running._id, status: "active" }).lean();
    const [students, classes, sections, targets] = await Promise.all([
      Student.find({ tenantId: school, _id: { $in: enrolments.map((e) => e.studentId) }, status: "active" }).select("firstName lastName admissionNumber nameKey").lean(),
      SchoolClass.find({ tenantId: school, _id: { $in: enrolments.map((e) => e.classId) } }).select("name order").lean(),
      Section.find({ tenantId: school, _id: { $in: enrolments.flatMap((e) => (e.sectionId ? [e.sectionId] : [])) } }).select("name").lean(),
      PromotionService.targets(school, to._id),
    ]);
    if (students.length > MAX_PROMOTION_ENTRIES) {
      throw ApiError.conflict(`A promotion list holds up to ${MAX_PROMOTION_ENTRIES} students.`, "PROMOTION_TOO_BIG");
    }
    const student = new Map(students.map((s) => [s._id.toString(), s]));
    const className = new Map(classes.map((c) => [c._id.toString(), c]));
    const sectionName = new Map(sections.map((s) => [s._id.toString(), s.name]));

    const entries: IPromotionEntry[] = [];
    for (const e of enrolments) {
      const s = student.get(e.studentId.toString());
      const from = className.get(e.classId.toString());
      if (!s || !from) continue;
      const fromSection = e.sectionId ? (sectionName.get(e.sectionId.toString()) ?? null) : null;
      entries.push({
        studentId: s._id,
        name: fullName(s),
        admissionNumber: s.admissionNumber,
        fromEnrolmentId: e._id,
        fromClassId: e.classId,
        fromClassName: from.name,
        fromSectionId: e.sectionId ?? null,
        fromSectionName: fromSection,
        ...PromotionService.suggestion(targets, e.classId.toString(), fromSection),
      });
    }
    PromotionService.sort(entries, targets);

    try {
      const batch = await PromotionBatch.create({
        tenantId: school,
        academicYearId: running._id,
        toAcademicYearId: to._id,
        status: "draft",
        entries,
        createdBy: await actorRecord(actor),
      });
      return PromotionService.dto(batch.toObject(), running, to);
    } catch (err) {
      if (isDuplicateKey(err)) throw EXISTS();
      throw err;
    }
  }

  /** The list of this school, only while it is open; `status` limits which states are allowed for the action. */
  private static async load(school: Types.ObjectId, id: string, allowed: PromotionStatus[], wanted: string) {
    const batch = await PromotionBatch.findOne({ _id: id, tenantId: school }).lean();
    if (!batch) throw NOT_FOUND();
    if (!allowed.includes(batch.status)) throw WRONG_STATE(wanted, batch.status);
    const [running, to] = await Promise.all([
      AcademicYear.findOne({ _id: batch.academicYearId, tenantId: school }).lean(),
      AcademicYear.findOne({ _id: batch.toAcademicYearId, tenantId: school }).lean(),
    ]);
    if (!running || !to) throw NOT_FOUND();
    return { batch, running, to };
  }

  /** The next year must still be waiting: once it is on, the list can no longer be changed. */
  private static stillWaiting(to: IAcademicYear) {
    if (to.status !== "pending") throw ApiError.conflict(`${to.name} is already on, so this list can no longer be changed.`, "NEXT_YEAR_NOT_WAITING");
  }

  /** Changes what happens to some students of a draft list; each change is checked against the classes and sections of the next year. */
  static async update(tenantId: string, id: string, input: UpdatePromotionInput): Promise<PromotionDto> {
    const school = new Types.ObjectId(tenantId);
    const { batch, running, to } = await PromotionService.load(school, id, ["draft"], "changed");
    PromotionService.stillWaiting(to);
    const targets = await PromotionService.targets(school, to._id);
    const { entries } = await PromotionService.inStep(school, batch, targets);

    const entryOf = new Map(entries.map((e) => [e.studentId.toString(), e]));
    input.entries.forEach((change, i) => {
      const at = (field: string) => `entries.${i}.${field}`;
      const entry = entryOf.get(change.studentId);
      if (!entry) {
        throw ApiError.badRequest("That student is not on this list.", "STUDENT_NOT_IN_PROMOTION", [{ path: at("studentId"), message: "That student is not on this list" }]);
      }
      // A percent written by hand replaces what was there; an empty box takes it away.
      if (change.percent !== undefined) {
        Object.assign(entry, { percent: change.percent, failedSubjects: [], incomplete: false, resultFrom: change.percent === null ? null : "manual" });
      }
      // Somebody has decided about them now.
      entry.newcomer = false;
      const above = classAbove(targets, atOf(targets, entry.fromClassId));
      const chosen = entry.outcome === "promote" && !needsStream(entry.toClassName ?? "") ? entry.toClassId?.toString() : undefined;
      // One who passed (a percent was written) and has no class above leaves, as with an exam's result.
      const passedOut = change.outcome === "promote" && above.last && !change.classId && !chosen && typeof change.percent === "number";
      if (change.outcome === "leave" || passedOut) {
        Object.assign(entry, { outcome: "leave", lastClass: above.last, ...NO_PLACE });
        return;
      }
      // Where the next class is not clear, the school says which one; until then the student has none, and the list cannot be sent or approved.
      if (change.outcome === "promote" && !change.classId && !chosen && !above.next && !above.last) {
        Object.assign(entry, { outcome: "promote", ...NO_PLACE });
        return;
      }
      // Promote: the class asked for, else the one already chosen, else the next one in teaching order. Stay (or the result is
      // awaited): the class they are in.
      const classId =
        change.outcome !== "promote"
          ? entry.fromClassId.toString()
          : (change.classId ?? chosen ?? above.next?.classId);
      if (!classId || !targets.some((t) => t.classId === classId)) {
        const message = !classId && above.last ? `${entry.fromClassName} is the last class: choose Leave for ${entry.name}, or the class they go to` : "Choose a class of your school";
        throw ApiError.badRequest(`${message}.`, "CLASS_NOT_FOUND", [{ path: at("classId"), message }]);
      }
      // Class 11 or 12 as a whole takes nobody (as at admission); one who sits there from before may stay.
      const wanted = targets[atOf(targets, classId)].className;
      if (change.outcome === "promote" && needsStream(wanted)) {
        const message = `${wanted} is taught in streams: choose one of them`;
        throw ApiError.badRequest(`${message}.`, "STREAM_REQUIRED", [{ path: at("classId"), message }]);
      }
      // Only a section the person named is kept as it is; otherwise it follows the section the student comes from.
      const sameClass = entry.toClassId?.toString() === classId;
      const place = PromotionService.place(targets, classId, entry.fromSectionName, change.sectionId ?? (sameClass ? entry.toSectionId?.toString() : undefined));
      if (!place) {
        throw ApiError.badRequest(`Choose a section of ${wanted} for the next year.`, "SECTION_NOT_FOUND", [{ path: at("sectionId"), message: `Choose a section of ${wanted}` }]);
      }
      Object.assign(entry, { outcome: change.outcome, ...place });
    });

    const saved = await PromotionBatch.findOneAndUpdate({ _id: batch._id, tenantId: school, status: "draft" }, { $set: { entries } }, { new: true }).lean();
    if (!saved) throw WRONG_STATE("changed", "submitted");
    return PromotionService.dto(saved, running, to);
  }

  /**
   * Reads every student's result from one exam of the running year into the draft and decides by it: under the pass percent in any
   * subject stays, a pass goes to the next class (from the last class: leaves). A student with no marks, or with a subject still to be
   * entered and none failed, keeps what the list said. A percent written by hand stays where the exam has nothing. One who joined after
   * the list was made gets the percent only: what happens to them is for a person to say.
   */
  static async results(tenantId: string, id: string, input: CheckResultsInput): Promise<PromotionDto> {
    const school = new Types.ObjectId(tenantId);
    const { batch, running, to } = await PromotionService.load(school, id, ["draft"], "changed");
    PromotionService.stillWaiting(to);
    const exam = await Exam.findOne({ ...LIVE, _id: input.examId, tenantId: school, academicYearId: running._id }).select("name").lean();
    if (!exam) throw ApiError.notFound("That exam is not one of this year's exams.", "EXAM_NOT_FOUND");

    const targets = await PromotionService.targets(school, to._id);
    const current = (await PromotionService.inStep(school, batch, targets)).entries;
    const verdicts = await examVerdicts(school, exam._id, current.map((e) => ({ studentId: e.studentId, classId: e.fromClassId })), input.passPercent);
    const entries = current.map((e) => {
      const entry = { ...e };
      const verdict = verdicts.get(e.studentId.toString());
      if (!verdict) {
        if (entry.resultFrom === "exam") Object.assign(entry, { percent: null, failedSubjects: [], incomplete: false, resultFrom: null });
        return entry;
      }
      Object.assign(entry, { percent: verdict.percent, failedSubjects: verdict.failed, incomplete: verdict.incomplete, resultFrom: "exam" });
      if (entry.newcomer) return entry;
      if (verdict.failed.length > 0) {
        const place = PromotionService.place(targets, e.fromClassId.toString(), e.fromSectionName);
        if (place) Object.assign(entry, { outcome: "retain", ...place });
      } else if (!verdict.incomplete) {
        // One already sent on keeps the class and section chosen for them.
        if (entry.outcome !== "promote" || classAbove(targets, atOf(targets, e.fromClassId)).last) {
          Object.assign(entry, PromotionService.suggestion(targets, e.fromClassId.toString(), e.fromSectionName));
        }
      }
      return entry;
    });

    const saved = await PromotionBatch.findOneAndUpdate(
      { _id: batch._id, tenantId: school, status: "draft" },
      { $set: { entries, resultExam: { examId: exam._id, name: exam.name }, passPercent: input.passPercent } },
      { new: true }
    ).lean();
    if (!saved) throw WRONG_STATE("changed", "submitted");
    return PromotionService.dto(saved, running, to);
  }

  /** The students of the running year who wait for their result, by the lists that were applied when it was switched on. */
  static async pending(tenantId: string): Promise<PendingResultsDto> {
    const school = new Types.ObjectId(tenantId);
    const year = await AcademicYear.findOne({ tenantId: school, status: "active" }).select("name").lean();
    if (!year) return { year: null, items: [], stayed: [] };
    const named = { id: year._id.toString(), name: year.name };
    const batches = await PromotionBatch.find({ tenantId: school, toAcademicYearId: year._id, status: "applied" }).lean();
    const waiting = batches.flatMap((b) => b.entries.filter((e) => e.outcome === "pending" && e.resolution !== "passed").map((e) => ({ batchId: b._id.toString(), e })));
    if (waiting.length === 0) return { year: named, items: [], stayed: [] };

    const ids = waiting.map((w) => w.e.studentId);
    const [students, places, targets] = await Promise.all([
      Student.find({ tenantId: school, _id: { $in: ids }, status: "active" }).select("_id").lean(),
      Enrolment.find({ tenantId: school, academicYearId: year._id, studentId: { $in: ids }, status: "active" }).lean(),
      PromotionService.targets(school, year._id),
    ]);
    const here = new Set(students.map((s) => s._id.toString()));
    const placeOf = new Map(places.map((p) => [p.studentId.toString(), p]));
    const stayed = waiting.flatMap(({ batchId, e }) => {
      const id = e.studentId.toString();
      // One moved to another class since is past it.
      if (e.resolution !== "failed" || !here.has(id) || !placeOf.get(id)?.classId.equals(e.fromClassId)) return [];
      return [{ batchId, studentId: id, name: e.name, admissionNumber: e.admissionNumber, className: e.fromClassName }];
    });
    const items = waiting.filter(({ e }) => !e.resolution).flatMap(({ batchId, e }) => {
      const place = placeOf.get(e.studentId.toString());
      // One moved to another class by hand since is past it: they are not sent one more up, or away.
      if (!place?.classId.equals(e.fromClassId) || !here.has(e.studentId.toString())) return [];
      const at = targets.findIndex((t) => t.classId === place.classId.toString());
      const now = targets[at];
      if (!now) return [];
      const above = classAbove(targets, at);
      return [
        {
          batchId,
          studentId: e.studentId.toString(),
          name: e.name,
          admissionNumber: e.admissionNumber,
          classId: now.classId,
          className: now.className,
          sectionName: now.sections.find((s) => s.id === place.sectionId?.toString())?.name ?? null,
          sectionCount: now.sections.length,
          nextClassName: above.next?.className ?? null,
          nextClassId: above.next?.classId ?? null,
          choices: above.choices.map(choice),
          blocked: blockedBy(above.withoutStreams),
          percent: e.percent ?? null,
        },
      ];
    });
    return { year: named, items, stayed };
  }

  /**
   * The result of a student who was waiting has come. Passed: they move to the next class (the same section by name, else the first),
   * with its history kept, and a full place gets one more seat; a student already moved by hand is not moved. Passed the last class
   * (`passedOut`): they leave (`passOut`). Failed: they stay. The result is claimed first, so it is entered once; a refused move takes
   * the claim back.
   */
  static async resolve(tenantId: string, actor: Actor, batchId: string, studentId: string, input: ResolveResultInput): Promise<{ message: string; pending: PendingResultsDto }> {
    const { message, moved, yearId } = await PromotionService.decide(tenantId, actor, batchId, studentId, input);
    const seats = moved ? await PromotionService.fit(new Types.ObjectId(tenantId), yearId, [moved]) : [];
    return { message: [message, ...seats].join(". "), pending: await PromotionService.pending(tenantId) };
  }

  /** Stay was pressed by mistake: the student waits again. Nothing else changed when it was pressed, so there is nothing else to undo. */
  static async undoStay(tenantId: string, batchId: string, studentId: string): Promise<{ message: string; pending: PendingResultsDto }> {
    const school = new Types.ObjectId(tenantId);
    const batch = await PromotionBatch.findOne({ _id: batchId, tenantId: school }).lean();
    if (!batch) throw NOT_FOUND();
    const entry = batch.entries.find((e) => e.studentId.toString() === studentId && e.outcome === "pending" && e.resolution === "failed");
    if (!entry) throw ApiError.notFound("Stay was not pressed for that student.", "STUDENT_NOT_IN_PROMOTION");
    if (batch.status !== "applied" || !(await AcademicYear.exists({ _id: batch.toAcademicYearId, tenantId: school, status: "active" }))) {
      throw ApiError.conflict("That academic year is over, so this can no longer be changed.", "PROMOTION_NOT_APPLIED");
    }
    await PromotionBatch.updateOne({ _id: batch._id, tenantId: school, entries: { $elemMatch: { studentId: entry.studentId, resolution: "failed" } } }, { $set: { "entries.$.resolution": null } });
    return { message: `${entry.name} is waiting again`, pending: await PromotionService.pending(tenantId) };
  }

  /**
   * Everyone of one class who is still waiting goes to the next class together. What could stop them is checked before anybody is moved,
   * and seats do not: the class gets as many as it needs. The last class is not sent anywhere: they leave the school when that is
   * what was asked (`passedOut`).
   */
  static async promoteWaiting(tenantId: string, actor: Actor, input: PromoteWaitingInput): Promise<{ message: string; pending: PendingResultsDto }> {
    const { items } = await PromotionService.pending(tenantId);
    const mine = items.filter((i) => i.classId === input.classId);
    if (mine.length === 0) throw ApiError.notFound("Nobody of that class is waiting to be promoted.", "STUDENT_NOT_IN_PROMOTION");
    const { className, nextClassId, choices, blocked } = mine[0];
    if (blocked) throw ApiError.badRequest(blocked, "STREAM_REQUIRED", [{ path: "toClassId", message: blocked }]);
    const isLast = !nextClassId && choices.length === 0;
    PromotionService.asAsked(className, isLast, input.passedOut);
    if (isLast) {
      const left = await PromotionService.passOut(tenantId, actor, mine, input.duesReason);
      const pending = await PromotionService.pending(tenantId);
      return { message: left === 0 ? "They are done already" : `${left === 1 ? "1 student" : `${left} students`} of ${className} passed out and left the school`, pending };
    }
    const toClassId = choices.find((c) => c.classId === input.toClassId)?.classId ?? (input.toClassId ? null : nextClassId);
    if (!toClassId && !(input.toClassId && input.toClassId === nextClassId)) {
      const message = `Choose the class the students of ${className} move to.`;
      throw ApiError.badRequest(message, "CLASS_CHOICE_NEEDED", [{ path: "toClassId", message }]);
    }

    // The classes are read once for all of them, and the seats grow once, when everyone (or everyone before a failure) is in.
    const school = new Types.ObjectId(tenantId);
    const year = await AcademicYear.findOne({ tenantId: school, status: "active" }).select("_id").lean();
    if (!year) throw ApiError.conflict("Your school has no running academic year yet.", "NO_ACTIVE_YEAR");
    const targets = await PromotionService.targets(school, year._id);
    const said: Awaited<ReturnType<typeof PromotionService.decide>>[] = [];
    let seats: string[];
    try {
      for (const item of mine) {
        try {
          said.push(await PromotionService.decide(tenantId, actor, item.batchId, item.studentId, { passed: true, ...(choices.length > 0 ? { classId: toClassId ?? undefined } : {}) }, targets));
        } catch (err) {
          // Somebody else entered this one a moment ago.
          if (!(err instanceof ApiError && err.code === "RESULT_ALREADY_IN")) throw err;
        }
      }
    } finally {
      seats = await PromotionService.fit(school, year._id, said.flatMap((d) => (d.moved ? [d.moved] : [])));
    }
    const moved = said.flatMap((d) => (d.moved ? [d.moved] : []));
    const who = moved.length === 1 ? "1 student" : `${moved.length} students`;
    const message = moved.length > 0 ? `${who} moved to ${moved[0].className}` : (said[0]?.message ?? "They are promoted already");
    return { message: [message, ...seats].join(". "), pending: await PromotionService.pending(tenantId) };
  }

  /** Nobody sits beyond the seats: a full place grows to its students. Says each that grew ("Class 6 now has 45 seats"). */
  private static async fit(school: Types.ObjectId, yearId: Types.ObjectId, moved: Moved[]): Promise<string[]> {
    const sections = [...new Set(moved.flatMap((m) => (m.sectionId ? [m.sectionId] : [])))];
    const classes = [...new Set(moved.flatMap((m) => (m.sectionId ? [] : [m.classId])))];
    const grown = [...(await fitSections(school, yearId, sections)), ...(await fitClasses(school, yearId, classes))];
    return grown.map((g) => `${sectionedName(g.className, g.sectionName, g.sectionCount)} now has ${g.to} seats`);
  }

  /** Sending up and passing out are not taken for each other: a class above may have been opened or closed since the screen was read. */
  private static asAsked(className: string, isLast: boolean, passedOut: boolean | undefined) {
    if (isLast && !passedOut) throw ApiError.conflict(`${className} is the last class, so nobody can be promoted from it. Reload the page and press Passed.`, "LAST_CLASS");
    if (!isLast && passedOut) throw ApiError.conflict(`${className} is no longer the last class. Reload the page and promote the students.`, "NOT_LAST_CLASS");
  }

  /**
   * Students who waited in the last class have passed: they leave the school ("Passed out after 2026-2027"), inactive with their records
   * kept. Nothing is asked for the year that has begun; what they owe from before is, and stops all of them until the school admin says
   * why they may leave (409 `FEES_DUE`). Each is claimed first, so one whose result somebody else enters meanwhile is left alone.
   * Answers how many left.
   */
  private static async passOut(tenantId: string, actor: Actor, who: { batchId: string; studentId: string; percent?: number | null }[], duesReason?: string): Promise<number> {
    const school = new Types.ObjectId(tenantId);
    const from = await PromotionBatch.findOne({ _id: who[0].batchId, tenantId: school }).select("academicYearId").lean();
    const year = from && (await AcademicYear.findOne({ _id: from.academicYearId, tenantId: school }).select("name").lean());
    const leaver = { userId: actor.userId, isAdmin: actor.role === "school_admin", mayChangeFees: true };
    const fees = await FeeLeavingService.check(tenantId, leaver, who.map((w) => w.studentId), { passedOut: true, duesReason });

    const say = (w: (typeof who)[number], was: "passed" | null, now: "passed" | null, extra: object = {}) =>
      PromotionBatch.updateOne(
        { _id: w.batchId, tenantId: school, entries: { $elemMatch: { studentId: new Types.ObjectId(w.studentId), resolution: was } } },
        { $set: { "entries.$.resolution": now, ...extra } }
      );
    const claimed: typeof who = [];
    for (const w of who) {
      const typed = typeof w.percent === "number" ? { "entries.$.percent": w.percent, "entries.$.resultFrom": "manual" } : {};
      if ((await say(w, null, "passed", typed)).modifiedCount > 0) claimed.push(w);
    }
    if (claimed.length === 0) return 0;
    const ids = claimed.map((w) => w.studentId);
    let left: number;
    try {
      left = (await StudentStatusService.deactivate(tenantId, actor, ids, `Passed out after ${year?.name ?? "the last year"}`, null, undefined, fees.dues)).deactivated;
    } catch (err) {
      for (const w of claimed) await say(w, "passed", null);
      throw err;
    }
    await fees.settle(new Set(ids));
    return left;
  }

  /**
   * `resolve` without the seats and without reading the waiting list again: answers what happened, in words, and where they were moved
   * (null: they were not). `known`: the classes, when they were read already for a whole class.
   */
  private static async decide(
    tenantId: string,
    actor: Actor,
    batchId: string,
    studentId: string,
    input: ResolveResultInput,
    known?: Targets
  ): Promise<{ message: string; moved: Moved | null; yearId: Types.ObjectId }> {
    const school = new Types.ObjectId(tenantId);
    // Only this student's line of the list, which may hold thousands.
    const batch = await PromotionBatch.findOne({ _id: batchId, tenantId: school })
      .select({ status: 1, toAcademicYearId: 1, entries: { $elemMatch: { studentId: new Types.ObjectId(studentId), outcome: "pending" } } })
      .lean();
    if (!batch) throw NOT_FOUND();
    const entry = batch.entries?.[0];
    if (!entry) throw ApiError.notFound("That student is not waiting for a result on this list.", "STUDENT_NOT_IN_PROMOTION");
    if (batch.status !== "applied") throw ApiError.conflict("Switch the next academic year on first. The result is entered after that.", "PROMOTION_NOT_APPLIED");
    const year = await AcademicYear.findOne({ _id: batch.toAcademicYearId, tenantId: school, status: "active" }).select("_id").lean();
    if (!year) throw ApiError.conflict("That academic year is over, so this result can no longer move anyone.", "PROMOTION_NOT_APPLIED");
    const place = await Enrolment.findOne({ tenantId: school, academicYearId: year._id, studentId: entry.studentId, status: "active" }).lean();
    if (!place) throw ApiError.conflict(`${entry.name} has no class this year.`, "ENROLMENT_NOT_FOUND");
    const targets = known ?? (await PromotionService.targets(school, year._id));
    const at = atOf(targets, place.classId);

    // Where the next class is not clear, the school says which one: none is picked for the student. Checked before anything is written.
    const goesUp = input.passed && place.classId.equals(entry.fromClassId);
    const { next: suggested, choices, withoutStreams, last } = classAbove(targets, at);
    const blocked = goesUp && blockedBy(withoutStreams);
    if (blocked) throw ApiError.badRequest(blocked, "STREAM_REQUIRED", [{ path: "classId", message: blocked }]);
    const chosen = choices.find((c) => c.classId === input.classId);
    if (goesUp && choices.length > 0 && !chosen && (input.classId || !suggested)) {
      const message = `Choose the class ${entry.name} moves to.`;
      throw ApiError.badRequest(message, "CLASS_CHOICE_NEEDED", [{ path: "classId", message }]);
    }

    if (goesUp && (last || input.passedOut)) {
      PromotionService.asAsked(entry.fromClassName, last, input.passedOut);
      if ((await PromotionService.passOut(tenantId, actor, [{ batchId, studentId, percent: input.percent }], input.duesReason)) === 0) throw ALREADY_IN(entry.name);
      return { message: `${entry.name} passed out and left the school`, moved: null, yearId: year._id };
    }

    const set = (resolution: "passed" | "failed" | null, percent: number | null | undefined, resultFrom: "exam" | "manual" | null | undefined) =>
      PromotionBatch.updateOne(
        { _id: batch._id, tenantId: school, entries: { $elemMatch: { studentId: entry.studentId, resolution: resolution === null ? { $ne: null } : null } } },
        { $set: { "entries.$.resolution": resolution, "entries.$.percent": percent ?? null, "entries.$.resultFrom": resultFrom ?? null } }
      );
    const given = input.percent ?? null;
    const claimed = await set(input.passed ? "passed" : "failed", given ?? entry.percent, given === null ? entry.resultFrom : "manual");
    if (claimed.modifiedCount === 0) throw ALREADY_IN(entry.name);

    const now = targets[at]?.className ?? entry.fromClassName;
    const only = (message: string) => ({ message, moved: null, yearId: year._id });
    if (!input.passed) return only(`${entry.name} stays in ${now}`);
    // Somebody changed their class by hand since: they are not sent one more up.
    if (!goesUp) return only(`${entry.name} is in ${now} already`);
    const next = chosen ?? suggested;
    if (!next) return only(`${entry.name} stays in ${now}: there is no class to send them to`);
    const target = PromotionService.place(targets, next.classId, entry.fromSectionName);
    try {
      if (!target) throw ApiError.conflict(`Add a section to ${next.className} first.`, "SECTION_NOT_FOUND");
      await StudentService.moveTo(
        tenantId,
        studentId,
        { classId: target.toClassId.toString(), sectionId: target.toSectionId?.toString() ?? null, allowOverCapacity: true, reason: "Promoted" },
        actor
      );
    } catch (err) {
      await set(null, entry.percent, entry.resultFrom);
      throw err;
    }
    return { message: `${entry.name} moved to ${next.className}`, moved: { className: next.className, classId: next.classId, sectionId: target.toSectionId?.toString() ?? null }, yearId: year._id };
  }

  /** Every student of the list who goes on must have a class (and a section, when the class has them). */
  private static complete(entries: IPromotionEntry[], targets: Targets, to: Pick<IAcademicYear, "name">) {
    const incomplete = entries.filter(
      (e) =>
        e.outcome !== "leave" &&
        // Class 11 or 12 as a whole is no answer for one who goes on.
        ((e.outcome === "promote" && needsStream(e.toClassName ?? "")) || !PromotionService.place(targets, e.toClassId?.toString() ?? "", e.fromSectionName, e.toSectionId?.toString() ?? null))
    );
    if (incomplete.length === 0) return;
    const names = incomplete.slice(0, 5).map((e) => e.name).join(", ");
    const count = incomplete.length === 1 ? "1 student has" : `${incomplete.length} students have`;
    const why = incomplete.map((e) => blockedBy(classAbove(targets, atOf(targets, e.fromClassId)).withoutStreams)).find((w) => w);
    throw ApiError.badRequest(`${count} no class or section in ${to.name} yet: ${names}.${why ? ` ${why}` : ""}`, "PROMOTION_INCOMPLETE", [{ path: "entries", message: `Choose a class and section for ${names}` }]);
  }

  /** Sends the draft to the school admin. Every student who goes on must have a class (and a section, when the class has them). */
  static async submit(tenantId: string, actor: Actor, id: string): Promise<PromotionDto> {
    const school = new Types.ObjectId(tenantId);
    const { batch, running, to } = await PromotionService.load(school, id, ["draft"], "sent for approval");
    PromotionService.stillWaiting(to);
    const targets = await PromotionService.targets(school, to._id);
    const { entries, gone } = await PromotionService.inStep(school, batch, targets);
    PromotionService.complete(entries.filter((e) => !gone.has(e.studentId.toString())), targets, to);
    const saved = await PromotionBatch.findOneAndUpdate(
      { _id: batch._id, tenantId: school, status: "draft" },
      { $set: { entries, status: "submitted", submitted: { by: await actorRecord(actor), at: new Date() }, decision: null } },
      { new: true }
    ).lean();
    if (!saved) throw WRONG_STATE("sent for approval", "submitted");
    return PromotionService.dto(saved, running, to);
  }

  /** The school admin sends the list back to the draft with a word for whoever made it. */
  static async reject(tenantId: string, actor: Actor, id: string, note: string | null): Promise<PromotionDto> {
    const school = new Types.ObjectId(tenantId);
    const { batch, running, to } = await PromotionService.load(school, id, ["submitted"], "sent back");
    const saved = await PromotionBatch.findOneAndUpdate(
      { _id: batch._id, tenantId: school, status: "submitted" },
      { $set: { status: "draft", submitted: null, decision: { outcome: "rejected", by: await actorRecord(actor), at: new Date(), note } } },
      { new: true }
    ).lean();
    if (!saved) throw WRONG_STATE("sent back", "approved");
    return PromotionService.dto(saved, running, to);
  }

  /**
   * The school admin approves: every student who goes on gets a place (an enrolment, no roll number yet) in the next year. Seats do not
   * stop it: where more students come than there are seats, the seats grow when the year starts (`fitYear`). Students who leave with
   * fees due do, until the school admin says why (`duesReason`, one for all of them); what they owe is worked out again when they
   * leave. A student who already has a place in the next year stops it too. The list is claimed first (the first of two requests wins);
   * if making the places fails, the ones made are taken back and the list goes back to what it was. Students who left the school since
   * the list was made are taken off it.
   */
  static async approve(tenantId: string, actor: Actor, id: string, duesReason: string | null = null): Promise<PromotionDto> {
    const school = new Types.ObjectId(tenantId);
    // The school admin promotes in one step: a draft need not be sent to themselves first.
    const { batch, running, to } = await PromotionService.load(school, id, ["draft", "submitted"], "approved");
    PromotionService.stillWaiting(to);
    const targets = await PromotionService.targets(school, to._id);
    const step = await PromotionService.inStep(school, batch, targets);
    const entries = step.entries.filter((e) => !step.gone.has(e.studentId.toString()));
    // A sent list too: a student who changed class since may have a stream to be chosen.
    PromotionService.complete(entries, targets, to);
    const going = entries.filter((e) => e.outcome !== "leave" && e.toClassId);

    // Places this list made before it was opened again are its own (`reopen`), and are made anew below.
    if (await Enrolment.exists({ tenantId: school, academicYearId: to._id, studentId: { $in: going.map((e) => e.studentId) }, promotionBatchId: { $ne: batch._id } })) {
      throw ApiError.conflict(`Some of these students already have a place in ${to.name}.`, "ALREADY_ENROLLED");
    }
    const by = await actorRecord(actor);
    const at = new Date();
    const dues = await PromotionService.duesOf(tenantId, actor, entries, duesReason);

    const claimed = await PromotionBatch.findOneAndUpdate(
      { _id: batch._id, tenantId: school, status: batch.status },
      { $set: { entries, status: "approved", decision: { outcome: "approved", by, at, note: null }, dues: dues ? { ...dues, by, at } : null } },
      { new: true }
    ).lean();
    if (!claimed) throw WRONG_STATE("approved", "approved");
    try {
      await Enrolment.deleteMany({ tenantId: school, promotionBatchId: batch._id });
      if (going.length > 0) {
        await Enrolment.insertMany(
          going.map((e) => ({
            tenantId: school,
            studentId: e.studentId,
            academicYearId: to._id,
            classId: e.toClassId,
            sectionId: e.toSectionId ?? null,
            rollNumber: null,
            status: "active",
            promotionBatchId: batch._id,
            enrolledAt: to.startDate,
          }))
        );
      }
    } catch (err) {
      await Enrolment.deleteMany({ tenantId: school, promotionBatchId: batch._id });
      await PromotionBatch.updateOne({ _id: batch._id, tenantId: school }, { $set: { entries: batch.entries, status: batch.status, decision: batch.decision, dues: null } });
      throw err;
    }
    return PromotionService.dto(claimed, running, to);
  }

  /**
   * Who leaves by this list with fees due, and why they may: 409 `FEES_DUE` (who owes how much) until the reason is given. Only the school
   * admin gives it, so nobody else approves a list with such students. Null when nobody owes.
   */
  private static async duesOf(tenantId: string, actor: Actor, entries: IPromotionEntry[], reason: string | null) {
    const owing = await FeeLeavingService.owing(tenantId, entries.filter((e) => e.outcome === "leave").map((e) => e.studentId.toString()));
    const owes = entries.flatMap((e) => (owing.has(e.studentId.toString()) ? [{ studentId: e.studentId, name: e.name, due: owing.get(e.studentId.toString())! }] : []));
    if (owes.length === 0) return null;
    const who = owes.length === 1 ? "1 student leaves" : `${owes.length} students leave`;
    if (actor.role !== "school_admin") throw ApiError.forbidden(`${who} with fees due. Only the school admin can approve this list.`, "DUES_NEED_ADMIN");
    if (!reason) {
      throw ApiError.conflict(`${who} with fees due.`, "FEES_DUE", owes.map((o) => ({ path: "duesReason", message: `${o.name}: ${rupees(o.due)} due`, studentId: o.studentId.toString(), name: o.name, due: o.due })));
    }
    return { reason, students: owes.map((o) => ({ studentId: o.studentId, amount: o.due })) };
  }

  /**
   * Opens an approved list again, until the next year is on: it is a draft with everyone's decision as it was, and the places it made are
   * taken back. It has to be approved again. The places are told by their ids, so ones made by a quick second approval are not touched.
   */
  static async reopen(tenantId: string, id: string): Promise<PromotionDto> {
    const school = new Types.ObjectId(tenantId);
    const { batch, running, to } = await PromotionService.load(school, id, ["approved"], "edited");
    PromotionService.stillWaiting(to);
    const { entries } = await PromotionService.inStep(school, batch, await PromotionService.targets(school, to._id));
    const made = await Enrolment.find({ tenantId: school, promotionBatchId: batch._id }).select("_id").lean();
    const saved = await PromotionBatch.findOneAndUpdate(
      { _id: batch._id, tenantId: school, status: "approved" },
      { $set: { entries, status: "draft", submitted: null, decision: null, dues: null } },
      { new: true }
    ).lean();
    if (!saved) throw WRONG_STATE("edited", (await PromotionBatch.findOne({ _id: batch._id, tenantId: school }).select("status").lean())?.status ?? "cancelled");
    await Enrolment.deleteMany({ tenantId: school, _id: { $in: made.map((e) => e._id) } });
    return PromotionService.dto(saved, running, to);
  }

  /**
   * Drops the list. A list that is approved takes back the places it made, as long as the next year is not on yet; after that it is part
   * of the history of the school and stays. An approved list is cancelled only by whoever may approve one (`mayApprove`): it is their decision
   * that is taken back.
   */
  static async cancel(tenantId: string, id: string, mayApprove: boolean): Promise<PromotionDto> {
    const school = new Types.ObjectId(tenantId);
    const { batch, running, to } = await PromotionService.load(school, id, ["draft", "submitted", "approved"], "cancelled");
    PromotionService.stillWaiting(to);
    if (batch.status === "approved" && !mayApprove) {
      throw ApiError.forbidden("This list is approved. Only the school admin, or someone they let approve promotions, can cancel it.", "FORBIDDEN");
    }
    // Only as it was read: a list approved at this very moment is not dropped with its places left behind.
    const saved = await PromotionBatch.findOneAndUpdate(
      { _id: batch._id, tenantId: school, status: batch.status },
      { $set: { status: "cancelled" }, $unset: { openKey: "" } },
      { new: true }
    ).lean();
    if (!saved) throw ApiError.conflict("This list was changed a moment ago. Reload the page and try again.", "PROMOTION_NOT_DRAFT");
    if (batch.status === "approved") await Enrolment.deleteMany({ tenantId: school, promotionBatchId: batch._id });
    return PromotionService.dto(saved, running, to);
  }
}

const EXISTS = () => ApiError.conflict("There is already a promotion list for this year. Open it, or cancel it to start again.", "PROMOTION_EXISTS");
