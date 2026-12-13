import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { Department } from "../../academics/models/Department";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { DAYS } from "../constants";
import { TeacherTiming } from "../models/TeacherTiming";
import type { TeacherTimingInput } from "../schemas/timetable.schemas";
import { minutesToClock } from "../time";
import { loadRules } from "./schedule.service";
import { FUTURE_CLASS, resolveSchedule, type ScheduleRule } from "./scheduleRules";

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
  }[];
}

/** The day of a class (or, for `FUTURE_CLASS`, the school's own) on a weekday, first row to last. */
function daySpan(rules: readonly ScheduleRule[], classId: string, weekday: number): Span | null {
  const schedule = resolveSchedule(rules, classId, weekday);
  return schedule ? { start: schedule.slots[0].start, end: schedule.slots[schedule.slots.length - 1].end } : null;
}
const schoolSpan = (rules: readonly ScheduleRule[], weekday: number) => daySpan(rules, FUTURE_CLASS, weekday);
const covering = (spans: readonly Span[]): Span => ({ start: Math.min(...spans.map((s) => s.start)), end: Math.max(...spans.map((s) => s.end)) });

const clockSpan = (span: Span) => ({ start: minutesToClock(span.start), end: minutesToClock(span.end) });

export class TeacherTimingService {
  static async get(tenantId: string): Promise<TeacherTimingsDto> {
    const school = asId(tenantId);
    const [rules, departments, own, classes] = await Promise.all([
      loadRules(tenantId),
      Department.find({ tenantId: school, status: { $ne: "inactive" } }).sort({ createdAt: 1 }).select("name").lean(),
      TeacherTiming.find({ tenantId: school }).lean(),
      SchoolClass.find({ tenantId: school, status: { $ne: "inactive" } }).select("departmentId").lean(),
    ]);
    const spans = DAYS.flatMap((day) => {
      const span = schoolSpan(rules, day);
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
    await TeacherTiming.updateOne({ tenantId: asId(tenantId), departmentId: asId(departmentId) }, { $set: { start: input.start, end: input.end, days: input.days } }, { upsert: true });
    return this.get(tenantId);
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
    const classes = await SchoolClass.find({ tenantId: school, _id: { $in: classIds.map(asId) } }).select("departmentId").lean();
    const departments = [...new Set(classes.map((c) => c.departmentId?.toString() ?? null))];
    const ownOf = new Map(own.map((o) => [o.departmentId.toString(), o]));
    return (weekday) => {
      const theirs = departments.map((id) => {
        const timing = id ? ownOf.get(id) : undefined;
        return timing?.days.includes(weekday) ? { own: true, span: { start: timing.start, end: timing.end } } : { own: false, span: schoolSpan(rules, weekday) };
      });
      if (!theirs.some((t) => t.own)) return null;
      return covering(theirs.flatMap((t) => (t.span ? [t.span] : [])));
    };
  }
}
