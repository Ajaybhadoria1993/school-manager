import { Router } from "express";
import { requireAuth, requireRole } from "../../../../middleware/auth";
import { requirePermission } from "../../../../middleware/permission";
import { yearView } from "../../../../middleware/yearView";
import { validate } from "../../../../middleware/validate";
import { teacherExists } from "../../../staff/controllers/staff.controller";
import {
  autofillGrid,
  changeLessonTeacher,
  freeTeacher,
  copyGrid,
  createSchedule,
  createSpecialDay,
  deleteSchedule,
  deleteSpecialDay,
  departmentExists,
  getTeacherTimings,
  removeTeacherTiming,
  saveTeacherTiming,
  getArrangement,
  getGrid,
  getMyClassTimetable,
  getMyDay,
  getMyWeek,
  getOverview,
  getTeacherWeek,
  listPublished,
  listSchedules,
  listSpecialDays,
  placeTeacherPeriods,
  placeTeacherPeriodsMany,
  removeTeacherPeriods,
  publishGrid,
  removeDepartmentDay,
  saveArrangement,
  saveAttendanceCover,
  handBackPeriod,
  saveClassDay,
  replaceTeacher,
  saveGrid,
  saveOneDay,
  removeOneDay,
  resetGridWeek,
  resetGrid,
  saveSchoolDay,
  scheduleExists,
  specialDayExists,
  updateSchedule,
  updateSpecialDay,
} from "../../controllers/timetable.controller";
import { TIMETABLE_READERS, TIMETABLE_WRITERS } from "../../constants";
import {
  arrangementQuerySchema,
  arrangementSchema,
  attendanceCoverSchema,
  handBackSchema,
  autofillSchema,
  classDaySchema,
  copySchema,
  createScheduleSchema,
  idParamSchema,
  lessonTeacherSchema,
  freeTeacherSchema,
  gridResetSchema,
  myDayQuerySchema,
  myClassWeekQuerySchema,
  overviewQuerySchema,
  replaceTeacherSchema,
  saveGridSchema,
  oneDaySchema,
  gridQuerySchema,
  weekResetQuerySchema,
  publishSchema,
  schoolDaySchema,
  specialDaySchema,
  teacherPeriodsSchema,
  teacherPeriodsManySchema,
  teacherPeriodsRemoveSchema,
  teacherWeekQuerySchema,
  teacherTimingSchema,

  updateScheduleSchema,
} from "../../schemas/timetable.schemas";

const router = Router();

// Strict auth: the school must be approved. yearView: a school admin may look at a past year (X-Academic-Year); reads answer for it, changes are refused.
router.use(requireAuth, yearView);

router.get("/schedules", requirePermission("timetable.view", "timetable.edit"), listSchedules);
// One class's (or section's) weekly timetable; a teacher sees only published ones.
router.get("/grid", requirePermission("timetable.view", "timetable.edit"), validate(gridQuerySchema, "query"), getGrid);
// A class teacher's, Mother teacher's or helper teacher's own class: its published week and who takes each period today.
router.get("/my-class", requireRole("teacher"), requirePermission("timetable.view", "timetable.edit"), validate(myClassWeekQuerySchema, "query"), getMyClassTimetable);
// A teacher's own periods: what they teach when, and when they are free.
router.get("/my-week", requireRole("teacher"), requirePermission("timetable.view", "timetable.edit"), getMyWeek);
// One day of those periods, any date, with that day's arrangement (the date arrows on a teacher's home).
router.get("/my-day", requireRole("teacher"), requirePermission("timetable.view", "timetable.edit"), validate(myDayQuerySchema, "query"), getMyDay);
// The classes whose timetable is published (what a teacher may open), and one teacher's week across the school.
router.get("/published", requirePermission("timetable.view", "timetable.edit"), listPublished);
router.get("/teachers/:id", requirePermission("timetable.view", "timetable.edit"), validate(idParamSchema, "params"), teacherExists, validate(teacherWeekQuerySchema, "query"), getTeacherWeek);

router.use(requirePermission("timetable.edit"));
// The set-up in one read: the timings, and each class or section with where it stands.
router.get("/overview", validate(overviewQuerySchema, "query"), getOverview);

