import { Types } from "mongoose";
import { pushTo } from "../../../realtime/socket";
import { ApiError } from "../../../utils/ApiError";
import { indiaNow, instantAt } from "../../../utils/clock";
import { clockToMinutes, minutesToClock } from "../../timetable/time";
import { Notify } from "../../notifications/services/events";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { RUNNER_ROLES } from "../../classroom/services/access";
import { STAFF_MEMBER_ROLES, staffRoleLabel } from "../../staff/constants";
import { StaffMember, type IStaffMember } from "../../staff/models/StaffMember";
import { Teacher } from "../../staff/models/Teacher";
import { User } from "../../users/models/User";
import { StaffAttendance, type IStaffAttendance } from "../models/StaffAttendance";
import { MAX_UNDO, snapshotOf } from "../models/TeacherAttendance";
import type { MarkPresentInput, MonthQuery, MyDayQuery, SetTeacherDayInput, StaffSheetQuery } from "../schemas/attendance.schemas";
import { FULL_ACCESS_ROLES } from "../../permissions/constants";
import { schoolDays, workingCount } from "./schoolDays";
import { StaffLeaveService } from "./staffLeave.service";
import { mirrorDay, unmirrorDay } from "./sharedPerson";
import { earlyLeaving, halfDayUpdate, leftUpdate, mayTakeHalfDay, secondScan, type LeftEarly, type ScanMark } from "./leaving";
import { assertAtSchool } from "./atSchool";
import { attendanceRule } from "./rule";
import { ON_LEAVE_MESSAGE, USUAL_RULE, mayUndo, onlyThisWay, undoUntil, type AttendanceRule } from "./selfMark";
import { TeacherAttendanceService, clockOf, dayDto, dayStatus, finds, indiaMinutes, mayMarkToday, rowFor, searchWords, type DayRecord, type MyDayDto, type TeacherRecordDto } from "./teacher.service";
import { staffDaysOf } from "./staffDays";
import { undoSchoolMark } from "./undoDay";
import { PersonPhotoService } from "../../profile/services/personPhoto.service";
import { assertMarkInYear, markEachDay } from "./markDays";

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));
const dayOf = (d: Date) => d.toISOString().slice(0, 10);
const fromDay = (day: string) => new Date(`${day}T00:00:00.000Z`);
const monthLast = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};

/** Who is on the staff's sheet: every active staff member, one who also teaches too (they are on the teachers' sheet as well: staffDays.ts). */
const ON_THE_SHEET = { status: "active" } as const;

/** A staff member's department: their role ("Receptionist", "Peon / attendant", the name the school wrote for Other). */
const departmentOf = (s: Pick<IStaffMember, "role" | "roleOther">) => ({ key: s.role, label: staffRoleLabel(s.role, s.roleOther) });

/**
 * The staff's attendance (2026-11-22): the people of the Staff list, kept the same way as the teachers'
 * (`TeacherAttendanceService`, whose rules for a day it uses): they mark themselves present in the app (the time is kept; Late after school
 * starts), one who has not by the time school ends is Absent, a holiday or a day school is shut is not an absence. The school reads the sheet
 * for any days, by department (the role) and with a search; since 2026-12-26 whoever has `attendance.markPeople` marks a day for one who did not
 * mark themselves (`setDay`; till then the school only looked: "staff apne login se present karega, admin nahi lagayenge, bas dekhega").
 */
export class StaffAttendanceService {
  private static async staffOf(tenantId: string, userId: string) {
    const staff = await StaffMember.findOne({ tenantId: asId(tenantId), userId: asId(userId), ...ON_THE_SHEET }).lean();
    if (!staff) throw ApiError.forbidden("This login is not a staff member's", "NOT_STAFF_MEMBER");
    return staff;
  }

  /** One who teaches and keeps their own login (a Principal) marks on the teachers' books: one mark, on both sheets. */
  private static async teaches(tenantId: string, userId: string): Promise<boolean> {
    const staff = await StaffAttendanceService.staffOf(tenantId, userId);
    return !!staff.teacherId && !!(await Teacher.exists({ tenantId: asId(tenantId), _id: staff.teacherId, isActive: true }));
  }

