import { refuseFilesWhenOff } from "../../../features/services/featureAccess.service";
import { Router } from "express";
import { requireAuth, requireRole } from "../../../../middleware/auth";
import { requireAll, requireAny, requirePermission, requireSchoolPermission } from "../../../../middleware/permission";
import { yearView } from "../../../../middleware/yearView";
import { chapterFiles } from "../../../../middleware/uploadDiary";
import { validate } from "../../../../middleware/validate";
import { EXAM_READERS, EXAM_WRITERS } from "../../constants";
import {
  addPapers,
  setTiming,
  addRoom,
  createExam,
  deactivateExam,
  reactivateExam,
  examIsActive,
  examIsNotOver,
  deactivatePaper,
  reactivatePaper,
  deleteRoom,
  examExists,
  getClassExams,
  getClassMarksheets,
  getGradeScale,
  getRelease,
  sendToParents,
  takeBackFromParents,
  saveGradeScale,
  getClassResult,
  searchResults,
  getExam,
  getExamResults,
  getMarksSheet,
  getRoster,
  getTeacherExams,
  getTeacherResults,
  getSittingsToday,
  getTeacherClassResults,
  previewClassReportCards,
  publishClassReports,
  unpublishClassReports,
  writeClassRemark,
  listDutyTeachers,
  listExams,
  listMyDuties,
  listRooms,
  saveDuty,
  saveMarks,
  writeChapters,
  openChapterFile,
  saveRollNumbers,
  updateExam,
  updatePaper,
  updateRoom,
} from "../../controllers/exams.controller";
import {
  addPapersSchema,
  examTimingSchema,
  classExamsQuerySchema,
  createExamSchema,
  dutySchema,
  examIdParamSchema,
  fileIdParamSchema,
  listExamsQuerySchema,
  marksSheetQuerySchema,
  paperIdParamSchema,
  examChaptersSchema,
  paperParamsSchema,
  classRemarkSchema,
  publishReportsSchema,
  releaseSchema,
  withdrawReleaseSchema,
  resultSearchQuerySchema,
  rollNumbersSchema,
  roomParamsSchema,
  roomSchema,
  rosterQuerySchema,
  saveExamMarksSchema,
  teacherExamsQuerySchema,
  teacherResultsQuerySchema,
  updateExamSchema,
  updatePaperSchema,
} from "../../schemas/exams.schemas";

/**
 * `/api/v1/exams`: Test & Exam (Manage school): the school's exams and tests of the active year, and what each class writes on which
 * day. Only the people who run the school (EXAM_WRITERS) schedule them; the teachers of a class read its exams and enter marks (the
 * "/class" and "/papers/:paperId/marks" routes); a parent reads their child's at `/api/v1/parent/children/:id/exams`. Every read and
 * write is of the caller's school only.
 */
const router = Router();

// Strict auth: the school must be approved.
// yearView: a school admin may look at a past year (X-Academic-Year); reads answer for it, changes are refused.
router.use(requireAuth, yearView);

// The exams of the whole school are for the people who run it. A class's exams and marks follow the school's Permissions (docs/permissions.md): a
// teacher with exams.view / exams.marks, only for the classes they teach (the service's rule: access.ts).
const readers = requireSchoolPermission("exams.manage");
const writers = requireSchoolPermission("exams.manage");
const classReaders = requirePermission("exams.view", "exams.manage");
const markers = requirePermission("exams.marks", "exams.manage");

// A class's exams, its papers with the marks counts, and the exam days of its week; a paper's marks sheet and the marks (2026-11-06).
// Declared before "/:id" so "class" and "papers" are not taken for an exam's id.
// A class's exam days: whoever makes its timetable sees them too (the week gives way on those days).
const timetableReaders = requirePermission("exams.view", "exams.manage", "timetable.edit");
router.get("/class", timetableReaders, validate(classExamsQuerySchema, "query"), getClassExams);
// Every teacher's Exams page: the year's exams, one's timetable and its rooms with who is on duty (2026-12-03).
router.get("/teacher", requireRole("teacher"), classReaders, validate(teacherExamsQuerySchema, "query"), getTeacherExams);
// Their marksheets of one exam: a paper in a class of a subject they teach (2026-12-04).
router.get("/teacher/results", requireRole("teacher"), classReaders, validate(teacherResultsQuerySchema, "query"), getTeacherResults);
// The orals and practicals they take today, on their home (2027-01-01).
router.get("/teacher/today", requireRole("teacher"), classReaders, getSittingsToday);
// The rooms the signed-in teacher watches in the exams that are not over (their home, 2026-11-27); anyone else has none.
router.get("/teacher/class-results", requireRole("teacher"), classReaders, validate(teacherResultsQuerySchema, "query"), getTeacherClassResults);
router.get("/my-duties", listMyDuties);
router.get("/papers/:paperId/marks", classReaders, validate(paperIdParamSchema, "params"), validate(marksSheetQuerySchema, "query"), getMarksSheet);
// The chapters of a paper for one class: the subject's teacher (or the school) writes them (2026-12-09); no admin approval (2026-12-10).
router.put("/papers/:paperId/chapters", requireRole("teacher", "school_admin", "principal"), validate(paperIdParamSchema, "params"), chapterFiles, refuseFilesWhenOff, validate(examChaptersSchema), writeChapters);
// The photos of a syllabus (2026-12-10): open to whoever the class's exams list shows them to (the same permissions as "/class" above), not by
// role, and only while their exam is on (code review, 2026-12-17).
router.get("/chapter-files/:id", timetableReaders, validate(fileIdParamSchema, "params"), openChapterFile);
router.put("/papers/:paperId/marks", markers, validate(paperIdParamSchema, "params"), validate(saveExamMarksSchema), saveMarks);

