import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { AcademicYearService, calendarDayOf } from "../../academics/services/academicYear.service";
import { isDuplicateKey } from "../../academics/services/shared";
import { ParentService } from "../../parents/services/parent.service";
import { ClassTeacher } from "../../staff/models/ClassTeacher";
import { Teacher } from "../../staff/models/Teacher";
import { Enrolment } from "../../students/models/Enrolment";
import { Student } from "../../students/models/Student";
import { indiaNow } from "../../../utils/clock";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { fullName } from "../../students/services/shared";
import { FULL_ACCESS_ROLES } from "../../permissions/constants";
import { AttendanceCover } from "../../timetable/models/AttendanceCover";
import { Timetable } from "../../timetable/models/Timetable";
import { resolveUnit, shownName } from "../../timetable/services/unit";
import { Notify } from "../../notifications/services/events";
import { User } from "../../users/models/User";
import { AttendanceDay, type AttendanceStatus } from "../models/AttendanceDay";
import { StudentAttendanceService } from "../../attendance/services/student.service";
import { schoolDays } from "../../attendance/services/schoolDays";
import { SpecialDayService } from "../../timetable/services/specialDay.service";
import type { StudentsQuery } from "../../attendance/schemas/attendance.schemas";
import type { AttendanceQuery, ChildAttendanceQuery, MarkStudentInput, SaveAttendanceInput } from "../schemas/classroom.schemas";
import { sameUnit, teacherOfUser, unitsAllowing, worksOnAllClasses } from "./access";
import { CalendarService, fromDay, toDay } from "./calendar.service";
import { childrenOf } from "./children";
import { closedDays } from "./closedDays";
import { givenOn, mayHandOver, type AttendanceGivenDto } from "./handOver";
import { sheetLeaves, type SheetLeaveDto } from "./sheetLeaves";
import type { Caller } from "./leave.service";

export interface AttendanceSheetDto {
  classId: string;
  sectionId: string | null;
  label: string;
  date: string;
  holiday: { title: string } | null;
  saved: boolean;
  markedBy: { name: string; role: string } | null;
  /** The class teacher of this class or section this year (2026-11-23: the school's page says whose class it is); null when nobody is. */
  classTeacher: { id: string; name: string } | null;
  /** Left out unless the week is kept the Mother teacher way: `classTeacher` is then the class's Mother teacher. */
  motherWay?: true;
  /** The class's own numbers: of EVERY child of the class or section, whatever a search left in `students`. */
  counts: Record<AttendanceStatus, number>;
  /** How many children the class or section has (a search narrows `students`, never this). */
  total: number;
  /** `position` is the child's place in the whole class (1 is the first), the number a child with no roll number is shown under. */
  /** `unmarked`: the day was saved and has no mark for this child (they joined after it); `status` is then only where the sheet starts them. */
  students: { id: string; name: string; admissionNumber: string; rollNumber: number | null; position: number; status: AttendanceStatus; reason: string | null; periods?: number; unmarked?: true; leave?: SheetLeaveDto }[];
  /** Leave that starts after today, for whoever may see leave; left out when there is none. */
  upcomingLeaves?: (SheetLeaveDto & { studentId: string; name: string })[];
  /** Left out unless this caller may write down a leave for a child of the class. */
  canRecordLeave?: true;
  /** Left out unless this caller may hand this day to another teacher (today or a day to come): whom it is with now. */
  handOver?: { given: AttendanceGivenDto | null };
}

export type AttendanceTally = Record<AttendanceStatus, number> & { days: number; percent: number | null };

export const countOf = (statuses: AttendanceStatus[]): Record<AttendanceStatus, number> => ({
  present: statuses.filter((s) => s === "present").length,
  absent: statuses.filter((s) => s === "absent").length,
  late: statuses.filter((s) => s === "late").length,
  half_day: statuses.filter((s) => s === "half_day").length,
  leave: statuses.filter((s) => s === "leave").length,
});
/** Late and half day are there; leave and absent are not. */
const tally = (statuses: AttendanceStatus[]): AttendanceTally => {
  const c = countOf(statuses);
  return { ...c, days: statuses.length, percent: statuses.length === 0 ? null : Math.round(((c.present + c.late + c.half_day) / statuses.length) * 100) };
};

