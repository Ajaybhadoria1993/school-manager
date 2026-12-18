import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { indiaNow } from "../../../utils/clock";
import { TeacherAttendance } from "../../attendance/models/TeacherAttendance";
import { StaffLeave } from "../../attendance/models/StaffLeave";
import { Notify } from "../../notifications/services/events";
import { ClassTeacher } from "../../staff/models/ClassTeacher";
import { Teacher } from "../../staff/models/Teacher";
import { AttendanceCover } from "../../timetable/models/AttendanceCover";
import { resolveUnit, shownName } from "../../timetable/services/unit";
import { User } from "../../users/models/User";
import type { AttendanceAccessInput, AttendanceAccessQuery } from "../schemas/classroom.schemas";
import { teacherOfUser, type Caller } from "./access";
import { assertInYear } from "./attendance.service";
import { fromDay } from "./calendar.service";
import { daysFrom, givenOn, MAX_ACCESS_DAYS, mayHandOver, plusDays, runFrom, whereOf, type AttendanceGivenDto } from "./handOver";

export interface AttendanceAccessDto {
  classId: string;
  sectionId: string | null;
  label: string;
  date: string;
  classTeacher: { id: string; name: string } | null;
  given: AttendanceGivenDto | null;
  /** Who can be chosen: the teachers who can sign in and are not away that day, never the class teacher. */
  teachers: { id: string; name: string }[];
}

const invalid = (path: string, message: string) => ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path, message }]);

/** The teachers of the school who are away on any of these days: marked Absent or Leave, or on an approved leave. */
async function awayBetween(school: Types.ObjectId, from: string, to: string): Promise<Set<string>> {
  const [marks, leaves] = await Promise.all([
    TeacherAttendance.find({ tenantId: school, date: { $gte: fromDay(from), $lte: fromDay(to) }, mark: { $in: ["absent", "leave"] } }).select("teacherId").lean(),
    StaffLeave.find({ tenantId: school, kind: "teacher", status: "approved", fromDate: { $lte: to }, toDate: { $gte: from } }).select("teacherId").lean(),
  ]);
  return new Set([...marks, ...leaves].flatMap((r) => (r.teacherId ? [r.teacherId.toString()] : [])));
}

/**
 * The class teacher hands the class's attendance to another teacher, and so does the school (2026-12-18, owner: "kisi din class teacher nahi aaya to
 * class teacher kisi aur ko access de de, wo jise chune; aur admin bhi permission de de"). It is the same record the arrangement of an away class
 * teacher makes (`AttendanceCover`: one teacher per class and day, who takes that day's sheet and nothing else of the class), with no need to mark
 * anybody away or for the teacher to have a period there. The class teacher keeps taking it too.
 */
export class AttendanceAccessService {
  /** The caller's class (404 for another school's), allowed. */
  private static async unitFor(tenantId: string, caller: Caller, classId: string, sectionId: string | null) {
    const unit = await resolveUnit(tenantId, classId, sectionId);
    if (!(await mayHandOver(tenantId, caller, unit))) {
      throw ApiError.forbidden("Only the class teacher of this class or the school gives its attendance to another teacher.", "NOT_CLASS_TEACHER");
    }
    return unit;
  }

  static async get(tenantId: string, caller: Caller, query: AttendanceAccessQuery): Promise<AttendanceAccessDto> {
    const unit = await AttendanceAccessService.unitFor(tenantId, caller, query.classId, query.sectionId === "none" ? null : query.sectionId);
    return AttendanceAccessService.view(tenantId, unit, query.date);
  }