// The report cards of a class (2026-12-17, the owner: "class teacher preview dekhe, publish kare tabhi parent ko dikhe"): the class teacher (or the school) looks at
// them, publishes them once every mark is in, and takes them back. The service checks whose class it is (publish.service.ts).
const reportPeople = [requireRole("teacher", "school_admin", "principal"), classReaders];
// Looking is wider than publishing (2026-12-18, the owner: staff may see which class's children got which marks): also whoever the school lets read all the results
// (exams.manage: a staff member, a Coordinator). The service lets them read every class and only read.
const reportLookers = requireAny(readers, requireAll(...reportPeople));
// The school's grades, and a class's marks on the school's marksheet (2026-12-20). Before "/:id".
router.get("/grade-scale", markers, getGradeScale);
router.put("/grade-scale", markers, saveGradeScale);
router.get("/marksheets", reportLookers, validate(marksSheetQuerySchema, "query"), getClassMarksheets);

router.get("/", readers, validate(listExamsQuerySchema, "query"), listExams);
router.post("/", writers, validate(createExamSchema), createExam);
router.get("/:id", readers, validate(examIdParamSchema, "params"), getExam);
// The school's Result (2026-12-04): how each class did, and one class child by child.
router.get("/:id/results", readers, validate(examIdParamSchema, "params"), getExamResults);
router.get("/:id/results/class", readers, validate(examIdParamSchema, "params"), validate(marksSheetQuerySchema, "query"), getClassResult);
router.get("/:id/results/students", readers, validate(examIdParamSchema, "params"), validate(resultSearchQuerySchema, "query"), searchResults);
router.get("/:id/class-report-cards", reportLookers, validate(examIdParamSchema, "params"), validate(marksSheetQuerySchema, "query"), previewClassReportCards);
router.post("/:id/publish", ...reportPeople, validate(examIdParamSchema, "params"), examIsActive, validate(publishReportsSchema), publishClassReports);
// Sending children's results to the parents' app (2026-12-22): the school, with each child's fees in front of it, and whoever it gave exams.release (2026-12-31).
const senders = requireSchoolPermission("exams.release");
router.get("/:id/release", senders, validate(examIdParamSchema, "params"), validate(marksSheetQuerySchema, "query"), getRelease);
router.post("/:id/release", senders, validate(examIdParamSchema, "params"), examIsActive, validate(releaseSchema), sendToParents);
router.post("/:id/release/withdraw", senders, validate(examIdParamSchema, "params"), examIsActive, validate(withdrawReleaseSchema), takeBackFromParents);
router.post("/:id/unpublish", ...reportPeople, validate(examIdParamSchema, "params"), examIsActive, validate(publishReportsSchema), unpublishClassReports);
router.put("/:id/remarks", ...reportPeople, validate(examIdParamSchema, "params"), examIsActive, validate(classRemarkSchema), writeClassRemark);
router.patch("/:id", writers, validate(examIdParamSchema, "params"), examIsActive, examIsNotOver, validate(updateExamSchema), updateExam);
// An exam is never deleted (2026-12-04): it is made inactive, and active again.
router.post("/:id/deactivate", writers, validate(examIdParamSchema, "params"), deactivateExam);
router.post("/:id/reactivate", writers, validate(examIdParamSchema, "params"), reactivateExam);

// When its classes write (2027-01-01): one time for all, or one class's own; the papers that are not over move with it.
router.put("/:id/timing", writers, validate(examIdParamSchema, "params"), examIsActive, examIsNotOver, validate(examTimingSchema), setTiming);

// The papers of an exam: a timetable for some classes added at once, then changed or taken away one by one.
router.post("/:id/papers", writers, validate(examIdParamSchema, "params"), examIsActive, examIsNotOver, validate(addPapersSchema), addPapers);
router.patch("/:id/papers/:paperId", writers, validate(paperParamsSchema, "params"), examIsActive, examIsNotOver, validate(updatePaperSchema), updatePaper);
// A paper is never deleted (2026-12-17, the owner): it is taken off (inactive, its marks stay) and brought back.
router.post("/:id/papers/:paperId/deactivate", writers, validate(paperParamsSchema, "params"), examIsActive, examIsNotOver, deactivatePaper);
router.post("/:id/papers/:paperId/reactivate", writers, validate(paperParamsSchema, "params"), examIsActive, reactivatePaper);

// The children of an exam (all, a class, or one section): their father's name, roll number and room; roll numbers given; the rooms (2026-11-27).
router.get("/:id/students", readers, validate(examIdParamSchema, "params"), examExists, validate(rosterQuerySchema, "query"), getRoster);
router.put("/:id/roll-numbers", writers, validate(examIdParamSchema, "params"), examIsActive, validate(rollNumbersSchema), saveRollNumbers);
router.get("/:id/rooms", readers, validate(examIdParamSchema, "params"), listRooms);
router.post("/:id/rooms", writers, validate(examIdParamSchema, "params"), examIsActive, examIsNotOver, validate(roomSchema), addRoom);
router.patch("/:id/rooms/:roomId", writers, validate(roomParamsSchema, "params"), examIsActive, examIsNotOver, validate(roomSchema), updateRoom);
router.delete("/:id/rooms/:roomId", writers, validate(roomParamsSchema, "params"), examIsActive, examIsNotOver, deleteRoom);
// Exam duty (2026-11-27): the school's teachers to choose from, and the one or two teachers who watch a room for the whole exam.
router.get("/:id/teachers", readers, validate(examIdParamSchema, "params"), examExists, listDutyTeachers);
router.put("/:id/duties", writers, validate(examIdParamSchema, "params"), examIsActive, examIsNotOver, validate(dutySchema), saveDuty);

export default router;
