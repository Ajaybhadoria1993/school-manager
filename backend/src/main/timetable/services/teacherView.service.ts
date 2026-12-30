import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { Teacher } from "../../staff/models/Teacher";
import { ClassTeacherService } from "../../staff/services/classTeacher.service";
import type { Actor } from "../../staff/services/leaders.service";
import { LeaveSides } from "../../staff/services/leaveSides.service";
import { TeacherService } from "../../staff/services/teacher.service";
import { Allotment } from "../../subjects/models/Allotment";
import { openYearIds } from "../../subjects/services/subject.service";
import { Substitution } from "../models/Substitution";
import { Timetable } from "../models/Timetable";
import type { ReplaceTeacherBody } from "../schemas/timetable.schemas";
import { weekOfDate, minutesToClock } from "../time";
import { analyse, type AllotmentInfo, type CellIn } from "./checker";
import { busyFrom, labelOf, loadWorld, unitDays, type StoredTimetable, type World } from "./world";
import { indiaNow } from "../../../utils/clock";

export interface TeacherWeek {
  teacher: { id: string; name: string; isActive: boolean; offDays: number[]; maxPerDay: number | null; maxPerWeek: number | null };
  /** Every lesson the teacher has this year, by day and time. A draft timetable's lessons are marked (`published` false). */
  lessons: {
    day: number;
    period: number;
    start: string;
    end: string;
    classId: string;
    sectionId: string | null;
    label: string;
    subjectId: string;
    subjectName: string;
    room: string | null;
    published: boolean;
  }[];
  /** What they were given (class, subject, periods a week), whether or not it is in a timetable yet. */
  teaches: { classId: string; sectionId: string | null; label: string; subjectId: string; subjectName: string; periodsPerWeek: number }[];
  perDay: Record<string, number>;
  week: number;
  /** The rows of the teacher's timetable (2026-12-26): every period of the classes they teach, by its time (classes on one timing share a
   * row), and the days those classes come. */
  times: { start: string; end: string; periods: number[] }[];
  days: number[];
  /** The week of the month shown (1 to 4), and the one today is in (null in a year that is over). */
  shownWeek: number;
  currentWeek: number | null;
  /**
   * The periods given to them for a date only, today and the days to come (2026-12-26, the owner: "chuni hui dates grid par us week ke box par
   * dikhein"): the page puts each on its box in the week tab of its date.
   */
  oneDays: { id: string; date: string; day: number; period: number; start: string; end: string; classId: string; sectionId: string | null; label: string; subjectName: string; absentName: string }[];
}

