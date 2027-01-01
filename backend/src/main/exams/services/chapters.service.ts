import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { diaryFileName, diaryFileType } from "../../classroom/services/diaryFiles";
import { RUNNER_ROLES, teacherOfUser } from "../../classroom/services/access";
import type { Caller } from "../../classroom/services/leave.service";
import { chapterSubjects } from "../../timetable/services/mainTeacher";
import { User } from "../../users/models/User";
import { Exam } from "../models/Exam";
import { ExamChapterFile } from "../models/ExamChapterFile";
import { ExamChapters, MAX_CHAPTER_FILES, type IExamChapters } from "../models/ExamChapters";
import { ExamPaper } from "../models/ExamPaper";
import type { ExamChaptersInput } from "../schemas/exams.schemas";
import { chapterFileInfos, dropFiles, pickFiles, TOO_MANY_CHAPTER_FILES, type ChapterFileInfo } from "./chapterFiles";
import { asId } from "./dto";
import { PAPER_OVER, heldPapers } from "./held";
import { LIVE, refuseClosedYear } from "./live";
import { deleteFileRecords, fileBytes, withKeptFiles } from "../../storage/storedFiles";
import { changeableUntil } from "../../requests/constants";
import { ChangeRequestService } from "../../requests/services/changeRequest.service";

/**
 * The chapters of a paper for one class (2026-12-09, the owner; docs/exams.md > Chapters of a paper): the subject's teacher in that class
 * writes them on their Exams page, with photos of the syllabus if they like. They are the paper's, and show in the timetable, as soon as they
 * are saved. Who wrote them changes them for 15 minutes; then a change takes a request the school admin accepted (2026-12-29, the owner:
 * "15 min k baad request jaye admin pr, fir accept hone per hi chapter change ho"; `exam_chapters`, docs/requests.md). The admin always may.
 */

/** One class's chapters of a paper as the people who write them read them. */
export interface ChaptersDto {
  /** What a request to change them names; null while none were written. */
  id: string | null;
  /** The chapters; null while none were written, "" when only photos were. */
  approved: string | null;
  approvedFiles: ChapterFileInfo[];
  /** Until when the reader may still change them on their own; missing: a change takes the school admin. */
  changeableUntil?: string;
  /** When they were first written, and when they were last saved again (null: not since); null while none were written. */
  writtenAt: string | null;
  changedAt: string | null;
  /** Who saved them last. */
  writtenBy: string | null;
  /** Always null: nothing waits for the admin now. Kept for an app built before that, which reads a missing value as waiting. */
  waiting: null;
  declined: null;
}

const PAPER_NOT_FOUND = () => ApiError.notFound("Paper not found", "PAPER_NOT_FOUND");
const NOT_THEIR_PAPER = () => ApiError.forbidden("Only the teacher of this subject in this class writes its exam syllabus.", "NOT_THEIR_SUBJECT");
const SAME = () => ApiError.conflict("This is already the syllabus of this paper.", "NOTHING_CHANGED");
/** Two saves at the same moment: the second was made looking at what is no longer there. */
const SAVED_MEANWHILE = () => ApiError.conflict("The syllabus was saved from another place a moment ago. Open it again and check.", "CHAPTERS_SAVED_MEANWHILE");
const EMPTY = () => ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "text", message: "Write the syllabus or add a photo" }]);
const FILE_NOT_FOUND = () => ApiError.notFound("This photo is not there any more", "CHAPTER_FILE_NOT_FOUND");

type Doc = Pick<IExamChapters, "_id" | "approved" | "givenAt" | "createdAt" | "changedAt">;
/** Until when `userId` may still change these chapters on their own (they wrote them, within 15 minutes), or null. */
const chaptersUntil = (doc: Doc | null | undefined, userId: string) => (doc?.approved ? changeableUntil({ createdAt: doc.givenAt, uploadedBy: doc.approved.by.userId }, userId) : null);

export const chaptersDto = (doc: Doc | undefined, files: Map<string, ChapterFileInfo>, viewerId: string): ChaptersDto => {
  const until = chaptersUntil(doc, viewerId);
  return {
    id: doc?.approved ? doc._id.toString() : null,
    approved: doc?.approved?.text ?? null,
    approvedFiles: pickFiles(files, doc?.approved?.files),
    ...(until ? { changeableUntil: until.toISOString() } : {}),
    writtenAt: doc?.approved ? doc.createdAt.toISOString() : null,
    changedAt: doc?.changedAt?.toISOString() ?? null,
    writtenBy: doc?.approved?.by.name ?? null,
    waiting: null,
    declined: null,
  };
};

/** The part a request about chapters names (there is only one). */
export const CHAPTERS_PART = "chapters";

const key = (paperId: unknown, classId: unknown) => `${String(paperId)}:${String(classId)}`;

export class ExamChaptersService {
  /** The chapters of these papers, by "paperId:classId". */
  static async of(tenantId: string | Types.ObjectId, paperIds: Types.ObjectId[]): Promise<Map<string, IExamChapters>> {
    if (paperIds.length === 0) return new Map();
    const rows = await ExamChapters.find({ tenantId: asId(tenantId), paperId: { $in: paperIds } }).lean();
    return new Map(rows.map((r) => [key(r.paperId, r.classId), r]));
  }

  static keyOf = key;

  /** The photos these chapters name, by id. */
  static filesOf(tenantId: string | Types.ObjectId, docs: Iterable<Pick<IExamChapters, "approved">>): Promise<Map<string, ChapterFileInfo>> {
    return chapterFileInfos(asId(tenantId), [...docs].flatMap((d) => d.approved?.files ?? []));
  }

