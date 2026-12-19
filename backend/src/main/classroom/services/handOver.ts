import { Types } from "mongoose";
import { FULL_ACCESS_ROLES } from "../../permissions/constants";
import { Teacher } from "../../staff/models/Teacher";
import { AttendanceCover } from "../../timetable/models/AttendanceCover";
import { classTeacherUnits, sameUnit, teacherOfUser, unitsAllowing, type Caller } from "./access";

/** The read side of handing a class's attendance to another teacher (attendanceAccess.service.ts), which the day's sheet says too. */

/** The longest one handing over runs for. */
export const MAX_ACCESS_DAYS = 31;

/** Whom a day's attendance is handed to. `until`: the last day of the same teacher's run, when it goes beyond that day. */
export interface AttendanceGivenDto {
  id: string;
  name: string;
  until: string | null;
}

export type UnitRef = { classId: string; sectionId: string | null };

const DAY = 86_400_000;
export const plusDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
export const daysFrom = (from: string, to: string) => Array.from({ length: Math.round((Date.parse(to) - Date.parse(from)) / DAY) + 1 }, (_, i) => plusDays(from, i));

export const whereOf = (tenantId: string, unit: UnitRef) => ({
  tenantId: new Types.ObjectId(tenantId),
  classId: new Types.ObjectId(unit.classId),
  sectionId: unit.sectionId ? new Types.ObjectId(unit.sectionId) : null,
});

/** The records of the teacher who has `date`, day after day from it (empty when nobody has it). */
export async function runFrom(tenantId: string, unit: UnitRef, date: string) {
  const rows = await AttendanceCover.find({ ...whereOf(tenantId, unit), date: { $gte: date, $lte: plusDays(date, MAX_ACCESS_DAYS * 2) } })
    .sort({ date: 1 })
    .select("date coverTeacherId")
    .lean();
  const run: typeof rows = [];
  for (const row of rows) {
    if (row.date !== plusDays(date, run.length) || (run[0] && !row.coverTeacherId.equals(run[0].coverTeacherId))) break;
    run.push(row);
  }
  return run;
}

/** Whom this day is handed to, or null. */
export async function givenOn(tenantId: string, unit: UnitRef, date: string): Promise<AttendanceGivenDto | null> {
  const run = await runFrom(tenantId, unit, date);
  if (run.length === 0) return null;
  const teacher = await Teacher.findOne({ tenantId: new Types.ObjectId(tenantId), _id: run[0].coverTeacherId }).select("name").lean();
  return { id: run[0].coverTeacherId.toString(), name: teacher?.name ?? "A teacher", until: run.length > 1 ? run[run.length - 1].date : null };
}

/** Whether the caller may hand this class's attendance over: the school, staff who arrange, or its own class teacher who takes it. */
export async function mayHandOver(tenantId: string, caller: Caller, unit: UnitRef): Promise<boolean> {
  if (FULL_ACCESS_ROLES.includes(caller.role) || caller.schoolPermissions?.includes("timetable.edit")) return true;
  if (caller.role !== "teacher") return false;
  const teacher = await teacherOfUser(tenantId, caller.userId);
  if (!teacher) return false;
  if (!(await classTeacherUnits(tenantId, teacher._id)).some((u) => sameUnit(u, unit))) return false;
  return (await unitsAllowing(tenantId, teacher._id, "attendance.mark")).some((u) => sameUnit(u, unit));
}
