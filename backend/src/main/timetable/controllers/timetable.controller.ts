import { NextFunction, Request, Response } from "express";
import { ApiError } from "../../../utils/ApiError";
import { asyncHandler } from "../../../utils/asyncHandler";
import { sendCreated, sendOk } from "../../../utils/response";
import { worksOnAllClasses } from "../../classroom/services/access";
import type { GridQuery, PublishBody } from "../schemas/timetable.schemas";
import type { ArrangementInput, ArrangementQuery, MyClassWeekQuery, MyDayQuery,AttendanceCoverInput, HandBackInput, AutofillBody, ClassDayInput, CopyBody, CreateScheduleInput, OverviewQuery, ReplaceTeacherBody, LessonTeacherInput, SaveGridInput, OneDayInput, SchoolDayInput, SpecialDayInput, TeacherPeriodsInput, TeacherPeriodsManyInput, TeacherPeriodsRemoveInput, TeacherTimingInput, UnitBody, UpdateScheduleInput, WeekResetQuery, FreeTeacherInput, GridResetInput } from "../schemas/timetable.schemas";
import { ArrangementService } from "../services/arrangement.service";
import { GridService } from "../services/grid.service";
import { MyClassTimetableService } from "../services/myClassTimetable.service";
import { MyWeekService } from "../services/myWeek.service";
import { OneDayService } from "../services/oneDay.service";
import { ResetService } from "../services/reset.service";
import { TeacherTimingService } from "../services/teacherTiming.service";
import { OverviewService } from "../services/overview.service";
import { ScheduleService } from "../services/schedule.service";
import { SpecialDayService } from "../services/specialDay.service";
import { TeacherPeriodsService } from "../services/teacherPeriods.service";
import { TeacherTimetableService } from "../services/teacherView.service";
import { ToolsService } from "../services/tools.service";
import { oneAtATime } from "../services/writeQueue";

/** A change that can put a teacher in a period, or move periods under them: one of the school's at a time (`writeQueue.ts`, 2026-12-25). */
const inTurn = <T>(req: Request, work: () => Promise<T>) => oneAtATime(tenantOf(req), work);

/** The caller's own school, taken from the signed-in user, never from the request. */
export function tenantOf(req: Request): string {
  if (!req.user?.tenantId) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  return req.user.tenantId;
}

export const idOf = (req: Request) => (req.validatedParams as { id: string }).id;
export const body = <T>(req: Request) => req.validatedBody as T;

/** 404 before 400: the timing must be this school's before its body is read. */
export const scheduleExists = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  if (!(await ScheduleService.exists(tenantOf(req), idOf(req)))) throw ApiError.notFound("Timing not found", "SCHEDULE_NOT_FOUND");
  next();
});

export const listSchedules = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await ScheduleService.list(tenantOf(req)));
});

export const createSchedule = asyncHandler(async (req: Request, res: Response) => {
  return sendCreated(res, await inTurn(req, () => ScheduleService.create(tenantOf(req), body<CreateScheduleInput>(req))), "Timing saved");
});

export const updateSchedule = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await inTurn(req, () => ScheduleService.update(tenantOf(req), idOf(req), body<UpdateScheduleInput>(req))), "Timing saved");
});

/** Whether the caller makes timetables, and so sees drafts: anyone but a teacher (who got here with timetable.edit), and a teacher whose staff role may (2026-11-26). */
const seesDrafts = (req: Request) => worksOnAllClasses(req.user!, "timetable.edit");

export const getGrid = asyncHandler(async (req: Request, res: Response) => {
  const { classId, sectionId, week } = req.validatedQuery as GridQuery;
  return sendOk(res, await GridService.get(tenantOf(req), seesDrafts(req), classId, sectionId === "none" ? null : sectionId, week));
});

