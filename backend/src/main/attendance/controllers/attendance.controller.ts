import { NextFunction, Request, Response } from "express";
import { ApiError } from "../../../utils/ApiError";
import { asyncHandler } from "../../../utils/asyncHandler";
import { sendCreated, sendOk } from "../../../utils/response";
import { Types } from "mongoose";
import { FULL_ACCESS_ROLES } from "../../permissions/constants";
import { Teacher } from "../../staff/models/Teacher";
import { StaffMember } from "../../staff/models/StaffMember";
import type { AttendanceRuleInput, PaidLeaveRuleInput, HalfDayInput, MarkPresentInput, ScanQrInput, UndoPresentInput } from "../schemas/attendance.schemas";
import type { ApplyStaffLeaveInput, DayQuery, DecideStaffLeaveInput, MonthQuery, MyDayQuery, SetTeacherDayInput, StaffLeaveQuery, UndoDayInput, StaffSheetQuery, StudentsQuery, TeacherSheetQuery } from "../schemas/attendance.schemas";
import { LeaveService } from "../../classroom/services/leave.service";
import { StaffLeaveService } from "../services/staffLeave.service";
import { LeavePeriodsService } from "../services/leavePeriods.service";
import { AttendanceQrService } from "../services/qr.service";
import { StaffAttendanceService } from "../services/staff.service";
import { PaidLeaveService } from "../services/paidLeave.service";
import { PersonYearService } from "../services/personYear.service";
import { StudentAttendanceService } from "../services/student.service";
import { StudentDayService } from "../services/studentDay.service";
import { TeacherAttendanceService } from "../services/teacher.service";

function who(req: Request): { tenantId: string; userId: string } {
  if (!req.user?.tenantId) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  return { tenantId: req.user.tenantId, userId: req.user.userId };
}

export const getAttendanceQr = asyncHandler(async (req: Request, res: Response) => sendOk(res, await AttendanceQrService.get(who(req).tenantId)));
export const makeAttendanceQr = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  const qr = await AttendanceQrService.make(tenantId, userId);
  return sendCreated(res, qr, qr.newCodeAskedAt ? "Request sent. The old QR code works until it is approved." : "The QR code is ready");
});
// The super admin's side of a new QR (the routes are under /tenants).
export const listQrRequests = asyncHandler(async (_req: Request, res: Response) => sendOk(res, await AttendanceQrService.requests()));
export const approveQrRequest = asyncHandler(async (req: Request, res: Response) => {
  await AttendanceQrService.decide((req.validatedParams as { id: string }).id, true);
  return sendOk(res, null, "New QR code made");
});
export const rejectQrRequest = asyncHandler(async (req: Request, res: Response) => {
  await AttendanceQrService.decide((req.validatedParams as { id: string }).id, false);
  return sendOk(res, null, "Request refused");
});
const SCANNED = { in: "You are marked present", out: "Your leaving time is saved", already_in: "You are already marked present" } as const;
export const scanAttendanceQr = asyncHandler(async (req: Request, res: Response) => {
  const { userId } = who(req);
  // Their own side of the school: a teacher's open medium does not change whose gate they came through.
  const tenantId = req.user!.homeTenantId ?? who(req).tenantId;
  const { code, location, early } = req.validatedBody as ScanQrInput;
  const done = await AttendanceQrService.scan(tenantId, { userId, role: req.user!.role }, code, location, early);
  return sendOk(res, done, SCANNED[done.action]);
});

export const getStudentsAttendance = asyncHandler(async (req: Request, res: Response) => sendOk(res, await StudentAttendanceService.range(who(req).tenantId, req.validatedQuery as StudentsQuery)));
export const getTeachersAttendance = asyncHandler(async (req: Request, res: Response) => sendOk(res, await TeacherAttendanceService.sheet(who(req).tenantId, req.validatedQuery as TeacherSheetQuery, { withPhotos: true })));
export const getMyDay = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  return sendOk(res, await TeacherAttendanceService.myDay(tenantId, userId, req.validatedQuery as MyDayQuery));
});
/** 201 when this tap made the mark, 200 when it was already there. */
export const markMePresent = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  const day = await TeacherAttendanceService.checkIn(tenantId, userId, req.validatedBody as MarkPresentInput);
  return day.alreadyMarked ? sendOk(res, day, "You are already marked present") : sendCreated(res, day, "You are marked present");
});