/**
 * Whether this caller's post in the class or section (its class teacher or Mother teacher, or its helper teacher) may do `key`, by the
 * school's Permissions list for that post. A teacher who left, or one who teaches only a subject there, holds no post.
 */
async function postAllows(tenantId: string, caller: Caller, unit: { classId: string; sectionId: string | null }, key: string) {
  const teacher = caller.role === "teacher" ? await teacherOfUser(tenantId, caller.userId) : null;
  const units = teacher ? await unitsAllowing(tenantId, teacher._id, key) : [];
  return units.some((u) => sameUnit(u, unit));
}

/**
 * What this caller may do with the LEAVE of a class's children: the school and the staff by their permissions, a teacher by the post they
 * hold there. Writing one down needs seeing them too.
 */
async function leaveRights(tenantId: string, caller: Caller, unit: { classId: string; sectionId: string | null }) {
  const holds = async (key: string) => FULL_ACCESS_ROLES.includes(caller.role) || !!caller.schoolPermissions?.includes(key) || (await postAllows(tenantId, caller, unit, key));
  const sees = await holds("leaves.view");
  return { sees, records: sees && (await holds("leaves.decide")) };
}

/**
 * Whether this teacher was given the class's attendance for that day (2026-11-24: its class teacher is away and the school named them in Leave & arrangements).
 * It is that day only, and only the day's sheet: nothing else of the class.
 */
async function coversOn(tenantId: string, caller: Caller, unit: { classId: string; sectionId: string | null }, date: string | undefined) {
  if (caller.role !== "teacher" || !date) return false;
  const teacher = await teacherOfUser(tenantId, caller.userId);
  if (!teacher) return false;
  const found = await AttendanceCover.exists({
    tenantId: new Types.ObjectId(tenantId),
    date,
    classId: new Types.ObjectId(unit.classId),
    sectionId: unit.sectionId ? new Types.ObjectId(unit.sectionId) : null,
    coverTeacherId: teacher._id,
  });
  return !!found;
}

/**
 * Who may LOOK at a class's attendance: its class teacher, the teacher who was given that `date` (when its class teacher is away), and the people who run the
 * school (and any staff the school allowed to see it).
 */
async function assertSees(tenantId: string, caller: Caller, unit: { classId: string; sectionId: string | null }, date?: string) {
  if (worksOnAllClasses(caller, "attendance.view")) return;
  if (await postAllows(tenantId, caller, unit, "attendance.view")) return;
  if (await coversOn(tenantId, caller, unit, date)) return;
  throw ApiError.forbidden("Only the class teacher of this class or the school sees its attendance.", "NOT_CLASS_TEACHER");
}

/**
 * Who TAKES a class's attendance (2026-11-17): only its class teacher, and on a day she is away the one teacher the school gave that day to (2026-11-24). The
 * school (admin, principal, any staff) looks and never marks, whatever permission it was given; a teacher who teaches only a subject there does not mark either.
 */
async function assertMarks(tenantId: string, caller: Caller, unit: { classId: string; sectionId: string | null }, date: string) {
  if (await postAllows(tenantId, caller, unit, "attendance.mark")) return;
  // Its class teacher is away that day and the school gave the day to this teacher (2026-11-24).
  if (await coversOn(tenantId, caller, unit, date)) return;
  throw ApiError.forbidden("Only the class teacher of this class takes its attendance.", "NOT_CLASS_TEACHER");
}


/**
 * A day of the school's running year (and not ahead): attendance for 2020, or for the day before the year began, would be written into this year
 * and counted in every child's tally and percentage.
 */
