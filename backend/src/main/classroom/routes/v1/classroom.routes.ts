import { refuseFilesWhenOff } from "../../../features/services/featureAccess.service";
import { Router } from "express";
import { requireAuth, requireRole } from "../../../../middleware/auth";
import { requirePermission, requireRoleOrPermission, requireSchoolPermission } from "../../../../middleware/permission";
import { yearView } from "../../../../middleware/yearView";
import { diaryFiles } from "../../../../middleware/uploadDiary";
import { validate } from "../../../../middleware/validate";
import { studentsQuerySchema } from "../../../attendance/schemas/attendance.schemas";
import {
  addTest, updateTest, listDaysOff,
  attendanceRegister,
  attendanceSheet,
  getAttendanceAccess,
  saveAttendanceAccess,
  createEvent,
  decideLeave,
  deleteEvent,
  diaryDay,
  dayDiary,
  openDiaryFile,
  getTest,
  listCalendar,
  listLeaves,
  listMyClasses,
  getMyClass,
  myClassAttendance,
  myClassRegister,
  searchMyStudents,
  myClassTeachersAttendance,
  listTeachersAway,
  getMyClassStudent,
  addFeedback,
  listFeedback,
  feedbackInbox,
  feedbackExists,
  feedbackTeachers,
  replyToFeedback,
  recordLeave,
  removeLeave,
  listTests,
  listAllTests,
  markStudentAttendance,
  removeTest,
  saveAttendance,
  saveDiary,
  saveMarks,
  saveSyllabus,
  listTargets,
  saveTargets,
  syllabusSources,
  teachingFile,
  getReminder,
  saveReminder,
  remindTeacher,
  setStandardHoliday,
  teachingLog,
  teachingProgress,
  updateEvent,
} from "../../controllers/classroom.controller";
import {
  addTestSchema, updateTestSchema, daysOffQuerySchema,
  saveDiarySchema,
  saveMarksSchema,
  saveSyllabusSchema,
  saveTargetsSchema,
  targetsQuerySchema,
  progressLogQuerySchema,
  progressQuerySchema,
  syllabusSourcesQuerySchema,
  reminderSchema,
  remindTeacherSchema,
  unitDayQuerySchema,
  unitRangeQuerySchema,
  dayDiaryQuerySchema,
  unitQuerySchema,
  attendanceQuerySchema,
  attendanceAccessQuerySchema,
  attendanceAccessSchema,
  calendarQuerySchema,
  createEventSchema,
  decideLeaveSchema,
  idParamSchema,
  leaveQuerySchema,
  markStudentSchema,
  saveAttendanceSchema,
  setStandardShownSchema,
  standardKeyParamSchema,
  recordLeaveSchema,
  studentIdParamSchema,
  myClassQuerySchema,
  addFeedbackSchema,
  feedbackQuerySchema,
  feedbackReplySchema,
  feedbackInboxQuerySchema,
  myClassSearchSchema,
  updateEventSchema,
} from "../../schemas/classroom.schemas";

/**
 * `/api/v1/classroom`: the daily flow of parents and teachers (docs/parent-teacher-flow.md): the calendar, leave, attendance, the diary,
 * tests and marks. Each route says who may use it; every read and write is of the caller's school only.
 */
const router = Router();

// Strict auth: the school must be approved.
// yearView: a school admin may look at a past year (X-Academic-Year); reads answer for it, changes are refused.
router.use(requireAuth, yearView);

/** Who may do what follows the school's Permissions (docs/permissions.md). */
const SEE_CALENDAR = requirePermission("calendar.view");
const CHANGE_CALENDAR = requirePermission("calendar.manage");

// ---- Calendar: holidays and events ----------------------------------------------------------------------------------------------------
router.get("/calendar", SEE_CALENDAR, validate(calendarQuerySchema, "query"), listCalendar);
router.post("/calendar", CHANGE_CALENDAR, validate(createEventSchema), createEvent);
router.patch("/calendar/:id", CHANGE_CALENDAR, validate(idParamSchema, "params"), validate(updateEventSchema), updateEvent);
router.delete("/calendar/:id", CHANGE_CALENDAR, validate(idParamSchema, "params"), deleteEvent);
// The standard holidays (Diwali, Holi...): the school takes a festival off its calendar or brings it back.
router.put("/calendar/standard/:key", CHANGE_CALENDAR, validate(standardKeyParamSchema, "params"), validate(setStandardShownSchema), setStandardHoliday);

