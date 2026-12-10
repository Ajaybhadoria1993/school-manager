import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { Allotment } from "../../subjects/models/Allotment";
import { TIMETABLE_WEEKS, type TimetableStyle } from "../constants";
import { Timetable } from "../models/Timetable";
import type { SaveGridInput } from "../schemas/timetable.schemas";
import { analyse, type AllotmentInfo, type CellIn, type Issue } from "./checker";
import { mostPeriods } from "./mainTeacher";
import type { Unit } from "./unit";
import { busyFrom, checksOf, loadWorld, unitDays, unitKey, type World } from "./world";

/**
 * A period given to another teacher in the class timetable (2026-12-10, the owner: "ek din k liye ya har week? ess subject ka main teacher kon h,
 * exam kon banayega?"). The cells say who takes which period (for the week saved the page sends them as they are to be); what the school answered
 * says what else changes, and it is worked out here:
 * `always`: the new teacher is the subject's main teacher (the Allotment), and every period of it in the class's other weeks follows them.
 * `period`: the main teacher stays. The new teacher writes the subject's exam chapters only when `topics` was ticked.
 * A subject with no main teacher has the one with the most periods of it as such, else the one who had the lesson (the owner: "jo pehle se tha
 * wahi main teacher"; `mainTeacher.ts`); a lesson of it that names nobody then follows them, as it follows any main teacher.
 * One day only is not a change of the week: see `oneDay.service.ts`.
 */
interface SubjectPlan {
  /** The new main teacher; left out: as it is. */
  main?: string;
  /** Every lesson of the subject in the other weeks follows the main teacher again. */
  everyLesson: boolean;
  /** Who is added to and taken off the other writers of the exam chapters; `clear` empties them first. */
  add: Set<string>;
  remove: Set<string>;
  clear: boolean;
}

export type TeacherPlans = Map<string, SubjectPlan>;

const asId = (id: string) => new Types.ObjectId(id);
const unitWhere = (tenantId: string, unit: Unit) => ({ tenantId: asId(tenantId), academicYearId: unit.yearId, classId: asId(unit.classId), sectionId: unit.sectionId ? asId(unit.sectionId) : null });

const following = (cells: CellIn[], subjectId: string): CellIn[] => cells.map((cell) => ({ ...cell, lessons: cell.lessons.map((l) => (l.subjectId === subjectId ? { ...l, teacherId: null } : l)) }));

/** Works out what the answers change. `allotments` (the unit's, a copy) is given the new main teachers; `stored` is the week as it was; nothing is written here. */
export function planChanges(world: World, allotments: Map<string, AllotmentInfo>, input: SaveGridInput, stored: CellIn[]): TeacherPlans {
  const changes = (input.changes ?? []).filter((c) => allotments.has(c.subjectId));
  const plans: TeacherPlans = new Map();
  if (changes.length === 0) return plans;
  for (const c of changes) {
    if (!world.teachers.get(c.teacherId)?.isActive || !world.teachers.get(c.previousTeacherId)) {
      throw ApiError.conflict("A teacher in this change is not one of your school's teachers.", "TEACHER_NOT_AVAILABLE");
    }
  }
  const usual = mostPeriods(stored);
  for (const c of changes) {
    const plan = plans.get(c.subjectId) ?? { everyLesson: false, add: new Set<string>(), remove: new Set<string>(), clear: false };
    plans.set(c.subjectId, plan);
    const info = allotments.get(c.subjectId)!;
    if (c.scope === "always") {
      allotments.set(c.subjectId, { ...info, teacherId: c.teacherId });
      Object.assign(plan, { main: c.teacherId, everyLesson: true, clear: true });
      plan.add.clear();
      plan.remove.clear();
      continue;
    }
    if (!info.teacherId) {
      const most = usual.get(c.subjectId);
      const main = most && world.teachers.get(most)?.isActive ? most : c.previousTeacherId;
      allotments.set(c.subjectId, { ...info, teacherId: main });
      plan.main = main;
    }
    if (c.topics) {
      plan.add.add(c.teacherId);
      plan.remove.delete(c.teacherId);
    } else {
      plan.remove.add(c.teacherId);
      plan.add.delete(c.teacherId);
    }
  }
  return plans;
}

/**
 * The other weeks a new main teacher reaches, checked before anything is written (the week being saved, and the weeks that follow it, are checked
 * by the save itself): a teacher must not be put in two places there.
 */
export async function otherWeekIssues(tenantId: string, unit: Unit, week: number, world: World, plans: TeacherPlans, allotments: Map<string, AllotmentInfo>, style: TimetableStyle): Promise<Issue[]> {
  if (![...plans.values()].some((p) => p.main)) return [];
  const key = unitKey(unit.classId, unit.sectionId);
  const own = world.timetables.get(key)?.ownWeeks ?? [];
  const errors: Issue[] = [];
  for (const w of TIMETABLE_WEEKS) {
    const source = own.includes(w) ? w : 1;
    if (w === week || (week === 1 && source === 1)) continue;
    const there = await loadWorld(tenantId, unit.yearId, { week: w });
    let cells: CellIn[] = there.timetables.get(key)?.cells ?? [];
    for (const [subjectId, plan] of plans) if (plan.everyLesson) cells = following(cells, subjectId);
    const found = analyse({ days: unitDays(there, unit.classId), cells, allotments, teachers: there.teachers, busy: busyFrom(there, key), ...checksOf(there, key, style) }).issues;
    errors.push(...found.filter((i) => i.level === "error").map((i) => ({ ...i, message: `In Week ${w}: ${i.message}` })));
  }
  return errors;
}

/** Writes the main teachers and the chapter writers, once the timetable itself has been kept. */
export async function applySubjectPlans(tenantId: string, unit: Unit, week: number, plans: TeacherPlans): Promise<void> {
  if (plans.size === 0) return;
  const where = unitWhere(tenantId, unit);
  const rows = await Allotment.find({ ...where, subjectId: { $in: [...plans.keys()].map(asId) } }).select("subjectId chapterWriterIds").lean();
  for (const row of rows) {
    const plan = plans.get(row.subjectId.toString())!;
    const writers = new Set(plan.clear ? [] : (row.chapterWriterIds ?? []).map(String));
    for (const id of plan.add) writers.add(id);
    for (const id of plan.remove) writers.delete(id);
    await Allotment.updateOne(
      { ...where, _id: row._id },
      { $set: { chapterWriterIds: [...writers].map(asId), ...(plan.main ? { teacherId: asId(plan.main) } : {}) }, ...(plan.main ? { $pull: { backupTeacherIds: asId(plan.main) } } : {}) }
    );
    if (plan.everyLesson) {
      await Timetable.updateMany({ ...where, week: { $ne: week } }, { $set: { "cells.$[].lessons.$[l].teacherId": null } }, { arrayFilters: [{ "l.subjectId": row.subjectId }] });
    }
  }
}
