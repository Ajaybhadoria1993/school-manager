import { Types } from "mongoose";
import { indiaNow } from "../../../utils/clock";
import { reportError } from "../../../utils/logger";
import { publishChange } from "../../../realtime/socket";
import { AcademicYear, type IAcademicYear } from "../../academics/models/AcademicYear";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { Section } from "../../academics/models/Section";
import { AcademicYearService, calendarDayOf } from "../../academics/services/academicYear.service";
import { yearEndInTurn } from "../../academics/services/yearEndQueue";
import { Allotment } from "../../subjects/models/Allotment";
import { Tenant } from "../../tenants/models/Tenant";
import { Timetable } from "../../timetable/models/Timetable";
import { copyTimetableToYear } from "../../timetable/services/yearCopy";
import { Enrolment } from "../models/Enrolment";
import { PromotionBatch, type IPromotionEntry } from "../models/PromotionBatch";
import { Student } from "../models/Student";
import { SYSTEM, type Actor } from "./actor";
import { Shares } from "./promotionPlaces";
import { followMoves } from "./promotionStep";
import { fullName } from "./shared";
import { YearActivationService } from "./yearActivation.service";

/**
 * The academic year runs by itself (2026-12-04): once the running year's last day is over, the next one (made here if nobody's
 * promotion made it) becomes the school's year. An APPROVED promotion list takes effect with it. Every student it does not speak
 * for keeps their class in the new year and is listed as waiting (`PromotionAfterService.pending`), to be promoted whenever the school
 * does it; a list that was not approved is not applied, but what it said about each of them is kept for whoever promotes them (`plan`). The server asks `runDue` every few minutes (see `startYearRollover`).
 */
export class YearRolloverService {
  /** Every running school whose year is over. One school's failure does not stop the others. */
  static async runDue(): Promise<void> {
    const schools = await Tenant.find({ approvalStatus: "approved", isActive: true }).select("_id parentTenantId").lean();
    const open = new Set(schools.map((s) => s._id.toString()));
    for (const school of schools) {
      // A medium of a school that is switched off is off too.
      if (school.parentTenantId && !open.has(school.parentTenantId.toString())) continue;
      const tenantId = school._id.toString();
      try {
        await yearEndInTurn(tenantId, () => YearRolloverService.rollOver(tenantId));
      } catch (err) {
        reportError(err, { source: "yearRollover", tenantId });
      }
    }
  }

  /** One year forward for one school, only when its running year is over; a switch the server did not finish the last time is finished first. */
  static async rollOver(tenantId: string): Promise<void> {
    const school = new Types.ObjectId(tenantId);
    if (await YearActivationService.recover(tenantId)) publishChange({ tenantId, area: "academics" });
    const over = await AcademicYear.findOne({ tenantId: school, status: "active" }).select("endDate").lean();
    if (!over || calendarDayOf(over.endDate) >= indiaNow().date) return;

    const { running, next, sectionMap } = await AcademicYearService.ensureNext(tenantId);
    // Whoever the approved list speaks for goes where it says, from where they are today; only the others wait.
    const list = await PromotionBatch.findOne({ tenantId: school, toAcademicYearId: next._id, status: "approved" }).lean();
    if (list) await followMoves(school, list, next);
    await YearRolloverService.keepWaiting(school, running, next);
    // What each class studies and its timetable go along (as drafts), unless the next year has some already.
    const there = { tenantId: school, academicYearId: next._id };
    if (!(await Allotment.exists(there)) && !(await Timetable.exists(there))) await copyTimetableToYear(tenantId, running._id, next._id, sectionMap);

    // Whoever the list sends away is let go in the name of the person who approved it.
    const approved = await PromotionBatch.findOne({ tenantId: school, toAcademicYearId: next._id, status: "approved" }).select("decision").lean();
    const by = approved?.decision?.by ?? SYSTEM;
    const actor: Actor = { userId: by.userId.toString(), role: by.role };
    await YearActivationService.activate(tenantId, actor, next._id.toString());
    // Nobody pressed anything, so the open screens are told from here.
    publishChange({ tenantId, area: "academics" });
  }

