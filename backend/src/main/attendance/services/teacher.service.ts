import { Types } from "mongoose";
import { pushTo } from "../../../realtime/socket";
import { ApiError } from "../../../utils/ApiError";
import { FULL_ACCESS_ROLES } from "../../permissions/constants";
import { indiaNow, instantAt } from "../../../utils/clock";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { RUNNER_ROLES } from "../../classroom/services/access";
import { Notify, shortDay } from "../../notifications/services/events";
import { ClassTeacher } from "../../staff/models/ClassTeacher";
import { StaffMember } from "../../staff/models/StaffMember";
import { Teacher } from "../../staff/models/Teacher";
import { Allotment } from "../../subjects/models/Allotment";
import { ArrangementService } from "../../timetable/services/arrangement.service";
import { clockToMinutes, minutesToClock } from "../../timetable/time";
import { User } from "../../users/models/User";
import type { TeacherDayStatus } from "../constants";
import { MAX_UNDO, TeacherAttendance, snapshotOf, type ITeacherAttendance } from "../models/TeacherAttendance";
import { undoSchoolMark } from "./undoDay";
import { PersonPhotoService } from "../../profile/services/personPhoto.service";
import { assertMarkInYear, markEachDay } from "./markDays";
import type { MarkPresentInput, MonthQuery, MyDayQuery, RangeQuery, SetTeacherDayInput, TeacherSheetQuery } from "../schemas/attendance.schemas";
import { schoolDays, workingCount, type SchoolDay } from "./schoolDays";
import { StaffLeaveService } from "./staffLeave.service";
import { loginsFromStaff } from "./staffDays";
import { mirrorDay, unmirrorDay } from "./sharedPerson";
import { earlyLeaving, halfDayUpdate, leftUpdate, mayTakeHalfDay, secondScan, type LeftEarly, type ScanMark } from "./leaving";
import { assertAtSchool } from "./atSchool";
import { attendanceRule } from "./rule";
import { ON_LEAVE_MESSAGE, USUAL_RULE, mayUndo, onlyThisWay, undoUntil, type AttendanceRule } from "./selfMark";

const asId = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));
const dayOf = (d: Date) => d.toISOString().slice(0, 10);
const fromDay = (day: string) => new Date(`${day}T00:00:00.000Z`);
/** The Indian calendar day a moment falls on. */
const indianDay = (at: Date) => new Date(at.getTime() + (5 * 60 + 30) * 60_000).toISOString().slice(0, 10);
export const indiaMinutes = (at: Date) => {
  const local = new Date(at.getTime() + (5 * 60 + 30) * 60_000);
  return local.getUTCHours() * 60 + local.getUTCMinutes();
};
export const clockOf = (minutes: number | null) => (minutes === null ? null : minutesToClock(minutes));

/**
 * The words of a sheet's search box, made plain (2026-11-22): lower case, single spaces; "" for none. A person is found when their name, code
 * or post holds them, as plain text (never a pattern).
 */
export const searchWords = (search: string | undefined) => (search ?? "").trim().toLowerCase().replace(/\s+/g, " ");
export const finds = (word: string, person: { name: string; employeeCode?: string | null; designation?: string | null }) =>
  !word || [person.name, person.employeeCode ?? "", person.designation ?? ""].some((text) => text.toLowerCase().includes(word));

/** One line of a day's history: when, what, who. */
export interface LogLineDto {
  time: string;
  at: string;
  action: "checked_in" | "checked_out" | "marked_by_school";
  /** What the line set the day to. */
  status: "present" | "absent" | "leave" | "half_day";
  by: { name: string; role: string };
  note: string | null;
}

export interface TeacherRecordDto {
  date: string;
  status: TeacherDayStatus;
  checkedInTime: string | null;
  checkedOutTime: string | null;
  lateByMinutes: number | null;
  /** Why they left before school ended, when they said. */
  leftReason: string | null;
  /** The school's latest note on the day, and who made the mark (null when there is no mark). */
  note: string | null;
  source: "self" | "school" | null;
  log: LogLineDto[];
  /** The school marked the day and can take that mark back (Undo, 2026-12-26). */
  canUndo: boolean;
}

export interface MyDayDto extends TeacherRecordDto {
  school: { start: string | null; end: string | null };
  /** The teacher may mark themselves present now. */
  canCheckIn: boolean;
  /** Why not, in words ("Holiday: Diwali"), when they cannot and it is today. */
  why: string | null;
  /** The day is inside an approved leave: they can still mark (they came anyway), after ticking that they did (2026-12-08). */
  onLeave: boolean;
  /** How the school marks: the button, or its QR (then the button is refused); with the QR, whether a later scan is leaving. */
  method: AttendanceRule["method"];
  scanOut: boolean;
  /** Until when their own present mark can be taken back (ISO), or null. */
  undoUntil: string | null;
}

