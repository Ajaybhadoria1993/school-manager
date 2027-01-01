import { Request, Response } from "express";
import { ApiError } from "../../../utils/ApiError";
import { asyncHandler } from "../../../utils/asyncHandler";
import { SpecialDayService } from "../../timetable/services/specialDay.service";
import { sendCreated, sendFile, sendOk } from "../../../utils/response";
import type {
  AddTestInput, UpdateTestInput,
  AttendanceQuery,
  CalendarQuery,
  CreateEventInput,
  DecideLeaveInput,
  LeaveQuery,
  MarkStudentInput,
  MyClassQuery,
  MyClassSearch,
  SaveAttendanceInput,
  SaveDiaryInput,
  SaveMarksInput,
  SaveSyllabusInput,
  SaveTargetsInput,
  TargetsQuery,
  SyllabusSourcesQuery,
  ReminderInput,
  RemindTeacherInput,
  ProgressLogQuery,
  ProgressQuery,
  RecordLeaveInput,
  SetStandardShownInput,
  UnitDayQuery,
  UnitRangeQuery,
  DayDiaryQuery,
  UnitQuery,
  UpdateEventInput,
} from "../schemas/classroom.schemas";
import type { StudentsQuery } from "../../attendance/schemas/attendance.schemas";
import { WorkService, type DiaryUploads } from "../services/work.service";
import { AttendanceAccessService } from "../services/attendanceAccess.service";
import type { AttendanceAccessInput, AttendanceAccessQuery } from "../schemas/classroom.schemas";
import { daysOffAhead } from "../../exams/services/holidays";
import { testDaysOffAhead } from "../services/testDays";
import type { DaysOffQuery } from "../schemas/classroom.schemas";
import { diaryFile } from "../services/diaryFiles";
import { DayDiaryService } from "../services/dayDiary.service";
import { SyllabusService } from "../services/syllabus.service";
import { FeedbackService } from "../services/feedback.service";
import { FeedbackInboxService } from "../services/feedbackInbox.service";
import type { AddFeedbackInput, FeedbackInboxQuery, FeedbackQuery } from "../schemas/classroom.schemas";
import { ProgressService } from "../services/progress.service";
import { TargetService } from "../services/targets.service";
import { ProgressExportService } from "../services/progressExport.service";
import { ReminderService } from "../services/reminders.service";
import { myClasses, RUNNER_ROLES, teacherOfUser } from "../services/access";
import { MyClassService } from "../services/myClass.service";
import { MyClassAttendanceService } from "../services/myClassAttendance.service";
import { TeachersAwayService } from "../services/teachersAway.service";
import { AttendanceService } from "../services/attendance.service";
import { CalendarService } from "../services/calendar.service";
import { LeaveService, type Caller } from "../services/leave.service";

export function tenantOf(req: Request): string {
  if (!req.user?.tenantId) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  return req.user.tenantId;
}
export const idOf = (req: Request) => (req.validatedParams as { id: string }).id;
export const body = <T>(req: Request) => req.validatedBody as T;

// ---- Calendar ------------------------------------------------------------------------------------------------------------------------
/** The holidays and events of the days asked, and (with both days) the school's special days of them: one read for the calendar (2026-12-04). */
export const listCalendar = asyncHandler(async (req: Request, res: Response) => {
  const query = req.validatedQuery as CalendarQuery;
  const tenantId = tenantOf(req);
  const [calendar, special] = await Promise.all([CalendarService.list(tenantId, query), query.from && query.to ? SpecialDayService.range(tenantId, query.from, query.to) : []]);
  return sendOk(res, { ...calendar, special });
});
export const createEvent = asyncHandler(async (req: Request, res: Response) => sendCreated(res, await CalendarService.create(tenantOf(req), body<CreateEventInput>(req), req.user!.userId), "Added to the calendar"));
export const updateEvent = asyncHandler(async (req: Request, res: Response) => sendOk(res, await CalendarService.update(tenantOf(req), idOf(req), body<UpdateEventInput>(req), req.user!.userId), "Saved"));
export const deleteEvent = asyncHandler(async (req: Request, res: Response) => {
  await CalendarService.remove(tenantOf(req), idOf(req), req.user!.userId);
  return sendOk(res, { id: idOf(req) }, "Taken off the calendar");
});
export const setStandardHoliday = asyncHandler(async (req: Request, res: Response) => {
  const { shown } = body<SetStandardShownInput>(req);
  const key = (req.validatedParams as { key: string }).key;
  return sendOk(res, await CalendarService.setStandardShown(tenantOf(req), key, shown, req.user!.userId), shown ? "Back on the calendar" : "Taken off the calendar");
});

