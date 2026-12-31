import { Router } from "express";
import { requireAuth, requireRole } from "../../../../middleware/auth";
import { requirePermission, requireSchoolPermission } from "../../../../middleware/permission";
import { validate } from "../../../../middleware/validate";
import { yearView } from "../../../../middleware/yearView";
import { ATTENDANCE_READERS, QR_SCANNERS } from "../../constants";
import {
  applyMyLeave,
  cancelMyLeave,
  decideStaffLeave,
  getAttendanceQr,
  makeAttendanceQr,
  scanAttendanceQr,
  getMyDay,
  getMyMonth,
  getMyStaffDay,
  getMyStaffMonth,
  getStaffAttendance,
  getStudentsAttendance,
  getStudentSummary,
  getStaffSummary,
  getMySummary,
  getPaidLeaveRule,
  setPaidLeaveRule,
  getTeacherSummary,
  getStudentsDay,
  getStudentsToday,
  getLeavePeriods,
  getMyLeaves,
  getWaitingLeaves,
  getTeachersAttendance,
  leaveExists,
  listStaffLeaves,
  markMePresent,
  markStaffPresent,
  takeMyHalfDay,
  takeStaffHalfDay,
  setAttendanceRule,
  undoMePresent,
  undoStaffPresent,
  setStaffDay,
  setTeacherDay,
  undoStaffDay,
  undoTeacherDay,
  staffMemberExists,
  teacherExists,
} from "../../controllers/attendance.controller";
import {
  applyStaffLeaveSchema,
  attendanceRuleSchema,
  paidLeaveRuleSchema,
  markPresentSchema,
  undoPresentSchema,
  halfDaySchema,
  dayQuerySchema,
  decideStaffLeaveSchema,
  leaveIdParamSchema,
  monthQuerySchema,
  myDayQuerySchema,
  scanQrSchema,
  setTeacherDaySchema,
  undoDaySchema,
  staffLeaveQuerySchema,
  staffSheetQuerySchema,
  staffIdParamSchema,
  studentIdParamSchema,
  studentsQuerySchema,
  teacherIdParamSchema,
  teacherSheetQuerySchema,
} from "../../schemas/attendance.schemas";

/**
 * `/api/v1/attendance`: attendance for the people who run the school (the students of any class and the teachers, for any days) and a
 * teacher's own mark. The students' attendance is TAKEN in `/api/v1/classroom/attendance` (by the class teacher); this reads it.
 */
const router = Router();

// Strict auth: the school must be approved. yearView: a school admin may look at a past year (X-Academic-Year); reads answer for it.
router.use(requireAuth, yearView);

// Who may look follows the school's Permissions (docs/permissions.md); a teacher reads only their own day below.
const readers = requireSchoolPermission("attendance.view");
// Whoever marks the teachers and the staff (attendance.markPeople, 2026-12-26) reads the teachers' sheet too.
const teacherSheets = requireSchoolPermission("attendance.teachers", "attendance.markPeople");

router.get("/students", readers, validate(studentsQuerySchema, "query"), getStudentsAttendance);
// Which classes have not taken today's attendance.
router.get("/students/today", readers, getStudentsToday);
// One day of every class (or of the class picked), each class with its children; `search` finds children of every class (2026-11-22).
router.get("/students/day", readers, validate(dayQuerySchema, "query"), getStudentsDay);
// One child's year: working days, gone, present and absent, each month (2026-12-23).
router.get("/students/:studentId/summary", readers, validate(studentIdParamSchema, "params"), getStudentSummary);
// A class (its teachers) and a search can narrow it (2026-11-22).
router.get("/teachers", teacherSheets, validate(teacherSheetQuerySchema, "query"), getTeachersAttendance);

// One teacher's year: working days, gone, present, absent, leave, each month (2026-12-23). "me" has no second segment, so it is not taken for an id.
router.get("/teachers/:teacherId/summary", teacherSheets, validate(teacherIdParamSchema, "params"), teacherExists, getTeacherSummary);

// A teacher's own day and the mark that says they came. Declared after "/teachers" so "me" is not taken for anything else.
router.get("/teachers/me", requireRole("teacher"), validate(myDayQuerySchema, "query"), getMyDay);
router.post("/teachers/me/present", requireRole("teacher"), validate(markPresentSchema), markMePresent);
router.post("/teachers/me/undo", requireRole("teacher"), validate(undoPresentSchema), undoMePresent);
router.post("/teachers/me/half-day", requireRole("teacher"), validate(halfDaySchema), takeMyHalfDay);
router.get("/teachers/me/month", requireRole("teacher"), validate(monthQuerySchema, "query"), getMyMonth);