/** A week goes back to following Week 1: its own timetable is taken away. */
export const resetGridWeek = asyncHandler(async (req: Request, res: Response) => {
  const { classId, sectionId, week, keep } = req.validatedQuery as WeekResetQuery;
  return sendOk(res, await inTurn(req, () => GridService.resetWeek(tenantOf(req), classId, sectionId === "none" ? null : sectionId, week, keep ?? null)), "This week follows Week 1 again");
});

export const saveGrid = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await inTurn(req, () => GridService.save(tenantOf(req), req.user!.userId, body<SaveGridInput>(req))), "Timetable saved");
});

export const changeLessonTeacher = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await inTurn(req, () => GridService.changeLessonTeacher(tenantOf(req), req.user!.userId, body<LessonTeacherInput>(req))), "Teacher changed");
});

export const resetGrid = asyncHandler(async (req: Request, res: Response) => {
  const input = body<GridResetInput>(req);
  return sendOk(res, await inTurn(req, () => ResetService.reset(tenantOf(req), req.user!.userId, input)), input.teachersOnly ? "Teachers removed" : "Timetable reset");
});

export const freeTeacher = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await inTurn(req, () => GridService.freeTeacher(tenantOf(req), body<FreeTeacherInput>(req))), "Taken out of the other class");
});

export const saveOneDay = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await inTurn(req, () => OneDayService.set(tenantOf(req), req.user!.userId, body<OneDayInput>(req))), "Teacher saved for that day");
});

export const removeOneDay = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await OneDayService.remove(tenantOf(req), req.user!.userId, req.params.id as string), "One-day change removed");
});

/** A teacher is given a subject of a class and its days and periods, in one request (a teacher's page, Assign class). */
export const placeTeacherPeriods = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await inTurn(req, () => TeacherPeriodsService.assign(tenantOf(req), req.user!.userId, body<TeacherPeriodsInput>(req))), "Teacher saved");
});

/** A teacher's periods of a subject in a class taken out, the periods left empty (2026-12-26). */
export const removeTeacherPeriods = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await inTurn(req, () => TeacherPeriodsService.remove(tenantOf(req), req.user!.userId, req.params.id as string, body<TeacherPeriodsRemoveInput>(req))), "Periods taken out");
});

/** The teacher's Assign class window (2026-12-26): several classes' subjects and periods at once. */
export const placeTeacherPeriodsMany = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await inTurn(req, () => TeacherPeriodsService.assignMany(tenantOf(req), req.user!.userId, req.params.id as string, body<TeacherPeriodsManyInput>(req))), "Periods saved");
});

export const publishGrid = asyncHandler(async (req: Request, res: Response) => {
  const { classId, sectionId, week } = body<PublishBody>(req);
  return sendOk(res, await GridService.publish(tenantOf(req), req.user!.userId, classId, sectionId, week), "Timetable published");
});

export const autofillGrid = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await ToolsService.autofill(tenantOf(req), body<AutofillBody>(req)));
});

export const copyGrid = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await inTurn(req, () => ToolsService.copy(tenantOf(req), req.user!.userId, body<CopyBody>(req))), "Timetable copied");
});

export const getOverview = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await OverviewService.get(tenantOf(req), req.validatedQuery as OverviewQuery));
});

export const listPublished = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await OverviewService.published(tenantOf(req)));
});

export const getMyClassTimetable = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, { items: await MyClassTimetableService.get(tenantOf(req), req.user!.userId, (req.validatedQuery as MyClassWeekQuery).week ?? 0) });
});

export const getMyWeek = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await MyWeekService.get(tenantOf(req), req.user!.userId));
});

// Teacher timings (2026-12-04): when each department's teachers come and leave.
export const getTeacherTimings = asyncHandler(async (req: Request, res: Response) => sendOk(res, await TeacherTimingService.get(tenantOf(req))));
export const departmentExists = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  await TeacherTimingService.exists(tenantOf(req), idOf(req));
  next();
});
export const saveTeacherTiming = asyncHandler(async (req: Request, res: Response) => sendOk(res, await inTurn(req, () => TeacherTimingService.save(tenantOf(req), idOf(req), req.validatedBody as TeacherTimingInput)), "Teacher timing saved"));
export const removeTeacherTiming = asyncHandler(async (req: Request, res: Response) => sendOk(res, await TeacherTimingService.remove(tenantOf(req), idOf(req)), "The department follows the school's time again"));