  private static recordOf(tenantId: string, staffMemberId: Types.ObjectId, date: string) {
    return StaffAttendance.findOne({ tenantId: asId(tenantId), staffMemberId, date: fromDay(date) }).lean() as Promise<IStaffAttendance | null>;
  }

  /** The staff member's own day (today when none is asked) and whether they can mark themselves present now. */
  static async myDay(tenantId: string, userId: string, query: MyDayQuery): Promise<MyDayDto> {
    if (await StaffAttendanceService.teaches(tenantId, userId)) return TeacherAttendanceService.myDay(tenantId, userId, query);
    const staff = await StaffAttendanceService.staffOf(tenantId, userId);
    const now = indiaNow();
    const date = query.date ?? now.date;
    const [school] = await schoolDays(tenantId, date, date);
    const record = await StaffAttendanceService.recordOf(tenantId, staff._id, date);
    const onLeave = (await StaffLeaveService.leaveDays(tenantId, "staff", [staff._id], date, date)).get(staff._id.toString())?.has(date) ?? false;
    const args = { date, today: now.date, nowMinutes: now.minutes, school, teacher: staff, record, onLeave };
    const status = dayStatus(args);
    const isToday = date === now.date;
    const rule = isToday ? await attendanceRule(tenantId) : USUAL_RULE;
    // Only they mark their day (the school looks): today's words say why there is no button.
    const why =
      !isToday || record ? null : status === "leave" ? "On approved leave" : status === "holiday" ? `Holiday: ${school.holiday}` : status === "off" ? "Not a working day" : status === "absent" ? "School time is over" : null;
    return {
      ...dayDto(date, status, record),
      school: { start: clockOf(school.start), end: clockOf(school.end) },
      canCheckIn: mayMarkToday(args, status),
      why,
      onLeave,
      ...rule,
      undoUntil: isToday ? undoUntil(record, now.at) : null,
    };
  }

  /** The staff member marks themselves present now. A second mark is the first one (even the school's). */
  static async checkIn(tenantId: string, userId: string, input: MarkPresentInput & { via?: AttendanceRule["method"] } = { evenOnLeave: false }): Promise<MyDayDto & { alreadyMarked: boolean }> {
    if (await StaffAttendanceService.teaches(tenantId, userId)) return TeacherAttendanceService.checkIn(tenantId, userId, input);
    const staff = await StaffAttendanceService.staffOf(tenantId, userId);
    if (input.via !== "qr") onlyThisWay(await attendanceRule(tenantId), "button");
    const now = indiaNow();
    const [school] = await schoolDays(tenantId, now.date, now.date);
    if (await StaffAttendanceService.recordOf(tenantId, staff._id, now.date)) return { ...(await StaffAttendanceService.myDay(tenantId, userId, {})), alreadyMarked: true };

    if (school.holiday) throw ApiError.conflict(`Today is a holiday (${school.holiday}): there is no attendance.`, "NOT_A_WORKING_DAY");
    if (!school.working) throw ApiError.conflict("Today is not a working day: there is no attendance.", "NOT_A_WORKING_DAY");
    if (school.end !== null && now.minutes >= school.end) throw ApiError.conflict("School time is over for today: you are marked absent.", "SCHOOL_TIME_OVER");
    const yearId = await AcademicYearService.activeYearId(tenantId);
    if (!yearId) throw ApiError.conflict("Your school has no running academic year yet.", "NO_ACADEMIC_YEAR");
    const onLeave = (await StaffLeaveService.leaveDays(tenantId, "staff", [staff._id], now.date, now.date)).get(staff._id.toString())?.has(now.date) ?? false;
    if (onLeave && !input.evenOnLeave) throw ApiError.conflict(ON_LEAVE_MESSAGE, "ON_LEAVE");

    // A scan was checked at the gate (AttendanceQrService.scan).
    if (input.via !== "qr") await assertAtSchool(tenantId, input.location);

    const user = await User.findById(userId).select("name role").lean();
    const by = { name: user?.name ?? staff.name, role: user?.role ?? "staff" };
    const late = school.start === null ? null : Math.max(0, now.minutes - school.start);
    const made = await StaffAttendance.findOneAndUpdate(
      { tenantId: asId(tenantId), staffMemberId: staff._id, date: fromDay(now.date) },
      { $setOnInsert: { academicYearId: yearId, mark: "present", source: "self", checkedInAt: now.at, lateByMinutes: late, log: [{ at: now.at, action: "checked_in", status: "present", by, note: null }] } },
      { upsert: true, new: true, includeResultMetadata: true }
    );
    // Two taps at the same moment: the one that did not make the mark is told it was already there.
    const alreadyMarked = made.lastErrorObject?.updatedExisting === true;
    if (!alreadyMarked) {
      await mirrorDay("staff", tenantId, staff._id, fromDay(now.date));
      void StaffAttendanceService.tellTheSchool(tenantId, now.date, staff._id.toString(), userId);
      Notify.personMoved(tenantId, userId, { move: "came", name: staff.name, roleLabel: staffRoleLabel(staff.role, staff.roleOther), time: minutesToClock(now.minutes), lateByMinutes: late ?? 0, link: "/attendance/staff" });
    }
    return { ...(await StaffAttendanceService.myDay(tenantId, userId, {})), alreadyMarked };
  }