  private static async view(tenantId: string, unit: Awaited<ReturnType<typeof resolveUnit>>, date: string): Promise<AttendanceAccessDto> {
    const school = new Types.ObjectId(tenantId);
    const [head, given, away, label] = await Promise.all([
      ClassTeacher.findOne({ ...whereOf(tenantId, unit), academicYearId: unit.yearId }).select("teacherId").lean(),
      givenOn(tenantId, unit, date),
      awayBetween(school, date, date),
      shownName(tenantId, unit),
    ]);
    const teachers = await Teacher.find({ tenantId: school, isActive: true }).select("name userId").lean();
    const headTeacher = head ? teachers.find((t) => t._id.equals(head.teacherId)) : undefined;
    return {
      classId: unit.classId,
      sectionId: unit.sectionId,
      label,
      date,
      classTeacher: headTeacher ? { id: headTeacher._id.toString(), name: headTeacher.name } : null,
      given,
      teachers: teachers
        .filter((t) => t.userId && !headTeacher?._id.equals(t._id) && !away.has(t._id.toString()))
        .map((t) => ({ id: t._id.toString(), name: t.name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    };
  }

  /** Hands the attendance of `date` (to `toDate`) to a teacher; `teacherId` null takes it back from `date` on. */
  static async set(tenantId: string, caller: Caller, input: AttendanceAccessInput): Promise<AttendanceAccessDto> {
    const unit = await AttendanceAccessService.unitFor(tenantId, caller, input.classId, input.sectionId);
    const today = indiaNow().date;
    if (input.date < today) throw invalid("date", "Choose today or a day to come");
    const to = input.toDate ?? input.date;
    if (to < input.date) throw invalid("toDate", "The last day cannot be before the first day");
    if (to > plusDays(input.date, MAX_ACCESS_DAYS - 1)) throw invalid("toDate", `Up to ${MAX_ACCESS_DAYS} days at a time`);
    await assertInYear(tenantId, unit.yearId, input.date);
    await assertInYear(tenantId, unit.yearId, to);

    const school = new Types.ObjectId(tenantId);
    const where = whereOf(tenantId, unit);
    const head = await ClassTeacher.findOne({ ...where, academicYearId: unit.yearId }).select("teacherId").lean();
    // With no last day, taking it back ends the whole run that starts at `date`.
    const run = input.teacherId === null && !input.toDate ? await runFrom(tenantId, unit, input.date) : [];
    const dates = run.length > 0 ? run.map((r) => r.date) : daysFrom(input.date, to);

    if (input.teacherId !== null) {
      const chosen = await Teacher.findOne({ tenantId: school, _id: input.teacherId, isActive: true }).select("name userId").lean();
      if (!chosen) throw ApiError.notFound("Teacher not found", "TEACHER_NOT_FOUND");
      if (head && chosen._id.equals(head.teacherId)) throw ApiError.conflict(`${chosen.name} is the class teacher of this class.`, "ALREADY_THEIRS");
      if (!chosen.userId) throw ApiError.conflict(`${chosen.name} has no login, so they cannot take the attendance.`, "TEACHER_NOT_AVAILABLE");
      if ((await awayBetween(school, input.date, to)).has(chosen._id.toString())) {
        throw ApiError.conflict(`${chosen.name} is absent or on leave ${to === input.date ? "that day" : "on one of those days"}.`, "TEACHER_NOT_AVAILABLE");
      }
    }

    const before = await AttendanceCover.find({ ...where, date: { $in: dates } }).select("date coverTeacherId").lean();
    if (input.teacherId === null) {
      await AttendanceCover.deleteMany({ ...where, date: { $in: dates } });
    } else {
      const user = await User.findById(caller.userId).select("name").lean();
      const set = {
        coverTeacherId: new Types.ObjectId(input.teacherId),
        absentTeacherId: head?.teacherId ?? null,
        givenBy: { name: user?.name ?? "The school", role: caller.role },
      };
      await Promise.all(dates.map((date) => AttendanceCover.updateOne({ ...where, date }, { $set: set, $setOnInsert: { academicYearId: unit.yearId } }, { upsert: true })));
    }

    const label = await shownName(tenantId, unit);
    const absent = head ? await Teacher.findOne({ tenantId: school, _id: head.teacherId }).select("name").lean() : null;
    const tell = (change: "added" | "removed", teacherId: string, days: string[]) => {
      const first = days[0];
      const last = days[days.length - 1];
      Notify.attendanceCover(tenantId, caller.userId, change, {
        teacherId,
        date: first,
        till: last === first ? null : last,
        today: first === today,
        unit: { classId: unit.classId, sectionId: unit.sectionId, label },
        absentName: absent?.name ?? null,
      });
    };
    // Whoever had some of these days and has them no more hears which; the teacher chosen hears once, unless they had them all already.
    const lost = new Map<string, string[]>();
    for (const row of before.sort((a, b) => a.date.localeCompare(b.date))) {
      const id = row.coverTeacherId.toString();
      if (id !== input.teacherId) lost.set(id, [...(lost.get(id) ?? []), row.date]);
    }
    for (const [teacherId, days] of lost) tell("removed", teacherId, days);
    const added = input.teacherId !== null && before.filter((r) => r.coverTeacherId.toString() === input.teacherId).length < dates.length;
    if (added) tell("added", input.teacherId!, dates);

    // The other of the two hears it: the school when the class teacher did it, the class teacher when the school did.
    const own = caller.role === "teacher" ? await teacherOfUser(tenantId, caller.userId) : null;
    const byName = own && head && own._id.equals(head.teacherId) ? own.name : null;
    const others = async (change: "added" | "removed", teacherId: string, days: string[]) => {
      const teacher = await Teacher.findOne({ tenantId: school, _id: teacherId }).select("name").lean();
      const first = days[0];
      const last = days[days.length - 1];
      Notify.attendanceHanded(tenantId, caller.userId, change, {
        byName,
        classTeacherId: head ? head.teacherId.toString() : null,
        teacherName: teacher?.name ?? "a teacher",
        date: first,
        till: last === first ? null : last,
        today: first === today,
        unit: { classId: unit.classId, sectionId: unit.sectionId, label },
      });
    };
    if (added) await others("added", input.teacherId!, dates);
    if (input.teacherId === null) for (const [teacherId, days] of lost) await others("removed", teacherId, days);

    return AttendanceAccessService.view(tenantId, unit, input.date);
  }
}
