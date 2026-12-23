import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { indiaNow } from "../../../utils/clock";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { StaffMember } from "../../staff/models/StaffMember";
import { Teacher } from "../../staff/models/Teacher";
import type { TeacherDayStatus } from "../constants";
import { TeacherAttendance, type ITeacherAttendance } from "../models/TeacherAttendance";
import { schoolDays, workingCount, type SchoolDay } from "./schoolDays";
import { PaidLeaveService, splitPaidLeave } from "./paidLeave.service";
import { StaffLeaveService } from "./staffLeave.service";
import { loginsFromStaff, staffDaysOf } from "./staffDays";
import { rowFor, type DayRecord, type TeacherLike } from "./teacher.service";

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));
const dayOf = (d: Date) => d.toISOString().slice(0, 10);
const fromDay = (day: string) => new Date(`${day}T00:00:00.000Z`);

export interface PersonMonth {
  month: string;
  /** The school's working days of the month, all of them, and the ones that have gone. */
  total: number;
  gone: number;
  present: number;
  absent: number;
  leave: number;
  /** Gone days that are not this person's to count (before they joined, no login to mark with, their own off day). */
  notCounted: number;
  percent: number | null;
  /** Of the leave days, how many were paid and how many were not (only once the school has a paid leave rule). */
  paidLeave?: number;
  unpaidLeave?: number;
  /** Days they came for half a day, and how many of them took half a day of paid leave (once the school has a rule). */
  halfDays: number;
  halvesPaid?: number;
  /** Of the paid leave of the month, what half days took, and what the month could still pay. */
  paidFromHalfDays?: number;
  paidLeftInMonth?: number;
}

const percentOf = (present: number, absent: number) => (present + absent === 0 ? null : Math.round((present / (present + absent)) * 100));

/**
 * One teacher's or staff member's attendance for the session being read (2026-12-23, the owner): the school's working days of the session (the
 * dashboard's number) and the ones gone, and of those how many the person was present (late and half day count as there), absent and on leave,
 * with the percentage (leave is neither) and each month. Every day is read with the rules of the sheets (`dayStatus`), so this page and the
 * sheet never differ. A day has gone once it is over, or today once it is no longer pending.
 */
export class PersonYearService {
  /** The session's days up to today, each person's statuses, and the sums. */
  private static async sum(tenantId: string, person: { id: string; name: string }, kind: { type: "teacher" | "staff"; role?: string | null }, read: (from: string, to: string, days: SchoolDay[], now: { date: string; minutes: number }) => Promise<{ date: string; status: TeacherDayStatus }[]>) {
    const year = await AcademicYearService.shownYear(tenantId);
    if (!year) throw ApiError.conflict("Your school has no running academic year yet.", "NO_ACTIVE_YEAR");
    const from = dayOf(year.startDate);
    const to = dayOf(year.endDate);
    const now = indiaNow();
    const all = await schoolDays(tenantId, from, to);
    const upToToday = all.filter((d) => d.date <= now.date);
    const statuses = new Map((await read(from, to > now.date ? now.date : to, upToToday, now)).map((r) => [r.date, r.status]));

    const months = new Map<string, PersonMonth>();
    const sum = { gone: 0, present: 0, absent: 0, leave: 0, halfDays: 0, notCounted: 0, beforeJoining: 0, noLogin: 0, off: 0 };
    for (const day of all) {
      if (!day.working || day.holiday) continue;
      const key = day.date.slice(0, 7);
      const row = months.get(key) ?? { month: key, total: 0, gone: 0, present: 0, absent: 0, leave: 0, notCounted: 0, halfDays: 0, percent: null };
      months.set(key, row);
      row.total += 1;
      const status = statuses.get(day.date);
      // A day still to come, or today with the person not yet marked and school still on, has not gone.
      if (!status || status === "upcoming" || status === "pending") continue;
      row.gone += 1;
      sum.gone += 1;
      if (status === "present" || status === "late" || status === "half_day") {
        row.present += 1;
        sum.present += 1;
        if (status === "half_day") {
          row.halfDays += 1;
          sum.halfDays += 1;
        }
      } else if (status === "absent") {
        row.absent += 1;
        sum.absent += 1;
      } else if (status === "leave") {
        row.leave += 1;
        sum.leave += 1;
      } else {
        row.notCounted += 1;
        sum.notCounted += 1;
        if (status === "before" || status === "added_late") sum.beforeJoining += 1;
        else if (status === "no_login") sum.noLogin += 1;
        else sum.off += 1;
      }
    }
    const listed = [...months.values()].filter((m) => m.gone > 0).sort((a, b) => a.month.localeCompare(b.month));
    // The school's paid leave rule: the first days of leave taken are the paid ones (2026-12-23).
    const rule = await PaidLeaveService.rule(tenantId);
    const gives = rule ? PaidLeaveService.allowanceOf(rule, { type: kind.type, id: person.id, role: kind.role }) : null;
    const paid = rule && gives ? splitPaidLeave(gives.allowed, listed.map((m) => ({ month: m.month, leave: m.leave, halfDays: m.halfDays })), { perMonth: gives.perMonth, halfDayUsesLeave: rule.halfDayUsesLeave }) : null;
    return {
      person,
      year: year.name,
      from,
      to,
      today: now.date,
      workingDays: { total: workingCount(all), sofar: sum.gone },
      present: sum.present,
      absent: sum.absent,
      leave: sum.leave,
      notCounted: sum.notCounted,
      beforeJoining: sum.beforeJoining,
      noLogin: sum.noLogin,
      off: sum.off,
      percent: percentOf(sum.present, sum.absent),
      paidLeave: paid && gives && rule ? { allowed: paid.allowed, used: paid.used, unpaid: paid.unpaid, left: paid.left, usedFromHalfDays: paid.usedFromHalfDays, perMonth: gives.perMonth, halfDays: sum.halfDays, halfDayCut: rule.halfDayCut, halfDayUsesLeave: rule.halfDayUsesLeave } : null,
      months: listed.map((m, i) => ({ ...m, percent: percentOf(m.present, m.absent), ...(paid ? { paidLeave: paid.months[i].paid, unpaidLeave: paid.months[i].unpaid, halvesPaid: paid.months[i].halvesPaid, paidFromHalfDays: paid.months[i].fromHalfDays, paidLeftInMonth: paid.months[i].left } : {}) })),
    };
  }