// Whoever the school gives it marks a teacher's or a staff member's day for one who did not scan (2026-12-26, the owner: "jis role ko m dunga wo
// attendance lga legi, teacher staff dono ki"); the school admin and the principal always. A day the person marked themselves is not theirs to change.
const peopleMarkers = requireSchoolPermission("attendance.markPeople");
// The school marks or corrects a teacher's day (Present with the time, Absent, Leave): 404 before 400.
router.put("/teachers/:teacherId/day", peopleMarkers, validate(teacherIdParamSchema, "params"), teacherExists, validate(setTeacherDaySchema), setTeacherDay);
// Undo of the school's last mark of the day (a click by mistake): back to how the day was before it.
router.post("/teachers/:teacherId/day/undo", peopleMarkers, validate(teacherIdParamSchema, "params"), teacherExists, validate(undoDaySchema), undoTeacherDay);

// The staff's attendance (2026-11-22). A staff member marks themselves present with their own login and reads their own days; the people who
// run the school read the sheet (by department, with a search). Since 2026-11-26 the sheet can be given to a kind of staff (attendance.staff,
// Permissions); a teacher is never let in. Since 2026-12-26 whoever marks the people (attendance.markPeople) reads it too, and marks a day.
const staffSheets = requireSchoolPermission("attendance.staff", "attendance.markPeople");
const staffLogins = requireRole("principal", "accountant", "receptionist", "management", "staff");
router.get("/staff", staffSheets, validate(staffSheetQuerySchema, "query"), getStaffAttendance);
// One staff member's year, read like a teacher's (2026-12-23).
router.get("/staff/:staffId/summary", staffSheets, validate(staffIdParamSchema, "params"), getStaffSummary);
router.put("/staff/:staffId/day", peopleMarkers, validate(staffIdParamSchema, "params"), staffMemberExists, validate(setTeacherDaySchema), setStaffDay);
router.post("/staff/:staffId/day/undo", peopleMarkers, validate(staffIdParamSchema, "params"), staffMemberExists, validate(undoDaySchema), undoStaffDay);
router.get("/staff/me", staffLogins, validate(myDayQuerySchema, "query"), getMyStaffDay);
router.post("/staff/me/present", staffLogins, validate(markPresentSchema), markStaffPresent);
router.post("/staff/me/undo", staffLogins, validate(undoPresentSchema), undoStaffPresent);
router.post("/staff/me/half-day", staffLogins, validate(halfDaySchema), takeStaffHalfDay);
router.get("/staff/me/month", staffLogins, validate(monthQuerySchema, "query"), getMyStaffMonth);

// Leave of the teachers and the staff (2026-11-24): a person applies from their own login, sees their own applications and takes one back; the school (admin
// or principal, and since 2026-11-26 a kind of staff given staffleaves.view / .decide) sees every application, with its reason and status, and answers it
// (never their own: the service refuses). "/leaves/mine" is declared before "/leaves/:id".
const leaveLogins = requireRole("teacher", "principal", "accountant", "receptionist", "management", "staff");
router.get("/leaves/mine", leaveLogins, getMyLeaves);
router.post("/leaves/mine", leaveLogins, validate(applyStaffLeaveSchema), applyMyLeave);
router.post("/leaves/mine/:id/cancel", leaveLogins, validate(leaveIdParamSchema, "params"), cancelMyLeave);
// How many wait for an answer, the children's too (the class teacher's own classes): the number on the Leave row and its tabs.
router.get("/leaves/waiting", requirePermission("leaves.view", "staffleaves.view"), getWaitingLeaves);
router.get("/leaves", requireSchoolPermission("staffleaves.view"), validate(staffLeaveQuerySchema, "query"), listStaffLeaves);
router.get("/leaves/:id/periods", requireSchoolPermission("staffleaves.view"), validate(leaveIdParamSchema, "params"), getLeavePeriods);
router.post("/leaves/:id/decide", requireSchoolPermission("staffleaves.decide"), validate(leaveIdParamSchema, "params"), leaveExists, validate(decideStaffLeaveSchema), decideStaffLeave);

// The school's QR (2026-12-05): the school makes and prints it; a teacher or a staff member scans it with the app, coming and leaving.
const qrMakers = requireSchoolPermission("attendance.qr");
// The school's paid leave rule (2026-12-23), and a teacher's or staff member's own session with it.
const paidLeaveSetters = requireSchoolPermission("attendance.paidLeave");
router.get("/paid-leave", paidLeaveSetters, getPaidLeaveRule);
router.put("/paid-leave", paidLeaveSetters, validate(paidLeaveRuleSchema), setPaidLeaveRule);
router.get("/me/summary", requireRole("teacher", "principal", "accountant", "receptionist", "management", "staff"), getMySummary);
router.get("/qr", qrMakers, getAttendanceQr);
router.post("/qr", qrMakers, makeAttendanceQr);
// How the school's people mark: the "I am present" button or a scan of this QR, and whether they scan on the way out (2026-12-08).
router.put("/qr/settings", qrMakers, validate(attendanceRuleSchema), setAttendanceRule);
router.post("/qr/scan", requireRole(...QR_SCANNERS), validate(scanQrSchema), scanAttendanceQr);

export default router;
