import { Types, type UpdateQuery } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { AcademicYear, type IAcademicYear } from "../../academics/models/AcademicYear";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { Section } from "../../academics/models/Section";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { isDuplicateKey } from "../../academics/services/shared";
import { Exam } from "../../exams/models/Exam";
import { LIVE } from "../../exams/services/live";
import { rupees } from "../../fees/services/accountCalc";
import { FeeLeavingService } from "../../fees/services/leaving.service";
import { Notify } from "../../notifications/services/events";
import { classAbove, needsStream } from "../classNumber";
import { MAX_PROMOTION_ENTRIES, type PromotionStatus } from "../constants";
import { Enrolment } from "../models/Enrolment";
import { PromotionBatch, type IPromotionBatch, type IPromotionEntry } from "../models/PromotionBatch";
import { Student } from "../models/Student";
import type { CheckResultsInput, ShareSectionsInput, UpdatePromotionInput } from "../schemas/students.schemas";
import { actorRecord, type Actor } from "./actor";
import { toPromotionDto, type PromotionDto } from "./promotionDto";
import { NO_PLACE, assertComplete, atOf, dealOut, placeIn, shareSections, sortEntries, suggestionFor, targetOf, targetsOf, type Targets } from "./promotionPlaces";
import { noStayAsked, passRule, readExam, verdictOf } from "./promotionResult";
import { inStep } from "./promotionStep";
import { fullName } from "./shared";

export const PROMOTION_NOT_FOUND = () => ApiError.notFound("We couldn't find this promotion list.", "PROMOTION_NOT_FOUND");
const EXISTS = () => ApiError.conflict("There's already a promotion list for this year. Open it, or cancel it to start over.", "PROMOTION_EXISTS");
const CHANGED = () => ApiError.conflict("Someone just changed this list. Check it again, then press once more.", "PROMOTION_CHANGED");
const SAID: Record<PromotionStatus, string> = { draft: "a draft", submitted: "waiting for approval", approved: "approved", applied: "already done", cancelled: "cancelled" };
const WRONG_STATE = (wanted: string, status: PromotionStatus) =>
  ApiError.conflict(`This promotion list is ${SAID[status]}, so it can't be ${wanted} now.`, status === "draft" ? "PROMOTION_NOT_SUBMITTED" : "PROMOTION_NOT_DRAFT");

/** How often a change is made again on top of somebody else's that came in between: each time one of them gets through, so for ten at once. */
export const TRIES = 10;

/** A draft as it was read, for a change of it. */
interface Draft {
  batch: IPromotionBatch;
  running: IAcademicYear;
  to: IAcademicYear;
  targets: Targets;
  /** Everybody of the list, in step with the running year: the change is made on these. */
  entries: IPromotionEntry[];
  /** Of them, those who are still in the school: who counts when sections are shared out. */
  present: IPromotionEntry[];
}

/**
 * Promotion: who goes to which class of the next academic year, decided as a list that the school admin approves. A list is made for
 * the year that waits (`pending`) with a suggestion for every student of the running year (the next class, the same section by name;
 * from the last class: leave), changed by whoever admits students (promote to a class, stay in the class, or leave), sent for
 * approval, and approved only by the school admin, who may also send it back with a note. Approval gives each student who goes on a
 * place (an enrolment) in the next year; the running year is not touched. The students who leave are made inactive when the next
 * year is switched on (`YearActivationService`); what is decided after that is `PromotionAfterService`. A student who changes class or
 * leaves the school after the list was made is followed (`inStep`), one who joined is added to it, and nobody is put in a class the
 * school did not choose when the next one is not clear (`classAbove`). Seats never stop a promotion: they grow to the students
 * (`fitYear`, when the year starts). Two people may work on one list: a step is written only on the list as it was read (`__v`), and
 * only the list that was on the screen is sent or approved. No transactions: a step that fails after approval is taken back (`approve`).
 */
