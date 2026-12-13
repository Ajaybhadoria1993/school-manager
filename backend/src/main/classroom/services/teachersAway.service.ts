import { Types } from "mongoose";
import { indiaNow } from "../../../utils/clock";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { StaffLeave } from "../../attendance/models/StaffLeave";
import { classPostsOf } from "../../permissions/services/classPosts";
import { ClassTeacher } from "../../staff/models/ClassTeacher";
import { Teacher } from "../../staff/models/Teacher";
import { describeUnits } from "../../staff/services/classTeacher.service";
import { readDay } from "../../timetable/services/arrangement.service";
import { teachingOf } from "../../timetable/services/classTeaching";
import { unitKey } from "../../timetable/services/world";
import { minutesToClock } from "../../timetable/time";
import { sameUnit, teacherOfUser } from "./access";

export type AwayToday = "absent" | "leave" | "not_in";

/** A teacher of the class who is not here today, or has leave asked or approved for days to come. Never the leave's reason. */
export interface AwayTeacher {
  teacherId: string;
  name: string;
  subjects: string[];
  today: { status: AwayToday; periods: { period: number; start: string; end: string; subjectName: string; substitute: string | null }[] } | null;
  leaves: { fromDate: string; toDate: string; status: "pending" | "approved" }[];
}

export interface AwayClass {
  classId: string;
  sectionId: string | null;
  label: string;
  teachers: AwayTeacher[];
}

type Day = Awaited<ReturnType<typeof readDay>>;

/**
 * Whether a teacher is not here today: marked Absent or Leave, or on an approved leave; or, only on a day the school is marking its teachers,
 * not marked at all although a period of theirs in this class has begun (a helper or class teacher with no period of their own has the class all
 * day: its first period counts). A teacher with no login cannot check in, so an unmarked day says nothing about them.
 */
function statusToday(day: Day, teacherId: string, begun: boolean, canCheckIn: boolean): AwayToday | null {
  const mark = day.mark.get(teacherId);
  if (mark === "absent" || mark === "leave") return mark;
  if (mark === "present" || day.holiday) return null;
  if (day.leave.has(teacherId)) return "leave";
  const off = day.world.teachers.get(teacherId)?.offDays.includes(day.weekday);
  return canCheckIn && day.mark.size > 0 && begun && !off ? "not_in" : null;
}

/**
 * The teachers of my class who are away (2026-12-03): for a class teacher, a Mother teacher or a helper teacher, who of their class's
 * teachers is not here today (with the periods they had in it and who was put in), and who has leave asked or approved ahead.
 */
export class TeachersAwayService {
  static async get(tenantId: string, userId: string): Promise<AwayClass[]> {
    const me = await teacherOfUser(tenantId, userId);
    const posts = me ? await classPostsOf(tenantId, me._id) : [];
    const yearId = posts.length > 0 ? await AcademicYearService.activeYearId(tenantId) : null;
    if (!me || !yearId) return [];
    const school = new Types.ObjectId(tenantId);
    const now = indiaNow();
    const [day, described, heads, leaves, withLogin] = await Promise.all([
      readDay(tenantId, now.date, yearId),
      describeUnits(tenantId, posts.map((p) => ({ classId: p.classId, sectionId: p.sectionId, academicYearId: yearId }))),
      ClassTeacher.find({ tenantId: school, academicYearId: yearId }).select("classId sectionId teacherId helperTeacherId").lean(),
      StaffLeave.find({ tenantId: school, kind: "teacher", status: { $in: ["pending", "approved"] }, toDate: { $gte: now.date } })
        .select("teacherId fromDate toDate status")
        .sort({ fromDate: 1 })
        .lean(),
      Teacher.find({ tenantId: school, userId: { $ne: null } }).select("_id").lean(),
    ]);
    const signsIn = new Set(withLogin.map((t) => t._id.toString()));
    return described.map((d) => {
      const { classId, sectionId, label } = d.ref;
      const teaching = teachingOf(day.world, unitKey(classId, sectionId));
      const row = heads.find((h) => sameUnit(h, { classId, sectionId }));
      for (const id of [row?.teacherId, row?.helperTeacherId]) if (id && !teaching.has(id.toString())) teaching.set(id.toString(), new Set());
      teaching.delete(me._id.toString());

      const ofClass = day.usual.filter((l) => l.classId === classId && l.sectionId === sectionId);
      // A class writing an exam has no period to take over (its teachers away are still listed).
      const onExam = day.exams.has(classId);
      const holders = [row?.teacherId, row?.helperTeacherId].map((id) => id?.toString());

      const teachers = [...teaching].flatMap(([teacherId, subjects]): AwayTeacher[] => {
        const teacher = day.world.teachers.get(teacherId);
        if (!teacher?.isActive) return [];
        const lessons = ofClass.filter((l) => l.teacherId === teacherId);
        const expected = lessons.length > 0 ? lessons : holders.includes(teacherId) ? ofClass : [];
        const status = statusToday(day, teacherId, expected.some((l) => l.start <= now.minutes), signsIn.has(teacherId));
        const theirs = leaves.filter((l) => l.teacherId?.toString() === teacherId).map((l) => ({ fromDate: l.fromDate, toDate: l.toDate, status: l.status as "pending" | "approved" }));
        if (!status && theirs.length === 0) return [];
        const periods = (onExam ? [] : lessons).map((l) => {
          const put = day.subs.find((s) => s.classId.toString() === classId && (s.sectionId?.toString() ?? null) === sectionId && s.period === l.period && s.absentTeacherId.toString() === teacherId);
          return { period: l.period, start: minutesToClock(l.start), end: minutesToClock(l.end), subjectName: l.subjectName, substitute: (put && day.world.teachers.get(put.substituteTeacherId.toString())?.name) || null };
        });
        return [{ teacherId, name: teacher.name, subjects: [...subjects].sort((a, b) => a.localeCompare(b)), today: status ? { status, periods } : null, leaves: theirs }];
      });
      return { classId, sectionId, label, teachers: teachers.sort((a, b) => a.name.localeCompare(b.name)) };
    });
  }
}