  /** A half day said from their own login (2026-12-18, the rules of `TeacherAttendanceService.halfDay`). */
  static async halfDay(tenantId: string, userId: string, reason: string): Promise<MyDayDto> {
    if (await StaffAttendanceService.teaches(tenantId, userId)) return TeacherAttendanceService.halfDay(tenantId, userId, reason);
    const staff = await StaffAttendanceService.staffOf(tenantId, userId);
    const now = indiaNow();
    const [school] = await schoolDays(tenantId, now.date, now.date);
    const record = await StaffAttendanceService.recordOf(tenantId, staff._id, now.date);
    mayTakeHalfDay(record, school.end, now.minutes);
    const user = await User.findById(userId).select("name role").lean();
    const by = { name: user?.name ?? staff.name, role: user?.role ?? "staff" };
    const done = await StaffAttendance.updateOne({ tenantId: asId(tenantId), _id: record._id, halfDay: { $ne: true } }, halfDayUpdate(record, now.at, by, reason));
    if (done.modifiedCount > 0) {
      await mirrorDay("staff", tenantId, staff._id, fromDay(now.date));
      void StaffAttendanceService.tellTheSchool(tenantId, now.date, staff._id.toString(), userId);
      Notify.personMoved(tenantId, userId, { move: "left", name: staff.name, roleLabel: staffRoleLabel(staff.role, staff.roleOther), time: minutesToClock(now.minutes), lateByMinutes: 0, link: "/attendance/staff", note: `Half day: ${reason}` });
    }
    return StaffAttendanceService.myDay(tenantId, userId, {});
  }

  /** A scan of the school's QR: the day's first is coming (the rules of `checkIn`), a later one is leaving (before school ends: why, `said`). */
  static async scan(tenantId: string, userId: string, rule: AttendanceRule, said?: LeftEarly): Promise<ScanMark> {
    if (await StaffAttendanceService.teaches(tenantId, userId)) return TeacherAttendanceService.scan(tenantId, userId, rule, said);
    const staff = await StaffAttendanceService.staffOf(tenantId, userId);
    const now = indiaNow();
    const record = await StaffAttendanceService.recordOf(tenantId, staff._id, now.date);
    if (!record) {
      const day = await StaffAttendanceService.checkIn(tenantId, userId, { evenOnLeave: true, via: "qr" });
      return { action: day.alreadyMarked ? "already_in" : "in", date: day.date, time: day.checkedInTime!, lateByMinutes: day.lateByMinutes ?? 0, name: staff.name };
    }
    const action = secondScan(record, now.at, rule.scanOut);
    if (action === "out") {
      const [school] = await schoolDays(tenantId, now.date, now.date);
      const early = earlyLeaving(record, school.end, now.minutes, said);
      const user = await User.findById(userId).select("role").lean();
      await StaffAttendance.updateOne({ tenantId: asId(tenantId), _id: record._id }, leftUpdate(now.at, { name: staff.name, role: user?.role ?? "staff" }, early));
      await mirrorDay("staff", tenantId, staff._id, fromDay(now.date));
      void StaffAttendanceService.tellTheSchool(tenantId, now.date, staff._id.toString(), userId);
      const note = early ? `${early.halfDay ? "Half day" : "Left early"}${early.reason ? `: ${early.reason}` : ""}` : undefined;
      if (!record.checkedOutAt) Notify.personMoved(tenantId, userId, { move: "left", name: staff.name, roleLabel: staffRoleLabel(staff.role, staff.roleOther), time: minutesToClock(now.minutes), lateByMinutes: 0, link: "/attendance/staff", note });
    }
    const at = action === "out" ? now.at : record.checkedInAt!;
    return { action, date: now.date, time: minutesToClock(indiaMinutes(at)), lateByMinutes: record.lateByMinutes ?? 0, name: staff.name };
  }

