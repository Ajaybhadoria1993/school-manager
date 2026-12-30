import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { Department } from "../../academics/models/Department";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { DAYS, TIMETABLE_WEEKS } from "../constants";
import { TeacherTiming } from "../models/TeacherTiming";
import type { TeacherTimingInput } from "../schemas/timetable.schemas";
import { clock12, clockToMinutes, dayRange, minutesToClock } from "../time";
import { loadRules } from "./schedule.service";
import { FUTURE_CLASS, resolveSchedule, schoolSpan, type ScheduleRule } from "./scheduleRules";
import { loadWorld, shownLabelOf, unitDays } from "./world";

const asId = (id: string) => new Types.ObjectId(id);

/** From when to when, in minutes after midnight. */
export interface Span {
  start: number;
  end: number;
}

export interface TeacherTimingsDto {
  /** The school's usual day, which every department's teachers keep unless given their own; null when the school has no timing. */
  school: { start: string; end: string } | null;
  /** The days the school has. */
  days: number[];
  departments: {
    departmentId: string;
    name: string;
    classCount: number;
    timing: { start: string; end: string; days: number[] } | null;
    /** When its classes are at school each day (the earliest start and the latest end of them): the window warns against it. */
    classHours: { day: number; start: string; end: string }[];
    /**
     * Each day's first and last LESSON of the department's classes with a teacher (2026-12-24): who has it, in which class, and when. A teacher's
     * coming time may not be after the first, nor the leaving time before the last.
     */
    lessonHours: LessonHours[];
  }[];
}

export interface LessonHours {
  day: number;
  /** `week`: the week (2 to 4) whose own timetable has that lesson; null for Week 1 (and the weeks that follow it). */
  first: { teacher: string; label: string; start: string; end: string; week: number | null };
  last: { teacher: string; label: string; start: string; end: string; week: number | null };
}

/** The day of a class on a weekday, first row to last. */
function daySpan(rules: readonly ScheduleRule[], classId: string, weekday: number): Span | null {
  const schedule = resolveSchedule(rules, classId, weekday);
  return schedule ? { start: schedule.slots[0].start, end: schedule.slots[schedule.slots.length - 1].end } : null;
}
const covering = (spans: readonly Span[]): Span => ({ start: Math.min(...spans.map((s) => s.start)), end: Math.max(...spans.map((s) => s.end)) });

const clockSpan = (span: Span) => ({ start: minutesToClock(span.start), end: minutesToClock(span.end) });

type Hour = Span & { teacher: string; label: string; week: number | null };

/**
 * The first and the last lesson with a teacher, each day, in the classes of each department (the timetables of the running year). Every week counts
 * (2026-12-25, the owner: "check mein chaaron hafte dekho"): Week 1 and each week with a timetable of its own. A teacher who has left is not counted.
 */
async function lessonHoursOf(tenantId: string, classDepartment: Map<string, string>): Promise<Map<string, LessonHours[]>> {
  const found = new Map<string, Map<number, { first: Hour; last: Hour }>>();
  const yearId = await AcademicYearService.activeYearId(tenantId);
  if (!yearId) return new Map();
  for (const week of TIMETABLE_WEEKS) {
    const world = await loadWorld(tenantId, yearId, { week });
    for (const [key, timetable] of world.timetables) {
      if (week > 1 && !timetable.ownWeeks?.includes(week)) continue;
      const department = classDepartment.get(timetable.classId);
      if (!department) continue;
      const periods = new Map(unitDays(world, timetable.classId).map((d) => [d.day, new Map(d.periods.map((p) => [p.period, p]))]));
      const label = shownLabelOf(world, timetable.classId, timetable.sectionId);
      for (const cell of timetable.cells) {
        const span = periods.get(cell.day)?.get(cell.period);
        if (!span) continue;
        for (const lesson of cell.lessons) {
          const teacherId = lesson.teacherId ?? world.allotments.get(key)?.get(lesson.subjectId)?.teacherId ?? null;
          const teacher = teacherId ? world.teachers.get(teacherId) : undefined;
          if (!teacher || !teacher.isActive) continue;
          const days = found.get(department) ?? new Map();
          found.set(department, days);
          const here = days.get(cell.day);
          const row = { start: span.start, end: span.end, teacher: teacher.name, label, week: week > 1 ? week : null };
          if (!here) days.set(cell.day, { first: row, last: row });
          else {
            if (row.start < here.first.start) here.first = row;
            if (row.end > here.last.end) here.last = row;
          }
        }
      }
    }
  }
  const text = (r: Hour) => ({ teacher: r.teacher, label: r.label, start: minutesToClock(r.start), end: minutesToClock(r.end), week: r.week });
  return new Map([...found].map(([department, days]) => [department, [...days].sort(([a], [b]) => a - b).map(([day, v]) => ({ day, first: text(v.first), last: text(v.last) }))]));
}

