import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { RUNNER_ROLES, teacherOfUser } from "../../classroom/services/access";
import type { Caller } from "../../classroom/services/leave.service";
import { ChangeRequest } from "../../requests/models/ChangeRequest";
import { ChangeRequestService } from "../../requests/services/changeRequest.service";
import { Allotment } from "../../subjects/models/Allotment";
import { Subject } from "../../subjects/models/Subject";
import { User } from "../../users/models/User";
import { Exam } from "../models/Exam";
import { ExamChapters, type IExamChapters } from "../models/ExamChapters";
import { ExamPaper } from "../models/ExamPaper";
import { asId, toDay } from "./dto";
import { LIVE } from "./live";

/**
 * The chapters of a paper for one class (2026-12-09, the owner; docs/exams.md > Chapters of a paper): the subject's teacher in that class
 * writes them on their Exams page; they wait for the school admin (a request `exam_chapters` on the Requests page) and, accepted, show in
 * the timetable. A change is sent the same way; declined, the old chapters stay. The admin (and a principal the admin lets answer requests)
 * writes them at once.
 */

/** Where one class's chapters of a paper stand for the people who read them. */
export interface ChaptersDto {
  /** The accepted chapters (the timetable shows these); null while none were accepted. */
  approved: string | null;
  /** What waits for the admin; null when nothing waits. */
  waiting: string | null;
  /** The last change the admin declined, with the admin's words (shown until the next one is sent). */
  declined: { text: string; note: string | null } | null;
}

export const KIND = "exam_chapters";
const PAPER_NOT_FOUND = () => ApiError.notFound("Paper not found", "PAPER_NOT_FOUND");
const NOT_THEIR_PAPER = () => ApiError.forbidden("Only the teacher of this subject in this class writes its chapters.", "NOT_THEIR_SUBJECT");
const WAITING = () => ApiError.conflict("Your chapters are already with the school admin. Wait for the answer.", "CHAPTERS_WAITING");
const SAME = () => ApiError.conflict("These are already the chapters of this paper.", "NOTHING_CHANGED");

export const chaptersDto = (doc: Pick<IExamChapters, "approved" | "pending" | "declined"> | undefined): ChaptersDto => ({
  approved: doc?.approved?.text ?? null,
  waiting: doc?.pending?.text ?? null,
  declined: doc?.declined ? { text: doc.declined.text, note: doc.declined.note ?? null } : null,
});

const key = (paperId: unknown, classId: unknown) => `${String(paperId)}:${String(classId)}`;

export class ExamChaptersService {
  /** The chapters of these papers, by "paperId:classId". */
  static async of(tenantId: string | Types.ObjectId, paperIds: Types.ObjectId[]): Promise<Map<string, IExamChapters>> {
    if (paperIds.length === 0) return new Map();
    const rows = await ExamChapters.find({ tenantId: asId(tenantId), paperId: { $in: paperIds } }).lean();
    return new Map(rows.map((r) => [key(r.paperId, r.classId), r]));
  }

  static keyOf = key;

  /** The teacher (or the school) writes one class's chapters of a paper. */
  static async write(tenantId: string, caller: Caller, paperId: string, classId: string, text: string): Promise<ChaptersDto> {
    const school = asId(tenantId);
    const paper = Types.ObjectId.isValid(paperId) ? await ExamPaper.findOne({ tenantId: school, _id: asId(paperId) }).lean() : null;
    if (!paper || !(await Exam.exists({ ...LIVE, tenantId: school, _id: paper.examId }))) throw PAPER_NOT_FOUND();
    if (!paper.classIds.some((c) => c.toString() === classId)) throw ApiError.notFound("This class does not sit this paper", "CLASS_NOT_IN_PAPER");

    const runs = RUNNER_ROLES.includes(caller.role);
    if (!runs) {
      const teacher = caller.role === "teacher" ? await teacherOfUser(tenantId, caller.userId) : null;
      const teaches = teacher && (await Allotment.exists({ tenantId: school, academicYearId: paper.academicYearId, classId: asId(classId), subjectId: paper.subjectId, teacherId: teacher._id }));
      if (!teaches) throw NOT_THEIR_PAPER();
    }

    const filter = { tenantId: school, paperId: paper._id, classId: asId(classId) };
    const doc = await ExamChapters.findOne(filter).lean();
    const words = text.trim();
    if (doc?.pending) throw WAITING();
    if (doc?.approved?.text === words) throw SAME();

    const user = await User.findById(caller.userId).select("name").lean();
    const version = { text: words, by: { userId: asId(caller.userId), name: user?.name ?? "The school" }, at: new Date() };
    const base = { academicYearId: paper.academicYearId, examId: paper.examId, subjectId: paper.subjectId };

    // Whoever answers requests writes them at once.
    if (await ChangeRequestService.mayDecide(tenantId, caller.role)) {
      const saved = await ExamChapters.findOneAndUpdate(filter, { $set: { ...base, approved: version, pending: null, declined: null } }, { upsert: true, new: true }).lean();
      return chaptersDto(saved!);
    }

    const [subject, klass, exam] = await Promise.all([
      Subject.findOne({ tenantId: school, _id: paper.subjectId }).select("name").lean(),
      SchoolClass.findOne({ tenantId: school, _id: asId(classId) }).select("name").lean(),
      Exam.findOne({ tenantId: school, _id: paper.examId }).select("name").lean(),
    ]);
    const asked = await ChangeRequestService.create(
      tenantId,
      caller,
      { kind: KIND, targetId: paper._id.toString(), part: classId },
      doc?.approved ? "Change of the chapters" : "Chapters for the exam",
      {
        title: `Exam chapters: ${subject?.name ?? "A subject"}, ${klass?.name ?? "a class"}`,
        detail: `${exam?.name ?? "An exam"} · ${toDay(paper.date)}${doc?.approved ? ` · Now: ${doc.approved.text}` : ""} · New: ${words}`,
      }
    );
    const saved = await ExamChapters.findOneAndUpdate(filter, { $set: { ...base, pending: { ...version, requestId: asId(asked.id) }, declined: null } }, { upsert: true, new: true }).lean();
    return chaptersDto(saved!);
  }

  /** The admin answered a request of kind `exam_chapters`: accepted, the chapters are the paper's (and the request is used); declined, the old stay. */
  static async decided(tenantId: string, requestId: string, approve: boolean, note: string | null): Promise<void> {
    const school = asId(tenantId);
    const doc = await ExamChapters.findOne({ tenantId: school, "pending.requestId": asId(requestId) }).lean();
    if (!doc?.pending) return;
    if (approve) {
      const { requestId: _id, ...version } = doc.pending;
      await ExamChapters.updateOne({ tenantId: school, _id: doc._id }, { $set: { approved: version, pending: null, declined: null } });
      // Nothing more to allow: the change is made.
      await ChangeRequest.updateOne({ tenantId: school, _id: asId(requestId) }, { $set: { status: "used", usedAt: new Date() } });
    } else {
      await ExamChapters.updateOne({ tenantId: school, _id: doc._id }, { $set: { pending: null, declined: { text: doc.pending.text, note, at: new Date() } } });
    }
  }
}