  static async teacher(tenantId: string, teacherId: string) {
    const school = asId(tenantId);
    const teacher = await Teacher.findOne({ _id: asId(teacherId), tenantId: school }).lean();
    if (!teacher) throw ApiError.notFound("Teacher not found", "TEACHER_NOT_FOUND");
    // A teacher record with no login of its own may sign in through the Staff list.
    const login = teacher.userId ? null : (await loginsFromStaff(tenantId, [teacher._id])).get(teacher._id.toString());
    const person: TeacherLike & { name: string } = { ...teacher, userId: teacher.userId ?? login };
    return PersonYearService.sum(tenantId, { id: teacherId, name: teacher.name }, { type: "teacher" }, async (from, to, days, now) => {
      const records = await TeacherAttendance.find({ tenantId: school, teacherId: teacher._id, date: { $gte: fromDay(from), $lte: fromDay(to) } }).lean();
      const byKey = new Map(records.map((r) => [`${teacher._id.toString()}:${dayOf(r.date)}`, r as ITeacherAttendance as DayRecord]));
      const leaves = await StaffLeaveService.leaveDays(tenantId, "teacher", [teacher._id], from, to);
      return rowFor({ ...person, _id: teacher._id, name: teacher.name }, days, byKey, now, leaves).records;
    });
  }

  /** The signed-in teacher's or staff member's own session (a teacher record first, else the Staff list). */
  static async mine(tenantId: string, userId: string) {
    const school = asId(tenantId);
    const teacher = await Teacher.findOne({ tenantId: school, userId: asId(userId) }).select("_id").lean();
    if (teacher) return PersonYearService.teacher(tenantId, teacher._id.toString());
    const member = await StaffMember.findOne({ tenantId: school, userId: asId(userId) }).select("_id").lean();
    if (member) return PersonYearService.staff(tenantId, member._id.toString());
    throw ApiError.notFound("You are not a teacher or staff member of this school", "NOT_STAFF_MEMBER");
  }

  static async staff(tenantId: string, staffId: string) {
    const member = await StaffMember.findOne({ _id: asId(staffId), tenantId: asId(tenantId) }).lean();
    if (!member) throw ApiError.notFound("Staff member not found", "STAFF_NOT_FOUND");
    return PersonYearService.sum(tenantId, { id: staffId, name: member.name }, { type: "staff", role: member.role }, async (from, to, days, now) => {
      const { people, records, leaves } = await staffDaysOf(tenantId, [member], from, to);
      return rowFor({ ...member, ...people.get(member._id.toString())! }, days, records, now, leaves).records;
    });
  }
}