export class TeacherTimingService {
  static async get(tenantId: string): Promise<TeacherTimingsDto> {
    const school = asId(tenantId);
    const [rules, departments, own, classes] = await Promise.all([
      loadRules(tenantId),
      Department.find({ tenantId: school, status: { $ne: "inactive" } }).sort({ createdAt: 1 }).select("name").lean(),
      TeacherTiming.find({ tenantId: school }).lean(),
      SchoolClass.find({ tenantId: school, status: { $ne: "inactive" } }).select("departmentId").lean(),
    ]);
    // The days of the school's own timing; each ends with its last class (2026-12-29).
    const spans = DAYS.flatMap((day) => {
      const span = resolveSchedule(rules, FUTURE_CLASS, day) ? schoolSpan(rules, classes.map((c) => c._id.toString()), day) : null;
      return span ? [{ day, span }] : [];
    });
    // The usual day: the span most days of the week have (a short Saturday is not it).
    const counted = new Map<string, { span: Span; n: number }>();
    for (const { span } of spans) {
      const key = `${span.start}-${span.end}`;
      counted.set(key, { span, n: (counted.get(key)?.n ?? 0) + 1 });
    }
    const usual = [...counted.values()].sort((a, b) => b.n - a.n)[0]?.span;
    const ownOf = new Map(own.map((o) => [o.departmentId.toString(), o]));
    const lessons = await lessonHoursOf(tenantId, new Map(classes.flatMap((c) => (c.departmentId ? [[c._id.toString(), c.departmentId.toString()] as [string, string]] : []))));
    return {
      school: usual ? clockSpan(usual) : null,
      days: spans.map((s) => s.day),
      departments: departments.map((d) => {
        const mine = ownOf.get(d._id.toString());
        const here = classes.filter((c) => c.departmentId?.toString() === d._id.toString());
        return {
          departmentId: d._id.toString(),
          name: d.name,
          classCount: here.length,
          timing: mine ? { ...clockSpan(mine), days: mine.days } : null,
          lessonHours: lessons.get(d._id.toString()) ?? [],
          classHours: DAYS.flatMap((day) => {
            const theirs = here.flatMap((c) => daySpan(rules, c._id.toString(), day) ?? []);
            return theirs.length > 0 ? [{ day, ...clockSpan(covering(theirs)) }] : [];
          }),
        };
      }),
    };
  }

  static async exists(tenantId: string, departmentId: string): Promise<void> {
    const found = await Department.exists({ _id: asId(departmentId), tenantId: asId(tenantId) });
    if (!found) throw ApiError.notFound("This department is not on the school's list any more", "DEPARTMENT_NOT_FOUND");
  }

  static async save(tenantId: string, departmentId: string, input: TeacherTimingInput): Promise<TeacherTimingsDto> {
    // A teacher is not sent home before a lesson of theirs, nor made to come after one (2026-12-24, owner): the first such lesson is told. Since
    // 2026-12-25 (the owner: "checkbox ho ki change karna hi hai, to phir ho jaye, bas accidentally click na ho") `anyway` keeps the time all the same.
    const mine = (await this.get(tenantId)).departments.find((d) => d.departmentId === departmentId);
    // Every day it happens is told at once (2026-12-25, owner: "Monday" alone sent the head round six times, one weekday each).
    const hoursIn = (input.anyway ? [] : (mine?.lessonHours ?? [])).filter((h) => input.days.includes(h.day));
    const early = hoursIn.filter((h) => input.start > clockToMinutes(h.first.start)!).map((h) => ({ day: h.day, lesson: h.first }));
    if (early.length > 0) throw this.lessonError(early, "comes", input.start);
    const late = hoursIn.filter((h) => input.end < clockToMinutes(h.last.end)!).map((h) => ({ day: h.day, lesson: h.last }));
    if (late.length > 0) throw this.lessonError(late, "leaves", input.end);
    await TeacherTiming.updateOne({ tenantId: asId(tenantId), departmentId: asId(departmentId) }, { $set: { start: input.start, end: input.end, days: input.days } }, { upsert: true });
    return this.get(tenantId);
  }

