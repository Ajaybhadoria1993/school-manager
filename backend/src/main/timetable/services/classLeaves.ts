import { Types } from "mongoose";
import { StaffLeave } from "../../attendance/models/StaffLeave";
import { TeacherAttendance } from "../../attendance/models/TeacherAttendance";
import { eachDay } from "../../attendance/services/schoolDays";
import { Substitution } from "../models/Substitution";
import { weekOfDate } from "../time";
import type { Unit } from "./unit";
import { unitKey, type World } from "./world";

/** A period of the class on one date whose teacher is on leave. */
export interface ClassLeavePeriod {
  date: string;
  period: number;
  subjectId: string;
  /** The teacher the timetable has there. */
  teacherId: string;
  /** Who is on leave: that teacher, or the one the period was given to for that date. */
  name: string;
  /** Who the school put in for them, or nobody yet. */
  substitute: string | null;
}

/** A teacher of the class who is on leave, from the first day to the last. */
export interface ClassLeaveSpan {
  teacherId: string;
  name: string;
  from: string;
  to: string;
}

export interface ClassLeaves {
  /** The dates the week the world was read for has them on. */
  periods: ClassLeavePeriod[];
  /** Every leave of the class's teachers, in any week. */
  spans: ClassLeaveSpan[];
}

const NONE: ClassLeaves = { periods: [], spans: [] };
const dayOf = (at: Date) => at.toISOString().slice(0, 10);
const nextDay = (day: string) => dayOf(new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000));

/**
 * The class's timetable while a teacher of it is on leave (2026-12-31, the owner: "approve ke baad class ke time table me us period par likha ho teacher on
 * leave"): an approved leave, or a day the school marked Leave. A day they came after all (marked present) is not one. The timetable itself is not changed.
 */
export async function classLeaves(tenantId: string, unit: Pick<Unit, "classId" | "sectionId" | "yearId">, world: World, range?: { from: string; to: string }): Promise<ClassLeaves> {
  const key = unitKey(unit.classId, unit.sectionId);
  const stored = world.timetables.get(key);
  if (stored?.status !== "published") return NONE;
  const allotments = world.allotments.get(key);
  const teacherOf = (l: { subjectId: string; teacherId: string | null }) => l.teacherId ?? allotments?.get(l.subjectId)?.teacherId ?? null;

  const school = new Types.ObjectId(tenantId);
  const inYear = { tenantId: school, academicYearId: unit.yearId };
  const between = range ? { date: { $gte: range.from, $lte: range.to } } : {};
  const subs = await Substitution.find({ ...inYear, classId: new Types.ObjectId(unit.classId), sectionId: unit.sectionId ? new Types.ObjectId(unit.sectionId) : null, ...between })
    .select("date period absentTeacherId substituteTeacherId planned")
    .lean();
  const own = new Set(stored.cells.flatMap((c) => c.lessons.flatMap((l) => teacherOf(l) ?? [])));
  const ids = [...new Set([...own, ...subs.filter((s) => s.planned).map((s) => s.substituteTeacherId.toString())])].map((id) => new Types.ObjectId(id));
  if (ids.length === 0) return NONE;

  const [leaves, marked] = await Promise.all([
    StaffLeave.find({ ...inYear, kind: "teacher", teacherId: { $in: ids }, status: "approved", ...(range ? { fromDate: { $lte: range.to }, toDate: { $gte: range.from } } : {}) })
      .select("teacherId fromDate toDate")
      .lean(),
    TeacherAttendance.find({ ...inYear, teacherId: { $in: ids }, mark: "leave", ...(range ? { date: { $gte: new Date(`${range.from}T00:00:00.000Z`), $lte: new Date(`${range.to}T00:00:00.000Z`) } } : {}) })
      .select("teacherId date")
      .lean(),
  ]);
  const away = new Map<string, Set<string>>();
  const add = (teacherId: Types.ObjectId, day: string) => {
    if (range && (day < range.from || day > range.to)) return;
    const id = teacherId.toString();
    away.set(id, (away.get(id) ?? new Set<string>()).add(day));
  };
  for (const l of leaves) for (const day of eachDay(l.fromDate, l.toDate)) add(l.teacherId!, day);
  if (away.size > 0) {
    const days = [...new Set([...away.values()].flatMap((d) => [...d]))].map((d) => new Date(`${d}T00:00:00.000Z`));
    const came = await TeacherAttendance.find({ ...inYear, teacherId: { $in: ids }, mark: "present", date: { $in: days } }).select("teacherId date").lean();
    for (const c of came) away.get(c.teacherId.toString())?.delete(dayOf(c.date));
  }
  for (const m of marked) add(m.teacherId, dayOf(m.date));

  const nameOf = (id: string) => world.teachers.get(id)?.name ?? "A teacher";
  const subOf = new Map(subs.map((s) => [`${s.date}:${s.period}:${s.absentTeacherId.toString()}`, s]));
  const periods: ClassLeavePeriod[] = [];
  for (const date of [...new Set([...away.values()].flatMap((d) => [...d]))].sort()) {
    if (weekOfDate(date) !== (stored.week ?? 1)) continue;
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay() || 7;
    for (const cell of stored.cells) {
      if (cell.day !== weekday) continue;
      for (const lesson of cell.lessons) {
        const teacherId = teacherOf(lesson);
        if (!teacherId) continue;
        const sub = subOf.get(`${date}:${cell.period}:${teacherId}`);
        // Given to another teacher for that date: the period is theirs, so it is their leave that counts.
        const taker = sub?.planned ? sub.substituteTeacherId.toString() : teacherId;
        if (!away.get(taker)?.has(date)) continue;
        periods.push({ date, period: cell.period, subjectId: lesson.subjectId, teacherId, name: nameOf(taker), substitute: sub && !sub.planned ? nameOf(sub.substituteTeacherId.toString()) : null });
      }
    }
  }
  periods.sort((a, b) => a.date.localeCompare(b.date) || a.period - b.period);

  const spans: ClassLeaveSpan[] = [];
  for (const [teacherId, days] of away) {
    if (!own.has(teacherId)) continue;
    let last: ClassLeaveSpan | null = null;
    for (const day of [...days].sort()) {
      if (last && nextDay(last.to) === day) last.to = day;
      else spans.push((last = { teacherId, name: nameOf(teacherId), from: day, to: day }));
    }
  }
  spans.sort((a, b) => a.from.localeCompare(b.from) || a.name.localeCompare(b.name));
  return { periods, spans };
}