/** Who is asking (their login and role, and what works for them on the whole school), for the reads and answers that depend on it. */
export const callerOf = (req: Request): Caller => ({ userId: req.user!.userId, role: req.user!.role, schoolPermissions: req.user!.schoolPermissions });

// ---- Leave (the school's side) --------------------------------------------------------------------------------------------------------
export const listLeaves = asyncHandler(async (req: Request, res: Response) => sendOk(res, await LeaveService.inbox(tenantOf(req), callerOf(req), req.validatedQuery as LeaveQuery)));
// ---- A teacher's own classes ---------------------------------------------------------------------------------------------------------
export const listMyClasses = asyncHandler(async (req: Request, res: Response) => {
  const teacher = await teacherOfUser(tenantOf(req), req.user!.userId);
  return sendOk(res, { items: teacher ? await myClasses(tenantOf(req), teacher._id) : [] });
});

export const getMyClass = asyncHandler(async (req: Request, res: Response) => sendOk(res, await MyClassService.get(tenantOf(req), req.user!.userId, req.validatedQuery as MyClassQuery)));
export const searchMyStudents = asyncHandler(async (req: Request, res: Response) => sendOk(res, await MyClassService.search(tenantOf(req), req.user!.userId, (req.validatedQuery as MyClassSearch).search)));
export const myClassRegister = asyncHandler(async (req: Request, res: Response) => sendOk(res, await MyClassAttendanceService.register(tenantOf(req), req.user!.userId, req.validatedQuery as UnitRangeQuery)));
export const myClassAttendance = asyncHandler(async (req: Request, res: Response) => sendOk(res, await MyClassAttendanceService.students(tenantOf(req), req.user!.userId, req.validatedQuery as UnitDayQuery)));
export const myClassTeachersAttendance = asyncHandler(async (req: Request, res: Response) => sendOk(res, await MyClassAttendanceService.teachers(tenantOf(req), req.user!.userId, req.validatedQuery as UnitDayQuery)));
export const listTeachersAway = asyncHandler(async (req: Request, res: Response) => sendOk(res, { items: await TeachersAwayService.get(tenantOf(req), req.user!.userId) }));
export const getMyClassStudent = asyncHandler(async (req: Request, res: Response) => sendOk(res, await MyClassService.student(tenantOf(req), req.user!.userId, (req.validatedParams as { studentId: string }).studentId)));

// ---- Feedback about a child (teachers write it; the class teacher and the school read it) ------------------------------------------------
// The school writes too (2026-12-30): its note goes to the child's class teacher.
export const addFeedback = asyncHandler(async (req: Request, res: Response) => {
  const input = body<AddFeedbackInput>(req);
  const caller = { userId: req.user!.userId, role: req.user!.role };
  if (RUNNER_ROLES.includes(caller.role)) return sendCreated(res, await FeedbackService.addAsSchool(tenantOf(req), caller, input), "Feedback saved");
  return sendCreated(res, await FeedbackService.add(tenantOf(req), caller.userId, input), "Feedback saved");
});
/** "Is there such a note of this school": asked before the body is read (404 before 400). */
export const feedbackExists = asyncHandler(async (req, _res, next) => {
  await FeedbackService.exists(tenantOf(req), (req.validatedParams as { id: string }).id);
  next();
});
export const replyToFeedback = asyncHandler(async (req: Request, res: Response) =>
  sendCreated(res, await FeedbackService.reply(tenantOf(req), { userId: req.user!.userId, role: req.user!.role }, (req.validatedParams as { id: string }).id, body<{ text: string }>(req).text), "Reply saved")
);
/** The teachers of a child's class, for the school to choose whom its note also goes to. */
export const feedbackTeachers = asyncHandler(async (req: Request, res: Response) => sendOk(res, await FeedbackService.teachersOf(tenantOf(req), (req.validatedQuery as FeedbackQuery).studentId)));
export const listFeedback = asyncHandler(async (req: Request, res: Response) => sendOk(res, await FeedbackService.list(tenantOf(req), { userId: req.user!.userId, role: req.user!.role }, (req.validatedQuery as FeedbackQuery).studentId)));