export async function assertInYear(tenantId: string, yearId: Types.ObjectId | string | null, date: string) {
  const year = yearId ? await AcademicYear.findOne({ _id: yearId, tenantId: new Types.ObjectId(tenantId) }).select("startDate endDate").lean() : null;
  if (!year) return;
  if (date < calendarDayOf(year.startDate) || date > calendarDayOf(year.endDate)) {
    const say = (d: Date) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(d);
    throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [
      { path: "date", message: `Attendance is taken only on days of the running academic year (${say(year.startDate)} to ${say(year.endDate)})` },
    ]);
  }
}

/** A day the school runs (its timings have the weekday, or a special day is held), not a holiday: a Sunday taken as a day would count in every child's percentage. */
async function assertSchoolDay(tenantId: string, date: string, classId: string) {
  const [day] = await schoolDays(tenantId, date, date);
  if (day && !day.working) {
    throw ApiError.conflict(`${date} is a day the school does not run: attendance is not taken.`, "NOT_A_SCHOOL_DAY");
  }
  const off = (await SpecialDayService.noClasses(tenantId, date))(classId);
  if (off) throw ApiError.conflict(`No classes on ${date} (${off}): attendance is not taken.`, "NO_CLASSES");
}

/**
 * Attendance (docs/parent-teacher-flow.md, phase 3): a section's (or a class's without sections) day, taken by its class teacher ONLY (the
 * school looks). A day not saved yet shows every child Present, and a child on approved leave that day Leave. Not on a holiday, not ahead.
 */
export class AttendanceService {
  static async sheet(tenantId: string, caller: Caller, query: AttendanceQuery): Promise<AttendanceSheetDto> {
    const unit = await resolveUnit(tenantId, query.classId, query.sectionId === "none" ? null : query.sectionId);
    await assertSees(tenantId, caller, unit, query.date);
    const school = new Types.ObjectId(tenantId);
    const day = fromDay(query.date);
    const [children, holidays, saved, post, motherWeek] = await Promise.all([
      childrenOf(tenantId, unit, query.date),
      CalendarService.holidaysBetween(school, query.date, query.date),
      AttendanceDay.findOne({ tenantId: school, classId: new Types.ObjectId(unit.classId), sectionId: unit.sectionId ? new Types.ObjectId(unit.sectionId) : null, date: day }).lean(),
      ClassTeacher.findOne({ tenantId: school, academicYearId: unit.yearId, classId: new Types.ObjectId(unit.classId), sectionId: unit.sectionId ? new Types.ObjectId(unit.sectionId) : null }).select("teacherId").lean(),
      Timetable.exists({ tenantId: school, academicYearId: unit.yearId, classId: new Types.ObjectId(unit.classId), sectionId: unit.sectionId ? new Types.ObjectId(unit.sectionId) : null, style: "mother" }),
    ]);
    // A special day without classes for this class reads like a holiday on its sheet.
    const noClasses = (await SpecialDayService.noClasses(tenantId, query.date))(unit.classId);
    const head = post ? await Teacher.findOne({ _id: post.teacherId, tenantId: school }).select("name").lean() : null;
    const rights = await leaveRights(tenantId, caller, unit);
    const hands = query.date >= indiaNow().date && (await mayHandOver(tenantId, caller, unit));
    const given = hands ? await givenOn(tenantId, unit, query.date) : null;
    const leave = await sheetLeaves(tenantId, children, query.date, rights.records);
    const marks = new Map((saved?.marks ?? []).map((m) => [m.studentId.toString(), m]));
    const taken = !!saved && !saved.partial;
    const students = children.map((c, index) => ({
      ...c,
      position: index + 1,
      status: marks.get(c.id)?.status ?? (leave.onLeave.has(c.id) ? ("leave" as const) : ("present" as const)),
      reason: marks.get(c.id)?.reason ?? null,
      ...(marks.get(c.id)?.status === "half_day" && marks.get(c.id)?.periods ? { periods: marks.get(c.id)!.periods! } : {}),
      ...(taken && !marks.has(c.id) && !leave.onLeave.has(c.id) ? { unmarked: true as const } : {}),
      ...(rights.sees && leave.of.has(c.id) ? { leave: leave.of.get(c.id)! } : {}),
    }));
    // The school's search box (2026-11-22): the words are plain text (no pattern), found in the name, the admission number or the roll number.
    const word = (query.search ?? "").trim().toLowerCase().replace(/\s+/g, " ");
    const shown = word
      ? students.filter((s) => s.name.toLowerCase().includes(word) || s.admissionNumber.toLowerCase().includes(word) || (s.rollNumber !== null && String(s.rollNumber).includes(word)))
      : students;
    return {
      classId: unit.classId,
      sectionId: unit.sectionId,
      label: await shownName(tenantId, unit),
      date: query.date,
      holiday: holidays[0] ? { title: holidays[0].title } : noClasses ? { title: noClasses } : null,
      // A day the school only partly marked (one child at a time) is not a day that was saved: the sheet opens unsaved, with those marks in it.
      saved: taken,
      markedBy: saved ? { name: saved.markedBy.name, role: saved.markedBy.role } : null,
      classTeacher: head ? { id: head._id.toString(), name: head.name } : null,
      ...(head && motherWeek ? { motherWay: true as const } : {}),
      // The class's numbers, not the search's: the ring and the counts of the page do not shrink to the children shown.
      // A child with no mark on a saved day is in no count.
      counts: countOf(students.flatMap((s) => (s.unmarked ? [] : [s.status]))),
      total: students.length,
      students: shown,
      ...(rights.sees && leave.upcoming.length > 0 ? { upcomingLeaves: leave.upcoming } : {}),
      ...(rights.records ? { canRecordLeave: true as const } : {}),
      ...(hands ? { handOver: { given } } : {}),
    };
  }

