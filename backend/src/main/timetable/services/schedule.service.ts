import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { Department } from "../../academics/models/Department";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { isDuplicateKey } from "../../academics/services/shared";
import { nameKeyOf } from "../../tenants/services/tenantFactory";
import { DAYS, DAY_NAMES, MAX_SCHEDULE_NAME, MAX_SCHEDULES, ONE_TIMING_EVERY_DAY, type ScheduleScope, type SlotKind } from "../constants";
import { Section } from "../../academics/models/Section";
import { openYearIds } from "../../subjects/services/subject.service";
import { Subject } from "../../subjects/models/Subject";
import { BellSchedule, type IBellSchedule } from "../models/BellSchedule";
import { Timetable } from "../models/Timetable";
import type { ClassDayInput, CreateScheduleInput, SchoolDayInput, UpdateScheduleInput } from "../schemas/timetable.schemas";
import { dayRange, minutesToClock } from "../time";
import { rememberTimings } from "./scheduleHistory";
import { assertNoNewClashes } from "./timingClashes";
import { unitLabel } from "./unit";
import { FUTURE_CLASS, clashes, outsideSchool, outsideSchoolMessage, periodsOf, resolveSchedule, slotProblems, type Clash, type OutsideSchool, type ScheduleRule, type Slot } from "./scheduleRules";

/** One row of a day as it leaves the API: times as "08:30". */
export interface SlotDto {
  kind: SlotKind;
  label: string;
  start: string;
  end: string;
}

export interface ScheduleDto {
  id: string;
  name: string;
  days: number[];
  scope: ScheduleScope;
  classIds: string[];
  /** A department's own timing; null for the whole school's or one made for named classes. */
  departmentId: string | null;
  /** The rows of the day; none for a department's holiday. */
  slots: SlotDto[];
  /** How many periods a day has. */
  periods: number;
}

/** The lessons of one timetable that would have no period. */
interface OrphanedUnit {
  timetableId: Types.ObjectId;
  classId: string;
  sectionId: string | null;
  /** The week of the timetable (1 is Week 1, which the other weeks follow unless they have their own). */
  week: number;
  cells: { day: number; period: number; subjectIds: string[] }[];
}

type ScheduleLike = Pick<IBellSchedule, "_id" | "name" | "days" | "scope" | "classIds" | "slots"> & { departmentId?: Types.ObjectId | null };

export const toSlotDto = (s: Slot): SlotDto => ({ kind: s.kind, label: s.label, start: minutesToClock(s.start), end: minutesToClock(s.end), ...(s.fullMinutes ? { fullMinutes: s.fullMinutes } : {}) });

/** The classes of each department now: a department's timing is followed by these. */
async function classesByDepartment(tenantId: string): Promise<Map<string, string[]>> {
  const classes = await SchoolClass.find({ tenantId: new Types.ObjectId(tenantId), departmentId: { $ne: null } }).select("departmentId").lean();
  const map = new Map<string, string[]>();
  for (const c of classes) {
    const key = c.departmentId!.toString();
    map.set(key, [...(map.get(key) ?? []), c._id.toString()]);
  }
  return map;
}

/** The classes a timing is for: the ones it names, or, for a department's timing, the department's classes now. */
const classIdsOf = (s: ScheduleLike, departments: Map<string, string[]>): string[] =>
  s.departmentId ? (departments.get(s.departmentId.toString()) ?? []) : s.classIds.map((id) => id.toString());

export const toScheduleDto = (s: ScheduleLike, departments: Map<string, string[]> = new Map()): ScheduleDto => ({
  id: s._id.toString(),
  name: s.name,
  days: [...s.days].sort((a, b) => a - b),
  scope: s.scope,
  classIds: classIdsOf(s, departments),
  departmentId: s.departmentId ? s.departmentId.toString() : null,
  slots: s.slots.map(toSlotDto),
  periods: s.slots.filter((slot) => slot.kind === "period").length,
});

/** A schedule as the pure rules read it. */
export const toRule = (s: ScheduleLike, departments: Map<string, string[]> = new Map()): ScheduleRule => ({
  id: s._id.toString(),
  name: s.name,
  days: [...s.days],
  scope: s.scope,
  classIds: classIdsOf(s, departments),
  departmentId: s.departmentId ? s.departmentId.toString() : null,
  slots: s.slots.map((slot) => ({ kind: slot.kind, label: slot.label ?? "", start: slot.start, end: slot.end, ...(slot.fullMinutes ? { fullMinutes: slot.fullMinutes } : {}) })),
});

const NOT_FOUND = () => ApiError.notFound("Timing not found", "SCHEDULE_NOT_FOUND");
const DEPARTMENT_NOT_FOUND = () => ApiError.notFound("Department not found", "DEPARTMENT_NOT_FOUND");
const EXISTS = () =>
  ApiError.conflict("Your school already has a timing with this name.", "SCHEDULE_EXISTS", [{ path: "name", message: "Your school already has a timing with this name" }]);