router.post("/schedules", validate(createScheduleSchema), createSchedule);
router.patch("/schedules/:id", validate(idParamSchema, "params"), scheduleExists, validate(updateScheduleSchema), updateSchedule);
router.delete("/schedules/:id", validate(idParamSchema, "params"), scheduleExists, deleteSchedule);
// A week in one save, for all classes or for one department (`departmentId`): the days that are the same become one timing.
router.put("/school-day", validate(schoolDaySchema), saveSchoolDay);
// A class's own days (more or fewer periods, a holiday) in one save; no days: it follows the school's timing again.
router.put("/class-day", validate(classDaySchema), saveClassDay);
// A department follows the school's timing again.
router.delete("/school-day/:id", validate(idParamSchema, "params"), removeDepartmentDay);

// When each department's teachers come and leave (2026-12-04); `:id` is the department.
router.get("/teacher-timings", getTeacherTimings);
router.put("/teacher-timings/:id", validate(idParamSchema, "params"), departmentExists, validate(teacherTimingSchema), saveTeacherTiming);
router.delete("/teacher-timings/:id", validate(idParamSchema, "params"), departmentExists, removeTeacherTiming);

router.put("/grid", validate(saveGridSchema), saveGrid);
// One period of one lesson is given to another teacher, from the list of clashes a timing change would make (2026-12-19).
router.put("/lesson-teacher", validate(lessonTeacherSchema), changeLessonTeacher);
// The teacher stays in this period: the other classes' lessons that have them then are taken out (2026-12-25).
router.post("/grid/free-teacher", validate(freeTeacherSchema), freeTeacher);
// Reset timetable: the week and the weeks ticked with it are emptied (or lose their teachers), with their one-day changes (2026-12-25).
router.post("/grid/reset", validate(gridResetSchema), resetGrid);
// One period of one date is given to another teacher; the week stays as it is (2026-12-10).
router.put("/one-day", validate(oneDaySchema), saveOneDay);
router.delete("/one-day/:id", validate(idParamSchema, "params"), removeOneDay);
// A week (2 to 4) goes back to following Week 1: its own timetable is taken away (2026-12-06).
router.delete("/grid/week", validate(weekResetQuerySchema, "query"), resetGridWeek);
// A teacher is given a subject of a class and its days and periods in one request: the subject's teacher and the lessons, all or nothing.
router.put("/teacher-periods", validate(teacherPeriodsSchema), placeTeacherPeriods);
router.post("/grid/publish", validate(publishSchema), publishGrid);
// The program fills the empty periods (nothing is saved); one section's timetable is given to the class's other sections.
router.post("/grid/autofill", validate(autofillSchema), autofillGrid);
router.post("/grid/copy", validate(copySchema), copyGrid);

// Days with a timing of their own (a PTM, a half day), for the whole school or some classes (2026-11-22).
router.get("/special-days", listSpecialDays);
router.post("/special-days", validate(specialDaySchema), createSpecialDay);
router.patch("/special-days/:id", validate(idParamSchema, "params"), specialDayExists, validate(specialDaySchema), updateSpecialDay);
router.delete("/special-days/:id", validate(idParamSchema, "params"), specialDayExists, deleteSpecialDay);

// The day's arrangement: who is away, their lessons and the teachers free then; a substitute for a lesson, for that day only (2026-11-22).
router.get("/arrangements", validate(arrangementQuerySchema, "query"), getArrangement);
router.put("/arrangements", validate(arrangementSchema), saveArrangement);
// Who takes a class's student attendance on a day its class teacher is away (2026-11-24).
router.put("/arrangements/attendance", validate(attendanceCoverSchema), saveAttendanceCover);
// The teacher who was away has come and takes the rest of a period the substitute is taking (2026-11-24).
router.post("/arrangements/hand-back", validate(handBackSchema), handBackPeriod);

// A teacher who has left: their classes and lessons go to another teacher.
router.put("/teachers/:id/periods", validate(idParamSchema, "params"), teacherExists, validate(teacherPeriodsManySchema), placeTeacherPeriodsMany);
router.post("/teachers/:id/periods/remove", validate(idParamSchema, "params"), teacherExists, validate(teacherPeriodsRemoveSchema), removeTeacherPeriods);

router.post("/teachers/:id/replace", validate(idParamSchema, "params"), teacherExists, validate(replaceTeacherSchema), replaceTeacher);

export default router;