export const getMyDay = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await MyWeekService.day(tenantOf(req), req.user!.userId, (req.validatedQuery as MyDayQuery).date));
});

export const getTeacherWeek = asyncHandler(async (req: Request, res: Response) => {
  const { week } = (req.validatedQuery ?? {}) as { week?: number };
  return sendOk(res, await TeacherTimetableService.get(tenantOf(req), seesDrafts(req), idOf(req), week));
});

export const replaceTeacher = asyncHandler(async (req: Request, res: Response) => {
  const result = await inTurn(req, () => TeacherTimetableService.replace(tenantOf(req), idOf(req), body<ReplaceTeacherBody>(req), req.user!));
  return sendOk(res, result, "The classes were given to the other teacher");
});

/** The school's whole week in one save (see ScheduleService.replaceSchoolDay); answers with every timing as it is now. */
export const saveSchoolDay = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await inTurn(req, () => ScheduleService.replaceSchoolDay(tenantOf(req), body<SchoolDayInput>(req))), "Timings saved");
});

/** A class's own days in one save (see ScheduleService.replaceClassDay); answers with every timing as it is now. */
export const saveClassDay = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await inTurn(req, () => ScheduleService.replaceClassDay(tenantOf(req), body<ClassDayInput>(req))), "The class's periods are saved");
});

/** A department follows the school's timing again (its own timings go). */
export const removeDepartmentDay = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await inTurn(req, () => ScheduleService.removeDepartmentDay(tenantOf(req), idOf(req))), "The department follows the school's timing again");
});

export const deleteSchedule = asyncHandler(async (req: Request, res: Response) => {
  await ScheduleService.remove(tenantOf(req), idOf(req));
  return sendOk(res, { id: idOf(req) }, "Timing deleted");
});

// ---- Special days and the day's arrangement (2026-11-22) ------------------------------------------------------------------------------------

/** 404 before 400: the special day must be this school's before its body is read. */
export const specialDayExists = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  if (!(await SpecialDayService.exists(tenantOf(req), idOf(req)))) throw ApiError.notFound("Special day not found", "SPECIAL_DAY_NOT_FOUND");
  next();
});

export const listSpecialDays = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await SpecialDayService.list(tenantOf(req)));
});

export const createSpecialDay = asyncHandler(async (req: Request, res: Response) => {
  return sendCreated(res, await inTurn(req, () => SpecialDayService.create(tenantOf(req), req.user!.userId, body<SpecialDayInput>(req))), "Special day saved");
});

export const updateSpecialDay = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await inTurn(req, () => SpecialDayService.update(tenantOf(req), req.user!.userId, idOf(req), body<SpecialDayInput>(req))), "Special day saved");
});

export const deleteSpecialDay = asyncHandler(async (req: Request, res: Response) => {
  await SpecialDayService.remove(tenantOf(req), req.user!.userId, idOf(req));
  return sendOk(res, null, "Special day taken off");
});

export const getArrangement = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await ArrangementService.get(tenantOf(req), (req.validatedQuery as ArrangementQuery).date));
});

export const saveArrangement = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await inTurn(req, () => ArrangementService.set(tenantOf(req), req.user!.userId, body<ArrangementInput>(req))), "Arrangement saved");
});

export const handBackPeriod = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await ArrangementService.handBack(tenantOf(req), req.user!.userId, body<HandBackInput>(req)), "Period handed back");
});

export const saveAttendanceCover = asyncHandler(async (req: Request, res: Response) => {
  return sendOk(res, await inTurn(req, () => ArrangementService.setAttendanceCover(tenantOf(req), req.user!.userId, body<AttendanceCoverInput>(req))), "Attendance arrangement saved");
});