const OF_DEPARTMENT = (name: string) =>
  ApiError.conflict(`"${name}" is a department's own timing. Change it on the School timings tab, with that department picked.`, "SCHEDULE_OF_DEPARTMENT");

/** Every timing of the school, as the rules read them (the oldest first, so the answer is the same every time). */
export async function loadRules(tenantId: string): Promise<ScheduleRule[]> {
  const [schedules, departments] = await Promise.all([BellSchedule.find({ tenantId: new Types.ObjectId(tenantId) }).sort({ _id: 1 }).lean(), classesByDepartment(tenantId)]);
  return schedules.map((s) => toRule(s, departments));
}

const outsideKey = (o: OutsideSchool) => `${o.id}:${o.day}:${o.kind}`;
const dayList = (days: number[]) => days.map((d) => DAY_NAMES[d]).join(", ");

/** The days whose rows are the same, as one group: the days with school first, the group with the most days first. */
/** The days sent have more than one set of rows (a day with no rows, a holiday, does not count): not offered since 2026-12-24 (`ONE_TIMING_EVERY_DAY`). */
const differentDays = (days: readonly { day: number; slots: Slot[] }[]): boolean => byRows(days.filter((d) => d.slots.length > 0)).length > 1;

function byRows(days: readonly { day: number; slots: Slot[] }[]): { days: number[]; slots: Slot[] }[] {
  const groups = new Map<string, { days: number[]; slots: Slot[] }>();
  for (const { day, slots } of days) {
    const key = JSON.stringify(slots.map((s) => [s.kind, s.label, s.start, s.end, s.fullMinutes ?? null]));
    const group = groups.get(key) ?? { days: [], slots };
    group.days.push(day);
    groups.set(key, group);
  }
  return [...groups.values()]
    .map((g) => ({ ...g, days: [...g.days].sort((a, b) => a - b) }))
    .sort((a, b) => Number(a.slots.length === 0) - Number(b.slots.length === 0) || b.days.length - a.days.length || a.days[0] - b.days[0]);
}

export class ScheduleService {
  static async list(tenantId: string): Promise<{ items: ScheduleDto[] }> {
    const [schedules, departments] = await Promise.all([BellSchedule.find({ tenantId: new Types.ObjectId(tenantId) }).sort({ _id: 1 }).lean(), classesByDepartment(tenantId)]);
    return { items: schedules.map((s) => toScheduleDto(s, departments)) };
  }

  static async create(tenantId: string, input: CreateScheduleInput): Promise<ScheduleDto> {
    if ((await BellSchedule.countDocuments({ tenantId })) >= MAX_SCHEDULES) {
      throw ApiError.conflict(`A school can have up to ${MAX_SCHEDULES} timings.`, "LIMIT_REACHED");
    }
    if (await BellSchedule.exists({ tenantId, nameKey: nameKeyOf(input.name) })) throw EXISTS();
    await ScheduleService.assertClasses(tenantId, input.classIds);
    ScheduleService.assertRows(input.slots);
    await ScheduleService.assertNoClash(tenantId, null, { name: input.name, days: input.days, scope: input.scope, classIds: input.classIds });
    const proposed: ScheduleRule[] = [...(await loadRules(tenantId)), { id: "new", name: input.name, days: input.days, scope: input.scope, classIds: input.classIds, slots: input.slots }];
    await ScheduleService.assertNoOrphans(tenantId, proposed);
    await assertNoNewClashes(tenantId, proposed);
    await rememberTimings(tenantId);
    try {
      const schedule = await BellSchedule.create({
        tenantId,
        name: input.name,
        nameKey: nameKeyOf(input.name),
        days: input.days,
        scope: input.scope,
        classIds: input.classIds,
        slots: input.slots,
      });
      return toScheduleDto(schedule);
    } catch (err) {
      if (isDuplicateKey(err)) throw EXISTS();
      throw err;
    }
  }

  static async update(tenantId: string, id: string, input: UpdateScheduleInput): Promise<ScheduleDto> {
    const current = await BellSchedule.findOne({ _id: id, tenantId }).lean();
    if (!current) throw NOT_FOUND();
    if (current.departmentId) throw OF_DEPARTMENT(current.name);

    if (input.name !== undefined && (await BellSchedule.exists({ tenantId, nameKey: nameKeyOf(input.name), _id: { $ne: new Types.ObjectId(id) } }))) throw EXISTS();
    const scope = input.scope ?? current.scope;
    let classIds = input.classIds ?? current.classIds.map((c) => c.toString());
    const next: ScheduleRule = {
      id,
      name: input.name ?? current.name,
      days: input.days ?? current.days,
      scope: input.scope === "except" && classIds.length === 0 ? "all" : scope,
      classIds,
      slots: input.slots ?? toRule(current).slots,
    };
    if (next.scope === "all") classIds = next.classIds = [];

    await ScheduleService.assertClasses(tenantId, classIds);
    if (input.slots) ScheduleService.assertRows(input.slots);
    await ScheduleService.assertNoClash(tenantId, id, next);
    const proposed: ScheduleRule[] = [...(await loadRules(tenantId)).filter((r) => r.id !== id), next];
    await ScheduleService.assertNoOrphans(tenantId, proposed);
    await assertNoNewClashes(tenantId, proposed);

    const changes: Record<string, unknown> = {};
    if (input.name !== undefined) Object.assign(changes, { name: input.name, nameKey: nameKeyOf(input.name) });
    if (input.days !== undefined) changes.days = input.days;
    if (input.scope !== undefined || input.classIds !== undefined) Object.assign(changes, { scope: next.scope, classIds });
    if (input.slots !== undefined) changes.slots = input.slots;
    await rememberTimings(tenantId);
    try {
      const schedule = await BellSchedule.findOneAndUpdate({ _id: id, tenantId }, { $set: changes }, { new: true });
      if (!schedule) throw NOT_FOUND();
      return toScheduleDto(schedule);
    } catch (err) {
      if (isDuplicateKey(err)) throw EXISTS();
      throw err;
    }
  }

