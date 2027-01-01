import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { childrenOf } from "../../classroom/services/children";
import type { Caller } from "../../classroom/services/leave.service";
import { rupees } from "../../fees/services/accountCalc";
import { feeStandingOf, type FeeStanding } from "../../fees/services/standing";
import { Notify } from "../../notifications/services/events";
import { resolveUnit, shownName } from "../../timetable/services/unit";
import { personOf } from "../../users/services/personOf";
import { ExamPublish } from "../models/ExamPublish";
import { ExamRelease } from "../models/ExamRelease";
import { asId } from "./dto";
import { ExamService } from "./exam.service";
import { PUBLISHED, publishedOf, sendsResults, waitingOf, waitingWords, type PublishedDto } from "./published";
import { PublishService } from "./publish.service";
import { ResultsService } from "./results.service";

export interface ReleaseDto {
  exam: { id: string; name: string };
  label: string;
  /** Every child has a result in every paper: a class that is not ready cannot be sent. */
  ready: boolean;
  waiting: { subject: string; left: number }[];
  /** The class's subjects with no paper in the exam, said before sending (nothing is refused for them); left out when there is none. */
  noPaper?: string[];
  published: PublishedDto | null;
  /** The class was published before children were sent one by one: every parent already sees it, until the school takes it back. */
  everyoneSees: boolean;
  children: {
    id: string;
    name: string;
    admissionNumber: string;
    rollNumber: number | null;
    fees: FeeStanding;
    /** Sent to the parents: when, by whom, and what the child still owed that day (0: nothing). */
    sent: { at: string; by: string; withDues: number } | null;
    /** A teacher changed a mark after the child was sent, so the result was taken back from the parents: to be checked and sent again. */
    marksChanged?: true;
  }[];
}

const NOT_SCHOOL = () => ApiError.forbidden("Only the school sends the report cards to the parents.", "NOT_SCHOOL");

/**
 * Sending a child's result to the parents' app (2026-12-22, the owner: "by default parent nahi dekh sakta; school dekhe ki fees submit hai, ya kisi bhi condition
 * mein bhej de"). The school (admin, principal, whoever it gave exams.release) sees every child of a class with what is due on their fees and sends the ones it chooses; the parents of a
 * child not sent see nothing of the exam. A child with a fee due is sent only when the school says so (`allowDues`), and the amount is kept with the record.
 */
export class ReleaseService {
  private static async open(tenantId: string, caller: Caller, examId: string, input: { classId: string; sectionId: string | null }) {
    // 404 first: an exam or a class that is not this school's is said so before who may.
    const exam = await ExamService.find(tenantId, examId);
    const unit = await resolveUnit(tenantId, input.classId, input.sectionId);
    if (!sendsResults(caller)) throw NOT_SCHOOL();
    return { exam, unit };
  }

  static async get(tenantId: string, caller: Caller, examId: string, input: { classId: string; sectionId: string | null }): Promise<ReleaseDto> {
    const { exam, unit } = await ReleaseService.open(tenantId, caller, examId, input);
    return ReleaseService.view(tenantId, exam, unit);
  }

  private static async view(tenantId: string, exam: { _id: Types.ObjectId; name: string }, unit: Awaited<ReturnType<typeof resolveUnit>>): Promise<ReleaseDto> {
    const school = asId(tenantId);
    const place = { classId: asId(unit.classId), sectionId: unit.sectionId ? asId(unit.sectionId) : null };
    const [result, record, children, label] = await Promise.all([
      ResultsService.ofClass(tenantId, exam._id.toString(), { classId: unit.classId, sectionId: unit.sectionId ?? "none" }),
      ExamPublish.findOne({ tenantId: school, examId: exam._id, ...place, ...PUBLISHED }).lean(),
      childrenOf(tenantId, unit),
      shownName(tenantId, unit),
    ]);
    const ids = children.map((c) => asId(c.id));
    const [standing, sent] = await Promise.all([
      feeStandingOf(school, unit.yearId, ids),
      ExamRelease.find({ tenantId: school, examId: exam._id, studentId: { $in: ids } }).lean(),
    ]);
    const sentOf = new Map(sent.filter((r) => !r.withdrawnAt).map((r) => [r.studentId.toString(), r]));
    const changed = new Set(sent.filter((r) => r.withdrawnAt && r.marksChangedAt).map((r) => r.studentId.toString()));
    const waiting = waitingOf(result);
    return {
      exam: { id: exam._id.toString(), name: exam.name },
      label,
      ready: result.papers.length > 0 && result.students.length > 0 && waiting.length === 0,
      waiting,
      ...(result.noPaper ? { noPaper: result.noPaper } : {}),
      published: publishedOf(record),
      everyoneSees: !!record && !record.byChild,
      children: children.map((c) => {
        const r = sentOf.get(c.id);
        return { ...c, fees: standing.get(c.id)!, sent: r ? { at: r.releasedAt.toISOString(), by: r.releasedBy.name, withDues: r.withDues } : null, ...(changed.has(c.id) ? { marksChanged: true as const } : {}) };
      }),
    };
  }

