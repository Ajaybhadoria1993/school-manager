import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { indiaNow } from "../../../utils/clock";
import { TeacherAttendance } from "../../attendance/models/TeacherAttendance";
import { schoolDays } from "../../attendance/services/schoolDays";
import { SpecialDayService } from "../../timetable/services/specialDay.service";
import { StaffLeaveService } from "../../attendance/services/staffLeave.service";
import { rowFor } from "../../attendance/services/teacher.service";
import { classPostsOf } from "../../permissions/services/classPosts";
import { ClassTeacher } from "../../staff/models/ClassTeacher";
import { Teacher } from "../../staff/models/Teacher";
import { teachingOf } from "../../timetable/services/classTeaching";
import { unitKey } from "../../timetable/services/world";
import { AttendanceDay } from "../models/AttendanceDay";
import { StudentAttendanceService } from "../../attendance/services/student.service";
import type { UnitDayQuery, UnitQuery, UnitRangeQuery } from "../schemas/classroom.schemas";
import { NO_ACCESS, sameUnit, unitsAllowing } from "./access";
import { assertInYear, countOf } from "./attendance.service";
import { fromDay } from "./calendar.service";
import { childrenOf } from "./children";
import { sheetLeaves } from "./sheetLeaves";
import { myClassesOf, pickClass } from "./myClass.service";

/** A day to look back at: one of the running year, never one still to come. */
async function assertLookBack(tenantId: string, yearId: Types.ObjectId, date: string) {
  await assertInYear(tenantId, yearId, date);
  if (date > indiaNow().date) throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "date", message: "That day is still to come" }]);
}

/** My classes and the one asked for; refused when it is not mine. */
async function mineAndAsked(tenantId: string, userId: string, query: UnitQuery) {
  const mine = await myClassesOf(tenantId, userId);
  const here = mine ? pickClass(mine.classes, query) : undefined;
  if (!mine || !here) throw NO_ACCESS();
  return { mine, here };
}

/** Teaching a subject in the class gives the look; a post alone gives it while the school’s list for the post sees attendance. */
async function assertLooks(tenantId: string, mine: Awaited<ReturnType<typeof mineAndAsked>>["mine"], here: Awaited<ReturnType<typeof mineAndAsked>>["here"]) {
  if (here.subjects.length > 0) return;
  const sees = await unitsAllowing(tenantId, mine.teacher._id, "attendance.view");
  if (!sees.some((u) => sameUnit(u, here))) throw NO_ACCESS();
}

/**
 * What a teacher LOOKS at from My class (2026-12-03): who came in a class of theirs, and, for the class's own teachers, when the teachers of
 * the class came. Nothing is written here: attendance is still taken by the post (attendance.service.ts), and never a reason or a note is told.
 */
export class MyClassAttendanceService {
  /**
   * One of my classes on a day: each child's mark, or null where none was made (never "Present" by default, as on the sheet that takes it).
   * Teaching a subject there gives it; a post alone gives it while the school's list for the post sees attendance.
   */
  static async students(tenantId: string, userId: string, query: UnitDayQuery) {
    const { mine, here } = await mineAndAsked(tenantId, userId, query);
    await assertLooks(tenantId, mine, here);
    await assertLookBack(tenantId, mine.yearId, query.date);
    const school = new Types.ObjectId(tenantId);
    const [children, taken, [schoolDay]] = await Promise.all([
      childrenOf(tenantId, { classId: here.classId, sectionId: here.sectionId, yearId: mine.yearId }, query.date),
      AttendanceDay.findOne({ tenantId: school, classId: new Types.ObjectId(here.classId), sectionId: here.sectionId ? new Types.ObjectId(here.sectionId) : null, date: fromDay(query.date) })
        .select("marks partial")
        .lean(),
      schoolDays(tenantId, query.date, query.date),
    ]);
    const marks = new Map((taken?.marks ?? []).map((m) => [m.studentId.toString(), m.status]));
    // A child on leave says from which day to which and why (2026-12-06, the owner asked): the leave, not an absence's note, which is never told here.
    const leaves = await sheetLeaves(tenantId, children, query.date, false);
    const students = children.map((c) => {
      const status = marks.get(c.id) ?? null;
      const leave = leaves.of.get(c.id);
      return {
        id: c.id,
        name: c.name,
        admissionNumber: c.admissionNumber,
        rollNumber: c.rollNumber,
        status,
        ...(status === "leave" && leave?.status === "approved" ? { leave: { fromDate: leave.fromDate, toDate: leave.toDate, days: leave.days, reason: leave.reason } } : {}),
      };
    });
    const noClasses = (await SpecialDayService.noClasses(school, query.date))(here.classId);
    return {
      classId: here.classId,
      sectionId: here.sectionId,
      label: here.label,
      date: query.date,
      holiday: schoolDay?.holiday ? { title: schoolDay.holiday } : noClasses ? { title: noClasses } : null,
      ...(schoolDay && !schoolDay.working && !schoolDay.holiday ? { closed: true as const } : {}),
      // A day marked one child at a time is not a day that was taken.
      saved: !!taken && !taken.partial,
      counts: countOf(students.flatMap((c) => (c.status ? [c.status] : []))),
      total: students.length,
      students,
    };
  }

