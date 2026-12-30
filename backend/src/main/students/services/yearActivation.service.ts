import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { reportError } from "../../../utils/logger";
import { AcademicYear, type IAcademicYear } from "../../academics/models/AcademicYear";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { NOT_INACTIVE } from "../../academics/models/status";
import { AcademicYearService, toAcademicYearDto, type AcademicYearDto } from "../../academics/services/academicYear.service";
import { settleSections } from "../../academics/services/nextYearSections";
import { isDuplicateKey } from "../../academics/services/shared";
import { copySyllabusToYear } from "../../classroom/services/syllabusYearCopy";
import { syncRunningYear } from "../../fees/services/accountSync";
import { FeeConfirmService } from "../../fees/services/feeConfirm.service";
import { FeeStructureService } from "../../fees/services/feeStructure.service";
import { FeeLeavingService, type LeftDues } from "../../fees/services/leaving.service";
import { feesThatCame } from "../../fees/services/yearEnd";
import { isFeatureOff } from "../../features/services/featureAccess.service";
import { Notify } from "../../notifications/services/events";
import { ClassTeacherService } from "../../staff/services/classTeacher.service";
import { copyChoicesToYear } from "../../subjects/services/choicesYear";
import type { PromotionOutcome } from "../constants";
import { Enrolment } from "../models/Enrolment";
import { PromotionBatch, type IPromotionBatch } from "../models/PromotionBatch";
import { Student } from "../models/Student";
import { SYSTEM, type Actor } from "./actor";
import { fullName } from "./shared";
import { classAbove } from "../classNumber";
import { followMoves } from "./promotionStep";
import { fitYear } from "./seatRaise";
import { StudentStatusService } from "./status.service";

/** Written where a student owes on the last day and owed nothing when the list was approved. */
const NO_REASON = "no reason was given, because the fees became due after the promotion was approved";

/**
 * Switching the next academic year on: the running year is closed and the waiting one becomes the school's year, in one guarded step
 * (the database allows one active year, so a second request cannot also win). Before anything changes it is checked that every
 * student of the running year has a place in the next one (promoted or staying: the approved promotion list) or is leaving (that same
 * list): nobody is left without a class by accident. After the switch the students who leave are made inactive ("Passed out after
 * 2026-2027" from a class with none above it, "Not continuing in 2027-2028" from another) and the list is marked done. One who still
 * owes fees that day leaves with that on their record, and the reason given at the approval. Each class keeps its class teacher, each child
 * the subjects they chose, each subject its chapters with none done, and the fees of a class stay the same until the school changes them. A class or section with more students than
 * seats gets the seats for them, and the people who run the school are told how the year began. Nothing is deleted: every record of the closed year stays with that year. A switch that was cut short
 * (the server went down in the middle) is finished by `recover`: the list stays `approved` until everything after the switch is done.
 */
