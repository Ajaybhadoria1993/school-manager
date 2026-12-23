import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { RUNNER_ROLES, sameUnit, worksOnAllClasses } from "../../classroom/services/access";
import type { Caller } from "../../classroom/services/leave.service";
import { myClassesOf } from "../../classroom/services/myClass.service";
import { DocumentsService, type ReportCardDto } from "../../documents/services/documents.service";
import { resolveUnit, shownName } from "../../timetable/services/unit";
import { personOf } from "../../users/services/personOf";
import { ExamPublish, type IExamPublish } from "../models/ExamPublish";
import { ExamRelease } from "../models/ExamRelease";
import { asId } from "./dto";
import { ExamService } from "./exam.service";
import { PUBLISHED, REPORT_NOT_PUBLISHED, publishedReportOf, sentCounts, stateOf, unitKey, waitingOf, waitingWords, type PublishedForChild, type ReportStateDto } from "./published";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { placesOf } from "../../students/services/shared";
import { Exam } from "../models/Exam";
import { ResultsService } from "./results.service";
import { childrenOf } from "../../classroom/services/children";

/** What a caller of a class's report cards wants to do: read them, or write (publish, take back, a remark). */
type Want = "read" | "publish" | "remark";

const NOT_CLASS_TEACHER = (want: Want) =>
  ApiError.forbidden(
    want === "publish" ? "Only the class teacher publishes the report cards." : want === "remark" ? "Only the class teacher writes the remark." : "These report cards are for the class teacher.",
    "NOT_CLASS_TEACHER"
  );

/** The posts that publish and write the remark: the class teacher (a Mother teacher is the class teacher of a Pre-Primary class). A helper only reads. */
const PUBLISHING_POSTS = ["class_teacher", "mother_teacher"];
const READING_POSTS = [...PUBLISHING_POSTS, "helper_teacher"];

/**
 * Publishing the report cards of a class (section) for an exam (2026-12-17, docs/exams.md > Publishing the report cards): the class teacher (or the school)
 * looks at every child's report card, and once every child has a result in every paper, publishes. Only then do the parents see their child's marks, the
 * report card, and hear of it. Taking it back hides them again; nothing is deleted.
 */
export class PublishService {
  /**
   * The class teacher of this unit, or the school, may do everything; a helper teacher may read; anyone else with a part in the class is told whose it is.
   * Whoever the school lets read all the results (exams.manage: a staff member, a Coordinator) also reads every class's report cards and only reads (2026-12-18, the
   * owner: staff may see which class's children got which marks). Answers whether the caller may publish (and write the remark), for the state the screens show.
   */
  private static async mayAct(tenantId: string, caller: Caller, unit: { classId: string; sectionId: string | null }, want: Want): Promise<boolean> {
    if (RUNNER_ROLES.includes(caller.role)) return true;
    const mine = caller.role === "teacher" ? await myClassesOf(tenantId, caller.userId) : null;
    const post = mine?.classes.find((c) => c.post !== null && sameUnit(c, unit))?.post ?? null;
    const writes = post !== null && PUBLISHING_POSTS.includes(post);
    const reads = (post !== null && READING_POSTS.includes(post)) || worksOnAllClasses(caller, "exams.manage");
    if (!(want === "read" ? reads : writes)) throw NOT_CLASS_TEACHER(want);
    return writes;
  }

  /** Refused unless the caller may look at this class's report cards (and so its marksheets). */
  static async mayLook(tenantId: string, caller: Caller, unit: { classId: string; sectionId: string | null }): Promise<void> {
    await PublishService.mayAct(tenantId, caller, unit, "read");
  }

  private static async open(tenantId: string, caller: Caller, examId: string, input: { classId: string; sectionId: string | null }, want: Want = "publish") {
    // 404 first: an exam or a class that is not this school's is said so before who may.
    const exam = await ExamService.find(tenantId, examId);
    const unit = await resolveUnit(tenantId, input.classId, input.sectionId);
    const writes = await PublishService.mayAct(tenantId, caller, unit, want);
    return { exam, unit, writes };
  }

  private static async stateFor(tenantId: string, examId: string, unit: { classId: string; sectionId: string | null }, canPublish = true): Promise<ReportStateDto> {
    const [result, record, sent] = await Promise.all([
      ResultsService.ofClass(tenantId, examId, { classId: unit.classId, sectionId: unit.sectionId ?? "none" }),
      ExamPublish.findOne({ tenantId: asId(tenantId), examId: asId(examId), classId: asId(unit.classId), sectionId: unit.sectionId ? asId(unit.sectionId) : null }).lean(),
      sentCounts(asId(tenantId), asId(examId)),
    ]);
    return stateOf(result, record, canPublish, sent.get(unitKey(unit)) ?? 0);
  }

  /** Every child's report card of the class for this exam, and where the publishing stands (the class teacher's Preview). */
  static async preview(tenantId: string, caller: Caller, examId: string, input: { classId: string; sectionId: string | null }): Promise<{ report: ReportStateDto; items: ReportCardDto[] }> {
    const { unit, writes } = await PublishService.open(tenantId, caller, examId, input, "read");
    const [report, cards] = await Promise.all([PublishService.stateFor(tenantId, examId, unit, writes), DocumentsService.reportCardsOfClass(tenantId, unit.classId, examId, unit.sectionId ?? undefined)]);
    return { report, items: cards.items };
  }

