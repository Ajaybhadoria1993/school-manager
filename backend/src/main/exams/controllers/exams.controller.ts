import { NextFunction, Request, Response } from "express";
import { ApiError } from "../../../utils/ApiError";
import { asyncHandler } from "../../../utils/asyncHandler";
import { sendCreated, sendFile, sendOk } from "../../../utils/response";
import { RUNNER_ROLES } from "../../classroom/services/access";
import type { Caller } from "../../classroom/services/leave.service";
import type {
  ExamChaptersInput,
  ExamTimingInput,
  AddPapersInput,
  ClassExamsQuery,
  CreateExamInput,
  DutyInput,
  ListExamsQuery,
  MarksSheetQuery,
  ClassRemarkInput,
  PublishReportsInput,
  ReleaseInput,
  WithdrawReleaseInput,
  ResultSearchQuery,
  RollNumbersInput,
  RoomInput,
  RosterQuery,
  SaveExamMarksInput,
  TeacherExamsQuery,
  TeacherResultsQuery,
  UpdateExamInput,
  UpdatePaperInput,
} from "../schemas/exams.schemas";
import { DutyService } from "../services/duty.service";
import { ExamChaptersService } from "../services/chapters.service";
import { ExamService } from "../services/exam.service";
import { MarksService } from "../services/marks.service";
import { gradingOf } from "../services/grading";
import { MarksheetsService } from "../services/marksheets.service";
import { PaperService } from "../services/paper.service";
import { PublishService } from "../services/publish.service";
import { sendsResults } from "../services/published";
import { ReleaseService } from "../services/release.service";
import { ResultsService } from "../services/results.service";
import { EXAM_OVER } from "../services/held";
import { EXAM_INACTIVE, refuseClosedYear } from "../services/live";
import { SeatingService } from "../services/seating.service";
import { sittingsToday } from "../services/sittingsToday";
import { TeacherExamsService } from "../services/teacher.service";
import { TimingService } from "../services/timing.service";
import { ClassExamsService } from "../services/view.service";

function tenantOf(req: Request): string {
  if (!req.user?.tenantId) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  return req.user.tenantId;
}
/** Who is doing it: they are not told of it themselves. */
const actorOf = (req: Request): string => req.user!.userId;
const body = <T>(req: Request) => req.validatedBody as T;
const idOf = (req: Request) => (req.validatedParams as { id: string }).id;
const paperIdOf = (req: Request) => (req.validatedParams as { paperId: string }).paperId;

/** 404 before 400: an exam that is not the caller's school's is said so before its body is looked at. */
export const examExists = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  await ExamService.find(tenantOf(req), idOf(req));
  next();
});

export const getGradeScale = asyncHandler(async (req: Request, res: Response) => sendOk(res, { grades: (await gradingOf(tenantOf(req))).grades }));
/** An app from before 2026-12-22 let a teacher write ranges of their own; the grades are the school's now. */
export const saveGradeScale = asyncHandler(async () => {
  throw ApiError.conflict("The school sets the grades now. Ask the school admin to change them.", "GRADES_BY_SCHOOL");
});
export const getClassMarksheets = asyncHandler(async (req: Request, res: Response) => {
  const q = req.validatedQuery as MarksSheetQuery;
  sendOk(res, await MarksheetsService.ofClass(tenantOf(req), callerOf(req), { classId: q.classId, sectionId: q.sectionId === "none" ? null : q.sectionId }));
});

export const listExams = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ExamService.list(tenantOf(req), req.validatedQuery as ListExamsQuery)));
export const getExam = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ExamService.get(tenantOf(req), idOf(req))));
export const createExam = asyncHandler(async (req: Request, res: Response) => sendCreated(res, await ExamService.create(tenantOf(req), body<CreateExamInput>(req), actorOf(req)), "Exam scheduled"));
export const updateExam = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ExamService.update(tenantOf(req), idOf(req), body<UpdateExamInput>(req), actorOf(req)), "Saved"));
export const deactivateExam = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ExamService.setActive(tenantOf(req), idOf(req), false, actorOf(req)), "Exam made inactive"));
export const reactivateExam = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ExamService.setActive(tenantOf(req), idOf(req), true, actorOf(req)), "Exam made active"));

/** What an inactive exam does not allow: any change to it, its papers, roll numbers, rooms or duties. */
export const examIsActive = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  const exam = await ExamService.find(tenantOf(req), idOf(req));
  await refuseClosedYear(tenantOf(req), exam.academicYearId);
  if (exam.inactiveAt) throw EXAM_INACTIVE();
  next();
});