  /** The staff member takes back their own present mark, within 30 minutes, with a reason (the rules of `TeacherAttendanceService.undo`). */
  static async undo(tenantId: string, userId: string, reason: string): Promise<MyDayDto> {
    if (await StaffAttendanceService.teaches(tenantId, userId)) return TeacherAttendanceService.undo(tenantId, userId, reason);
    const staff = await StaffAttendanceService.staffOf(tenantId, userId);
    const now = indiaNow();
    const record = await StaffAttendanceService.recordOf(tenantId, staff._id, now.date);
    mayUndo(record, now.at);
    await StaffAttendance.deleteOne({ tenantId: asId(tenantId), _id: (record as IStaffAttendance)._id });
    await unmirrorDay("staff", tenantId, staff._id, fromDay(now.date));
    void StaffAttendanceService.tellTheSchool(tenantId, now.date, staff._id.toString(), userId);
    Notify.personMoved(tenantId, userId, { move: "undid", name: staff.name, roleLabel: staffRoleLabel(staff.role, staff.roleOther), time: minutesToClock(indiaMinutes(record.checkedInAt!)), lateByMinutes: 0, link: "/attendance/staff", note: reason });
    return StaffAttendanceService.myDay(tenantId, userId, {});
  }

  /**
   * The school marks a staff member's day (2026-12-26, the owner: "jo mobile app use na kre ... receptionist yaha daal degi"; it was read only
   * since 2026-11-22): Present or Half day (with a time, or none), Absent or Leave, with a note, for whoever has `attendance.markPeople`. One who
   * also teaches is marked on the teachers' books (one mark, both sheets). A day they marked themselves is theirs: only the school admin and the
   * principal correct it.
   */
  static async setDay(tenantId: string, actor: { userId: string; role: string }, staffMemberId: string, input: SetTeacherDayInput): Promise<TeacherRecordDto> {
    const staff = await StaffMember.findOne({ _id: asId(staffMemberId), tenantId: asId(tenantId), ...ON_THE_SHEET }).lean();
    if (!staff) throw ApiError.notFound("Staff member not found", "STAFF_MEMBER_NOT_FOUND");
    if (staff.teacherId && (await Teacher.exists({ tenantId: asId(tenantId), _id: staff.teacherId, isActive: true }))) {
      return TeacherAttendanceService.setDay(tenantId, actor, staff.teacherId.toString(), input);
    }
    const now = indiaNow();
    // A leave may be put on days to come (2026-12-26); anything else is a day that has come.
    if (input.date > now.date && input.status !== "leave") throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "date", message: "Attendance cannot be marked for a day still to come" }]);
    const came = input.status === "present" || input.status === "half_day";
    if (came && input.date === now.date && input.time && clockToMinutes(input.time)! > now.minutes) {
      const message = "That time has not come yet today";
      throw ApiError.badRequest(message, "VALIDATION_ERROR", [{ path: "time", message }]);
    }
    const [school] = await schoolDays(tenantId, input.date, input.date);
    if (!came && (school.holiday || !school.working)) {
      throw ApiError.conflict(school.holiday ? `${input.date} is a holiday (${school.holiday}): nobody is absent or on leave.` : `${input.date} is not a working day.`, "NOT_A_WORKING_DAY");
    }
    const yearId = await AcademicYearService.activeYearId(tenantId);
    if (!yearId) throw ApiError.conflict("Your school has no running academic year yet.", "NO_ACADEMIC_YEAR");
    const before = await StaffAttendanceService.recordOf(tenantId, staff._id, input.date);
    if (before?.source === "self" && !FULL_ACCESS_ROLES.includes(actor.role)) {
      throw ApiError.conflict(`${staff.name} marked this day themselves: only the school admin or the principal can change it.`, "SELF_MARKED");
    }

    let checkedInAt: Date | null = null;
    let late: number | null = null;
    if (came && input.noTime) {
      late = 0;
    } else if (came) {
      const minutes = input.time ? clockToMinutes(input.time)! : input.date === now.date ? now.minutes : (school.start ?? 9 * 60);
      checkedInAt = input.time || input.date !== now.date ? instantAt(input.date, minutes) : now.at;
      late = school.start === null ? null : Math.max(0, minutes - school.start);
    }
    const user = await User.findById(actor.userId).select("name").lean();
    const by = { name: user?.name ?? "The school", role: actor.role };
    const note = input.note ?? null;
    const saved = await StaffAttendance.findOneAndUpdate(
      { tenantId: asId(tenantId), staffMemberId: staff._id, date: fromDay(input.date) },
      {
        $set: {
          academicYearId: yearId,
          mark: came ? "present" : input.status,
          halfDay: input.status === "half_day",
          checkedInAt,
          ...(came ? {} : { checkedOutAt: null }),
          ...(input.status === "half_day" ? {} : { leftReason: null }),
          lateByMinutes: late,
          source: "school",
          note,
        },
        // The day as it was, for Undo (2026-12-26).
        $push: { log: { at: now.at, action: "marked_by_school", status: input.status, by, note }, undo: { $each: [snapshotOf(before)], $slice: -MAX_UNDO } },
      },
      { upsert: true, new: true }
    ).lean();
    const record = saved as unknown as IStaffAttendance;
    const dto = dayDto(input.date, dayStatus({ date: input.date, today: now.date, nowMinutes: now.minutes, school, teacher: staff, record }), record as unknown as DayRecord);
    await mirrorDay("staff", tenantId, staff._id, fromDay(input.date));
    void StaffAttendanceService.tellTheSchool(tenantId, input.date, staff._id.toString(), actor.userId);
    return dto;
  }

  /** A day, or a leave of many days (2026-12-26): the rules of `TeacherAttendanceService.setDays`; one who also teaches is on the teachers' books. */
  static async setDays(tenantId: string, actor: { userId: string; role: string }, staffMemberId: string, input: SetTeacherDayInput): Promise<TeacherRecordDto> {
    const staff = await StaffMember.findOne({ _id: asId(staffMemberId), tenantId: asId(tenantId), ...ON_THE_SHEET }).select("teacherId").lean();
    if (!staff) throw ApiError.notFound("Staff member not found", "STAFF_MEMBER_NOT_FOUND");
    if (staff.teacherId && (await Teacher.exists({ tenantId: asId(tenantId), _id: staff.teacherId, isActive: true }))) {
      return TeacherAttendanceService.setDays(tenantId, actor, staff.teacherId.toString(), input);
    }
    await assertMarkInYear(tenantId, input);
    if (!input.toDate || input.toDate === input.date) return StaffAttendanceService.setDay(tenantId, actor, staffMemberId, { ...input, toDate: undefined });
    const days = (await schoolDays(tenantId, input.date, input.toDate)).filter((d) => d.working && !d.holiday);
    return markEachDay(days.map((d) => d.date), (date) => StaffAttendanceService.setDay(tenantId, actor, staffMemberId, { ...input, date, toDate: undefined }));
  }

  /** Undo of the school's last mark of a staff member's day (2026-12-26); one who also teaches is undone on the teachers' books. */
  static async undoDay(tenantId: string, actor: { userId: string; role: string }, staffMemberId: string, date: string): Promise<TeacherRecordDto> {
    const staff = await StaffMember.findOne({ _id: asId(staffMemberId), tenantId: asId(tenantId), ...ON_THE_SHEET }).lean();
    if (!staff) throw ApiError.notFound("Staff member not found", "STAFF_MEMBER_NOT_FOUND");
    if (staff.teacherId && (await Teacher.exists({ tenantId: asId(tenantId), _id: staff.teacherId, isActive: true }))) {
      return TeacherAttendanceService.undoDay(tenantId, actor, staff.teacherId.toString(), date);
    }
    const record = await undoSchoolMark("staff", tenantId, staff._id, date, actor);
    const now = indiaNow();
    const [school] = await schoolDays(tenantId, date, date);
    const onLeave = (await StaffLeaveService.leaveDays(tenantId, "staff", [staff._id], date, date)).get(staff._id.toString())?.has(date) ?? false;
    void StaffAttendanceService.tellTheSchool(tenantId, date, staff._id.toString(), actor.userId);
    return dayDto(date, dayStatus({ date, today: now.date, nowMinutes: now.minutes, school, teacher: staff, record: record as unknown as IStaffAttendance | null, onLeave }), record as unknown as DayRecord | null);
  }

  /** The people who run the school have the sheet open: it reads again (a quiet push, not a bell line). */
  private static async tellTheSchool(tenantId: string, date: string, staffMemberId: string, exceptUserId?: string): Promise<void> {
    try {
      const admins = await User.find({ tenantId: asId(tenantId), role: { $in: RUNNER_ROLES }, isActive: true }).select("_id").lean();
      for (const admin of admins) if (admin._id.toString() !== exceptUserId) pushTo(admin._id.toString(), "attendance:staff", { date, staffMemberId });
    } catch {
      // The mark is made; a missed push is only a sheet that reads again when it is opened.
    }
  }

  /**
   * Every staff member on the sheet (or, with a department, that department's), every day of the range (to today at most). A search keeps the
   * rows it finds (name, code, post or department); the counts are of the department asked for, never of the search. `departments` is every
   * department the school has, in the order of the roles, with how many each has (the filter's list).
   */
  static async sheet(tenantId: string, query: StaffSheetQuery, opts: { withPhotos?: boolean } = {}) {
    const now = indiaNow();
    const to = query.to > now.date ? now.date : query.to;
    // The days of the whole range asked, read once: the sheet shows the ones up to today, and counts them all as the school's working days.
    const all = query.from > query.to ? [] : await schoolDays(tenantId, query.from, query.to);
    const days = all.filter((d) => d.date <= to);
    const everyone = await StaffMember.find({ tenantId: asId(tenantId), ...ON_THE_SHEET }).lean();
    const departments = STAFF_MEMBER_ROLES.map((r) => ({ key: r.key, label: r.label, count: everyone.filter((s) => s.role === r.key).length })).filter((d) => d.count > 0);
    const staff = query.role ? everyone.filter((s) => s.role === query.role) : everyone;
    const { people, records, leaves } = await staffDaysOf(tenantId, staff, query.from, to);
    // The face beside each name (2026-12-27): the photo, else the page draws one of their gender. Only the attendance page asks for photos.
    const photos = opts.withPhotos ? await PersonPhotoService.manyOf(tenantId, "staff", staff.map((s) => s._id)) : new Map<string, string>();
    const rows = staff
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((s) => ({ ...rowFor({ ...s, ...people.get(s._id.toString())! }, days, records, now, leaves), department: departmentOf(s), gender: s.gender ?? null, photo: photos.get(s._id.toString()) ?? null }));
    const word = searchWords(query.search);
    const sum = (key: "present" | "late" | "half_day" | "absent" | "not_marked" | "leave") => rows.reduce((n, r) => n + r.tally[key], 0);
    return {
      from: query.from,
      to,
      // The school's working days of the whole range asked (the days still to come too).
      workingDays: workingCount(all),
      days: days.map((d) => ({ date: d.date, weekday: d.weekday, working: d.working, holiday: d.holiday, start: clockOf(d.start), end: clockOf(d.end) })),
      departments,
      staff: word ? rows.filter((r) => finds(word, r) || r.department.label.toLowerCase().includes(word)) : rows,
      summary: { staff: rows.length, present: sum("present"), late: sum("late"), half_day: sum("half_day"), absent: sum("absent"), not_marked: sum("not_marked"), leave: sum("leave") },
    };
  }

  /** A staff member's own month (this month when none is asked), up to today. */
  static async myMonth(tenantId: string, userId: string, query: MonthQuery) {
    const staff = await StaffAttendanceService.staffOf(tenantId, userId);
    const now = indiaNow();
    const month = query.month ?? now.date.slice(0, 7);
    const from = `${month}-01`;
    const last = monthLast(month);
    const to = last > now.date ? now.date : last;
    const days = from > to ? [] : await schoolDays(tenantId, from, to);
    const { people, records, leaves } = await staffDaysOf(tenantId, [staff], from, to);
    return { month, from, to, row: { ...rowFor({ ...staff, ...people.get(staff._id.toString())! }, days, records, now, leaves), department: departmentOf(staff) } };
  }
}