  /**
   * The register of one class or section for the days asked (the same sheet the school reads in Attendance > Student), for its class teacher
   * (their class page) or the school. One class or section at a time: never "all".
   */
  static async register(tenantId: string, caller: Caller, query: StudentsQuery) {
    if (query.sectionId === "all") throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "sectionId", message: "Choose one section, or none for a class without sections" }]);
    const unit = await resolveUnit(tenantId, query.classId, query.sectionId === "none" ? null : query.sectionId);
    await assertSees(tenantId, caller, unit);
    return StudentAttendanceService.range(tenantId, query);
  }

  static async save(tenantId: string, caller: Caller, input: SaveAttendanceInput): Promise<AttendanceSheetDto> {
    const unit = await resolveUnit(tenantId, input.classId, input.sectionId ?? null);
    await assertMarks(tenantId, caller, unit, input.date);
    await assertInYear(tenantId, unit.yearId, input.date);
    if (input.date > todayInIndia()) {
      throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "date", message: "Attendance cannot be taken for a day still to come" }]);
    }
    const school = new Types.ObjectId(tenantId);
    const holiday = (await CalendarService.holidaysBetween(school, input.date, input.date))[0];
    if (holiday) throw ApiError.conflict(`${input.date} is a holiday (${holiday.title}): attendance is not taken.`, "HOLIDAY");
    await assertSchoolDay(tenantId, input.date, unit.classId);
    const everyone = await childrenOf(tenantId, unit);
    const children = await childrenOf(tenantId, unit, input.date);
    const inClass = new Set(everyone.map((c) => c.id));
    if (input.marks.some((m) => !inClass.has(m.studentId))) throw ApiError.badRequest("A child in this list is not in this class.", "NOT_IN_CLASS");
    const known = new Set(children.map((c) => c.id));
    if (input.marks.some((m) => !known.has(m.studentId))) throw ApiError.badRequest("A child in this list had not joined the school on that day.", "NOT_JOINED");
    if (everyone.length > 0 && children.length === 0) throw ApiError.badRequest("No child of this class had joined the school on that day.", "NOT_JOINED");
    const given = new Map(input.marks.map((m) => [m.studentId, m]));
    const user = await User.findById(caller.userId).select("name").lean();
    const where = { tenantId: school, classId: new Types.ObjectId(unit.classId), sectionId: unit.sectionId ? new Types.ObjectId(unit.sectionId) : null, date: fromDay(input.date) };
    // What the day said before, so a parent hears of a child marked absent or late once, not every time the day is saved again.
    const before = new Map(((await AttendanceDay.findOne(where).select("marks").lean())?.marks ?? []).map((m) => [m.studentId.toString(), m.status]));
    await AttendanceDay.findOneAndUpdate(
      where,
      {
        $set: {
          academicYearId: unit.yearId,
          // A reason belongs to an absence, a late coming or a leave; a child who came keeps none.
          marks: children.map((c) => {
            const mark = given.get(c.id);
            const status = mark?.status ?? "present";
            return { studentId: new Types.ObjectId(c.id), status, reason: status === "present" ? null : (mark?.reason ?? null), periods: status === "half_day" ? (mark?.periods ?? null) : null };
          }),
          markedBy: { name: user?.name ?? "The school", role: caller.role },
          // The whole sheet was saved: the day was taken, whatever made it before.
          partial: false,
        },
      },
      { upsert: true, new: true }
    );
    const sheet = await AttendanceService.sheet(tenantId, caller, { classId: unit.classId, sectionId: unit.sectionId ?? "none", date: input.date });
    const marked = sheet.students.flatMap((c) => ((c.status === "absent" || c.status === "late" || c.status === "half_day") && before.get(c.id) !== c.status ? [{ id: c.id, name: c.name, status: c.status, reason: c.reason, periods: c.periods }] : []));
    Notify.attendanceSaved(tenantId, caller.userId, { unit, date: input.date, counts: sheet.counts, by: user?.name ?? "The school", marked });
    return sheet;
  }

  /**
   * The CLASS TEACHER marks ONE child on ONE day, Present or Absent (2026-11-17): a cell of the register in their class page. Only that child's
   * mark is written, the rest of the class is left as it was (no mark is not Present here). A day made this way is `partial` until every
   * child has a mark (or the sheet is saved), so it does not count as taken for the "not taken today" list. The child's parent hears of an
   * absence once, like on a saved sheet; the staff are not told (the one who marked it is staff).
   */
  static async markStudent(tenantId: string, caller: Caller, input: MarkStudentInput): Promise<{ studentId: string; date: string; status: "present" | "absent" }> {
    const school = new Types.ObjectId(tenantId);
    const studentId = new Types.ObjectId(input.studentId);
    // The child's seat this year; a child who is not seated (left, or not of this school) is not found.
    const yearId = await AcademicYearService.activeYearId(tenantId);
    const seat = yearId ? await Enrolment.findOne({ tenantId: school, studentId, academicYearId: yearId, status: "active" }).select("classId sectionId").lean() : null;
    if (!seat) throw ApiError.notFound("That child is not in one of your classes.", "STUDENT_NOT_FOUND");
    const unit = await resolveUnit(tenantId, seat.classId.toString(), seat.sectionId ? seat.sectionId.toString() : null);
    await assertMarks(tenantId, caller, unit, input.date);
    await assertInYear(tenantId, unit.yearId, input.date);
    if (input.date > todayInIndia()) {
      throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "date", message: "Attendance cannot be taken for a day still to come" }]);
    }
    const holiday = (await CalendarService.holidaysBetween(school, input.date, input.date))[0];
    if (holiday) throw ApiError.conflict(`${input.date} is a holiday (${holiday.title}): attendance is not taken.`, "HOLIDAY");
    await assertSchoolDay(tenantId, input.date, unit.classId);
    if (!(await childrenOf(tenantId, unit, input.date)).some((c) => c.id === input.studentId)) {
      throw ApiError.badRequest("This child had not joined the school on that day.", "NOT_JOINED");
    }

    const user = await User.findById(caller.userId).select("name").lean();
    const markedBy = { name: user?.name ?? "The school", role: caller.role };
    const where = { tenantId: school, classId: seat.classId, sectionId: seat.sectionId ?? null, date: fromDay(input.date) };
    const was = (await AttendanceDay.findOne(where).select("marks").lean())?.marks.find((m) => m.studentId.equals(studentId))?.status ?? null;

    // Change the child's mark if the day has one; else add it (making the day, partly marked, if there is none). Two requests at the same
    // moment for the same day: the unique index lets one make the day, the other goes round again and changes or adds.
    const change = () => AttendanceDay.updateOne({ ...where, "marks.studentId": studentId }, { $set: { "marks.$.status": input.status, "marks.$.reason": null, "marks.$.periods": null, markedBy } });
    const add = () =>
      AttendanceDay.updateOne(
        { ...where, "marks.studentId": { $ne: studentId } },
        { $push: { marks: { studentId, status: input.status, reason: null } }, $set: { markedBy }, $setOnInsert: { academicYearId: unit.yearId, partial: true } },
        { upsert: true }
      );
    for (let attempt = 0; attempt < 3; attempt++) {
      if ((await change()).matchedCount > 0) break;
      try {
        await add();
        break;
      } catch (err) {
        if (!isDuplicateKey(err) || attempt === 2) throw err;
      }
    }

    // Every child marked: the day is whole now.
    const day = await AttendanceDay.findOne(where).select("marks partial").lean();
    if (day?.partial) {
      const marked = new Set(day.marks.map((m) => m.studentId.toString()));
      if ((await childrenOf(tenantId, unit, input.date)).every((c) => marked.has(c.id))) await AttendanceDay.updateOne({ ...where, partial: true }, { $set: { partial: false } });
    }

    if (input.status === "absent" && was !== "absent") {
      const child = await Student.findOne({ tenantId: school, _id: studentId }).select("firstName lastName").lean();
      if (child) Notify.studentMarkedAbsent(tenantId, caller.userId, { unit, date: input.date, child: { id: input.studentId, name: fullName(child) } });
    }
    return { studentId: input.studentId, date: input.date, status: input.status };
  }

  /** A child's days of a month (this month when none is asked) and the tally of the year, for their parent. */
  static async ofChild(tenantId: string, userId: string, studentId: string, query: ChildAttendanceQuery) {
    const { student } = await ParentService.childOf(tenantId, userId, studentId);
    const school = new Types.ObjectId(tenantId);
    const month = query.month ?? todayInIndia().slice(0, 7);
    const first = fromDay(`${month}-01`);
    const next = new Date(first);
    next.setUTCMonth(next.getUTCMonth() + 1);
    const yearId = await AcademicYearService.activeYearId(school);
    const [allMonthDays, allYearDays] = await Promise.all([
      AttendanceDay.find({ tenantId: school, "marks.studentId": student._id, date: { $gte: first, $lt: next } }).sort({ date: 1 }).lean(),
      yearId ? AttendanceDay.find({ tenantId: school, academicYearId: yearId, "marks.studentId": student._id }).select("classId date marks").lean() : Promise.resolve([]),
    ]);
    // A day before the child joined, a holiday or a day without classes counts for nothing (see closedDays).
    const all = [...allMonthDays, ...allYearDays].map((d) => toDay(d.date)).sort();
    const closed = all.length ? await closedDays(tenantId, all[0], all[all.length - 1]) : () => false;
    const joinedOn = toDay((await Student.findOne({ tenantId: school, _id: student._id }).select("admissionDate").lean())!.admissionDate);
    const counts = (d: { classId: Types.ObjectId; date: Date }) => toDay(d.date) >= joinedOn && !closed(d.classId.toString(), toDay(d.date));
    const monthDays = allMonthDays.filter(counts);
    const yearDays = allYearDays.filter(counts);
    const statusIn = (d: { marks: { studentId: Types.ObjectId; status: AttendanceStatus }[] }) => d.marks.find((m) => m.studentId.equals(student._id))?.status ?? "present";
    const days = monthDays.map((d) => {
      const mark = d.marks.find((m) => m.studentId.equals(student._id));
      return { date: toDay(d.date), status: statusIn(d), reason: mark?.reason ?? null, ...(mark?.status === "half_day" && mark.periods ? { periods: mark.periods } : {}) };
    });
    return { month, days, monthTally: tally(days.map((d) => d.status)), year: tally(yearDays.map(statusIn)) };
  }
}