  /**
   * Everyone in a class who has no place in the next year (and is not leaving by an approved list) gets one in the SAME class, and is
   * written on the list as waiting. The list is written first and the places after it, so a run that stops half way is finished by
   * the next one.
   */
  private static async keepWaiting(school: Types.ObjectId, running: Pick<IAcademicYear, "_id">, next: Pick<IAcademicYear, "_id" | "startDate">) {
    const batch = await PromotionBatch.findOne({ tenantId: school, toAcademicYearId: next._id, openKey: "open" }).lean();
    const approved = batch?.status === "approved";
    const leaving = new Set(approved ? batch.entries.filter((e) => e.outcome === "leave").map((e) => e.studentId.toString()) : []);

    const here = await Enrolment.find({ tenantId: school, academicYearId: running._id, status: "active" }).lean();
    const placed = new Set(
      (await Enrolment.find({ tenantId: school, academicYearId: next._id, studentId: { $in: here.map((e) => e.studentId) } }).select("studentId").lean()).map((e) => e.studentId.toString())
    );
    const waiting = here.filter((e) => !placed.has(e.studentId.toString()) && !leaving.has(e.studentId.toString()));
    if (waiting.length === 0) return;

    const [students, classes, fromSections, toSections] = await Promise.all([
      Student.find({ tenantId: school, _id: { $in: waiting.map((e) => e.studentId) } }).select("firstName lastName admissionNumber").lean(),
      SchoolClass.find({ tenantId: school, _id: { $in: waiting.map((e) => e.classId) } }).select("name").lean(),
      Section.find({ tenantId: school, academicYearId: running._id }).select("name nameKey").lean(),
      Section.find({ tenantId: school, academicYearId: next._id }).select("classId name nameKey").lean(),
    ]);
    const studentOf = new Map(students.map((s) => [s._id.toString(), s]));
    const classOf = new Map(classes.map((c) => [c._id.toString(), c.name]));
    const sectionOf = new Map(fromSections.map((s) => [s._id.toString(), s]));
    const before = new Map((batch?.entries ?? []).map((e) => [e.studentId.toString(), e]));
    // The same section of the same class; whoever's section is not there next year is put where the fewest are.
    const sectionsOf = (classId: Types.ObjectId) => toSections.filter((s) => s.classId.equals(classId)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const sameSection = (e: (typeof waiting)[number]) => sectionsOf(e.classId).find((s) => e.sectionId && s.nameKey === sectionOf.get(e.sectionId.toString())?.nameKey);
    const shares = new Shares();
    for (const e of waiting) {
      const same = sameSection(e);
      if (same) shares.put(same._id);
    }

    const entries: IPromotionEntry[] = waiting.flatMap((e) => {
      const student = studentOf.get(e.studentId.toString());
      const className = classOf.get(e.classId.toString());
      if (!student || !className) return [];
      const from = e.sectionId ? sectionOf.get(e.sectionId.toString()) : undefined;
      const mine = sectionsOf(e.classId);
      const same = sameSection(e);
      const emptiest = same ? null : shares.emptiest({ sections: mine.map((s) => ({ id: s._id.toString() })) });
      if (emptiest) shares.put(emptiest);
      const to = same ?? mine.find((s) => s._id.toString() === emptiest);
      const was = before.get(e.studentId.toString());
      return [
        {
          studentId: e.studentId,
          name: fullName(student),
          admissionNumber: student.admissionNumber,
          fromEnrolmentId: e._id,
          fromClassId: e.classId,
          fromClassName: className,
          fromSectionId: e.sectionId ?? null,
          fromSectionName: from?.name ?? null,
          outcome: "pending" as const,
          toClassId: e.classId,
          toClassName: className,
          toSectionId: to?._id ?? null,
          toSectionName: to?.name ?? null,
          // A result already read or typed is not lost.
          percent: was?.percent ?? null,
          failedSubjects: was?.failedSubjects ?? [],
          incomplete: was?.incomplete ?? false,
          resultFrom: was?.resultFrom ?? null,
          resolution: null,
          // Nor is what the list said for them: the stream chosen, Stay, Leave. Of an approved list nothing is left over like that.
          plan: !approved && was && was.outcome !== "pending" && was.fromClassId.equals(e.classId) ? { outcome: was.outcome, classId: was.toClassId ?? null, sectionId: was.toSectionId ?? null } : null,
        },
      ];
    });

    const decision = { outcome: "approved" as const, by: SYSTEM, at: new Date(), note: null };
    if (!batch) {
      await PromotionBatch.create({ tenantId: school, academicYearId: running._id, toAcademicYearId: next._id, status: "approved", entries, createdBy: SYSTEM, decision });
    } else {
      // An approved list keeps what it decided; one that was not approved decided nothing, so only those waiting are on it.
      const again = new Set(entries.map((e) => e.studentId.toString()));
      const kept = approved ? batch.entries.filter((e) => !again.has(e.studentId.toString())) : [];
      await PromotionBatch.updateOne(
        { _id: batch._id, tenantId: school },
        { $set: { entries: [...kept, ...entries], status: "approved", ...(approved ? {} : { decision }) }, $inc: { __v: 1 } }
      );
    }
    const list = await PromotionBatch.findOne({ tenantId: school, toAcademicYearId: next._id, openKey: "open" }).select("_id").lean();
    await Enrolment.insertMany(
      entries.map((e) => ({
        tenantId: school,
        studentId: e.studentId,
        academicYearId: next._id,
        classId: e.toClassId,
        sectionId: e.toSectionId,
        rollNumber: null,
        status: "active",
        promotionBatchId: list?._id ?? null,
        enrolledAt: next.startDate,
      }))
    );
  }
}

/** Looks every few minutes (and once when the server comes up) for schools whose year is over. Returns how to stop. */
export function startYearRollover(everyMs = 15 * 60_000): () => void {
  let running = false;
  const tick = () => {
    if (running) return;
    running = true;
    YearRolloverService.runDue()
      .catch((err) => reportError(err, { source: "yearRollover" }))
      .finally(() => (running = false));
  };
  const timer = setInterval(tick, everyMs);
  timer.unref();
  tick();
  return () => clearInterval(timer);
}