/** The day of every class (or of the class picked), with the search. */
export const getStudentsDay = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId } = who(req);
  // The route's permission check has read a staff member's list; the school admin and the principal may do everything.
  const seesLeave = FULL_ACCESS_ROLES.includes(req.user!.role) || !!req.user!.schoolPermissions?.includes("leaves.view");
  const givesAttendance = FULL_ACCESS_ROLES.includes(req.user!.role) || !!req.user!.schoolPermissions?.includes("timetable.edit");
  return sendOk(res, await StudentDayService.day(tenantId, req.validatedQuery as DayQuery, { seesLeave, givesAttendance }));
});
export const getStudentSummary = asyncHandler(async (req: Request, res: Response) =>
  sendOk(res, await StudentAttendanceService.summary(who(req).tenantId, (req.validatedParams as { studentId: string }).studentId))
);
export const getTeacherSummary = asyncHandler(async (req: Request, res: Response) =>
  sendOk(res, await PersonYearService.teacher(who(req).tenantId, (req.validatedParams as { teacherId: string }).teacherId))
);
export const getStaffSummary = asyncHandler(async (req: Request, res: Response) =>
  sendOk(res, await PersonYearService.staff(who(req).tenantId, (req.validatedParams as { staffId: string }).staffId))
);
/** A teacher's or staff member's own session, with their paid leave (2026-12-23). */
export const getMySummary = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  return sendOk(res, await PersonYearService.mine(tenantId, userId));
});
export const getPaidLeaveRule = asyncHandler(async (req: Request, res: Response) => sendOk(res, await PaidLeaveService.get(who(req).tenantId)));
export const setPaidLeaveRule = asyncHandler(async (req: Request, res: Response) => sendOk(res, await PaidLeaveService.set(who(req).tenantId, who(req).userId, req.validatedBody as PaidLeaveRuleInput), "Saved"));
export const getStudentsToday = asyncHandler(async (req: Request, res: Response) => sendOk(res, await StudentAttendanceService.today(who(req).tenantId)));
export const getMyMonth = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  return sendOk(res, await TeacherAttendanceService.myMonth(tenantId, userId, req.validatedQuery as MonthQuery));
});

/** 404 before 400: a teacher who is not this school's is said so before the body is looked at. */
export const teacherExists = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  const { teacherId } = req.validatedParams as { teacherId: string };
  if (!(await Teacher.exists({ _id: new Types.ObjectId(teacherId), tenantId: new Types.ObjectId(who(req).tenantId) }))) throw ApiError.notFound("Teacher not found", "TEACHER_NOT_FOUND");
  next();
});
/** 404 before 400: the staff member of the address is on this school's Staff list. */
export const staffMemberExists = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  const { staffId } = req.validatedParams as { staffId: string };
  if (!(await StaffMember.exists({ _id: new Types.ObjectId(staffId), tenantId: new Types.ObjectId(who(req).tenantId), status: "active" }))) throw ApiError.notFound("Staff member not found", "STAFF_MEMBER_NOT_FOUND");
  next();
});
// ---- The staff's attendance (2026-11-22) -------------------------------------------------------------------------------------------------
export const getStaffAttendance = asyncHandler(async (req: Request, res: Response) => sendOk(res, await StaffAttendanceService.sheet(who(req).tenantId, req.validatedQuery as StaffSheetQuery, { withPhotos: true })));
export const getMyStaffDay = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  return sendOk(res, await StaffAttendanceService.myDay(tenantId, userId, req.validatedQuery as MyDayQuery));
});
/** 201 when this tap made the mark, 200 when it was already there. */
export const markStaffPresent = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  const day = await StaffAttendanceService.checkIn(tenantId, userId, req.validatedBody as MarkPresentInput);
  return day.alreadyMarked ? sendOk(res, day, "You are already marked present") : sendCreated(res, day, "You are marked present");
});
/** Taking back one's own present mark made by mistake (2026-12-08): within 30 minutes, with the reason. */
export const undoMePresent = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  return sendOk(res, await TeacherAttendanceService.undo(tenantId, userId, (req.validatedBody as UndoPresentInput).reason), "Your present mark is taken back");
});
export const undoStaffPresent = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  return sendOk(res, await StaffAttendanceService.undo(tenantId, userId, (req.validatedBody as UndoPresentInput).reason), "Your present mark is taken back");
});
/** A half day from their own login (2026-12-18): logged out from now. */
export const takeMyHalfDay = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  return sendOk(res, await TeacherAttendanceService.halfDay(tenantId, userId, (req.validatedBody as HalfDayInput).reason), "Half day saved");
});
export const takeStaffHalfDay = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  return sendOk(res, await StaffAttendanceService.halfDay(tenantId, userId, (req.validatedBody as HalfDayInput).reason), "Half day saved");
});
/** The school's way of marking: the button or the QR, and a scan on the way out (2026-12-08). */
export const setAttendanceRule = asyncHandler(async (req: Request, res: Response) =>
  sendOk(res, await AttendanceQrService.setRule(who(req).tenantId, req.validatedBody as AttendanceRuleInput), "Saved")
);
export const getMyStaffMonth = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  return sendOk(res, await StaffAttendanceService.myMonth(tenantId, userId, req.validatedQuery as MonthQuery));
});
/** Undo of the school's last mark of a teacher's or a staff member's day (2026-12-26). */
export const undoTeacherDay = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  const { teacherId } = req.validatedParams as { teacherId: string };
  return sendOk(res, await TeacherAttendanceService.undoDay(tenantId, { userId, role: req.user!.role }, teacherId, (req.validatedBody as UndoDayInput).date), "Undone");
});
export const undoStaffDay = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  const { staffId } = req.validatedParams as { staffId: string };
  return sendOk(res, await StaffAttendanceService.undoDay(tenantId, { userId, role: req.user!.role }, staffId, (req.validatedBody as UndoDayInput).date), "Undone");
});
/** The school marks a staff member's day (2026-12-26): one who did not mark themselves. */
export const setStaffDay = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  const { staffId } = req.validatedParams as { staffId: string };
  return sendOk(res, await StaffAttendanceService.setDays(tenantId, { userId, role: req.user!.role }, staffId, req.validatedBody as SetTeacherDayInput), "Attendance saved");
});
export const setTeacherDay = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = who(req);
  const { teacherId } = req.validatedParams as { teacherId: string };
  return sendOk(res, await TeacherAttendanceService.setDays(tenantId, { userId, role: req.user!.role }, teacherId, req.validatedBody as SetTeacherDayInput), "Attendance saved");
});