export class TeacherTimetableService {
  /** A teacher's week across every class. A teacher sees only what is published; the people who make the timetables (`drafts`) see drafts too. */
  static async get(tenantId: string, drafts: boolean, teacherId: string, week?: number): Promise<TeacherWeek> {
    const teacher = await Teacher.findOne({ _id: teacherId, tenantId }).lean();
    if (!teacher) throw ApiError.notFound("Teacher not found", "TEACHER_NOT_FOUND");
    const year = await AcademicYearService.shownYear(tenantId);
    const dto: TeacherWeek["teacher"] = { id: teacherId, name: teacher.name, isActive: teacher.isActive, offDays: [...(teacher.offDays ?? [])].sort((a, b) => a - b), maxPerDay: teacher.maxPeriodsPerDay ?? null, maxPerWeek: teacher.maxPeriodsPerWeek ?? null };
    if (!year) return { teacher: dto, lessons: [], teaches: [], perDay: {}, week: 0, times: [], days: [], shownWeek: week ?? 1, currentWeek: null, oneDays: [] };

    // The page says "this week" (2026-12-19): the timetables of the week today is in. A year that is over is shown as its Week 1.
    // 2026-12-26: Week 1 to 4 can be asked for (the tabs above the teacher's timetable).
    const currentWeek = year.status === "active" ? weekOfDate(indiaNow().date) : null;
    const shownWeek = week ?? currentWeek ?? 1;
    const world = await loadWorld(tenantId, year._id, { week: shownWeek });
    const lessons: TeacherWeek["lessons"] = [];
    for (const [key, timetable] of world.timetables) {
      if (!drafts && timetable.status !== "published") continue;
      const periods = new Map(unitDays(world, timetable.classId).map((d) => [d.day, new Map(d.periods.map((p) => [p.period, p]))]));
      const allotments = world.allotments.get(key);
      for (const cell of timetable.cells) {
        const span = periods.get(cell.day)?.get(cell.period);
        if (!span) continue;
        for (const lesson of cell.lessons) {
          if ((lesson.teacherId ?? allotments?.get(lesson.subjectId)?.teacherId ?? null) !== teacherId) continue;
          lessons.push({
            day: cell.day,
            period: cell.period,
            start: minutesToClock(span.start),
            end: minutesToClock(span.end),
            classId: timetable.classId,
            sectionId: timetable.sectionId,
            label: labelOf(world, timetable.classId, timetable.sectionId),
            subjectId: lesson.subjectId,
            subjectName: world.subjects.get(lesson.subjectId)?.name ?? "A subject",
            room: lesson.room,
            published: timetable.status === "published",
          });
        }
      }
    }
    lessons.sort((a, b) => a.day - b.day || a.start.localeCompare(b.start));

    const teaches: TeacherWeek["teaches"] = [];
    for (const [key, subjects] of world.allotments) {
      const [classId, section] = key.split(":");
      for (const a of subjects.values()) {
        if (a.teacherId !== teacherId) continue;
        const sectionId = section === "-" ? null : section;
        teaches.push({ classId, sectionId, label: labelOf(world, classId, sectionId), subjectId: a.subjectId, subjectName: a.subjectName, periodsPerWeek: a.periodsPerWeek });
      }
    }
    teaches.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: "base" }));

    const oneDays: TeacherWeek["oneDays"] = [];
    const given = await Substitution.find({ tenantId: new Types.ObjectId(tenantId), academicYearId: year._id, planned: true, substituteTeacherId: new Types.ObjectId(teacherId), date: { $gte: indiaNow().date } }).sort({ date: 1, period: 1 }).lean();
    for (const g of given) {
      const classId = g.classId.toString();
      const sectionId = g.sectionId?.toString() ?? null;
      const day = new Date(`${g.date}T00:00:00Z`).getUTCDay() || 7;
      const span = unitDays(world, classId).find((d) => d.day === day)?.periods.find((x) => x.period === g.period);
      if (!span) continue;
      oneDays.push({
        id: g._id.toString(),
        date: g.date,
        day,
        period: g.period,
        start: minutesToClock(span.start),
        end: minutesToClock(span.end),
        classId,
        sectionId,
        label: labelOf(world, classId, sectionId),
        subjectName: world.subjects.get(g.subjectId.toString())?.name ?? "A subject",
        absentName: world.teachers.get(g.absentTeacherId.toString())?.name ?? "the teacher",
      });
    }

    const perDay: Record<string, number> = {};
    for (const l of lessons) perDay[String(l.day)] = (perDay[String(l.day)] ?? 0) + 1;

    // The rows: the periods of each class they teach or have a lesson in, one row for each time.
    const rows = new Map<string, { start: number; end: number; periods: Set<number> }>();
    const days = new Set<number>(lessons.map((l) => l.day));
    for (const classId of new Set([...teaches.map((t) => t.classId), ...lessons.map((l) => l.classId), ...oneDays.map((o) => o.classId)])) {
      for (const d of unitDays(world, classId)) {
        days.add(d.day);
        for (const p of d.periods) {
          const key = `${p.start}-${p.end}`;
          const row = rows.get(key) ?? { start: p.start, end: p.end, periods: new Set<number>() };
          row.periods.add(p.period);
          rows.set(key, row);
        }
      }
    }
    const times = [...rows.values()]
      .sort((a, b) => a.start - b.start || a.end - b.end)
      .map((r) => ({ start: minutesToClock(r.start), end: minutesToClock(r.end), periods: [...r.periods].sort((a, b) => a - b) }));
    return { teacher: dto, lessons, teaches, perDay, week: lessons.length, times, days: [...days].sort((a, b) => a - b), shownWeek, currentWeek, oneDays };
  }

  /**
   * Gives everything one teacher has (their classes' subjects, and the lessons that name them) to another, for a teacher who has left or
   * is away for good. Checked first: the new teacher must be free (and come) at every period they would take over; if not, nothing is
   * changed and the first clash is said. `deactivate` also makes the old teacher inactive.
   */
  static async replace(tenantId: string, teacherId: string, input: ReplaceTeacherBody, actor: Actor): Promise<{ allotments: number; lessons: number }> {
    if (input.withTeacherId === teacherId) {
      throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "withTeacherId", message: "Choose another teacher" }]);
    }
    const school = new Types.ObjectId(tenantId);
    const replacement = await Teacher.findOne({ _id: input.withTeacherId, tenantId: school }).select("name isActive").lean();
    if (!replacement) throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "withTeacherId", message: "Choose a teacher from your school's list" }]);
    if (!replacement.isActive) throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "withTeacherId", message: `${replacement.name} is no longer teaching here` }]);

    const years = await openYearIds(tenantId);
    // Check every year first, then change.
    for (const yearId of years) {
      const problem = await TeacherTimetableService.firstClash(await loadWorld(tenantId, yearId), teacherId, input.withTeacherId);
      if (problem) {
        throw ApiError.conflict(problem.message, "TIMETABLE_CLASHES", [{ path: problem.path, message: problem.message, code: problem.code }]);
      }
    }

    const elsewhere = input.alsoLeave?.length ? await LeaveSides.plan(tenantId, "teacher", teacherId, input.alsoLeave, actor) : null;

    const oldId = new Types.ObjectId(teacherId);
    const newId = new Types.ObjectId(input.withTeacherId);
    // The new teacher is never also their own backup.
    await Allotment.updateMany({ tenantId: school, academicYearId: { $in: years }, teacherId: oldId }, { $pull: { backupTeacherIds: newId } });
    await Allotment.updateMany({ tenantId: school, academicYearId: { $in: years }, chapterWriterIds: oldId }, { $pull: { chapterWriterIds: oldId } });
    const changedAllotments = await Allotment.updateMany({ tenantId: school, academicYearId: { $in: years }, teacherId: oldId }, { $set: { teacherId: newId } });
    const named = await Timetable.find({ tenantId: school, academicYearId: { $in: years }, "cells.lessons.teacherId": oldId }).select("cells").lean();
    const lessons = named.reduce((sum, t) => sum + t.cells.reduce((s, c) => s + c.lessons.filter((l) => l.teacherId?.equals(oldId)).length, 0), 0);
    await Timetable.updateMany(
      { tenantId: school, academicYearId: { $in: years }, "cells.lessons.teacherId": oldId },
      { $set: { "cells.$[].lessons.$[l].teacherId": newId } },
      { arrayFilters: [{ "l.teacherId": oldId }] }
    );
    // Their class teacher posts go to the new teacher too.
    await ClassTeacherService.handOver(tenantId, years, oldId, newId);
    // Leaving the usual way: the login closes, the staff list follows, and they are nobody's backup any more.
    if (elsewhere) await LeaveSides.apply(elsewhere);
    if (input.deactivate) await TeacherService.update(tenantId, teacherId, { isActive: false });
    return { allotments: changedAllotments.modifiedCount, lessons };
  }

  /** The first new clash if the new teacher took over, in a year's world: the old teacher's lessons moved to them, then every touched class checked. */
  private static async firstClash(world: World, oldId: string, newId: string): Promise<{ path: string; message: string; code: string } | null> {
    const swap = (id: string | null) => (id === oldId ? newId : id);
    const affected = new Set<string>();
    for (const [key, subjects] of world.allotments) if ([...subjects.values()].some((a) => a.teacherId === oldId)) affected.add(key);
    for (const [key, t] of world.timetables) if (t.cells.some((c) => c.lessons.some((l) => l.teacherId === oldId))) affected.add(key);
    if (affected.size === 0) return null;

    const errorsIn = (w: World, key: string): { code: string; message: string; day?: number; period?: number }[] => {
      const t = w.timetables.get(key);
      if (!t) return [];
      return analyse({ days: unitDays(w, t.classId), cells: t.cells as CellIn[], allotments: w.allotments.get(key) ?? new Map(), teachers: w.teachers, busy: busyFrom(w, key) }).issues.filter((i) => i.level === "error");
    };
    const before = new Map([...affected].map((key) => [key, new Set(errorsIn(world, key).map((e) => `${e.code}:${e.day}:${e.period}`))]));

    const after: World = {
      ...world,
      allotments: new Map([...world.allotments].map(([key, subjects]) => [key, new Map([...subjects].map(([id, a]): [string, AllotmentInfo] => [id, { ...a, teacherId: swap(a.teacherId) }]))])),
      timetables: new Map(
        [...world.timetables].map(([key, t]): [string, StoredTimetable] => [key, { ...t, cells: t.cells.map((c) => ({ ...c, lessons: c.lessons.map((l) => ({ ...l, teacherId: swap(l.teacherId) })) })) }])
      ),
    };
    for (const key of affected) {
      const known = before.get(key)!;
      const added = errorsIn(after, key).find((e) => !known.has(`${e.code}:${e.day}:${e.period}`));
      if (added) {
        const t = after.timetables.get(key) ?? world.timetables.get(key);
        const label = t ? labelOf(world, t.classId, t.sectionId) : "A class";
        return { path: `d${added.day}p${added.period}`, message: `${label}: ${added.message}`, code: added.code };
      }
    }
    return null;
  }
}