  /** Sends these children's results to their parents' app. The ones already sent stay as they are and are not told twice. */
  static async send(tenantId: string, caller: Caller, examId: string, input: { classId: string; sectionId: string | null; studentIds: string[]; allowDues: boolean }): Promise<ReleaseDto> {
    const { exam, unit } = await ReleaseService.open(tenantId, caller, examId, input);
    const school = asId(tenantId);
    const view = await ReleaseService.view(tenantId, exam, unit);
    if (view.everyoneSees) throw ApiError.conflict("Every parent of this class already sees the report cards. Take them back first to send child by child.", "OPEN_TO_ALL");
    const chosen = [...new Set(input.studentIds)];
    const inClass = new Map(view.children.map((c) => [c.id, c]));
    if (chosen.some((id) => !inClass.has(id))) throw ApiError.badRequest("A child in this list is not in this class.", "NOT_IN_CLASS");
    // A child's result needs every paper marked: the same rule as publishing the class.
    const result = await ResultsService.ofClass(tenantId, examId, { classId: unit.classId, sectionId: unit.sectionId ?? "none" });
    if (result.papers.length === 0) throw ApiError.conflict("This class has no paper in this exam.", "NO_PAPERS");
    if (result.students.length === 0) throw ApiError.conflict("This class has no children yet.", "NO_STUDENTS");
    if (view.waiting.length > 0) throw ApiError.conflict(`These marks are still to come: ${waitingWords(view.waiting)}.`, "MARKS_NOT_IN");

    const owing = chosen.map((id) => inClass.get(id)!).filter((c) => c.fees.dueNow > 0 && !c.sent);
    if (owing.length > 0 && !input.allowDues) {
      const who = owing.map((c) => `${c.name} (${rupees(c.fees.dueNow)})`).join(", ");
      throw ApiError.conflict(`These children have fees due: ${who}. Send them only if you decide to.`, "FEES_DUE", owing.map((c) => ({ path: c.id, message: `${c.name} owes ${rupees(c.fees.dueNow)}` })));
    }

    await PublishService.makePublished(tenantId, caller, exam, unit);
    const by = { ...(await personOf(caller.userId)), role: caller.role };
    const now = new Date();
    const fresh = chosen.map((id) => inClass.get(id)!).filter((c) => !c.sent);
    // A child who was told once and was taken back is not told again when sent again (the class sent a second time rings nobody), unless a teacher changed a mark in between.
    const told = new Set((await ExamRelease.find({ tenantId: school, examId: exam._id, studentId: { $in: fresh.map((c) => asId(c.id)) }, notifiedAt: { $ne: null } }).select("studentId").lean()).map((r) => r.studentId.toString()));
    const toTell = fresh.filter((c) => !told.has(c.id));
    const tellNow = new Set(toTell.map((c) => c.id));
    const where = { academicYearId: exam.academicYearId, classId: asId(unit.classId), sectionId: unit.sectionId ? asId(unit.sectionId) : null };
    // One write for the class; if it fails part way, what it made is taken back so the school is not left with some children sent.
    try {
      if (fresh.length > 0) {
        await ExamRelease.bulkWrite(
          fresh.map((c) => ({
            updateOne: {
              filter: { tenantId: school, examId: exam._id, studentId: asId(c.id) },
              update: { $set: { ...where, releasedAt: now, releasedBy: by, withDues: c.fees.dueNow, withdrawnAt: null, marksChangedAt: null, ...(tellNow.has(c.id) ? { notifiedAt: now } : {}) } },
              upsert: true,
            },
          })),
          { ordered: true }
        );
      }
    } catch (err) {
      await ExamRelease.updateMany({ tenantId: school, examId: exam._id, studentId: { $in: fresh.map((c) => asId(c.id)) }, releasedAt: now }, { $set: { withdrawnAt: new Date() } }).catch(() => undefined);
      throw err;
    }
    if (toTell.length > 0) {
      Notify.examPublished(tenantId, caller.userId, {
        unit: { classId: unit.classId, sectionId: unit.sectionId, label: view.label },
        examName: exam.name,
        by: by.name,
        children: toTell.map((c) => ({ id: c.id, name: c.name })),
      });
    }
    return ReleaseService.view(tenantId, exam, unit);
  }

  /** Takes these children's results back from their parents. Nothing is deleted; sending again brings it back. */
  static async withdraw(tenantId: string, caller: Caller, examId: string, input: { classId: string; sectionId: string | null; studentIds: string[] }): Promise<ReleaseDto> {
    const { exam, unit } = await ReleaseService.open(tenantId, caller, examId, input);
    const school = asId(tenantId);
    const view = await ReleaseService.view(tenantId, exam, unit);
    const inClass = new Set(view.children.map((c) => c.id));
    if (input.studentIds.some((id) => !inClass.has(id))) throw ApiError.badRequest("A child in this list is not in this class.", "NOT_IN_CLASS");
    await ExamRelease.updateMany({ tenantId: school, examId: exam._id, studentId: { $in: input.studentIds.map(asId) }, withdrawnAt: null }, { $set: { withdrawnAt: new Date() } });
    return ReleaseService.view(tenantId, exam, unit);
  }
}