// ---- Leave: what parents sent; a class teacher sees their classes', the people who run the school every one --------------------------
router.get("/leaves", requirePermission("leaves.view"), validate(leaveQuerySchema, "query"), listLeaves);
router.post("/leaves/:id/decide", requirePermission("leaves.decide"), validate(idParamSchema, "params"), validate(decideLeaveSchema), decideLeave);
// A leave a family told the class teacher (or the school) about, written down by them, and taken away again.
router.post("/leaves/record", requirePermission("leaves.decide"), validate(recordLeaveSchema), recordLeave);
router.post("/leaves/:id/remove", requirePermission("leaves.decide"), validate(idParamSchema, "params"), removeLeave);

// ---- A teacher's own classes (their home): class teacher of, and the classes they teach a subject in ------------------------------------
router.get("/my-classes", requireRole("teacher"), listMyClasses);
// My class: every class they hold a post in or teach, one at a time, with its students and who came (to look at).
router.get("/my-class", requireRole("teacher"), validate(myClassQuerySchema, "query"), getMyClass);
// A student of any of those classes by name, admission number or roll number (the search on their home).
router.get("/my-class/search", requireRole("teacher"), validate(myClassSearchSchema, "query"), searchMyStudents);
router.get("/my-class/register", requireRole("teacher"), validate(unitRangeQuerySchema, "query"), myClassRegister);
router.get("/my-class/attendance", requireRole("teacher"), validate(unitDayQuerySchema, "query"), myClassAttendance);
// When the class's own teachers came (a post holder of the class only).
router.get("/my-class/teachers-attendance", requireRole("teacher"), validate(unitDayQuerySchema, "query"), myClassTeachersAttendance);
// The teachers of their class who are away today or have leave ahead (the service gives it to a post holder only).
router.get("/my-class/teachers-away", requireRole("teacher"), listTeachersAway);
router.get("/my-class/students/:studentId", requireRole("teacher"), validate(studentIdParamSchema, "params"), getMyClassStudent);
// Feedback about a child: a teacher of the class writes it (as many as they like), and since 2026-12-30 the school (admin, principal) about any
// child; the class teacher and the school read it.
router.post("/feedback", requireRole("teacher", "school_admin", "principal"), validate(addFeedbackSchema), addFeedback);
router.get("/feedback", requireRole("teacher", "school_admin", "principal"), validate(feedbackQuerySchema, "query"), listFeedback);
// The school's list of all feedback (the Feedback Inbox): the people who run the school, and whoever they gave it.
router.get("/feedback/all", requireSchoolPermission("feedback.view"), validate(feedbackInboxQuerySchema, "query"), feedbackInbox);
// The teachers of a child's class, for the school to choose whom its note also goes to (2026-12-30).
router.get("/feedback/teachers", requireRole("school_admin", "principal"), validate(feedbackQuerySchema, "query"), feedbackTeachers);
// An answer under a note: whoever may read it (the school, the class teacher, its writer, the teachers it went to).
router.post("/feedback/:id/replies", requireRole("teacher", "school_admin", "principal"), validate(idParamSchema, "params"), feedbackExists, validate(feedbackReplySchema), replyToFeedback);

// ---- Attendance: a class's (or section's) day, by its class teacher or the people who run the school ----------------------------------
router.get("/attendance", requirePermission("attendance.view"), validate(attendanceQuerySchema, "query"), attendanceSheet);
// One class or section's register for the days asked (its class teacher's page; the school may look).
router.get("/attendance/register", requirePermission("attendance.view"), validate(studentsQuerySchema, "query"), attendanceRegister);
// Only the class teacher of the class takes attendance (the service says who may): the whole day, or one child on one day.
router.put("/attendance", requirePermission("attendance.mark"), validate(saveAttendanceSchema), saveAttendance);
// One child on one day, from a cell of the register: only that child's mark is written.
router.put("/attendance/student", requirePermission("attendance.mark"), validate(markStudentSchema), markStudentAttendance);

