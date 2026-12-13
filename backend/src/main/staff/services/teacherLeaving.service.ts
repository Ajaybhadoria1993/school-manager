import { Types } from "mongoose";
import { Allotment } from "../../subjects/models/Allotment";
import { openYearIds } from "../../subjects/services/subject.service";
import { Timetable } from "../../timetable/models/Timetable";
import { analyse } from "../../timetable/services/checker";
import { GridService } from "../../timetable/services/grid.service";
import { busyFrom, loadWorld, unitDays, type StoredTimetable, type World } from "../../timetable/services/world";

const TEACHER_ERRORS: readonly string[] = ["TEACHER_GONE", "TEACHER_OFF", "TEACHER_TWICE", "TEACHER_BUSY"];
const asId = (id: string) => new Types.ObjectId(id);

/** What changes in one open year. */
interface YearChange {
  yearId: Types.ObjectId;
  timetables: { id: string; cells: StoredTimetable["cells"] }[];
}
export interface LeavingPlan {
  leavingId: string;
  years: YearChange[];
  /** Periods emptied because nobody could take the lesson that named the leaving teacher. */
  emptied: number;
}

/** The world with the teacher gone: their classes have no teacher, and the lessons that named them follow the subject's own teacher. */
function without(world: World, leavingId: string): World {
  return {
    ...world,
    allotments: new Map([...world.allotments].map(([key, rows]) => [key, new Map([...rows].map(([subjectId, a]) => [subjectId, a.teacherId === leavingId ? { ...a, teacherId: null } : a]))])),
    timetables: new Map(
      [...world.timetables].map(([key, t]) => [key, { ...t, cells: t.cells.map((c) => ({ ...c, lessons: c.lessons.map((l) => (l.teacherId === leavingId ? { ...l, teacherId: null } : l)) })) }])
    ),
  };
}

/**
 * Where the teacher stood in for another, the lesson goes back to the subject's teacher. If that teacher cannot be there then (teaching elsewhere,
 * a day off), the lesson is taken out of `after`: a teacher is never left in two places. Returns how many were taken out.
 */
function takeOutImpossible(before: World, after: World, leavingId: string): number {
  let emptied = 0;
  for (const [key, was] of before.timetables) {
    for (const cell of was.cells) {
      for (const lesson of cell.lessons.filter((l) => l.teacherId === leavingId)) {
        const usual = after.allotments.get(key)?.get(lesson.subjectId)?.teacherId;
        const now = after.timetables.get(key)!;
        const days = unitDays(after, now.classId);
        if (!usual || days.length === 0) continue;
        const { issues } = analyse({ days, cells: now.cells, allotments: after.allotments.get(key) ?? new Map(), teachers: after.teachers, busy: busyFrom(after, key) });
        const wrong = issues.some((i) => TEACHER_ERRORS.includes(i.code) && i.teacherId === usual && i.day === cell.day && i.period === cell.period && i.subjectId === lesson.subjectId);
        if (!wrong) continue;
        const cells = now.cells
          .map((c) => (c.day === cell.day && c.period === cell.period ? { ...c, lessons: c.lessons.filter((l) => l.subjectId !== lesson.subjectId) } : c))
          .filter((c) => c.lessons.length > 0);
        after.timetables.set(key, { ...now, cells });
        emptied += 1;
      }
    }
  }
  return emptied;
}

/**
 * What happens to a leaving teacher's classes and timetable lessons (2026-11-29, the owner: leaving is never stopped by them; giving them to another
 * teacher is the school's choice, made with `POST /timetable/teachers/:id/replace`). Whatever is still theirs when they leave is left without a
 * teacher until the school gives one. This year's and the next year's; a year that is over keeps saying who taught.
 */
export class TeacherLeaving {
  /** Works out every change before anything is written. */
  static async plan(tenantId: string, leavingId: string): Promise<LeavingPlan> {
    const years: YearChange[] = [];
    let emptied = 0;
    for (const yearId of await openYearIds(tenantId)) {
      const world = await loadWorld(tenantId, yearId);
      const after = without(world, leavingId);
      emptied += takeOutImpossible(world, after, leavingId);
      const timetables = [...world.timetables].flatMap(([key, t]) => {
        const next = after.timetables.get(key)!;
        return JSON.stringify(next.cells) === JSON.stringify(t.cells) ? [] : [{ id: t.id, cells: next.cells }];
      });
      years.push({ yearId, timetables });
    }
    return { leavingId, years, emptied };
  }

  static async apply(tenantId: string, plan: LeavingPlan): Promise<void> {
    const school = asId(tenantId);
    const leaving = asId(plan.leavingId);
    for (const year of plan.years) {
      const inYear = { tenantId: school, academicYearId: year.yearId };
      // With no main teacher there is no backup either (backups stand in for a main teacher); and nobody keeps them as a backup.
      await Allotment.updateMany({ ...inYear, teacherId: leaving }, { $set: { teacherId: null, backupTeacherIds: [] } });
      await Allotment.updateMany({ ...inYear, backupTeacherIds: leaving }, { $pull: { backupTeacherIds: leaving } });
      await Allotment.updateMany({ ...inYear, chapterWriterIds: leaving }, { $pull: { chapterWriterIds: leaving } });
      for (const t of year.timetables) await Timetable.updateOne({ _id: asId(t.id), tenantId: school }, { $set: { cells: GridService.toDocument(t.cells) } });
      // A week of its own (Week 2 to 4) that names the teacher in a lesson: the lesson follows the subject's teacher, as in Week 1.
      await Timetable.updateMany(
        { ...inYear, week: { $in: [2, 3, 4] }, "cells.lessons.teacherId": leaving },
        { $set: { "cells.$[].lessons.$[l].teacherId": null } },
        { arrayFilters: [{ "l.teacherId": leaving }] }
      );
    }
  }
}