export class YearActivationService {
  static async activate(tenantId: string, actor: Actor, yearId: string): Promise<AcademicYearDto & { leftSchool: number }> {
    const school = new Types.ObjectId(tenantId);
    const to = await AcademicYear.findOne({ _id: yearId, tenantId: school }).lean();
    if (!to) throw ApiError.notFound("That academic year is not in your school.", "ACADEMIC_YEAR_NOT_FOUND");
    if (to.status !== "pending") throw ApiError.conflict(`${to.name} is not waiting: only the next year can be switched on.`, "NEXT_YEAR_NOT_WAITING");
    const running = await AcademicYear.findOne({ tenantId: school, status: "active" }).lean();
    if (!running) throw ApiError.conflict("Your school has no running academic year to close.", "NO_ACTIVE_YEAR");

    // The approved list says who goes on and who leaves, from the class each student is in today.
    const batch = await PromotionBatch.findOne({ tenantId: school, toAcademicYearId: to._id, status: "approved" }).lean();
    if (batch) batch.entries = await followMoves(school, batch, to);
    const leavingIds = new Set((batch?.entries ?? []).filter((e) => e.outcome === "leave").map((e) => e.studentId.toString()));

    // Everyone in a class this year needs a place next year, or to be leaving.
    const here = await Enrolment.find({ tenantId: school, academicYearId: running._id, status: "active" }).select("studentId").lean();
    const hereIds = here.map((e) => e.studentId);
    const next = new Set((await Enrolment.find({ tenantId: school, academicYearId: to._id, studentId: { $in: hereIds } }).select("studentId").lean()).map((e) => e.studentId.toString()));
    const unplaced = hereIds.filter((id) => !next.has(id.toString()) && !leavingIds.has(id.toString()));
    if (unplaced.length > 0) {
      const sample = await Student.find({ tenantId: school, _id: { $in: unplaced.slice(0, 10) } }).select("firstName lastName").lean();
      const count = unplaced.length === 1 ? "1 student has" : `${unplaced.length} students have`;
      throw ApiError.conflict(
        `${count} no place in ${to.name} yet. Make the promotion list and get it approved first, or make those students inactive.`,
        "UNPLACED_STUDENTS",
        [{ path: "students", message: `Without a place: ${sample.map(fullName).join(", ")}${unplaced.length > sample.length ? " and others" : ""}`, count: unplaced.length }]
      );
    }

    // Every student of the closing year has a fee account first, so what they owe stays on the record.
    await syncRunningYear(school);
    const dues = batch ? await YearActivationService.duesOf(tenantId, batch) : new Map();

    // Every class starts the new year with the class teacher and the fees it has now; the school changes them when it likes. The subjects each child chose go along.
    await ClassTeacherService.keepForYear(school, running._id, to._id);
    await FeeStructureService.carryToYear(school, running, to);
    await copyChoicesToYear(school, running._id, to._id);
    // Each subject has its chapters again, with none done.
    await copySyllabusToYear(school, running._id, to._id);

    // The switch: close the running year, then switch the waiting one on; if the second fails, the first is taken back.
    const closed = await AcademicYear.updateOne({ _id: running._id, tenantId: school, status: "active" }, { $set: { status: "closed", closedAt: new Date() } });
    if (closed.modifiedCount === 0) throw ApiError.conflict("The academic year changed while you were switching. Reload and try again.", "ACADEMIC_YEAR_CHANGED");
    const reopen = () => AcademicYear.updateOne({ _id: running._id, tenantId: school, status: "closed" }, { $set: { status: "active" }, $unset: { closedAt: "" } });
    let activated;
    try {
      activated = await AcademicYear.findOneAndUpdate({ _id: to._id, tenantId: school, status: "pending" }, { $set: { status: "active", activatedAt: new Date() } }, { new: true }).lean();
    } catch (err) {
      await reopen();
      if (isDuplicateKey(err)) throw ApiError.conflict("The academic year changed while you were switching. Reload and try again.", "ACADEMIC_YEAR_CHANGED");
      throw err;
    }
    // Somebody who opened a screen in that moment had it switched on already (`AcademicYearService.resumeSwitch`): the rest is done here.
    activated ??= await AcademicYear.findOne({ _id: to._id, tenantId: school, status: "active" }).lean();
    if (!activated) {
      await reopen();
      throw ApiError.conflict(`${to.name} is no longer waiting.`, "NEXT_YEAR_NOT_WAITING");
    }

    return { ...toAcademicYearDto(activated), leftSchool: await YearActivationService.finish(tenantId, actor, running, activated, batch, dues) };
  }

  /**
   * Finishes a switch that was cut short, whichever step the server went down at: the next year is switched on when the old one was closed
   * and it was not, and an approved list whose year is on is carried out (the students who leave, the seats). Nothing to do for every
   * other school. Every step may run twice: a student is made inactive once, seats are only raised.
   */
  static async recover(tenantId: string): Promise<boolean> {
    const school = new Types.ObjectId(tenantId);
    const resumed = await AcademicYearService.resumeSwitch(school);
    const to = resumed ?? (await AcademicYear.findOne({ tenantId: school, status: "active" }).lean());
    if (!to) return false;
    const batch = await PromotionBatch.findOne({ tenantId: school, toAcademicYearId: to._id, status: "approved" }).lean();
    if (!batch) {
      if (resumed) await YearActivationService.fit(school, to._id);
      return !!resumed;
    }
    const from = await AcademicYear.findOne({ _id: batch.academicYearId, tenantId: school }).lean();
    if (!from) return !!resumed;
    const by = batch.decision?.by ?? SYSTEM;
    await YearActivationService.finish(tenantId, { userId: by.userId.toString(), role: by.role }, from, to, batch, await YearActivationService.duesOf(tenantId, batch));
    return true;
  }