export class PromotionService {
  /** The running year and the year that waits, or the reason there is no promotion to make. */
  private static async years(school: Types.ObjectId, toYearId: string): Promise<{ running: IAcademicYear; to: IAcademicYear }> {
    const running = await AcademicYear.findOne({ tenantId: school, status: "active" }).lean();
    if (!running) throw ApiError.conflict("Your school has no running academic year yet.", "NO_ACTIVE_YEAR");
    const to = await AcademicYear.findOne({ _id: toYearId, tenantId: school }).lean();
    if (!to) throw ApiError.notFound("That academic year is not in your school.", "ACADEMIC_YEAR_NOT_FOUND");
    if (to.status !== "pending") {
      throw ApiError.conflict(`${to.name} isn't the next year. You can only promote students into the year that comes next.`, "NEXT_YEAR_NOT_WAITING");
    }
    return { running, to };
  }

  /** The open list for the year that waits (the one being made, waiting for approval or approved), or null. */
  static async get(tenantId: string, toYearId: string): Promise<PromotionDto | null> {
    const school = new Types.ObjectId(tenantId);
    const batch = await PromotionBatch.findOne({ tenantId: school, toAcademicYearId: toYearId, openKey: "open" }).lean();
    if (!batch) return null;
    const [running, to] = await Promise.all([
      AcademicYear.findOne({ _id: batch.academicYearId, tenantId: school }).select("name status").lean(),
      AcademicYear.findOne({ _id: batch.toAcademicYearId, tenantId: school }).select("name status").lean(),
    ]);
    if (!running || !to) return null;
    return toPromotionDto(batch, running, to);
  }