export const feedbackInbox = asyncHandler(async (req: Request, res: Response) => sendOk(res, await FeedbackInboxService.list(tenantOf(req), req.validatedQuery as FeedbackInboxQuery, req.user!.userId)));

// ---- Attendance ----------------------------------------------------------------------------------------------------------------------
export const attendanceSheet = asyncHandler(async (req: Request, res: Response) => sendOk(res, await AttendanceService.sheet(tenantOf(req), callerOf(req), req.validatedQuery as AttendanceQuery)));
export const saveAttendance = asyncHandler(async (req: Request, res: Response) => {
  const day = await AttendanceService.save(tenantOf(req), callerOf(req), body<SaveAttendanceInput>(req));
  return sendOk(res, day, "Attendance saved");
});

// Whom the class's attendance of a day is handed to, and handing it over or taking it back (the class teacher or the school).
export const getAttendanceAccess = asyncHandler(async (req: Request, res: Response) => sendOk(res, await AttendanceAccessService.get(tenantOf(req), callerOf(req), req.validatedQuery as AttendanceAccessQuery)));
export const saveAttendanceAccess = asyncHandler(async (req: Request, res: Response) => sendOk(res, await AttendanceAccessService.set(tenantOf(req), callerOf(req), body<AttendanceAccessInput>(req)), "Attendance access saved"));

export const attendanceRegister = asyncHandler(async (req: Request, res: Response) => sendOk(res, await AttendanceService.register(tenantOf(req), callerOf(req), req.validatedQuery as StudentsQuery)));
export const markStudentAttendance = asyncHandler(async (req: Request, res: Response) => {
  const mark = await AttendanceService.markStudent(tenantOf(req), callerOf(req), body<MarkStudentInput>(req));
  return sendOk(res, mark, "Attendance marked");
});

export const recordLeave = asyncHandler(async (req: Request, res: Response) => sendCreated(res, await LeaveService.record(tenantOf(req), callerOf(req), body<RecordLeaveInput>(req)), "Leave added"));
export const removeLeave = asyncHandler(async (req: Request, res: Response) => sendOk(res, await LeaveService.remove(tenantOf(req), callerOf(req), idOf(req)), "Leave removed"));
export const decideLeave = asyncHandler(async (req: Request, res: Response) => {
  const answered = await LeaveService.decide(tenantOf(req), callerOf(req), idOf(req), body<DecideLeaveInput>(req));
  return sendOk(res, answered, answered.status === "approved" ? "Leave approved" : "Leave declined");
});

// ---- Diary ---------------------------------------------------------------------------------------------------------------------------
export const diaryDay = asyncHandler(async (req: Request, res: Response) => sendOk(res, await WorkService.diaryDay(tenantOf(req), callerOf(req), req.validatedQuery as UnitDayQuery)));
export const saveDiary = asyncHandler(async (req: Request, res: Response) => sendOk(res, await WorkService.saveDiary(tenantOf(req), callerOf(req), body<SaveDiaryInput>(req), req.files as DiaryUploads | undefined), "Diary saved"));
export const openDiaryFile = asyncHandler(async (req: Request, res: Response) => sendFile(res, await diaryFile(tenantOf(req), callerOf(req), idOf(req))));