  static async remove(tenantId: string, id: string): Promise<void> {
    const current = await BellSchedule.findOne({ _id: id, tenantId }).select("name departmentId").lean();
    if (!current) throw NOT_FOUND();
    if (current.departmentId) throw OF_DEPARTMENT(current.name);
    const remaining = (await loadRules(tenantId)).filter((r) => r.id !== id);
    await ScheduleService.assertNoOrphans(tenantId, remaining);
    await assertNoNewClashes(tenantId, remaining);
    await rememberTimings(tenantId);
    const deleted = await BellSchedule.findOneAndDelete({ _id: id, tenantId });
    if (!deleted) throw NOT_FOUND();
  }

  /**
   * The lessons that would have no period under the timings `proposed` (a period taken out of the day, a day taken off, a class moved to
   * a timing with fewer periods): by timetable (a section, or a class that has none, in an open year), with the periods. `classId`
   * looks at one class only.
   */
  private static async findOrphans(tenantId: string, proposed: ScheduleRule[], classId?: string): Promise<OrphanedUnit[]> {
    const years = await openYearIds(tenantId);
    if (years.length === 0) return [];
    const timetables = await Timetable.find({
      tenantId: new Types.ObjectId(tenantId),
      academicYearId: { $in: years },
      ...(classId ? { classId: new Types.ObjectId(classId) } : {}),
      "cells.0": { $exists: true },
    })
      .sort({ _id: 1 })
      .select("classId sectionId week cells")
      .lean();
    const found: OrphanedUnit[] = [];
    for (const t of timetables) {
      const id = t.classId.toString();
      const cells = t.cells
        .filter((cell) => {
          const schedule = resolveSchedule(proposed, id, cell.day);
          return cell.period > (schedule ? periodsOf(schedule).length : 0);
        })
        .map((cell) => ({ day: cell.day, period: cell.period, subjectIds: cell.lessons.map((l) => l.subjectId.toString()) }));
      const week = typeof t.week === "number" && t.week > 1 ? t.week : 1;
      if (cells.length > 0) found.push({ timetableId: t._id, classId: id, sectionId: t.sectionId ? t.sectionId.toString() : null, week, cells });
    }
    return found;
  }

  /**
   * The timings as they would be must still give every lesson already in a timetable (this year's and the next one's) a period: a
   * period taken out of the day, a day taken off, a class moved to a timing with fewer periods would leave lessons in the air.
   */
  private static async assertNoOrphans(tenantId: string, proposed: ScheduleRule[]): Promise<void> {
    const found = await ScheduleService.findOrphans(tenantId, proposed);
    if (found.length === 0) return;
    throw await ScheduleService.orphanError(tenantId, found);
  }

  /**
   * Classes put in a department follow its timing from then on, unless they have one of their own (2026-12-29). Before, nothing was checked: a class
   * moved to a department with a shorter day lost its last periods without a word, and a teacher could be in two places. Refused as a change of
   * the timings is, for what this move brings; what was already so is not blamed on it. `null`: in no department (the school's timing).
   */
  static async assertClassesCanMove(tenantId: string, classIds: readonly string[], departmentId: string | null): Promise<void> {
    if (classIds.length === 0) return;
    const rules = await loadRules(tenantId);
    if (!rules.some((r) => r.departmentId)) return;
    const moving = new Set(classIds);
    const proposed = rules.map((r) => {
      if (!r.departmentId) return r;
      const others = r.classIds.filter((id) => !moving.has(id));
      return { ...r, classIds: r.departmentId === departmentId ? [...others, ...classIds] : others };
    });
    const known = new Set((await ScheduleService.findOrphans(tenantId, rules)).flatMap((u) => u.cells.map((c) => `${u.timetableId}:${c.day}:${c.period}`)));
    const lost = (await ScheduleService.findOrphans(tenantId, proposed))
      .map((u) => ({ ...u, cells: u.cells.filter((c) => !known.has(`${u.timetableId}:${c.day}:${c.period}`)) }))
      .filter((u) => moving.has(u.classId) && u.cells.length > 0);
    if (lost.length > 0) throw await ScheduleService.orphanError(tenantId, lost);
    await assertNoNewClashes(tenantId, proposed);
  }