/**
 * Whether today can still be marked: not yet marked and school is on, or (2026-12-08) a day of approved leave on which school is on, since
 * a person on leave may come anyway. The day of a person on leave reads as Pending without the leave to tell.
 */
export function mayMarkToday(args: Parameters<typeof dayStatus>[0], status: TeacherDayStatus): boolean {
  if (args.date !== args.today || args.record) return false;
  if (status === "pending") return true;
  return status === "leave" && dayStatus({ ...args, onLeave: false }) === "pending";
}

export interface TeacherTally {
  present: number;
  late: number;
  /** Came, and was there for half the day. */
  half_day: number;
  absent: number;
  /**
   * The part of `absent` nobody marked (2026-12-28, the owner: "absent jb mano jab kisi n mark ki ho"): school ended, or the day passed, with
   * no mark. The pages say "Not marked" for these and "Absent" for the rest; they still count in `days` and the percent (and the salary), as
   * days the person did not come.
   */
  not_marked: number;
  /** Days on approved leave: not counted against the teacher, nor for them. */
  leave: number;
  /** The days that count: the ones the teacher came (half days too), or was absent. */
  days: number;
  percent: number | null;
}

/** A person whose days are worked out the same way: a teacher, or a staff member (2026-11-22, who has no days off of their own). */
export type TeacherLike = { _id: Types.ObjectId; offDays?: number[]; joiningDate?: Date | null; createdAt: Date; userId?: Types.ObjectId | null };

/**
 * The first day that counts for a teacher: the LATER of the day they joined and the day they were added to the app (the day of adding alone
 * when the school gave no joining date). A teacher who joined years ago but was added to the app last week has no attendance before last
 * week: nobody could take it, so those days are `before` ("Not counted"), not absences (2026-11-22). A joining date still to come holds the
 * start back until then.
 */
const startOf = (t: TeacherLike) => {
  const added = indianDay(t.createdAt);
  const joined = t.joiningDate ? dayOf(t.joiningDate) : added;
  return joined > added ? joined : added;
};

/** A day's mark as the sheets need it: a teacher's or a staff member's record (the same fields). */
export type DayRecord = Pick<ITeacherAttendance, "checkedInAt" | "checkedOutAt" | "lateByMinutes" | "mark" | "halfDay" | "leftReason" | "note" | "source" | "log" | "undo">;

const logOf = (record: DayRecord): LogLineDto[] =>
  record.log.map((l) => ({ time: minutesToClock(indiaMinutes(l.at)), at: l.at.toISOString(), action: l.action, status: l.status ?? "present", by: { name: l.by.name, role: l.by.role }, note: l.note ?? null }));

/**
 * What a teacher's day is: a mark wins (Present, Late when it was after school started, Absent or Leave as the school put it); otherwise a
 * day before they joined or were added to the app (`before`), and the day they were added once school was over (`added_late`), do not count,
 * a holiday and a day off are not absences, nor is a working day of a teacher with no login (they
 * cannot mark), a day that has passed is Absent, and today is Absent once school has ended (Not yet until then). A working day inside an approved
 * leave (`onLeave`, 2026-11-24) is Leave, not Absent, with no mark needed: the person asked and the school said yes.
 */
export function dayStatus(args: { date: string; today: string; nowMinutes: number; school: SchoolDay; teacher: TeacherLike; record?: Pick<ITeacherAttendance, "lateByMinutes" | "mark" | "halfDay"> | null; onLeave?: boolean }): TeacherDayStatus {
  const { date, today, nowMinutes, school, teacher, record, onLeave } = args;
  if (record) return record.mark === "absent" ? "absent" : record.mark === "leave" ? "leave" : record.halfDay ? "half_day" : (record.lateByMinutes ?? 0) > 0 ? "late" : "present";
  if (date < startOf(teacher)) return "before";
  // The day they were added to the app, but after school was over: nobody could take it either. Said as its own thing (2026-12-01).
  if (date === indianDay(teacher.createdAt) && date === startOf(teacher) && school.end !== null && indiaMinutes(teacher.createdAt) >= school.end) return "added_late";
  if (school.holiday) return "holiday";
  if (!school.working || (teacher.offDays ?? []).includes(school.weekday)) return "off";
  if (onLeave) return "leave";
  if (!teacher.userId) return "no_login";
  if (date < today) return "absent";
  if (date === today) return school.end !== null && nowMinutes >= school.end ? "absent" : "pending";
  return "upcoming";
}