  /**
   * "Gita Sharma has Class 1 till 12:45 PM on Monday to Saturday: set the leaving time after 12:45 PM, or take those periods out of the timetable":
   * the same teacher, class and time said once with its days; several such are joined with "; "; the limit is the latest (or the earliest).
   */
  private static lessonError(found: { day: number; lesson: LessonHours["first"] }[], what: "comes" | "leaves", typed: number): ApiError {
    const time = (c: string) => clockToMinutes(c)!;
    const groups = new Map<string, { lesson: LessonHours["first"]; days: number[] }>();
    for (const { day, lesson } of found) {
      const clock = what === "leaves" ? lesson.end : lesson.start;
      const key = `${lesson.teacher}|${lesson.label}|${clock}|${lesson.week ?? 1}`;
      const group = groups.get(key) ?? { lesson, days: [] };
      group.days.push(day);
      groups.set(key, group);
    }
    const parts = [...groups.values()].map(({ lesson, days }) => {
      const at = clock12(time(what === "leaves" ? lesson.end : lesson.start));
      return `${lesson.teacher} has ${lesson.label} ${what === "leaves" ? "till" : "from"} ${at} on ${dayRange(days)}${lesson.week ? ` in Week ${lesson.week}` : ""}`;
    });
    const limits = found.map(({ lesson }) => time(what === "leaves" ? lesson.end : lesson.start));
    const at = clock12(what === "leaves" ? Math.max(...limits) : Math.min(...limits));
    const those = found.length === 1 ? "that period" : "those periods";
    const message =
      what === "leaves"
        ? `${parts.join("; ")}: set the leaving time after ${at}, or take ${those} out of the timetable`
        : `${parts.join("; ")}: set the coming time before ${at}, or take ${those} out of the timetable`;
    return ApiError.conflict(message, "TEACHER_HAS_LESSONS", [{ path: what === "leaves" ? "end" : "start", message, teacher: found[0].lesson.teacher, typed }]);
  }

  static async remove(tenantId: string, departmentId: string): Promise<TeacherTimingsDto> {
    await TeacherTiming.deleteOne({ tenantId: asId(tenantId), departmentId: asId(departmentId) });
    return this.get(tenantId);
  }

  /**
   * The hours of a teacher on each weekday, from the departments of the classes they have (`classIds`): the earliest coming and the latest
   * leaving of them, a department (or a class) without its own counting as the school's day. Null: nothing of theirs differs, so the school's day
   * stands as it is.
   */
  static async hoursOf(tenantId: string, rules: readonly ScheduleRule[], classIds: readonly string[]): Promise<(weekday: number) => Span | null> {
    const school = asId(tenantId);
    const own = await TeacherTiming.find({ tenantId: school }).lean();
    if (own.length === 0 || classIds.length === 0) return () => null;
    const all = await SchoolClass.find({ tenantId: school }).select("departmentId status").lean();
    const classes = all.filter((c) => classIds.includes(c._id.toString()));
    const active = all.filter((c) => c.status !== "inactive").map((c) => c._id.toString());
    const departments = [...new Set(classes.map((c) => c.departmentId?.toString() ?? null))];
    const ownOf = new Map(own.map((o) => [o.departmentId.toString(), o]));
    return (weekday) => {
      const theirs = departments.map((id) => {
        const timing = id ? ownOf.get(id) : undefined;
        return timing?.days.includes(weekday) ? { own: true, span: { start: timing.start, end: timing.end } } : { own: false, span: schoolSpan(rules, active, weekday) };
      });
      if (!theirs.some((t) => t.own)) return null;
      return covering(theirs.flatMap((t) => (t.span ? [t.span] : [])));
    };
  }
}