  private static async orphanError(tenantId: string, found: OrphanedUnit[]): Promise<ApiError> {
    const school = new Types.ObjectId(tenantId);
    const periods = found.reduce((n, u) => n + u.cells.length, 0);
    const units = new Set(found.map((u) => `${u.classId}:${u.sectionId ?? "-"}`));
    const example = { ...found[0], ...found[0].cells[0] };
    const [klass, section] = await Promise.all([
      SchoolClass.findOne({ _id: example.classId, tenantId: school }).select("name").lean(),
      example.sectionId ? Section.findOne({ _id: example.sectionId, tenantId: school }).select("name academicYearId").lean() : Promise.resolve(null),
    ]);
    const sections = section ? await Section.countDocuments({ tenantId: school, classId: example.classId, academicYearId: section.academicYearId }) : 0;
    const label = unitLabel(klass?.name ?? "A class", section?.name ?? null, sections);
    // Said in periods (2026-12-25, owner: a "lesson" is a chapter of a subject in this school, so "lessons" read as chapters being lost).
    const many = `period${periods === 1 ? "" : "s"}`;
    const who = units.size === 1 ? `${label} has a subject in ${periods} ${many}` : `${units.size} classes have a subject in ${periods} ${many}`;
    return ApiError.conflict(
      `${who} that will no longer be there (for example ${label}, ${DAY_NAMES[example.day]} period ${example.period}). Take ${periods === 1 ? "it" : "them"} out of the timetable first.`,
      "SCHEDULE_IN_USE",
      await ScheduleService.orphanLines(tenantId, found)
    );
  }

  /**
   * Every filled period that would be lost, one line for each class (and week of its own): "Class 3 - A: Monday and Wednesday P7 English, P8 Social
   * Science" (2026-12-25, owner: the message named one example only, so the head could not find the rest). `periods` is how many, `unit` the
   * class (and section) without the week.
   */
  private static async orphanLines(tenantId: string, found: OrphanedUnit[]): Promise<{ path: string; message: string; periods: number; unit: string }[]> {
    const school = new Types.ObjectId(tenantId);
    const classIds = [...new Set(found.map((u) => u.classId))].map((id) => new Types.ObjectId(id));
    const sectionIds = [...new Set(found.flatMap((u) => (u.sectionId ? [u.sectionId] : [])))].map((id) => new Types.ObjectId(id));
    const subjectIds = [...new Set(found.flatMap((u) => u.cells.flatMap((c) => c.subjectIds)))].map((id) => new Types.ObjectId(id));
    const [classes, sections, subjects] = await Promise.all([
      SchoolClass.find({ _id: { $in: classIds }, tenantId: school }).select("name order").lean(),
      sectionIds.length > 0 ? Section.find({ _id: { $in: sectionIds }, tenantId: school }).select("name classId academicYearId").lean() : Promise.resolve([]),
      subjectIds.length > 0 ? Subject.find({ _id: { $in: subjectIds }, tenantId: school }).select("name").lean() : Promise.resolve([]),
    ]);
    const className = new Map(classes.map((c) => [c._id.toString(), c.name]));
    const order = new Map(classes.map((c, i) => [c._id.toString(), (c as { order?: number }).order ?? i]));
    const sectionOf = new Map(sections.map((s) => [s._id.toString(), s]));
    const subjectName = new Map(subjects.map((s) => [s._id.toString(), s.name]));
    // How many sections a class has in that year: "Class 3" for one, "Class 3 - A" for more.
    const counts = new Map<string, number>();
    const keyOf = (s: { classId: Types.ObjectId; academicYearId?: Types.ObjectId | null }) => `${s.classId.toString()}:${s.academicYearId?.toString() ?? "-"}`;
    for (const s of sections) {
      const key = keyOf(s);
      if (!counts.has(key)) counts.set(key, await Section.countDocuments({ tenantId: school, classId: s.classId, academicYearId: s.academicYearId }));
    }
    return [...found]
      .sort((a, b) => (order.get(a.classId) ?? 0) - (order.get(b.classId) ?? 0) || a.week - b.week)
      .map((u) => {
        const section = u.sectionId ? sectionOf.get(u.sectionId) : undefined;
        const many = section ? counts.get(keyOf(section)) ?? 1 : 0;
        const label = `${unitLabel(className.get(u.classId) ?? "A class", section?.name ?? null, many)}${u.week > 1 ? ` (Week ${u.week})` : ""}`;
        const byDay = new Map<number, string[]>();
        for (const c of [...u.cells].sort((a, b) => a.day - b.day || a.period - b.period)) {
          const what = c.subjectIds.map((id) => subjectName.get(id)).filter(Boolean).join(" / ");
          byDay.set(c.day, [...(byDay.get(c.day) ?? []), `P${c.period}${what ? ` ${what}` : ""}`]);
        }
        // Days with the same periods are said once (2026-12-25, owner): "Monday to Saturday P4 Science", "Monday and Wednesday P7 English".
        const same = new Map<string, number[]>();
        for (const [day, periods] of byDay) same.set(periods.join(", "), [...(same.get(periods.join(", ")) ?? []), day]);
        const days = [...same].map(([periods, list]) => `${dayRange(list)} ${periods}`).join("; ");
        const unit = unitLabel(className.get(u.classId) ?? "A class", section?.name ?? null, many);
        return { path: "lessons", message: `${label}: ${days}`, periods: u.cells.length, unit };
      });
  }