export const tallyOf = (statuses: TeacherDayStatus[], notMarked = 0): TeacherTally => {
  const count = (s: TeacherDayStatus) => statuses.filter((x) => x === s).length;
  const present = count("present");
  const late = count("late");
  const absent = count("absent");
  const half = count("half_day");
  const days = present + late + half + absent;
  return { present, late, half_day: half, absent, not_marked: notMarked, leave: count("leave"), days, percent: days === 0 ? null : Math.round(((present + late + half) / days) * 100) };
};

export function dayDto(date: string, status: TeacherDayStatus, record: DayRecord | null): TeacherRecordDto {
  return {
    date,
    status,
    checkedInTime: record && record.checkedInAt ? minutesToClock(indiaMinutes(record.checkedInAt)) : null,
    checkedOutTime: record && record.checkedOutAt ? minutesToClock(indiaMinutes(record.checkedOutAt)) : null,
    lateByMinutes: record ? record.lateByMinutes : null,
    leftReason: record ? (record.leftReason ?? null) : null,
    note: record ? (record.note ?? null) : null,
    source: record ? record.source : null,
    log: record ? logOf(record) : [],
    canUndo: !!record && (record.undo?.length ?? 0) > 0,
  };
}

/** One teacher's (or staff member's) row of a sheet: every day of the range, and the counts. `byKey` is keyed "<person id>:<day>". */
export function rowFor(
  teacher: TeacherLike & { _id: Types.ObjectId; name: string; employeeCode?: string | null; designation?: string | null },
  days: SchoolDay[],
  byKey: Map<string, DayRecord>,
  now: { date: string; minutes: number },
  /** The days each person is on an approved leave (`StaffLeaveService.leaveDays`): person id -> days. */
  leaves?: Map<string, Set<string>>
) {
  const records = days.map((school) => {
    const record = byKey.get(`${teacher._id.toString()}:${school.date}`) ?? null;
    const onLeave = leaves?.get(teacher._id.toString())?.has(school.date) ?? false;
    return dayDto(school.date, dayStatus({ date: school.date, today: now.date, nowMinutes: now.minutes, school, teacher, record, onLeave }), record);
  });
  return { id: teacher._id.toString(), name: teacher.name, employeeCode: teacher.employeeCode ?? null, designation: teacher.designation ?? null, records, tally: tallyOf(records.map((r) => r.status), records.filter((r) => r.status === "absent" && !r.source).length) };
}

const monthLast = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};

/** Teachers' own attendance (2026-11-06): mark myself present, my day and month, the school's sheet of every teacher, and the school's own marks. */
export class TeacherAttendanceService {
  private static async teacherOf(tenantId: string, userId: string) {
    const own = await Teacher.findOne({ tenantId: asId(tenantId), userId: asId(userId), isActive: true }).lean();
    if (own) return own;
    // One who runs the school and teaches keeps their own login: their teacher record is reached through the Staff list.
    const member = await StaffMember.findOne({ tenantId: asId(tenantId), userId: asId(userId), status: "active", teacherId: { $ne: null } }).select("teacherId").lean();
    const linked = member ? await Teacher.findOne({ tenantId: asId(tenantId), _id: member.teacherId, isActive: true }).lean() : null;
    if (!linked) throw ApiError.forbidden("This login is not a teacher's", "FORBIDDEN");
    return { ...linked, userId: asId(userId) };
  }

  private static recordOf(tenantId: string, teacherId: Types.ObjectId, date: string) {
    return TeacherAttendance.findOne({ tenantId: asId(tenantId), teacherId, date: fromDay(date) }).lean() as Promise<ITeacherAttendance | null>;
  }

