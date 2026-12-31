import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { indiaNow } from "../../../utils/clock";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { sidesOfSchool } from "../../tenants/services/schoolSides";
import { readDay, takersOf } from "../../timetable/services/arrangement.service";
import { shownLabelOf, unitKey } from "../../timetable/services/world";
import { minutesToClock } from "../../timetable/time";
import { StaffLeave } from "../models/StaffLeave";
import { eachDay } from "./schoolDays";
import { StaffLeaveService } from "./staffLeave.service";

/** The first days of a long leave are enough to answer it: each day is read as the arrangement page reads it. */
const DAYS_SHOWN = 7;

export interface LeavePeriod {
  period: number;
  start: string;
  end: string;
  label: string;
  subjectName: string;
  /** The medium or branch it is on, for a teacher who works on more than one; null for everyone else. */
  side: string | null;
}

export interface LeavePeriods {
  days: { date: string; holiday: string | null; periods: LeavePeriod[] }[];
  /** Days of the leave after the ones listed. */
  moreDays: number;
}

/**
 * The periods a teacher has on the days of their leave, today and to come (2026-12-31, the owner: seen while approving): what somebody else will have to take.
 * The day as it will be held: its own times, no period on a holiday or of a class that writes an exam, one given to another teacher for that day left out, one
 * they were put in for counted. A staff member has none, and so has a leave that is over.
 */
export class LeavePeriodsService {
  static async get(tenantId: string, id: string): Promise<LeavePeriods> {
    const leave = await StaffLeave.findOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(tenantId) }).lean();
    if (!leave) throw ApiError.notFound("Leave not found", "LEAVE_NOT_FOUND");
    const today = indiaNow().date;
    const from = leave.fromDate > today ? leave.fromDate : today;
    if (!leave.teacherId || leave.toDate < from) return { days: [], moreDays: 0 };

    const all = eachDay(from, leave.toDate);
    const copies = await StaffLeaveService.copiesOf(tenantId, leave);
    const sides = copies.length > 0 ? await sidesOfSchool(tenantId) : [];
    const records = await Promise.all(
      [leave, ...copies].map(async (l) => ({
        tenantId: l.tenantId.toString(),
        teacherId: l.teacherId?.toString() ?? null,
        side: sides.find((s) => s.id.equals(l.tenantId))?.label ?? null,
        yearId: await AcademicYearService.activeYearId(l.tenantId.toString()),
      }))
    );

    const days: LeavePeriods["days"] = [];
    // One day at a time: a day reads the whole timetable.
    for (const date of all.slice(0, DAYS_SHOWN)) {
      const periods: LeavePeriod[] = [];
      const closed: (string | null)[] = [];
      for (const { tenantId: where, teacherId, side, yearId } of records) {
        if (!teacherId || !yearId) continue;
        const day = await readDay(where, date, yearId);
        closed.push(day.holiday);
        if (day.world.teachers.get(teacherId)?.offDays.includes(day.weekday)) continue;
        const takerOf = takersOf(day);
        const putInFor = new Set(
          day.subs.filter((s) => !s.planned && s.substituteTeacherId.toString() === teacherId).map((s) => `${unitKey(s.classId.toString(), s.sectionId?.toString() ?? null)}:${s.period}:${s.absentTeacherId.toString()}`)
        );
        for (const l of day.lessons) {
          if (takerOf(l) !== teacherId && !putInFor.has(`${unitKey(l.classId, l.sectionId)}:${l.period}:${l.teacherId}`)) continue;
          periods.push({ period: l.period, start: minutesToClock(l.start), end: minutesToClock(l.end), label: shownLabelOf(day.world, l.classId, l.sectionId), subjectName: l.subjectName, side });
        }
      }
      periods.sort((a, b) => a.start.localeCompare(b.start) || a.label.localeCompare(b.label));
      days.push({ date, holiday: closed.length > 0 && closed.every((h) => h) ? closed[0] : null, periods });
    }
    return { days, moreDays: all.length - days.length };
  }
}