  /** What those who leave owe today (not at the approval), with the reason given then: one who paid since leaves with nothing to say. */
  private static async duesOf(tenantId: string, batch: IPromotionBatch): Promise<LeftDues> {
    const said = new Set((batch.dues?.students ?? []).map((x) => x.studentId.toString()));
    const owing = await FeeLeavingService.owing(tenantId, batch.entries.filter((e) => e.outcome === "leave").map((e) => e.studentId.toString()));
    return new Map([...owing].map(([id, amount]) => [id, { amount, reason: batch.dues && said.has(id) ? batch.dues.reason : NO_REASON }]));
  }

  /** The seats of the new year: the classes given another number of sections, then every place with more students than seats. The year is on already, so a failure here is told and does not undo it. */
  private static async fit(school: Types.ObjectId, yearId: Types.ObjectId): Promise<void> {
    await settleSections(school, yearId)
      .then(() => fitYear(school, yearId))
      .catch((err) => reportError(err, { source: "promotionSeats", tenantId: school.toString() }));
  }

  /** What follows the switch, the list marked done last (see `recover`). Answers how many students left. */
  private static async finish(
    tenantId: string,
    actor: Actor,
    running: Pick<IAcademicYear, "_id" | "name">,
    to: Pick<IAcademicYear, "_id" | "name">,
    batch: IPromotionBatch | null,
    dues: LeftDues
  ): Promise<number> {
    const school = new Types.ObjectId(tenantId);
    const leaving = (batch?.entries ?? []).filter((e) => e.outcome === "leave");
    // The students who leave are inactive now; their place is read from the year that just closed. Then the list is done.
    let leftSchool = 0;
    if (batch) {
      // Passed out: from a class with nothing above it (each stream of Class 12), among the classes the school still runs.
      const classes = await SchoolClass.find({ tenantId: school, ...NOT_INACTIVE }).sort({ order: 1, _id: 1 }).select("name").lean();
      const inOrder = classes.map((c) => ({ id: c._id.toString(), className: c.name }));
      const lastOnes = new Set(inOrder.filter((_, at) => classAbove(inOrder, at).last).map((c) => c.id));
      const passedOut = leaving.filter((e) => lastOnes.has(e.fromClassId.toString())).map((e) => e.studentId.toString());
      const others = leaving.filter((e) => !lastOnes.has(e.fromClassId.toString())).map((e) => e.studentId.toString());
      for (const [ids, reason] of [[passedOut, `Passed out after ${running.name}`], [others, `Not continuing in ${to.name}`]] as const) {
        if (ids.length === 0) continue;
        leftSchool += (await StudentStatusService.deactivate(tenantId, actor, ids, reason, null, running._id, dues)).deactivated;
      }
    }
    await YearActivationService.fit(school, to._id);
    if (batch) {
      await PromotionBatch.updateOne({ _id: batch._id, tenantId: school, status: "approved" }, { $set: { status: "applied", appliedAt: new Date() }, $unset: { openKey: "" }, $inc: { __v: 1 } });
    }
    await YearActivationService.tell(school, to, batch, leftSchool).catch((err) => reportError(err, { source: "promotionStarted", tenantId }));
    return leftSchool;
  }

  /** Tells the people who run the school, and whoever prepares the promotion, how the year began; whoever sets the fees, which ones came along; and whoever may, that single students' fees wait for their word. */
  private static async tell(school: Types.ObjectId, to: Pick<IAcademicYear, "_id" | "name">, batch: IPromotionBatch | null, left: number): Promise<void> {
    const here = new Set((await Enrolment.find({ tenantId: school, academicYearId: to._id, status: "active" }).select("studentId").lean()).map((e) => e.studentId.toString()));
    const count = (outcome: PromotionOutcome) => (batch?.entries ?? []).filter((e) => e.outcome === outcome && here.has(e.studentId.toString())).length;
    const promotion = !(await isFeatureOff(school, "promotion"));
    Notify.yearStarted(school.toString(), { year: to.name, promotion, movedUp: count("promote"), stay: count("retain"), left, waiting: count("pending") });
    const fees = (await isFeatureOff(school, "fees")) ? null : await feesThatCame(school, to._id);
    if (fees) Notify.feesCameAlong(school.toString(), { year: to.name, ...fees });
    if (!(await isFeatureOff(school, "fees"))) await FeeConfirmService.tell(school.toString());
  }
}