  /** The teacher's own day (today when none is asked) and whether they can mark themselves present now. */
  static async myDay(tenantId: string, userId: string, query: MyDayQuery): Promise<MyDayDto> {
    const teacher = await TeacherAttendanceService.teacherOf(tenantId, userId);
    const now = indiaNow();
    const date = query.date ?? now.date;
    const [school] = await schoolDays(tenantId, date, date);
    const record = await TeacherAttendanceService.recordOf(tenantId, teacher._id, date);
    const onLeave = (await StaffLeaveService.leaveDays(tenantId, "teacher", [teacher._id], date, date)).get(teacher._id.toString())?.has(date) ?? false;
    const args = { date, today: now.date, nowMinutes: now.minutes, school, teacher, record, onLeave };
    const status = dayStatus(args);
    const isToday = date === now.date;
    const rule = isToday ? await attendanceRule(tenantId) : USUAL_RULE;
    const marked = record ? (record.note ? `: ${record.note}` : "") : "";
    const why =
      record && record.source === "school" && record.mark === "leave"
        ? `On leave${marked}`
        : record && record.source === "school" && record.mark === "absent"
          ? `Marked absent by the school${marked}`
          : !isToday || record
            ? null
            : status === "leave"
              ? "On approved leave"
              : status === "holiday"
              ? `Holiday: ${school.holiday}`
              : status === "off"
                ? "Not a working day"
                : status === "absent"
                  ? "School time is over"
                  : null;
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

  /** The teacher marks themselves present now. A second mark is the first one (even the school's: they ask the school to change it). */
  static async checkIn(tenantId: string, userId: string, input: MarkPresentInput & { via?: AttendanceRule["method"] } = { evenOnLeave: false }): Promise<MyDayDto & { alreadyMarked: boolean }> {
    const teacher = await TeacherAttendanceService.teacherOf(tenantId, userId);
    // A scan has already been checked against the school's way of marking.
    if (input.via !== "qr") onlyThisWay(await attendanceRule(tenantId), "button");
    const now = indiaNow();
    const [school] = await schoolDays(tenantId, now.date, now.date);
    const existing = await TeacherAttendanceService.recordOf(tenantId, teacher._id, now.date);
    if (existing) return { ...(await TeacherAttendanceService.myDay(tenantId, userId, {})), alreadyMarked: true };

    if (school.holiday) throw ApiError.conflict(`Today is a holiday (${school.holiday}): there is no attendance.`, "NOT_A_WORKING_DAY");
    if (!school.working || (teacher.offDays ?? []).includes(school.weekday)) throw ApiError.conflict("Today is not a working day for you: there is no attendance.", "NOT_A_WORKING_DAY");
    if (school.end !== null && now.minutes >= school.end) throw ApiError.conflict("School time is over for today: you are marked absent.", "SCHOOL_TIME_OVER");
    const yearId = await AcademicYearService.activeYearId(tenantId);
    if (!yearId) throw ApiError.conflict("Your school has no running academic year yet.", "NO_ACADEMIC_YEAR");
    const onLeave = (await StaffLeaveService.leaveDays(tenantId, "teacher", [teacher._id], now.date, now.date)).get(teacher._id.toString())?.has(now.date) ?? false;
    if (onLeave && !input.evenOnLeave) throw ApiError.conflict(ON_LEAVE_MESSAGE, "ON_LEAVE");

    // A scan was checked at the gate (AttendanceQrService.scan).
    if (input.via !== "qr") await assertAtSchool(tenantId, input.location);

    const user = await User.findById(userId).select("name").lean();
    const by = { name: user?.name ?? teacher.name, role: "teacher" };
    const late = school.start === null ? null : Math.max(0, now.minutes - school.start);
    const made = await TeacherAttendance.findOneAndUpdate(
      { tenantId: asId(tenantId), teacherId: teacher._id, date: fromDay(now.date) },
      { $setOnInsert: { academicYearId: yearId, mark: "present", source: "self", checkedInAt: now.at, lateByMinutes: late, log: [{ at: now.at, action: "checked_in", status: "present", by, note: null }] } },
      { upsert: true, new: true, includeResultMetadata: true }
    );
    // Two taps at the same moment: the one that did not make the mark is told it was already there.
    const alreadyMarked = made.lastErrorObject?.updatedExisting === true;
    if (!alreadyMarked) {
      void TeacherAttendanceService.tellTheSchool(tenantId, now.date, teacher._id.toString(), userId);
      Notify.personMoved(tenantId, userId, { move: "came", name: teacher.name, roleLabel: "Teacher", time: minutesToClock(now.minutes), lateByMinutes: late ?? 0, link: "/attendance/teachers" });
      await TeacherAttendanceService.cancelWhatWasArranged(tenantId, userId, teacher._id.toString(), now.date, now.minutes);
      for (const other of await mirrorDay("teacher", tenantId, teacher._id, fromDay(now.date))) {
        await TeacherAttendanceService.cancelWhatWasArranged(other.tenantId, userId, other.personId.toString(), now.date, now.minutes);
      }
    }
    return { ...(await TeacherAttendanceService.myDay(tenantId, userId, {})), alreadyMarked };
  }

  /**
   * A half day said from their own login (2026-12-18): the day is Half day from now and they are logged out, whether or not the school
   * scans on the way out. They have ticked that the management team knows (the schema); the school's bell says who and why.
   */
  static async halfDay(tenantId: string, userId: string, reason: string): Promise<MyDayDto> {
    const teacher = await TeacherAttendanceService.teacherOf(tenantId, userId);
    const now = indiaNow();
    const [school] = await schoolDays(tenantId, now.date, now.date);
    const record = await TeacherAttendanceService.recordOf(tenantId, teacher._id, now.date);
    mayTakeHalfDay(record, school.end, now.minutes);
    const user = await User.findById(userId).select("name").lean();
    const by = { name: user?.name ?? teacher.name, role: "teacher" };
    const done = await TeacherAttendance.updateOne({ tenantId: asId(tenantId), _id: record._id, halfDay: { $ne: true } }, halfDayUpdate(record, now.at, by, reason));
    if (done.modifiedCount > 0) {
      await mirrorDay("teacher", tenantId, teacher._id, fromDay(now.date));
      void TeacherAttendanceService.tellTheSchool(tenantId, now.date, teacher._id.toString(), userId);
      Notify.personMoved(tenantId, userId, { move: "left", name: teacher.name, roleLabel: "Teacher", time: minutesToClock(now.minutes), lateByMinutes: 0, link: "/attendance/teachers", note: `Half day: ${reason}` });
    }
    return TeacherAttendanceService.myDay(tenantId, userId, {});
  }

  /** A scan of the school's QR: the day's first is coming (the rules of `checkIn`), a later one is leaving (before school ends: why, `said`). */
  static async scan(tenantId: string, userId: string, rule: AttendanceRule, said?: LeftEarly): Promise<ScanMark> {
    const teacher = await TeacherAttendanceService.teacherOf(tenantId, userId);
    const now = indiaNow();
    const record = await TeacherAttendanceService.recordOf(tenantId, teacher._id, now.date);
    if (!record) {
      // At the gate on a day of leave: they came.
      const day = await TeacherAttendanceService.checkIn(tenantId, userId, { evenOnLeave: true, via: "qr" });
      return { action: day.alreadyMarked ? "already_in" : "in", date: day.date, time: day.checkedInTime!, lateByMinutes: day.lateByMinutes ?? 0, name: teacher.name };
    }
    const action = secondScan(record, now.at, rule.scanOut);
    if (action === "out") {
      const [school] = await schoolDays(tenantId, now.date, now.date);
      const early = earlyLeaving(record, school.end, now.minutes, said);
      await TeacherAttendance.updateOne({ tenantId: asId(tenantId), _id: record._id }, leftUpdate(now.at, { name: teacher.name, role: "teacher" }, early));
      await mirrorDay("teacher", tenantId, teacher._id, fromDay(now.date));
      void TeacherAttendanceService.tellTheSchool(tenantId, now.date, teacher._id.toString(), userId);
      // A later scan only moves the time: the bell said "left" once.
      const note = early ? `${early.halfDay ? "Half day" : "Left early"}${early.reason ? `: ${early.reason}` : ""}` : undefined;
      if (!record.checkedOutAt) Notify.personMoved(tenantId, userId, { move: "left", name: teacher.name, roleLabel: "Teacher", time: minutesToClock(now.minutes), lateByMinutes: 0, link: "/attendance/teachers", note });
    }
    const at = action === "out" ? now.at : record.checkedInAt!;
    return { action, date: now.date, time: minutesToClock(indiaMinutes(at)), lateByMinutes: record.lateByMinutes ?? 0, name: teacher.name };
  }

  /**
   * The teacher takes back their own present mark (2026-12-08): pressed or scanned by mistake. Within 30 minutes, with a reason; the day is as
   * if never marked (on every side they work on), the school's bell says so with the reason, and the History panel keeps the request.
   */
  static async undo(tenantId: string, userId: string, reason: string): Promise<MyDayDto> {
    const teacher = await TeacherAttendanceService.teacherOf(tenantId, userId);
    const now = indiaNow();
    const record = await TeacherAttendanceService.recordOf(tenantId, teacher._id, now.date);
    mayUndo(record, now.at);
    await TeacherAttendance.deleteOne({ tenantId: asId(tenantId), _id: (record as ITeacherAttendance)._id });
    await unmirrorDay("teacher", tenantId, teacher._id, fromDay(now.date));
    void TeacherAttendanceService.tellTheSchool(tenantId, now.date, teacher._id.toString(), userId);
    Notify.personMoved(tenantId, userId, { move: "undid", name: teacher.name, roleLabel: "Teacher", time: minutesToClock(indiaMinutes(record.checkedInAt!)), lateByMinutes: 0, link: "/attendance/teachers", note: reason });
    return TeacherAttendanceService.myDay(tenantId, userId, {});
  }

  /** The school marks or corrects a teacher's day: Present (with the time), Absent or Leave, with a note; the teacher is told. */
  static async setDay(tenantId: string, actor: { userId: string; role: string }, teacherId: string, input: SetTeacherDayInput, opts: { quiet?: boolean } = {}): Promise<TeacherRecordDto> {
    const teacher = await Teacher.findOne({ _id: teacherId, tenantId: asId(tenantId) }).lean();
    if (!teacher) throw ApiError.notFound("Teacher not found", "TEACHER_NOT_FOUND");
    if (!teacher.isActive) throw ApiError.conflict("This teacher has left: their attendance is not marked.", "TEACHER_INACTIVE");
    const now = indiaNow();
    // A leave may be put on days to come (2026-12-26); anything else is a day that has come.
    if (input.date > now.date && input.status !== "leave") throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "date", message: "Attendance cannot be marked for a day still to come" }]);
    // An AM / PM slip (20:30 for 8:30): today nobody has come at a time still ahead.
    // A half day is a day they came.
    const came = input.status === "present" || input.status === "half_day";
    if (came && input.date === now.date && input.time && clockToMinutes(input.time)! > now.minutes) {
      const message = "That time has not come yet today";
      throw ApiError.badRequest(message, "VALIDATION_ERROR", [{ path: "time", message }]);
    }
    const [school] = await schoolDays(tenantId, input.date, input.date);
    // A teacher who came on a holiday can be marked Present; Absent and Leave need a day they were asked to come.
    if (!came && (school.holiday || !school.working || (teacher.offDays ?? []).includes(school.weekday))) {
      throw ApiError.conflict(school.holiday ? `${input.date} is a holiday (${school.holiday}): a teacher cannot be absent or on leave.` : `${input.date} is not a working day for this teacher.`, "NOT_A_WORKING_DAY");
    }
    const yearId = await AcademicYearService.activeYearId(tenantId);
    if (!yearId) throw ApiError.conflict("Your school has no running academic year yet.", "NO_ACADEMIC_YEAR");

    const before = await TeacherAttendance.findOne({ tenantId: asId(tenantId), teacherId: teacher._id, date: fromDay(input.date) }).lean();
    // A day the teacher marked themselves (the app, the QR) is theirs (2026-12-26, the owner): only the school admin and the principal correct it.
    if (before?.source === "self" && !FULL_ACCESS_ROLES.includes(actor.role)) {
      throw ApiError.conflict(`${teacher.name} marked this day themselves: only the school admin or the principal can change it.`, "SELF_MARKED");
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
    const saved = await TeacherAttendance.findOneAndUpdate(
      { tenantId: asId(tenantId), teacherId: teacher._id, date: fromDay(input.date) },
      {
        // A day put as Absent or Leave has no leaving time either.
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
    const dto = dayDto(input.date, dayStatus({ date: input.date, today: now.date, nowMinutes: now.minutes, school, teacher, record: saved }), saved as ITeacherAttendance);
    const others = await mirrorDay("teacher", tenantId, teacher._id, fromDay(input.date));
    // A leave of many days tells the teacher once, on its first day.
    if (!opts.quiet) Notify.teacherAttendanceChanged(tenantId, actor.userId, { teacherId: teacher._id.toString(), date: input.date, status: input.status, note, by: by.name });
    // The class teachers of the classes they take hear that they are not here today (once for each change of the mark).
    if (input.date === now.date && !came && before?.mark !== input.status) {
      const title = `${teacher.name} is ${input.status === "absent" ? "absent" : "on leave"} today`;
      Notify.teacherAway(tenantId, actor.userId, { teacherId: teacher._id.toString(), title, when: shortDay(input.date) });
      for (const other of others) Notify.teacherAway(other.tenantId, actor.userId, { teacherId: other.personId.toString(), title, when: shortDay(input.date) });
    }
    void TeacherAttendanceService.tellTheSchool(tenantId, input.date, teacher._id.toString(), actor.userId);
    if (input.status === "present") {
      const arrived = checkedInAt ? indiaMinutes(checkedInAt) : now.minutes;
      await TeacherAttendanceService.cancelWhatWasArranged(tenantId, actor.userId, teacher._id.toString(), input.date, arrived);
      for (const other of others) await TeacherAttendanceService.cancelWhatWasArranged(other.tenantId, actor.userId, other.personId.toString(), input.date, arrived);
    }
    return dto;
  }

  /**
   * The school marks a day, or a leave of many days (2026-12-26: `toDate`): every working day of the teacher from the first to the last is
   * Leave with the reason; a holiday, a day school is shut and their own day off are passed over, and so is a day they marked themselves. The
   * days must be of the running year. Answers the first day marked.
   */
  static async setDays(tenantId: string, actor: { userId: string; role: string }, teacherId: string, input: SetTeacherDayInput): Promise<TeacherRecordDto> {
    await assertMarkInYear(tenantId, input);
    if (!input.toDate || input.toDate === input.date) return TeacherAttendanceService.setDay(tenantId, actor, teacherId, { ...input, toDate: undefined });
    const teacher = await Teacher.findOne({ _id: teacherId, tenantId: asId(tenantId) }).select("offDays").lean();
    if (!teacher) throw ApiError.notFound("Teacher not found", "TEACHER_NOT_FOUND");
    const days = (await schoolDays(tenantId, input.date, input.toDate)).filter((d) => d.working && !d.holiday && !(teacher.offDays ?? []).includes(d.weekday));
    return markEachDay(days.map((d) => d.date), (date, i) => TeacherAttendanceService.setDay(tenantId, actor, teacherId, { ...input, date, toDate: undefined }, { quiet: i > 0 }));
  }

  /** Undo of the school's last mark of a teacher's day (2026-12-26): back to how the day was before it (`undoSchoolMark`). */
  static async undoDay(tenantId: string, actor: { userId: string; role: string }, teacherId: string, date: string): Promise<TeacherRecordDto> {
    const teacher = await Teacher.findOne({ _id: teacherId, tenantId: asId(tenantId) }).lean();
    if (!teacher) throw ApiError.notFound("Teacher not found", "TEACHER_NOT_FOUND");
    const record = await undoSchoolMark("teacher", tenantId, teacher._id, date, actor);
    const now = indiaNow();
    const [school] = await schoolDays(tenantId, date, date);
    const onLeave = (await StaffLeaveService.leaveDays(tenantId, "teacher", [teacher._id], date, date)).get(teacher._id.toString())?.has(date) ?? false;
    void TeacherAttendanceService.tellTheSchool(tenantId, date, teacher._id.toString(), actor.userId);
    return dayDto(date, dayStatus({ date, today: now.date, nowMinutes: now.minutes, school, teacher, record, onLeave }), record as ITeacherAttendance | null);
  }

  /**
   * A teacher is present: what the school arranged for her today (a substitute for a period that has not begun, her class's attendance given to someone else) is
   * taken off and the people told (2026-11-24). The mark is made either way: a failure here is only a page the school corrects by hand.
   */
  private static async cancelWhatWasArranged(tenantId: string, actorId: string, teacherId: string, date: string, minutes: number): Promise<void> {
    try {
      await ArrangementService.teacherArrived(tenantId, actorId, teacherId, date, minutes);
    } catch {
      // See above.
    }
  }

  /** The people who run the school have the sheet open: it reads again (a quiet push, not a bell line: fifty teachers a day would flood it). */
  private static async tellTheSchool(tenantId: string, date: string, teacherId: string, exceptUserId?: string): Promise<void> {
    try {
      const admins = await User.find({ tenantId: asId(tenantId), role: { $in: RUNNER_ROLES }, isActive: true }).select("_id").lean();
      for (const admin of admins) if (admin._id.toString() !== exceptUserId) pushTo(admin._id.toString(), "attendance:teacher", { date, teacherId });
    } catch {
      // The mark is made; a missed push is only a sheet that reads again when it is opened.
    }
  }

  private static async recordsBetween(tenantId: string, from: string, to: string, teacherIds?: Types.ObjectId[]) {
    const records = await TeacherAttendance.find({ tenantId: asId(tenantId), ...(teacherIds ? { teacherId: { $in: teacherIds } } : {}), date: { $gte: fromDay(from), $lte: fromDay(to) } }).lean();
    return new Map(records.map((r) => [`${r.teacherId.toString()}:${dayOf(r.date)}`, r as ITeacherAttendance]));
  }

  /**
   * The teachers of a class this year (2026-11-22): its class teachers and the teachers of its subjects, any section. A class that is not the
   * school's is not found.
   */
  private static async teachersOfClass(tenantId: string, classId: string): Promise<Set<string>> {
    const school = asId(tenantId);
    if (!(await SchoolClass.exists({ _id: asId(classId), tenantId: school }))) throw ApiError.notFound("Class not found", "CLASS_NOT_FOUND");
    const yearId = await AcademicYearService.shownYearId(tenantId);
    if (!yearId) return new Set();
    const [allotted, heads] = await Promise.all([
      Allotment.find({ tenantId: school, academicYearId: yearId, classId: asId(classId) }).select("teacherId").lean(),
      ClassTeacher.find({ tenantId: school, academicYearId: yearId, classId: asId(classId) }).select("teacherId").lean(),
    ]);
    return new Set([...allotted, ...heads].flatMap((r) => (r.teacherId ? [r.teacherId.toString()] : [])));
  }

  /**
   * The classes each teacher has this year (2026-12-26): the ones they are class teacher of and the ones they teach a subject in, any section.
   * The Teacher attendance page counts on the class cards how many of a class's teachers have a mark on the day.
   */
  private static async classesOfTeachers(tenantId: string): Promise<Map<string, string[]>> {
    const school = asId(tenantId);
    const yearId = await AcademicYearService.shownYearId(tenantId);
    const out = new Map<string, Set<string>>();
    if (!yearId) return new Map();
    const [allotted, heads] = await Promise.all([
      Allotment.find({ tenantId: school, academicYearId: yearId }).select("teacherId classId").lean(),
      ClassTeacher.find({ tenantId: school, academicYearId: yearId }).select("teacherId classId").lean(),
    ]);
    for (const r of [...allotted, ...heads]) {
      if (!r.teacherId || !r.classId) continue;
      const id = r.teacherId.toString();
      out.set(id, (out.get(id) ?? new Set()).add(r.classId.toString()));
    }
    return new Map([...out].map(([id, set]) => [id, [...set]]));
  }

  /**
   * Every active teacher (or, with a class, the teachers of that class), every day of the range (to today at most), with who came and when. A
   * search keeps the rows it finds; the counts are of the teachers asked for, never of the search.
   */
  static async sheet(tenantId: string, query: RangeQuery & Partial<Pick<TeacherSheetQuery, "classId" | "search">>, opts: { withPhotos?: boolean } = {}) {
    const now = indiaNow();
    const to = query.to > now.date ? now.date : query.to;
    const ofClass = query.classId ? await TeacherAttendanceService.teachersOfClass(tenantId, query.classId) : null;
    // The days of the whole range asked, read once: the sheet shows the ones up to today, and counts them all as the school's working days.
    const all = query.from > query.to ? [] : await schoolDays(tenantId, query.from, query.to);
    const days = all.filter((d) => d.date <= to);
    const found = (await Teacher.find({ tenantId: asId(tenantId), isActive: true }).lean()).filter((t) => !ofClass || ofClass.has(t._id.toString()));
    const logins = await loginsFromStaff(tenantId, found.filter((t) => !t.userId).map((t) => t._id));
    const teachers = found.map((t) => ({ ...t, userId: t.userId ?? logins.get(t._id.toString()) }));
    const byKey = days.length === 0 ? new Map<string, ITeacherAttendance>() : await TeacherAttendanceService.recordsBetween(tenantId, query.from, to);
    const leaves = await StaffLeaveService.leaveDays(tenantId, "teacher", teachers.map((t) => t._id), query.from, to);
    const classesOf = await TeacherAttendanceService.classesOfTeachers(tenantId);
    // The face beside each name (2026-12-27): the photo, else the page draws one of their gender. Only the attendance page asks for photos.
    const photos = opts.withPhotos ? await PersonPhotoService.manyOf(tenantId, "teacher", teachers.map((t) => t._id)) : new Map<string, string>();
    const rows = teachers
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((t) => ({ ...rowFor(t, days, byKey, now, leaves), classIds: classesOf.get(t._id.toString()) ?? [], gender: t.gender ?? null, photo: photos.get(t._id.toString()) ?? null }));
    const word = searchWords(query.search);
    return {
      from: query.from,
      to,
      // The school's working days of the whole range asked (the days still to come too).
      workingDays: workingCount(all),
      days: days.map((d) => ({ date: d.date, weekday: d.weekday, working: d.working, holiday: d.holiday, start: clockOf(d.start), end: clockOf(d.end) })),
      teachers: word ? rows.filter((r) => finds(word, r)) : rows,
      summary: {
        teachers: rows.length,
        present: rows.reduce((n, r) => n + r.tally.present, 0),
        late: rows.reduce((n, r) => n + r.tally.late, 0),
        half_day: rows.reduce((n, r) => n + r.tally.half_day, 0),
        absent: rows.reduce((n, r) => n + r.tally.absent, 0),
        // Of the absent, the ones nobody marked (the pages say Not marked).
        not_marked: rows.reduce((n, r) => n + r.tally.not_marked, 0),
      },
    };
  }

  /** A teacher's own month (this month when none is asked), up to today. */
  static async myMonth(tenantId: string, userId: string, query: MonthQuery) {
    const teacher = await TeacherAttendanceService.teacherOf(tenantId, userId);
    const now = indiaNow();
    const month = query.month ?? now.date.slice(0, 7);
    const from = `${month}-01`;
    const last = monthLast(month);
    const to = last > now.date ? now.date : last;
    const days = from > to ? [] : await schoolDays(tenantId, from, to);
    const byKey = days.length === 0 ? new Map<string, ITeacherAttendance>() : await TeacherAttendanceService.recordsBetween(tenantId, from, to, [teacher._id]);
    const leaves = await StaffLeaveService.leaveDays(tenantId, "teacher", [teacher._id], from, to);
    return { month, from, to, row: rowFor(teacher, days, byKey, now, leaves) };
  }
}