/** After `examIsActive`: an exam that is over is not changed any more, by anybody (services/held.ts); only its marks and report cards go on. */
export const examIsNotOver = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  // How much it counts in the final result is not of what was written: it is set when the year's result is made, long after the exam.
  const sent = Object.keys((req.body as object | undefined) ?? {});
  if (req.method === "PATCH" && !req.params.paperId && !req.params.roomId && sent.length === 1 && sent[0] === "counts") return next();
  if ((await ExamService.locks(await ExamService.find(tenantOf(req), idOf(req)))).closed) throw EXAM_OVER();
  next();
});

export const setTiming = asyncHandler(async (req: Request, res: Response) => sendOk(res, await TimingService.set(tenantOf(req), idOf(req), body<ExamTimingInput>(req), actorOf(req)), "Exam time saved"));
export const addPapers = asyncHandler(async (req: Request, res: Response) => sendCreated(res, await PaperService.add(tenantOf(req), idOf(req), body<AddPapersInput>(req), actorOf(req)), "Timetable added"));
export const updatePaper = asyncHandler(async (req: Request, res: Response) => sendOk(res, await PaperService.update(tenantOf(req), idOf(req), paperIdOf(req), body<UpdatePaperInput>(req), actorOf(req)), "Saved"));
// A paper is never deleted (2026-12-17): it is made inactive, with its marks, and brought back.
export const deactivatePaper = asyncHandler(async (req: Request, res: Response) => sendOk(res, await PaperService.setActive(tenantOf(req), idOf(req), paperIdOf(req), false, actorOf(req)), "Paper taken off"));
export const reactivatePaper = asyncHandler(async (req: Request, res: Response) => sendOk(res, await PaperService.setActive(tenantOf(req), idOf(req), paperIdOf(req), true, actorOf(req)), "Paper brought back"));

// ---- The children of an exam, their roll numbers and rooms (2026-11-27) ---------------------------------------------------------------
const roomIdOf = (req: Request) => (req.validatedParams as { roomId: string }).roomId;
export const getRoster = asyncHandler(async (req: Request, res: Response) => sendOk(res, await SeatingService.roster(tenantOf(req), idOf(req), req.validatedQuery as RosterQuery)));
export const saveRollNumbers = asyncHandler(async (req: Request, res: Response) => sendOk(res, await SeatingService.setRollNumbers(tenantOf(req), idOf(req), body<RollNumbersInput>(req)), "Roll numbers saved"));
export const listRooms = asyncHandler(async (req: Request, res: Response) => sendOk(res, await SeatingService.rooms(tenantOf(req), idOf(req))));
export const addRoom = asyncHandler(async (req: Request, res: Response) => sendCreated(res, await SeatingService.addRoom(tenantOf(req), idOf(req), body<RoomInput>(req)), "Room saved"));
export const updateRoom = asyncHandler(async (req: Request, res: Response) => sendOk(res, await SeatingService.updateRoom(tenantOf(req), idOf(req), roomIdOf(req), body<RoomInput>(req), actorOf(req)), "Room saved"));
export const deleteRoom = asyncHandler(async (req: Request, res: Response) => {
  await SeatingService.removeRoom(tenantOf(req), idOf(req), roomIdOf(req), actorOf(req));
  return sendOk(res, { id: roomIdOf(req) }, "Room taken away");
});

// ---- Exam duty: the teachers who watch a room (2026-11-27) ------------------------------------------------------------------------------
export const listDutyTeachers = asyncHandler(async (req: Request, res: Response) => sendOk(res, await DutyService.teachers(tenantOf(req))));
export const saveDuty = asyncHandler(async (req: Request, res: Response) => sendOk(res, await DutyService.save(tenantOf(req), idOf(req), body<DutyInput>(req), actorOf(req)), "Duty saved"));
export const listMyDuties = asyncHandler(async (req: Request, res: Response) => sendOk(res, await DutyService.mine(tenantOf(req), req.user!.userId)));

// ---- The teacher's Exams page (2026-12-03) ---------------------------------------------------------------------------------------------
export const getTeacherExams = asyncHandler(async (req: Request, res: Response) => sendOk(res, await TeacherExamsService.get(tenantOf(req), req.user!.userId, req.validatedQuery as TeacherExamsQuery)));