  /** The teacher (or the school) writes one class's chapters of a paper, with the photos kept and new. */
  static async write(tenantId: string, caller: Caller, paperId: string, input: ExamChaptersInput, uploads: Express.Multer.File[]): Promise<ChaptersDto> {
    const school = asId(tenantId);
    const { classId, text } = input;
    const paper = Types.ObjectId.isValid(paperId) ? await ExamPaper.findOne({ ...LIVE, tenantId: school, _id: asId(paperId) }).lean() : null;
    if (!paper || !(await Exam.exists({ ...LIVE, tenantId: school, _id: paper.examId }))) throw PAPER_NOT_FOUND();
    if (!paper.classIds.some((c) => c.toString() === classId)) throw ApiError.notFound("This class does not sit this paper", "CLASS_NOT_IN_PAPER");
    await refuseClosedYear(school, paper.academicYearId);

    const runs = RUNNER_ROLES.includes(caller.role);
    if (!runs) {
      const teacher = caller.role === "teacher" ? await teacherOfUser(tenantId, caller.userId) : null;
      // The subject's main teacher (the subject list's, else the timetable's), or another the school ticked to write them (2026-12-10).
      const teaches = teacher && (await chapterSubjects(tenantId, paper.academicYearId, teacher._id)).has(`${classId}:${paper.subjectId.toString()}`);
      if (!teaches) throw NOT_THEIR_PAPER();
    }
    // Nobody writes the syllabus of a paper that is over: not the admin, not with an accepted request (2026-12-31, the owner).
    if ((await heldPapers(school, [paper])).size > 0) throw PAPER_OVER();

    const filter = { tenantId: school, paperId: paper._id, classId: asId(classId) };
    const doc = await ExamChapters.findOne(filter).lean();

    const previous = doc?.approved ?? null;
    const named = previous?.files ?? [];
    const byId = new Map(named.map((id) => [id.toString(), id]));
    const kept = input.keep ? [...new Set(input.keep)].flatMap((id) => byId.get(id) ?? []) : named;
    if (kept.length + uploads.length > MAX_CHAPTER_FILES) throw TOO_MANY_CHAPTER_FILES();
    if (!text && kept.length + uploads.length === 0) throw EMPTY();
    const fresh = uploads.map((f) => ({ fileName: diaryFileName(f.originalname), contentType: diaryFileType(f.buffer), size: f.size, data: f.buffer }));
    if (previous && previous.text === text && fresh.length === 0 && named.map(String).join() === kept.map(String).join()) throw SAME();

    const added = await withKeptFiles("exam-chapter", school, fresh, async (stored) =>
      stored.length > 0 ? ExamChapterFile.insertMany(stored.map((f) => ({ ...f, tenantId: school, academicYearId: paper.academicYearId, paperId: paper._id, classId: asId(classId) }))) : []
    );
    try {
      // Checked last, so that nothing refused for another reason uses up the accepted request.
      if (previous && !chaptersUntil(doc, caller.userId)) {
        await ChangeRequestService.unlock(tenantId, caller, { kind: "exam_chapters", targetId: doc!._id.toString(), part: CHAPTERS_PART }, "This exam syllabus");
      }
      const user = await User.findById(caller.userId).select("name").lean();
      const version = { text, files: [...kept, ...added.map((a) => a._id)], by: { userId: asId(caller.userId), name: user?.name ?? "The school" }, at: new Date() };
      const set = { academicYearId: paper.academicYearId, examId: paper.examId, subjectId: paper.subjectId, approved: version, ...(previous ? { changedAt: version.at } : { givenAt: version.at }) };
      // Only onto what this save was checked against (two saves at once cannot both go in).
      const saved = await ExamChapters.findOneAndUpdate({ ...filter, updatedAt: doc ? { $eq: doc.updatedAt } : { $exists: false } }, { $set: set }, { upsert: true, new: true })
        .lean()
        .catch((e: { code?: number }) => {
          throw e.code === 11000 ? SAVED_MEANWHILE() : e;
        });
      await dropFiles(school, named, saved!.approved?.files ?? []);
      return chaptersDto(saved!, await ExamChaptersService.filesOf(school, [saved!]), caller.userId);
    } catch (err) {
      await dropFiles(school, added.map((a) => a._id), []);
      throw err;
    }
  }

  /**
   * The chapters of a paper go, with their photos: all of them (the paper is deleted, or its subject changed), or only those of these classes (taken
   * off the paper). They are one subject's syllabus for one class, so they cannot stay under another subject, or for a class that left.
   */
  static async dropOf(tenantId: string | Types.ObjectId, paperId: Types.ObjectId, classIds?: Types.ObjectId[]): Promise<void> {
    if (classIds && classIds.length === 0) return;
    const filter = { tenantId: asId(tenantId), paperId, ...(classIds ? { classId: { $in: classIds } } : {}) };
    await deleteFileRecords(ExamChapterFile, filter);
    await ExamChapters.deleteMany(filter);
  }

  /** One photo of a syllabus to open, for whoever reads the exam timetable: a photo of an exam that is on (an inactive exam is not shown). */
  static async file(tenantId: string, id: string) {
    const school = asId(tenantId);
    const found = Types.ObjectId.isValid(id) ? await ExamChapterFile.findOne({ tenantId: school, _id: asId(id) }).lean() : null;
    const paper = found ? await ExamPaper.findOne({ ...LIVE, tenantId: school, _id: found.paperId }).select("examId").lean() : null;
    if (!found || !paper || !(await Exam.exists({ ...LIVE, tenantId: school, _id: paper.examId }))) throw FILE_NOT_FOUND();
    return { buffer: await fileBytes(found.storageKey, found.data), fileName: found.fileName, contentType: found.contentType };
  }
}