  /**
   * The class over some days (2026-12-06, the owner asked: the school and the other teachers of a class only look, and see which child came
   * when and when not): each child’s mark of every day the class was taken, and their tally. Only the marks: never a reason or a note.
   */
  static async register(tenantId: string, userId: string, query: UnitRangeQuery) {
    const { mine, here } = await mineAndAsked(tenantId, userId, query);
    await assertLooks(tenantId, mine, here);
    await assertLookBack(tenantId, mine.yearId, query.from);
    const to = query.to > indiaNow().date ? indiaNow().date : query.to;
    await assertLookBack(tenantId, mine.yearId, to);
    const register = await StudentAttendanceService.range(tenantId, { classId: here.classId, sectionId: here.sectionId ?? "none", from: query.from, to });
    return { ...register, students: register.students.map(({ records, ...child }) => ({ ...child, records: records.map(({ date, status }) => ({ date, status })) })) };
  }

  /** The teachers of a class I am the class teacher (or Mother teacher, or helper) of, on a day: when each came. Never myself. */
  static async teachers(tenantId: string, userId: string, query: UnitDayQuery) {
    const { mine, here } = await mineAndAsked(tenantId, userId, query);
    if (!here.post) throw NO_ACCESS();
    await assertLookBack(tenantId, mine.yearId, query.date);
    const school = new Types.ObjectId(tenantId);
    const unit = { classId: new Types.ObjectId(here.classId), sectionId: here.sectionId ? new Types.ObjectId(here.sectionId) : null };

    const teaching = teachingOf(mine.world, unitKey(here.classId, here.sectionId));
    const head = await ClassTeacher.findOne({ tenantId: school, academicYearId: mine.yearId, ...unit }).select("teacherId helperTeacherId").lean();
    for (const id of [head?.teacherId, head?.helperTeacherId]) if (id && !teaching.has(id.toString())) teaching.set(id.toString(), new Set());
    teaching.delete(mine.teacher._id.toString());
    const ids = [...teaching.keys()].map((id) => new Types.ObjectId(id));

    const [teachers, records, leaves, days, headPosts] = await Promise.all([
      Teacher.find({ tenantId: school, _id: { $in: ids }, isActive: true }).lean(),
      TeacherAttendance.find({ tenantId: school, teacherId: { $in: ids }, date: fromDay(query.date) }).lean(),
      StaffLeaveService.leaveDays(tenantId, "teacher", ids, query.date, query.date),
      schoolDays(tenantId, query.date, query.date),
      head?.teacherId ? classPostsOf(tenantId, head.teacherId) : [],
    ]);
    const byKey = new Map(records.map((r) => [`${r.teacherId.toString()}:${query.date}`, r]));
    const now = indiaNow();
    const postOf = (id: string) => {
      if (head?.teacherId?.toString() === id) return headPosts.find((p) => sameUnit(p, unit))?.post ?? "class_teacher";
      return head?.helperTeacherId?.toString() === id ? ("helper_teacher" as const) : null;
    };

    return {
      classId: here.classId,
      sectionId: here.sectionId,
      label: here.label,
      date: query.date,
      holiday: days[0]?.holiday ? { title: days[0].holiday } : null,
      teachers: teachers
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((t) => {
          const [record] = rowFor(t, days, byKey, now, leaves).records;
          const id = t._id.toString();
          return {
            teacherId: id,
            name: t.name,
            subjects: [...(teaching.get(id) ?? [])].sort((a, b) => a.localeCompare(b)),
            post: postOf(id),
            status: record.status,
            checkedInTime: record.checkedInTime,
            lateByMinutes: record.lateByMinutes,
          };
        }),
    };
  }
}