  /** Makes the draft list with a suggestion for every student of the running year (into the next year, made here if there is none). */
  static async start(tenantId: string, actor: Actor, wanted?: string): Promise<PromotionDto> {
    const school = new Types.ObjectId(tenantId);
    // An empty list helps nobody, and no next year is made for it.
    const now = await AcademicYear.findOne({ tenantId: school, status: "active" }).select("name").lean();
    const nobody = () => ApiError.conflict(`There are no students in ${now?.name ?? "this year"} yet, so there's nobody to promote. Admit your students first.`, "NO_STUDENTS_TO_PROMOTE");
    if (now && !(await Enrolment.exists({ tenantId: school, academicYearId: now._id, status: "active" }))) throw nobody();
    const toYearId = wanted ?? (await AcademicYearService.ensureNext(tenantId)).next._id.toString();
    const { running, to } = await PromotionService.years(school, toYearId);
    if (await PromotionBatch.exists({ tenantId: school, toAcademicYearId: to._id, openKey: "open" })) throw EXISTS();

    const enrolments = await Enrolment.find({ tenantId: school, academicYearId: running._id, status: "active" }).lean();
    const [students, classes, sections, targets] = await Promise.all([
      Student.find({ tenantId: school, _id: { $in: enrolments.map((e) => e.studentId) }, status: "active" }).select("firstName lastName admissionNumber nameKey").lean(),
      SchoolClass.find({ tenantId: school, _id: { $in: enrolments.map((e) => e.classId) } }).select("name order").lean(),
      Section.find({ tenantId: school, _id: { $in: enrolments.flatMap((e) => (e.sectionId ? [e.sectionId] : [])) } }).select("name").lean(),
      targetsOf(school, to._id),
    ]);
    if (students.length > MAX_PROMOTION_ENTRIES) {
      throw ApiError.conflict(`A promotion list can have up to ${MAX_PROMOTION_ENTRIES} students.`, "PROMOTION_TOO_BIG");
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
        ...suggestionFor(targets, e.classId.toString(), fromSection),
      });
    }
    if (entries.length === 0) throw nobody();
    sortEntries(entries, targets);
    dealOut(entries, targets);

    try {
      const batch = await PromotionBatch.create({
        tenantId: school,
        academicYearId: running._id,
        toAcademicYearId: to._id,
        status: "draft",
        entries,
        createdBy: await actorRecord(actor),
      });
      return await toPromotionDto(batch.toObject(), running, to);
    } catch (err) {
      if (isDuplicateKey(err)) throw EXISTS();
      throw err;
    }
  }

  /** The list of this school with its two years; `allowed` limits which states are allowed for the step (`wanted` names it). */
  private static async load(school: Types.ObjectId, id: string, allowed: PromotionStatus[], wanted: string) {
    const batch = await PromotionBatch.findOne({ _id: id, tenantId: school }).lean();
    if (!batch) throw PROMOTION_NOT_FOUND();
    if (!allowed.includes(batch.status)) throw WRONG_STATE(wanted, batch.status);
    const [running, to] = await Promise.all([
      AcademicYear.findOne({ _id: batch.academicYearId, tenantId: school }).lean(),
      AcademicYear.findOne({ _id: batch.toAcademicYearId, tenantId: school }).lean(),
    ]);
    if (!running || !to) throw PROMOTION_NOT_FOUND();
    return { batch, running, to };
  }

  /** The next year must still be waiting: once it is on, the list can no longer be changed. */
  private static stillWaiting(to: IAcademicYear) {
    if (to.status !== "pending") throw ApiError.conflict(`${to.name} has already started, so this list can no longer be changed.`, "NEXT_YEAR_NOT_WAITING");
  }

  /** What was on the screen is what is sent or approved (`version`; left out by a caller that does not say what it saw). */
  private static asSeen(batch: IPromotionBatch, version: number | undefined) {
    if (version !== undefined && version !== batch.__v) throw CHANGED();
  }

  /** Writes a step on the list only as it was read; when somebody was quicker, says so (the list may be in another state by then). */
  private static async write(batch: IPromotionBatch, step: UpdateQuery<IPromotionBatch>, allowed: PromotionStatus[], wanted: string): Promise<IPromotionBatch> {
    const key = { _id: batch._id, tenantId: batch.tenantId };
    const saved = await PromotionBatch.findOneAndUpdate({ ...key, status: batch.status, __v: batch.__v }, { ...step, $inc: { __v: 1 } }, { new: true }).lean();
    if (saved) return saved;
    const now = await PromotionBatch.findOne(key).select("status").lean();
    throw now && !allowed.includes(now.status) ? WRONG_STATE(wanted, now.status) : CHANGED();
  }

  /**
   * A change of a draft. When somebody else's change came in between, the list is read again and this one is made on top of theirs, so
   * nothing either of them did is lost. `work` changes the entries, and answers what else is written.
   */
  private static async change(school: Types.ObjectId, id: string, work: (draft: Draft) => Promise<Partial<IPromotionBatch>> | Partial<IPromotionBatch>): Promise<PromotionDto> {
    for (let left = TRIES; ; left -= 1) {
      const { batch, running, to } = await PromotionService.load(school, id, ["draft"], "changed");
      PromotionService.stillWaiting(to);
      const targets = await targetsOf(school, to._id);
      const { entries, gone } = await inStep(school, batch, targets);
      const more = await work({ batch, running, to, targets, entries, present: entries.filter((e) => !gone.has(e.studentId.toString())) });
      try {
        return await toPromotionDto(await PromotionService.write(batch, { $set: { ...more, entries } }, ["draft"], "changed"), running, to);
      } catch (err) {
        if (left <= 1 || !(err instanceof ApiError && err.code === "PROMOTION_CHANGED")) throw err;
      }
    }
  }

  /** Changes what happens to some students of a draft list; each change is checked against the classes and sections of the next year. */
  static async update(tenantId: string, id: string, input: UpdatePromotionInput): Promise<PromotionDto> {
    return PromotionService.change(new Types.ObjectId(tenantId), id, ({ targets, entries, present }) => {
      const entryOf = new Map(entries.map((e) => [e.studentId.toString(), e]));
      // Given a class without anybody naming the section.
      const fresh: IPromotionEntry[] = [];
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
        Object.assign(entry, { newcomer: false, closedClass: null });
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
        const classId = change.outcome !== "promote" ? entry.fromClassId.toString() : (change.classId ?? chosen ?? above.next?.classId);
        const target = targets.find((t) => t.classId === classId);
        if (!classId || !target) {
          const message = !classId && above.last ? `${entry.fromClassName} is the last class. Choose Leave for ${entry.name}, or pick the class they're going to` : "Choose a class of your school";
          throw ApiError.badRequest(`${message}.`, "CLASS_NOT_FOUND", [{ path: at("classId"), message }]);
        }
        // Sent to their own class is staying in it, however it was said.
        const outcome = change.outcome === "promote" && classId === entry.fromClassId.toString() ? "retain" : change.outcome;
        // Class 11 or 12 as a whole takes nobody (as at admission); one who sits there from before may stay.
        if (outcome === "promote" && needsStream(target.className)) {
          const message = `${target.className} is taught in streams, so choose one of them`;
          throw ApiError.badRequest(`${message}.`, "STREAM_REQUIRED", [{ path: at("classId"), message }]);
        }
        // Only a section the person named is kept as it is; otherwise it follows the section the student comes from.
        const kept = change.sectionId ?? (entry.toClassId?.toString() === classId ? entry.toSectionId?.toString() : undefined);
        const place = placeIn(targets, classId, entry.fromSectionName, kept);
        if (!place) {
          throw ApiError.badRequest(`Choose a section in ${target.className} for the next year.`, "SECTION_NOT_FOUND", [{ path: at("sectionId"), message: `Choose a section in ${target.className}` }]);
        }
        Object.assign(entry, { outcome, ...place });
        if (!kept) fresh.push(entry);
      });
      dealOut(present, targets, fresh);
      return {};
    });
  }

  /**
   * Reads every student's result into the draft, from one exam of the running year or as it was typed, and decides by it: under the pass
   * percent in any subject stays (except in the classes where nobody is held back), a pass goes to the next class (from the last class:
   * leaves). A student with no marks, or with a subject still to be entered and none failed, keeps what the list said. A percent typed by
   * hand stays where the exam has nothing. Leave is the family's word, not the result's: it stays. Read again, a student a person decided
   * about against the result stays as they are while the result says the same as before; `kept` says how many, and `all` decides for them
   * too. One who joined after the list was made gets the percent only: what happens to them is for a person to say.
   */
  static async results(tenantId: string, id: string, input: CheckResultsInput): Promise<{ promotion: PromotionDto; kept: number }> {
    const school = new Types.ObjectId(tenantId);
    let kept = 0;
    const promotion = await PromotionService.change(school, id, async ({ batch, running, targets, entries, present }) => {
      const exam = input.examId ? await Exam.findOne({ ...LIVE, _id: input.examId, tenantId: school, academicYearId: running._id }).select("name").lean() : null;
      if (input.examId && !exam) throw ApiError.notFound("That exam is not one of this year's exams.", "EXAM_NOT_FOUND");
      const noStayUpTo = noStayAsked(targets, input.noStayUpTo, batch);
      const before = passRule(targets, batch);
      const rule = passRule(targets, { passPercent: input.passPercent, noStayUpTo });
      const said = new Map(entries.map((e) => [e, verdictOf(e, before)]));
      if (exam) await readExam(school, exam._id, entries, input.passPercent);

      kept = 0;
      const fresh: IPromotionEntry[] = [];
      for (const e of present) {
        const was = said.get(e) ?? null;
        const now = verdictOf(e, rule);
        // Leaves only because there is no class above theirs: the list's own word, which the result may change.
        const listSays = e.outcome === "leave" && !!e.lastClass;
        if (now === null || e.newcomer || (e.outcome === "leave" && !listSays)) continue;
        const next =
          now === "stay"
            ? { outcome: "retain" as const, ...(placeIn(targets, e.fromClassId.toString(), e.fromSectionName) ?? NO_PLACE) }
            : suggestionFor(targets, e.fromClassId.toString(), e.fromSectionName);
        // Already so: one sent on keeps the class and section chosen for them.
        if (e.outcome === next.outcome) continue;
        const byHand = now === was ? !(listSays && now === "up") : was === null && e.outcome === "retain";
        if (byHand && !input.all) {
          kept += 1;
          continue;
        }
        Object.assign(e, next);
        fresh.push(e);
      }
      dealOut(present, targets, fresh);
      return { ...(exam ? { resultExam: { examId: exam._id, name: exam.name } } : {}), passPercent: input.passPercent, noStayUpTo };
    });
    return { promotion, kept };
  }

  /** Puts everybody who goes up to a class in its sections again: by the name of their own, as many in each, or by result (`ShareBy`). */
  static async share(tenantId: string, id: string, input: ShareSectionsInput): Promise<{ promotion: PromotionDto; changed: number; className: string }> {
    let changed = 0;
    let className = "";
    const promotion = await PromotionService.change(new Types.ObjectId(tenantId), id, ({ targets, present, to }) => {
      const target = targetOf(targets, input.classId);
      if (!target) throw ApiError.badRequest("Choose a class of your school.", "CLASS_NOT_FOUND", [{ path: "classId", message: "Choose a class of your school" }]);
      className = target.className;
      const coming = present.filter((e) => e.outcome === "promote" && e.toClassId?.toString() === input.classId);
      if (target.sections.length < 2) throw ApiError.conflict(`${className} has only one section in ${to.name}. Add another one first.`, "NOTHING_TO_SHARE");
      if (coming.length === 0) throw ApiError.conflict(`Nobody on this list is going to ${className}.`, "NOTHING_TO_SHARE");
      if (input.by === "marks" && !coming.some((e) => typeof e.percent === "number")) {
        throw ApiError.conflict(`Nobody going to ${className} has a result yet. Check the results first, or type the percentages.`, "NO_RESULTS_YET");
      }
      changed = shareSections(present, targets, input.classId, input.by);
      return {};
    });
    return { promotion, changed, className };
  }

  /** Sends the draft to the school admin. Every student who goes on must have a class (and a section, when the class has them). */
  static async submit(tenantId: string, actor: Actor, id: string, version?: number): Promise<PromotionDto> {
    const school = new Types.ObjectId(tenantId);
    const { batch, running, to } = await PromotionService.load(school, id, ["draft"], "sent for approval");
    PromotionService.stillWaiting(to);
    PromotionService.asSeen(batch, version);
    const targets = await targetsOf(school, to._id);
    const { entries, gone } = await inStep(school, batch, targets);
    const present = entries.filter((e) => !gone.has(e.studentId.toString()));
    assertComplete(present, targets, to);
    const by = await actorRecord(actor);
    const saved = await PromotionService.write(batch, { $set: { entries, status: "submitted", submitted: { by, at: new Date() }, decision: null } }, ["draft"], "sent for approval");
    Notify.promotionSent(tenantId, actor.userId, { by: by.name, year: to.name, students: present.length });
    return toPromotionDto(saved, running, to);
  }

  /** Whoever prepares the list takes it back before it is approved: it is a draft again, everyone's decision as it was. */
  static async takeBack(tenantId: string, id: string): Promise<PromotionDto> {
    const { batch, running, to } = await PromotionService.load(new Types.ObjectId(tenantId), id, ["submitted"], "taken back");
    PromotionService.stillWaiting(to);
    return toPromotionDto(await PromotionService.write(batch, { $set: { status: "draft", submitted: null } }, ["submitted"], "taken back"), running, to);
  }

  /** The school admin sends the list back to the draft with a word for whoever made it. */
  static async reject(tenantId: string, actor: Actor, id: string, note: string | null): Promise<PromotionDto> {
    const { batch, running, to } = await PromotionService.load(new Types.ObjectId(tenantId), id, ["submitted"], "sent back");
    const by = await actorRecord(actor);
    const saved = await PromotionService.write(batch, { $set: { status: "draft", submitted: null, decision: { outcome: "rejected", by, at: new Date(), note } } }, ["submitted"], "sent back");
    Notify.promotionDecided(tenantId, actor.userId, { by: by.name, year: to.name, approved: false, note, preparedBy: PromotionService.preparedBy(batch) });
    return toPromotionDto(saved, running, to);
  }

  /** The logins of whoever sent the list and whoever made it. */
  private static preparedBy(batch: IPromotionBatch): string[] {
    return [...(batch.submitted ? [batch.submitted.by] : []), batch.createdBy].map((p) => p.userId.toString());
  }

  /**
   * The school admin approves: every student who goes on gets a place (an enrolment, no roll number yet) in the next year. Seats do not
   * stop it: where more students come than there are seats, the seats grow when the year starts (`fitYear`). Students who leave with
   * fees due do, until the school admin says why (`duesReason`, one for all of them); what they owe is worked out again when they
   * leave. A student who already has a place in the next year stops it too. The list is claimed first (the first of two requests wins);
   * if making the places fails, the ones made are taken back and the list goes back to what it was. Students who left the school since
   * the list was made are taken off it.
   */
  static async approve(tenantId: string, actor: Actor, id: string, input: { duesReason?: string | null; version?: number } = {}): Promise<PromotionDto> {
    const school = new Types.ObjectId(tenantId);
    // The school admin promotes in one step: a draft need not be sent to themselves first.
    const { batch, running, to } = await PromotionService.load(school, id, ["draft", "submitted"], "approved");
    PromotionService.stillWaiting(to);
    PromotionService.asSeen(batch, input.version);
    const targets = await targetsOf(school, to._id);
    const step = await inStep(school, batch, targets);
    const entries = step.entries.filter((e) => !step.gone.has(e.studentId.toString()));
    // A sent list too: a student who changed class since may have a stream to be chosen.
    assertComplete(entries, targets, to);
    const going = entries.filter((e) => e.outcome !== "leave" && e.toClassId);

    // Places this list made before it was opened again are its own (`reopen`), and are made anew below.
    if (await Enrolment.exists({ tenantId: school, academicYearId: to._id, studentId: { $in: going.map((e) => e.studentId) }, promotionBatchId: { $ne: batch._id } })) {
      throw ApiError.conflict(`Some of these students already have a place in ${to.name}.`, "ALREADY_ENROLLED");
    }
    const by = await actorRecord(actor);
    const at = new Date();
    const dues = await PromotionService.duesOf(tenantId, actor, entries, input.duesReason ?? null);

    const claimed = await PromotionService.write(
      batch,
      { $set: { entries, status: "approved", decision: { outcome: "approved", by, at, note: null }, dues: dues ? { ...dues, by, at } : null } },
      ["draft", "submitted"],
      "approved"
    );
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
      await PromotionBatch.updateOne({ _id: batch._id, tenantId: school }, { $set: { entries: batch.entries, status: batch.status, decision: batch.decision, dues: null }, $inc: { __v: 1 } });
      throw err;
    }
    Notify.promotionDecided(tenantId, actor.userId, { by: by.name, year: to.name, approved: true, note: null, preparedBy: PromotionService.preparedBy(batch) });
    return toPromotionDto(claimed, running, to);
  }

  /**
   * Who leaves by this list with fees due, and why they may: 409 `FEES_DUE` (who owes how much) until the reason is given. Only the school
   * admin gives it, so nobody else approves a list with such students. Null when nobody owes.
   */
  private static async duesOf(tenantId: string, actor: Actor, entries: IPromotionEntry[], reason: string | null) {
    const owing = await FeeLeavingService.owing(tenantId, entries.filter((e) => e.outcome === "leave").map((e) => e.studentId.toString()));
    const owes = entries.flatMap((e) => (owing.has(e.studentId.toString()) ? [{ studentId: e.studentId, name: e.name, due: owing.get(e.studentId.toString())! }] : []));
    if (owes.length === 0) return null;
    const who = owes.length === 1 ? "1 student is leaving" : `${owes.length} students are leaving`;
    if (actor.role !== "school_admin") throw ApiError.forbidden(`${who} with fees due. Only the school admin can approve this list.`, "DUES_NEED_ADMIN");
    if (!reason) {
      throw ApiError.conflict(`${who} with fees due.`, "FEES_DUE", owes.map((o) => ({ path: "duesReason", message: `${o.name}: ${rupees(o.due)} due`, studentId: o.studentId.toString(), name: o.name, due: o.due })));
    }
    return { reason, students: owes.map((o) => ({ studentId: o.studentId, amount: o.due })) };
  }

  /**
   * Takes back the places an approved list made, before the list itself is changed: when the server stops in between, the list is still
   * approved and gets them again as its year starts (`followMoves`). Places left without their list would stop the next one.
   */
  private static async takePlacesBack(batch: IPromotionBatch): Promise<void> {
    if (batch.status === "approved") await Enrolment.deleteMany({ tenantId: batch.tenantId, promotionBatchId: batch._id });
  }

  /**
   * Opens an approved list again, until the next year is on: it is a draft with everyone's decision as it was, and the places it made are
   * taken back. It has to be approved again.
   */
  static async reopen(tenantId: string, id: string): Promise<PromotionDto> {
    const school = new Types.ObjectId(tenantId);
    const { batch, running, to } = await PromotionService.load(school, id, ["approved"], "edited");
    PromotionService.stillWaiting(to);
    const { entries } = await inStep(school, batch, await targetsOf(school, to._id));
    await PromotionService.takePlacesBack(batch);
    return toPromotionDto(await PromotionService.write(batch, { $set: { entries, status: "draft", submitted: null, decision: null, dues: null } }, ["approved"], "edited"), running, to);
  }

  /**
   * Drops the list. A list that is approved takes back the places it made, as long as the next year is not on yet; after that it is part
   * of the history of the school and stays. An approved list is cancelled only by whoever may approve one (`mayApprove`): it is their
   * decision that is taken back. One cancelled by mistake can be opened again (`restore`).
   */
  static async cancel(tenantId: string, id: string, mayApprove: boolean): Promise<PromotionDto> {
    const school = new Types.ObjectId(tenantId);
    const open: PromotionStatus[] = ["draft", "submitted", "approved"];
    const { batch, running, to } = await PromotionService.load(school, id, open, "cancelled");
    PromotionService.stillWaiting(to);
    if (batch.status === "approved" && !mayApprove) {
      throw ApiError.forbidden("This list is approved, so only the school admin, or someone they let approve promotions, can cancel it.", "FORBIDDEN");
    }
    await PromotionService.takePlacesBack(batch);
    // Only as it was read: a list approved at this very moment is not dropped with its places left behind.
    return toPromotionDto(await PromotionService.write(batch, { $set: { status: "cancelled" }, $unset: { openKey: "" } }, open, "cancelled"), running, to);
  }

  /** A list cancelled by mistake is a draft again, everyone's decision as it was, while its next year still waits and no other list is open. */
  static async restore(tenantId: string, id: string): Promise<PromotionDto> {
    const { batch, running, to } = await PromotionService.load(new Types.ObjectId(tenantId), id, ["cancelled"], "opened again");
    PromotionService.stillWaiting(to);
    if (running.status !== "active") throw ApiError.conflict(`${running.name} is over, so this list can no longer be used.`, "NEXT_YEAR_NOT_WAITING");
    try {
      const saved = await PromotionService.write(batch, { $set: { status: "draft", openKey: "open", submitted: null, decision: null, dues: null } }, ["cancelled"], "opened again");
      return await toPromotionDto(saved, running, to);
    } catch (err) {
      if (isDuplicateKey(err)) throw EXISTS();
      throw err;
    }
  }
}