// ---- Leave of the teachers and the staff (2026-11-24) ---------------------------------------------------------------------------------------

const caller = (req: Request) => ({ ...who(req), role: req.user!.role });

export const getMyLeaves = asyncHandler(async (req: Request, res: Response) => {
  const c = caller(req);
  return sendOk(res, await StaffLeaveService.mine(c.tenantId, c));
});
export const applyMyLeave = asyncHandler(async (req: Request, res: Response) => {
  const c = caller(req);
  return sendCreated(res, await StaffLeaveService.apply(c.tenantId, c, req.validatedBody as ApplyStaffLeaveInput), "Leave sent to the school");
});
export const cancelMyLeave = asyncHandler(async (req: Request, res: Response) => {
  const c = caller(req);
  return sendOk(res, await StaffLeaveService.cancelMine(c.tenantId, c, (req.validatedParams as { id: string }).id), "Leave taken back");
});
export const listStaffLeaves = asyncHandler(async (req: Request, res: Response) => sendOk(res, await StaffLeaveService.list(who(req).tenantId, req.validatedQuery as StaffLeaveQuery)));
/**
 * The numbers on the Leave row of the menu and on the page's tabs (2026-12-30): the children's, the teachers' and the staff's requests nobody has
 * answered. Only of the ones the caller may see (null: not theirs to see), and a class teacher's are their own classes' children.
 */
export const getWaitingLeaves = asyncHandler(async (req: Request, res: Response) => {
  const c = caller(req);
  const sees = (key: string, granted?: string[]) => FULL_ACCESS_ROLES.includes(c.role) || !!granted?.includes(key);
  const [students, people] = await Promise.all([
    sees("leaves.view", req.user!.permissions) ? LeaveService.waiting(c.tenantId, { ...c, schoolPermissions: req.user!.schoolPermissions }) : null,
    sees("staffleaves.view", req.user!.schoolPermissions) ? StaffLeaveService.waiting(c.tenantId) : null,
  ]);
  return sendOk(res, { students, teachers: people?.teachers ?? null, staff: people?.staff ?? null });
});
/** 404 before 400: the leave must be this school's before its answer is looked at. */
export const leaveExists = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  if (!(await StaffLeaveService.exists(who(req).tenantId, (req.validatedParams as { id: string }).id))) throw ApiError.notFound("Leave not found", "LEAVE_NOT_FOUND");
  next();
});
/** The teacher's periods on the days of a leave, for the window that answers it (2026-12-31). */
export const getLeavePeriods = asyncHandler(async (req: Request, res: Response) => sendOk(res, await LeavePeriodsService.get(who(req).tenantId, (req.validatedParams as { id: string }).id)));
export const decideStaffLeave = asyncHandler(async (req: Request, res: Response) => {
  const c = caller(req);
  const done = await StaffLeaveService.decide(c.tenantId, c, (req.validatedParams as { id: string }).id, req.validatedBody as DecideStaffLeaveInput);
  return sendOk(res, done, done.status === "approved" ? "Leave approved" : "Leave declined");
});