  /**
   * "Class 2 has a subject in 3 periods that will no longer be there.": what a class's own days ask before they go on. Said in periods, with the
   * list of them (2026-12-25, owner: a "lesson" is a chapter in this school; "Nursery - A: 1" did not say which period): `orphanLines`.
   */
  private static async lessonsError(tenantId: string, className: string, units: OrphanedUnit[]): Promise<ApiError> {
    const total = units.reduce((n, u) => n + u.cells.length, 0);
    return ApiError.conflict(
      `${className} has a subject in ${total} period${total === 1 ? "" : "s"} that will no longer be there.`,
      "LESSONS_IN_REMOVED_PERIODS",
      await ScheduleService.orphanLines(tenantId, units)
    );
  }

  /**
   * A week in one save, for the whole school or for one department (`departmentId`): the rows of each day. Days with the same rows become
   * one timing; the biggest keeps the usual name (the school's usual timing's, or the department's name), the others are named after
   * their days. For the whole school a day not sent has no school. A department's week is its own, every day: a day sent with no rows is
   * its holiday (its classes have no school even when the school does), a day not sent follows the school. The timings being replaced go
   * together, after the whole new week was checked: the rows, no class following two timings on a day, and no lesson of a timetable left
   * without its period. Every other timing is left as it is.
   */
  static async replaceSchoolDay(tenantId: string, input: SchoolDayInput): Promise<{ items: ScheduleDto[] }> {
    const school = new Types.ObjectId(tenantId);
    const department = input.departmentId
      ? await Department.findOne({ _id: new Types.ObjectId(input.departmentId), tenantId: school }).select("name").lean()
      : null;
    if (input.departmentId && !department) throw DEPARTMENT_NOT_FOUND();
    const departmentId = department ? department._id.toString() : null;

    // A day with no rows is a holiday, which only a department's week has; every other day must make sense.
    const problems = input.days.flatMap((d, i) =>
      departmentId && d.slots.length === 0 ? [] : slotProblems(d.slots).map((p) => ({ path: `days.${i}.${p.path}`, message: p.message }))
    );
    // The rows of other timings sent along (`retimed`) are held to the same rules.
    (input.retimed ?? []).forEach((r, i) =>
      r.days.forEach((d, j) => problems.push(...slotProblems(d.slots).map((p) => ({ path: `retimed.${i}.days.${j}.${p.path}`, message: p.message }))))
    );
    if (problems.length > 0) throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", problems);
    // One timing for every school day (a department's holiday, a day with no rows, is not a timing).
    const differ = [
      ...(differentDays(input.days) ? [{ path: "days", message: ONE_TIMING_EVERY_DAY }] : []),
      ...(input.retimed ?? []).flatMap((r, i) => (differentDays(r.days) ? [{ path: `retimed.${i}.days`, message: ONE_TIMING_EVERY_DAY }] : [])),
    ];
    if (differ.length > 0) throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", differ);
    if (!input.days.some((d) => d.slots.some((s) => s.kind === "period"))) {
      throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "days", message: "Keep at least one day with school" }]);
    }

    const ordered = byRows(input.days);

    const rules = await loadRules(tenantId);
    const replaced = (r: ScheduleRule) => (departmentId ? r.departmentId === departmentId : r.scope === "all");
    const kept = rules.filter((r) => !replaced(r));
    // The winter shift: the other timings move by the same minutes (only those `shiftOnly` names, when it is sent). All of them are checked first
    // (none may go past midnight), written after.
    const shift = departmentId ? 0 : (input.shiftOthers ?? 0);
    const only = input.shiftOnly ? new Set(input.shiftOnly) : null;
    const moved =
      shift === 0
        ? []
        : kept.filter((r) => r.slots.length > 0 && (!only || only.has(r.id))).map((r) => ({ ...r, slots: r.slots.map((s) => ({ ...s, start: s.start + shift, end: s.end + shift })) }));
    const outside = moved.find((r) => r.slots.some((s) => s.start < 0 || s.end > 1439));
    if (outside) {
      throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [
        { path: "shiftOthers", message: `${outside.name} would go past midnight if the timings move by ${Math.abs(shift)} minutes ${shift > 0 ? "later" : "earlier"}` },
      ]);
    }

    const usualName = department ? department.name : (rules.filter(replaced).sort((a, b) => b.days.length - a.days.length || a.id.localeCompare(b.id))[0]?.name ?? "Regular");
    const daysName = (days: number[]) => (days.length === 1 ? DAY_NAMES[days[0]] : days.map((d) => DAY_NAMES[d].slice(0, 3)).join(", "));
    const members = departmentId ? (await classesByDepartment(tenantId)).get(departmentId) ?? [] : [];
    const taken = new Set(kept.map((r) => nameKeyOf(r.name)));
    const named: ScheduleRule[] = ordered.map((g, i) => {
      const own = g.slots.length === 0 ? "holiday" : daysName(g.days);
      const base = (i === 0 && g.slots.length > 0 ? usualName : department ? `${department.name} - ${own}` : own).slice(0, MAX_SCHEDULE_NAME);
      let name = taken.has(nameKeyOf(base)) ? `${base} (${department ? "own" : "all classes"})`.slice(0, MAX_SCHEDULE_NAME) : base;
      for (let n = 2; taken.has(nameKeyOf(name)); n += 1) name = `${base.slice(0, MAX_SCHEDULE_NAME - 3)} ${n}`;
      taken.add(nameKeyOf(name));
      return departmentId
        ? { id: `new-${i}`, name, days: g.days, scope: "only", classIds: members, departmentId, slots: g.slots }
        : { id: `new-${i}`, name, days: g.days, scope: "all", classIds: [], departmentId: null, slots: g.slots };
    });

    // And the timings whose days and rows were sent: only another timing of this school (one of `kept`), for the same classes. Its days with
    // the same rows stay in it; days with other rows become a timing of their own; with no day left it is taken away.
    const sent = new Map(departmentId ? [] : (input.retimed ?? []).map((r) => [r.id, r.days]));
    const changed = new Map(moved.map((r) => [r.id, r]));
    const gone = new Set<string>();
    const extra: ScheduleRule[] = [];
    for (const r of named) taken.add(nameKeyOf(r.name));
    for (const rule of kept) {
      const days = sent.get(rule.id);
      if (!days) continue;
      const [first, ...others] = byRows(days);
      if (!first) {
        gone.add(rule.id);
        continue;
      }
      changed.set(rule.id, { ...rule, days: first.days, slots: first.slots });
      for (const g of others) {
        const suffix = ` - ${daysName(g.days)}`;
        let name = `${rule.name.slice(0, MAX_SCHEDULE_NAME - suffix.length)}${suffix}`.slice(0, MAX_SCHEDULE_NAME);
        for (let n = 2; taken.has(nameKeyOf(name)); n += 1) name = `${rule.name.slice(0, MAX_SCHEDULE_NAME - 3)} ${n}`;
        taken.add(nameKeyOf(name));
        extra.push({ ...rule, id: `more-${extra.length}`, name, days: g.days, slots: g.slots });
      }
    }
    if (kept.length - gone.size + extra.length + ordered.length > MAX_SCHEDULES) {
      throw ApiError.conflict(`A school can have up to ${MAX_SCHEDULES} timings.`, "LIMIT_REACHED");
    }

    const proposed = [...kept.filter((r) => !gone.has(r.id)).map((r) => changed.get(r.id) ?? r), ...extra, ...named];
    await ScheduleService.assertNoClashes(tenantId, proposed, [...named, ...changed.values(), ...extra]);
    // A department's week does not start before the school, nor run on a day it is closed; a school week must not leave a class's or a department's
    // timing so (one that was already so is not blamed on this save).
    const wasOutside = new Set(outsideSchool(rules).map(outsideKey));
    const ours = new Set(named.map((r) => r.id));
    ScheduleService.assertInsideSchool(proposed, (o) => (departmentId ? ours.has(o.id) : !ours.has(o.id) && !wasOutside.has(outsideKey(o))), department ? () => department.name : (o) => o.name);
    // Lessons that would lose their period stop the save, with the list of them, unless the head agreed to take them out (2026-12-25).
    const lost = await ScheduleService.findOrphans(tenantId, proposed);
    if (lost.length > 0 && !input.removeLessons) throw await ScheduleService.orphanError(tenantId, lost);
    await assertNoNewClashes(tenantId, proposed);

    // What is replaced is remembered first, with today's date, so the days before it keep the timing they had.
    await rememberTimings(tenantId);
    await BellSchedule.deleteMany(departmentId ? { tenantId: school, departmentId: new Types.ObjectId(departmentId) } : { tenantId: school, scope: "all" });
    await BellSchedule.create(
      named.map((r) => ({
        tenantId,
        name: r.name,
        nameKey: nameKeyOf(r.name),
        days: r.days,
        scope: r.scope,
        // A department's timing names no class: it is followed by whichever classes are in the department when it is read.
        classIds: [],
        departmentId: r.departmentId ? new Types.ObjectId(r.departmentId) : null,
        slots: r.slots,
      }))
    );
    // The other timings, moved (the same rows an hour later, say) or given the days and rows sent for them: their classes stay.
    for (const id of gone) await BellSchedule.deleteOne({ _id: new Types.ObjectId(id), tenantId: school });
    for (const r of changed.values()) {
      await BellSchedule.updateOne({ _id: new Types.ObjectId(r.id), tenantId: school }, { $set: { days: r.days, slots: r.slots } });
    }
    if (extra.length > 0) {
      await BellSchedule.create(
        extra.map((r) => ({
          tenantId,
          name: r.name,
          nameKey: nameKeyOf(r.name),
          days: r.days,
          scope: r.scope,
          classIds: r.departmentId ? [] : r.classIds,
          departmentId: r.departmentId ? new Types.ObjectId(r.departmentId) : null,
          slots: r.slots,
        }))
      );
    }
    // The timings first, as for a class's own days: if taking the lessons out fails, asking again finds them still there and takes them out.
    for (const unit of lost) {
      await Timetable.updateOne({ _id: unit.timetableId, tenantId: school }, { $pull: { cells: { $or: unit.cells.map((c) => ({ day: c.day, period: c.period })) } } });
    }
    return ScheduleService.list(tenantId);
  }

  /**
   * A class's own days in one save (`ClassDayInput`): the rows of each day that is the class's own (more or fewer periods, or a holiday
   * sent with no rows); every other day follows the department's or the school's timing. They are saved as timings made for the class
   * (the days with the same rows as one), named after it, and replace what the class had of its own before; no days sets it back to
   * following the school. A class's own day beats its department's. A lesson in a period the class will no longer have is refused with
   * LESSONS_IN_REMOVED_PERIODS unless `removeLessons` agrees to take it out (of every section of the class). Every other timing is left as it is.
   */
  static async replaceClassDay(tenantId: string, input: ClassDayInput): Promise<{ items: ScheduleDto[] }> {
    const school = new Types.ObjectId(tenantId);
    const klass = await SchoolClass.findOne({ _id: new Types.ObjectId(input.classId), tenantId: school }).select("name").lean();
    if (!klass) throw ApiError.notFound("Class not found", "CLASS_NOT_FOUND");
    const classId = klass._id.toString();

    const problems = input.days.flatMap((d, i) => (d.slots.length === 0 ? [] : slotProblems(d.slots).map((p) => ({ path: `days.${i}.${p.path}`, message: p.message }))));
    if (problems.length > 0) throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", problems);
    if (differentDays(input.days)) throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "days", message: ONE_TIMING_EVERY_DAY }]);

    const ordered = byRows(input.days);

    const rules = await loadRules(tenantId);
    const isOwn = (r: ScheduleRule) => r.scope === "only" && !r.departmentId && r.classIds.length === 1 && r.classIds[0] === classId;
    const kept = rules.filter((r) => !isOwn(r));
    if (kept.length + ordered.length > MAX_SCHEDULES) {
      throw ApiError.conflict(`A school can have up to ${MAX_SCHEDULES} timings.`, "LIMIT_REACHED");
    }

    const daysName = (days: number[]) => (days.length === 1 ? DAY_NAMES[days[0]] : days.map((d) => DAY_NAMES[d].slice(0, 3)).join(", "));
    const taken = new Set(kept.map((r) => nameKeyOf(r.name)));
    const named: ScheduleRule[] = ordered.map((g, i) => {
      const base = (i === 0 && g.slots.length > 0 ? klass.name : `${klass.name} - ${g.slots.length === 0 ? "holiday" : daysName(g.days)}`).slice(0, MAX_SCHEDULE_NAME);
      let name = taken.has(nameKeyOf(base)) ? `${base} (own)`.slice(0, MAX_SCHEDULE_NAME) : base;
      for (let n = 2; taken.has(nameKeyOf(name)); n += 1) name = `${base.slice(0, MAX_SCHEDULE_NAME - 3)} ${n}`;
      taken.add(nameKeyOf(name));
      return { id: `new-${i}`, name, days: g.days, scope: "only", classIds: [classId], departmentId: null, slots: g.slots };
    });

    const proposed = [...kept, ...named];
    await ScheduleService.assertNoClashes(tenantId, proposed, named);
    const ours = new Set(named.map((r) => r.id));
    ScheduleService.assertInsideSchool(proposed, (o) => ours.has(o.id), () => klass.name);
    // Lessons of other classes that were already without a period are not this save's to settle: they stop it, as they stop any timing change.
    const lost = await ScheduleService.findOrphans(tenantId, proposed);
    const others = lost.filter((u) => u.classId !== classId);
    if (others.length > 0) throw await ScheduleService.orphanError(tenantId, others);
    const mine = lost.filter((u) => u.classId === classId);
    if (mine.length > 0 && !input.removeLessons) throw await ScheduleService.lessonsError(tenantId, klass.name, mine);
    await assertNoNewClashes(tenantId, proposed);

    await rememberTimings(tenantId);
    await BellSchedule.deleteMany({ tenantId: school, departmentId: null, scope: "only", classIds: [klass._id] });
    if (named.length > 0) {
      await BellSchedule.create(
        named.map((r) => ({ tenantId, name: r.name, nameKey: nameKeyOf(r.name), days: r.days, scope: r.scope, classIds: [klass._id], departmentId: null, slots: r.slots }))
      );
    }
    // The timings first: if taking the lessons out fails, asking again finds them still there and takes them out.
    for (const unit of mine) {
      await Timetable.updateOne({ _id: unit.timetableId, tenantId: school }, { $pull: { cells: { $or: unit.cells.map((c) => ({ day: c.day, period: c.period })) } } });
    }
    return ScheduleService.list(tenantId);
  }

  /** A department follows the school's timing again: its own timings go, unless a lesson of its classes would lose its period. */
  static async removeDepartmentDay(tenantId: string, departmentId: string): Promise<{ items: ScheduleDto[] }> {
    const school = new Types.ObjectId(tenantId);
    if (!(await Department.exists({ _id: new Types.ObjectId(departmentId), tenantId: school }))) throw DEPARTMENT_NOT_FOUND();
    const remaining = (await loadRules(tenantId)).filter((r) => r.departmentId !== departmentId);
    await ScheduleService.assertNoOrphans(tenantId, remaining);
    await assertNoNewClashes(tenantId, remaining);
    await rememberTimings(tenantId);
    await BellSchedule.deleteMany({ tenantId: school, departmentId: new Types.ObjectId(departmentId) });
    return ScheduleService.list(tenantId);
  }

  /** No timing that `blame` picks may be outside the school's hours (2026-12-24): the first is told, in words, with the hours it has to be inside. */
  private static assertInsideSchool(proposed: ScheduleRule[], blame: (o: OutsideSchool) => boolean, who: (o: OutsideSchool) => string): void {
    const found = outsideSchool(proposed).filter(blame);
    if (found.length === 0) return;
    const hours = new Set(DAYS.flatMap((d) => { const s = resolveSchedule(proposed, FUTURE_CLASS, d); return s ? [s.slots[0].start + "-" + s.slots[s.slots.length - 1].end] : []; }));
    const o = found[0];
    throw ApiError.conflict(outsideSchoolMessage(o, who(o), DAY_NAMES, hours.size > 1), "OUTSIDE_SCHOOL_TIME", [{ path: "days", message: "Inside the school's hours" }]);
  }

  /** No class would follow two of the proposed timings on one day (one of `mine` is always one of the two). */
  private static async assertNoClashes(tenantId: string, proposed: ScheduleRule[], mine: ScheduleRule[]): Promise<void> {
    const classes = await SchoolClass.find({ tenantId }).select("name").lean();
    const names = new Set(mine.map((r) => r.name));
    const found = clashes(proposed, classes.map((c) => c._id.toString())).filter((c) => names.has(c.first) || names.has(c.second));
    if (found.length === 0) return;
    const ours = names.has(found[0].first) ? found[0].first : found[0].second;
    throw ScheduleService.clashError(found[0], ours, classes);
  }

  static async exists(tenantId: string, id: string): Promise<boolean> {
    return !!(await BellSchedule.exists({ _id: id, tenantId }));
  }

  /** Every class named is a class of this school. */
  private static async assertClasses(tenantId: string, classIds: string[]): Promise<void> {
    if (classIds.length === 0) return;
    const found = await SchoolClass.countDocuments({ tenantId, _id: { $in: classIds.map((c) => new Types.ObjectId(c)) } });
    if (found !== classIds.length) {
      throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "classIds", message: "Choose classes from your school's list" }]);
    }
  }

  /** The rows of the day make sense (see slotProblems), said by the box they are about. */
  private static assertRows(slots: Slot[]): void {
    const problems = slotProblems(slots);
    if (problems.length > 0) throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", problems);
  }

  /** No class would follow two timings at once on a day. `id` is the timing being changed (null for a new one). */
  private static async assertNoClash(tenantId: string, id: string | null, candidate: Pick<ScheduleRule, "name" | "days" | "scope" | "classIds">): Promise<void> {
    const [others, classes] = await Promise.all([loadRules(tenantId), SchoolClass.find({ tenantId }).select("name").lean()]);
    const rules = [...others.filter((r) => r.id !== id), { ...candidate, id: id ?? "new", slots: [] }];
    const found = clashes(rules, classes.map((c) => c._id.toString())).filter((c) => c.first === candidate.name || c.second === candidate.name);
    if (found.length === 0) return;
    throw ScheduleService.clashError(found[0], candidate.name, classes);
  }

  /** "Class 5 already follows "Saturday" on Saturday...": the error for a class that two timings both claim on a day. */
  private static clashError(clash: Clash, mine: string, classes: { _id: Types.ObjectId; name: string }[]): ApiError {
    const other = clash.first === mine ? clash.second : clash.first;
    const who = clash.classId === FUTURE_CLASS ? "Every class" : (classes.find((c) => c._id.toString() === clash.classId)?.name ?? "A class");
    return ApiError.conflict(
      `${who} already follows "${other}" on ${DAY_NAMES[clash.day]}. A class follows one timing a day: give one of them other days or other classes.`,
      "SCHEDULE_CLASH",
      [{ path: "days", message: `${who} already follows "${other}" on ${dayList([clash.day])}` }]
    );
  }
}