// The class teacher, or the school, hands a day's (or some days') attendance to another teacher and takes it back (the service says who may).
const HANDS_OVER = requirePermission("attendance.mark", "timetable.edit");
router.get("/attendance/access", HANDS_OVER, validate(attendanceAccessQuerySchema, "query"), getAttendanceAccess);
router.put("/attendance/access", HANDS_OVER, validate(attendanceAccessSchema), saveAttendanceAccess);

// ---- Diary: what was taught and the homework, per subject and day (the subject's teacher, the class teacher, the school) --------------
router.get("/diary", requirePermission("classwork.view"), validate(unitDayQuerySchema, "query"), diaryDay);
router.put("/diary", requirePermission("classwork.manage"), diaryFiles, refuseFilesWhenOff, validate(saveDiarySchema), saveDiary);

// ---- Chapters of a subject, and teaching progress (docs/teaching-progress.md) ---------------------------------------------------------
router.put("/syllabus", requirePermission("classwork.manage"), validate(saveSyllabusSchema), saveSyllabus);
// The lists a subject's chapters can be copied from (another section, an earlier year).
router.get("/syllabus/sources", requirePermission("classwork.manage"), validate(syllabusSourcesQuerySchema, "query"), syllabusSources);
// The school (and staff it allows) every class; a teacher their classes as class teacher and the subjects they teach (the service decides).
const SEE_PROGRESS = requirePermission("classwork.view", "progress.view");
router.get("/progress", SEE_PROGRESS, validate(progressQuerySchema, "query"), teachingProgress);
router.get("/progress/log", SEE_PROGRESS, validate(progressLogQuerySchema, "query"), teachingLog);
router.get("/progress/export", SEE_PROGRESS, validate(progressQuerySchema, "query"), teachingFile);
// Subject targets: the subject teacher writes them, the class teacher and the school read them (docs/teaching-progress.md > Targets).
router.get("/targets", SEE_PROGRESS, validate(targetsQuerySchema, "query"), listTargets);
router.put("/targets", requirePermission("classwork.manage"), validate(saveTargetsSchema), saveTargets);
// Whether and when teachers who have not written the diary are reminded: the people who run the school choose.
const SETS_REMINDER = requireSchoolPermission("progress.manage");
// One day's class work and homework: what a teacher teaches, their class, or every class (the service says who may see which).
router.get("/day-diary", SEE_PROGRESS, validate(dayDiaryQuerySchema, "query"), dayDiary);
router.get("/reminder", SETS_REMINDER, getReminder);
router.put("/reminder", SETS_REMINDER, validate(reminderSchema), saveReminder);
// One teacher asked now, by hand.
router.post("/reminder/send", SETS_REMINDER, validate(remindTeacherSchema), remindTeacher);

// A photo of the diary (the class's teachers and the school; the service decides). SEE_PROGRESS: Teacher Daily Report shows them too.
router.get("/diary/files/:id", SEE_PROGRESS, validate(idParamSchema, "params"), openDiaryFile);

// ---- Tests and marks ------------------------------------------------------------------------------------------------------------------
router.get("/tests", requirePermission("classwork.view"), validate(unitQuerySchema, "query"), listTests);
const SEE_TESTS = requirePermission("classwork.view", "classtests.view");
router.get("/tests/all", SEE_TESTS, listAllTests);
// The days without school, for the calendars of the class test and exam forms and the timetable's dates (the families have no such form).
router.get("/days-off", requireRoleOrPermission(["teacher", "school_admin", "principal"], "timetable.edit"), validate(daysOffQuerySchema, "query"), listDaysOff);
router.post("/tests", requirePermission("classwork.manage"), validate(addTestSchema), addTest);
router.get("/tests/:id", SEE_TESTS, validate(idParamSchema, "params"), getTest);
router.patch("/tests/:id", requirePermission("classwork.manage"), validate(idParamSchema, "params"), validate(updateTestSchema), updateTest);
router.put("/tests/:id/marks", requirePermission("classwork.manage"), validate(idParamSchema, "params"), validate(saveMarksSchema), saveMarks);
router.delete("/tests/:id", requirePermission("classwork.manage"), validate(idParamSchema, "params"), removeTest);

export default router;