  /** Publishes the class: refused while a child lacks a result; done again with no change and no second bell. */
  static async publish(tenantId: string, caller: Caller, examId: string, input: { classId: string; sectionId: string | null }): Promise<ReportStateDto> {
    const { exam, unit } = await PublishService.open(tenantId, caller, examId, input);
    const result = await ResultsService.ofClass(tenantId, examId, { classId: unit.classId, sectionId: unit.sectionId ?? "none" });
    if (result.papers.length === 0) throw ApiError.conflict("This class has no paper in this exam.", "NO_PAPERS");
    if (result.students.length === 0) throw ApiError.conflict("This class has no children yet.", "NO_STUDENTS");
    const waiting = waitingOf(result);
    if (waiting.length > 0) throw ApiError.conflict(`These marks are still to come: ${waitingWords(waiting)}.`, "MARKS_NOT_IN");

    const record = await PublishService.makePublished(tenantId, caller, exam, unit);
    const sent = await sentCounts(asId(tenantId), exam._id);
    return stateOf(result, record, true, sent.get(unitKey(unit)) ?? 0);
  }

  /**
   * Makes the class published (or brings a taken-back one alive), by the rule of 2026-12-22: the parents see a child's report only once the school sends that child
   * (ReleaseService). Published again with no change. A class published before the rule keeps showing to every parent until it is taken back.
   */
  static async makePublished(tenantId: string, caller: Caller, exam: { _id: Types.ObjectId; academicYearId: Types.ObjectId }, unit: { classId: string; sectionId: string | null }): Promise<IExamPublish> {
    const school = asId(tenantId);
    const key = { tenantId: school, examId: exam._id, classId: asId(unit.classId), sectionId: unit.sectionId ? asId(unit.sectionId) : null };
    const by = { ...(await personOf(caller.userId)), role: caller.role };
    const now = new Date();
    const revived = (await ExamPublish.findOneAndUpdate({ ...key, withdrawnAt: { $ne: null } }, { $set: { publishedAt: now, publishedBy: by, withdrawnAt: null, byChild: true } }, { new: true }).lean()) as IExamPublish | null;
    if (revived) return revived;
    try {
      return (await ExamPublish.create({ ...key, academicYearId: exam.academicYearId, publishedAt: now, publishedBy: by, withdrawnAt: null, byChild: true })).toObject() as IExamPublish;
    } catch (err) {
      // Already published (or a race lost): nothing changes.
      if ((err as { code?: number }).code !== 11000) throw err;
      return (await ExamPublish.findOne(key).lean()) as IExamPublish;
    }
  }

  /**
   * A parent's read of a child's report card (2026-12-17): only once the class is published. An exam that is not there is left to the report card itself to
   * answer 404, so a parent learns nothing from the order of the answers. Answers which results the card may show (2026-12-18): only those written in a published
   * class; nothing (undefined) for an exam that is not there.
   */
  static async refuseUnlessPublished(tenantId: string, studentId: string, examId: string): Promise<PublishedForChild["shows"] | undefined> {
    const school = asId(tenantId);
    const yearId = await AcademicYearService.activeYearId(school);
    const exam = yearId && Types.ObjectId.isValid(examId) ? await Exam.findOne({ inactiveAt: null, _id: examId, tenantId: school, academicYearId: yearId }).select("_id").lean() : null;
    if (!yearId || !exam) return undefined;
    const student = asId(studentId);
    const place = (await placesOf(school, yearId, [student])).get(studentId);
    const shows = await publishedReportOf(school, yearId, exam._id, student, place);
    if (!shows) throw REPORT_NOT_PUBLISHED();
    return shows;
  }

  /**
   * The class teacher's remark on one child's report card (2026-12-17, the owner: "class teacher apne login se remark likh sake"): the same line the school's Documents
   * page writes (`ReportRemark`, one per child and exam), but written by the class teacher of the child's own class without the school's `documents.manage`. Written empty
   * it goes. It can be written before the marks are in and changed after the class is published (the parent reads the new line).
   */
  static async writeRemark(tenantId: string, caller: Caller, examId: string, input: { classId: string; sectionId: string | null; studentId: string; remark: string }): Promise<{ remark: string | null }> {
    const { unit } = await PublishService.open(tenantId, caller, examId, input, "remark");
    // Only a child who sits in this class (section) now: a class teacher never writes on another class's card.
    if (!(await childrenOf(tenantId, unit)).some((c) => c.id === input.studentId)) throw ApiError.notFound("Student not found", "STUDENT_NOT_FOUND");
    return DocumentsService.saveRemark(tenantId, caller.userId, { studentId: input.studentId, examId, remark: input.remark });
  }

  /** Hides the results from the parents again. The record stays (who published, when); publishing again brings it back. */
  static async unpublish(tenantId: string, caller: Caller, examId: string, input: { classId: string; sectionId: string | null }): Promise<ReportStateDto> {
    const { exam, unit } = await PublishService.open(tenantId, caller, examId, input);
    // The class goes dark for the parents; the children it had sent are taken back with it, so publishing again starts from nobody sent.
    await ExamPublish.updateOne(
      { tenantId: asId(tenantId), examId: exam._id, classId: asId(unit.classId), sectionId: unit.sectionId ? asId(unit.sectionId) : null, ...PUBLISHED },
      { $set: { withdrawnAt: new Date() } }
    );
    // After the class record: if this fails the class is already dark for every parent, never the other way round.
    await ExamRelease.updateMany({ tenantId: asId(tenantId), examId: exam._id, classId: asId(unit.classId), sectionId: unit.sectionId ? asId(unit.sectionId) : null, withdrawnAt: null }, { $set: { withdrawnAt: new Date() } });
    return PublishService.stateFor(tenantId, examId, unit);
  }
}