// One day's class work and homework: the teacher's own, their class's, or the school's.
export const dayDiary = asyncHandler(async (req: Request, res: Response) => sendOk(res, await DayDiaryService.get(tenantOf(req), callerOf(req), req.validatedQuery as DayDiaryQuery)));

// ---- Chapters and teaching progress --------------------------------------------------------------------------------------------------
export const saveSyllabus = asyncHandler(async (req: Request, res: Response) => sendOk(res, await SyllabusService.save(tenantOf(req), callerOf(req), body<SaveSyllabusInput>(req)), "Chapters saved"));
export const teachingProgress = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ProgressService.overview(tenantOf(req), callerOf(req), req.validatedQuery as ProgressQuery)));
export const teachingLog = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ProgressService.log(tenantOf(req), callerOf(req), req.validatedQuery as ProgressLogQuery)));
export const syllabusSources = asyncHandler(async (req: Request, res: Response) => sendOk(res, await SyllabusService.sources(tenantOf(req), callerOf(req), req.validatedQuery as SyllabusSourcesQuery)));
export const teachingFile = asyncHandler(async (req: Request, res: Response) => sendFile(res, await ProgressExportService.file(tenantOf(req), callerOf(req), req.validatedQuery as ProgressQuery)));

// ---- Subject targets (docs/teaching-progress.md > Targets) ----------------------------------------------------------------------------
export const saveTargets = asyncHandler(async (req: Request, res: Response) => sendOk(res, await TargetService.save(tenantOf(req), callerOf(req), body<SaveTargetsInput>(req)), "Targets saved"));
export const listTargets = asyncHandler(async (req: Request, res: Response) => sendOk(res, await TargetService.list(tenantOf(req), callerOf(req), req.validatedQuery as TargetsQuery)));

// ---- The daily class work reminder ----------------------------------------------------------------------------------------------------
export const getReminder = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ReminderService.settings(tenantOf(req))));
export const saveReminder = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ReminderService.saveSettings(tenantOf(req), body<ReminderInput>(req)), "Reminder saved"));
export const remindTeacher = asyncHandler(async (req: Request, res: Response) => sendOk(res, await ReminderService.remindNow(tenantOf(req), callerOf(req), body<RemindTeacherInput>(req)), "Reminder sent"));

// ---- Tests and marks -----------------------------------------------------------------------------------------------------------------
export const listTests = asyncHandler(async (req: Request, res: Response) => sendOk(res, await WorkService.tests(tenantOf(req), callerOf(req), req.validatedQuery as UnitQuery)));
export const listDaysOff = asyncHandler(async (req: Request, res: Response) => {
  const { classId, for: purpose } = req.validatedQuery as DaysOffQuery;
  // A class test's form also leaves out the event days and the days the class writes a full exam (2026-12-18).
  return sendOk(res, { items: purpose === "test" && classId ? await testDaysOffAhead(tenantOf(req), classId) : await daysOffAhead(tenantOf(req), classId) });
});
export const listAllTests = asyncHandler(async (req: Request, res: Response) => sendOk(res, await WorkService.allTests(tenantOf(req), callerOf(req))));
export const addTest = asyncHandler(async (req: Request, res: Response) => sendCreated(res, await WorkService.addTest(tenantOf(req), callerOf(req), body<AddTestInput>(req)), "Test added"));
export const getTest = asyncHandler(async (req: Request, res: Response) => sendOk(res, await WorkService.test(tenantOf(req), callerOf(req), idOf(req))));
export const saveMarks = asyncHandler(async (req: Request, res: Response) => sendOk(res, await WorkService.saveMarks(tenantOf(req), callerOf(req), idOf(req), body<SaveMarksInput>(req)), "Marks saved"));
export const updateTest = asyncHandler(async (req: Request, res: Response) => sendOk(res, await WorkService.updateTest(tenantOf(req), callerOf(req), idOf(req), body<UpdateTestInput>(req)), "Test changed"));
export const removeTest = asyncHandler(async (req: Request, res: Response) => {
  await WorkService.removeTest(tenantOf(req), callerOf(req), idOf(req));
  return sendOk(res, { id: idOf(req) }, "Test taken away");
});