// ---- Result (2026-12-04): a teacher's marksheets, and how each class did ---------------------------------------------------------------
export const getTeacherResults = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ResultsService.teacher(tenantOf(req), req.user!.userId, (req.validatedQuery as TeacherResultsQuery).examId)));
/** The orals and practicals the signed-in teacher takes today (their home). */
export const getSittingsToday = asyncHandler(async (req: Request, res: Response) => sendOk(res, await sittingsToday(tenantOf(req), req.user!.userId)));
export const getTeacherClassResults = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ResultsService.teacherClasses(tenantOf(req), req.user!.userId, (req.validatedQuery as TeacherResultsQuery).examId, sendsResults(callerOf(req)))));
// ---- The report cards of a class: preview, publish, take back (2026-12-17) ----------------------------------------------------------------
const unitOfQuery = (req: Request) => {
  const q = req.validatedQuery as MarksSheetQuery;
  return { classId: q.classId, sectionId: q.sectionId === "none" ? null : q.sectionId };
};
export const previewClassReportCards = asyncHandler(async (req: Request, res: Response) => sendOk(res, await PublishService.preview(tenantOf(req), callerOf(req), idOf(req), unitOfQuery(req))));
export const publishClassReports = asyncHandler(async (req: Request, res: Response) => sendOk(res, await PublishService.publish(tenantOf(req), callerOf(req), idOf(req), body<PublishReportsInput>(req)), "Report cards published"));
export const unpublishClassReports = asyncHandler(async (req: Request, res: Response) => sendOk(res, await PublishService.unpublish(tenantOf(req), callerOf(req), idOf(req), body<PublishReportsInput>(req)), "Report cards taken back"));
export const getRelease = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ReleaseService.get(tenantOf(req), callerOf(req), idOf(req), unitOfQuery(req))));
export const sendToParents = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ReleaseService.send(tenantOf(req), callerOf(req), idOf(req), body<ReleaseInput>(req)), "Sent to the parents' app"));
export const takeBackFromParents = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ReleaseService.withdraw(tenantOf(req), callerOf(req), idOf(req), body<WithdrawReleaseInput>(req)), "Taken back from the parents' app"));
export const writeClassRemark = asyncHandler(async (req: Request, res: Response) => sendOk(res, await PublishService.writeRemark(tenantOf(req), callerOf(req), idOf(req), body<ClassRemarkInput>(req)), "Remark saved"));
export const getExamResults = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ResultsService.school(tenantOf(req), String(req.params.id), RUNNER_ROLES.includes(req.user!.role))));
export const getClassResult = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ResultsService.ofClass(tenantOf(req), String(req.params.id), req.validatedQuery as MarksSheetQuery)));
export const searchResults = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ResultsService.search(tenantOf(req), String(req.params.id), (req.validatedQuery as ResultSearchQuery).q)));

// ---- A class, its marks, and a child (2026-11-06) --------------------------------------------------------------------------------------
const callerOf = (req: Request): Caller => {
  if (!req.user) throw ApiError.unauthorized("Please sign in", "UNAUTHORIZED");
  return { userId: req.user.userId, role: req.user.role, schoolPermissions: req.user.schoolPermissions, permissions: req.user.permissions };
};
const marksPaperIdOf = (req: Request) => (req.validatedParams as { paperId: string }).paperId;

export const getClassExams = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ClassExamsService.get(tenantOf(req), callerOf(req), req.validatedQuery as ClassExamsQuery)));
export const getMarksSheet = asyncHandler(async (req: Request, res: Response) => sendOk(res, await MarksService.sheet(tenantOf(req), callerOf(req), marksPaperIdOf(req), req.validatedQuery as MarksSheetQuery)));
// The chapters of a paper for one class, written by the subject's teacher or the school (docs/exams.md > Chapters of a paper).
export const writeChapters = asyncHandler(async (req: Request, res: Response) => {
  const input = body<ExamChaptersInput>(req);
  const uploads = (req.files as Express.Multer.File[] | undefined) ?? [];
  const saved = await ExamChaptersService.write(tenantOf(req), callerOf(req), marksPaperIdOf(req), input, uploads);
  return sendOk(res, saved, "Exam syllabus saved");
});
export const saveMarks = asyncHandler(async (req: Request, res: Response) => sendOk(res, await MarksService.save(tenantOf(req), callerOf(req), marksPaperIdOf(req), body<SaveExamMarksInput>(req)), "Marks saved"));

export const openChapterFile = asyncHandler(async (req: Request, res: Response) => sendFile(res, await ExamChaptersService.file(tenantOf(req), req.params.id)));
