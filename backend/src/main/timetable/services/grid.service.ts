import { Types } from "mongoose";
import { Notify } from "../../notifications/services/events";
import { ApiError } from "../../../utils/ApiError";
import { isDuplicateKey } from "../../academics/services/shared";
import { ClassTeacher } from "../../staff/models/ClassTeacher";
import { Allotment } from "../../subjects/models/Allotment";
import { MAX_PERIODS_PER_WEEK } from "../../subjects/constants";
import { DAY_NAMES, type SlotKind, type TimetableStyle } from "../constants";
import { BASE_WEEK, Timetable } from "../models/Timetable";
import { TIMETABLE_WEEKS } from "../constants";
import type { SaveGridInput, LessonTeacherInput } from "../schemas/timetable.schemas";
import { minutesToClock, overlaps } from "../time";
import { analyse, type AllotmentInfo, type CellIn, type Issue } from "./checker";
import { resolveSchedule, type Slot } from "./scheduleRules";
import { resolveUnit, type Unit } from "./unit";
import { busyFrom, checksOf, loadWorld, unitDays, unitKey, type World } from "./world";
import { assertPrePrimary } from "./prePrimary";
import { oneDayList, type OneDayDto } from "./oneDay";
import { applySubjectPlans, otherWeekIssues, planChanges } from "./teacherChange";
import { adoptMainTeachers } from "./mainTeacher";

export interface GridDay {
  day: number;
  name: string;
  /** The rows of the day as the class lives them: periods (numbered), the lunch, other breaks. */
  slots: { kind: SlotKind; label: string; start: string; end: string; period: number | null }[];
}

export interface GridView {
  /** The week this timetable is for (1 to 4), and which weeks have a timetable of their own (the others follow Week 1). */
  week: number;
  weeks: { week: number; own: boolean }[];
  unit: { classId: string; className: string; sectionId: string | null; sectionName: string | null; label: string; academicYear: { id: string; name: string } };
  /** False until the first save: the grid is empty and nothing is stored yet. */
  exists: boolean;
  status: "draft" | "published";
  publishedAt: string | null;
  updatedAt: string | null;
  days: GridDay[];
  cells: CellIn[];
  /** What the class studies, with its teacher and choice. */
  allotments: { subjectId: string; subjectName: string; subjectCode: string | null; category: "academic" | "activity"; periodsPerWeek: number; blockSize: number; teacherId: string | null; group: string | null }[];
  /** The teachers a lesson may have: the school's, and any named here that has since left. */
  teachers: { id: string; name: string; isActive: boolean; offDays: number[]; maxPerDay: number | null; maxPerWeek: number | null; subjectIds: string[] }[];
  /** What other classes take, at the times of this class's periods: a teacher or a room that cannot be used there. */
  busy: { day: number; period: number; teacherId: string | null; room: string | null; where: string; subjectName: string }[];
  /** The periods each teacher already has in other classes, by day and in all (for their daily and weekly limits). */
  load: { teacherId: string; perDay: Record<string, number>; week: number }[];
  issues: Issue[];
  stats: { total: number; filled: number; free: number; placed: Record<string, number> };
  /** The unit's class teacher this year (in a Pre-Primary class, the mother teacher the screen puts on its periods), or nobody. */
  classTeacher: { id: string; name: string } | null;
  /** How the week is kept, and the helper teacher of a Pre-Primary class. */
  style: TimetableStyle;
  helper: { id: string; name: string } | null;
  /** The periods given to another teacher for one date, from today (2026-12-10). */
  oneDay: OneDayDto[];
}

/** The rows of a day as a class lives them: its periods numbered from 1, the lunch and the other breaks. */
export function slotViews(slots: readonly Slot[]): GridDay["slots"] {
  let n = 0;
  return slots.map((slot) => {
    const period = slot.kind === "period" ? (n += 1) : null;
    return {
      kind: slot.kind,
      label: slot.kind === "period" ? slot.label || `Period ${period}` : slot.label,
      start: minutesToClock(slot.start),
      end: minutesToClock(slot.end),
      period,
    };
  });
}

const NO_TIMING = (label: string) => ApiError.conflict(`${label} has no timing yet. Set the school's timings first.`, "NO_TIMING");

/** Stored lessons as the checker reads them. */
const cellsOf = (world: World, key: string): CellIn[] => (world.timetables.get(key)?.cells ?? []).map((c) => ({ ...c, lessons: c.lessons.map((l) => ({ ...l })) }));

/** One grid as it is sent: the timing, the lessons, what is studied, and what can and cannot be done. `cells` default to the stored ones. */
export function buildView(world: World, unit: Unit, cells?: CellIn[]): GridView {
  const key = unitKey(unit.classId, unit.sectionId);
  const stored = world.timetables.get(key);
  const days = unitDays(world, unit.classId);
  const grid = cells ?? cellsOf(world, key);
  const allotments = world.allotments.get(key) ?? new Map();
  const busy = busyFrom(world, key);
  const result = analyse({ days, cells: grid, allotments, teachers: world.teachers, busy, ...checksOf(world, key) });
  const helper = world.teachers.get(world.helpers.get(key) ?? "");

  const dayViews: GridDay[] = days.map(({ day }) => {
    const schedule = resolveSchedule(world.rules, unit.classId, day)!;
    return { day, name: DAY_NAMES[day], slots: slotViews(schedule.slots) };
  });

  const named = new Set<string>([...allotments.values()].flatMap((a) => (a.teacherId ? [a.teacherId] : [])));
  for (const cell of grid) for (const lesson of cell.lessons) if (lesson.teacherId) named.add(lesson.teacherId);
  const teachers = [...world.teachers.values()]
    .filter((t) => t.isActive || named.has(t.id))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));

  const busyHere: GridView["busy"] = [];
  for (const { day, periods } of days) {
    for (const span of periods) {
      for (const b of busy) {
        if (b.day === day && overlaps(b, span) && (b.teacherId || b.room)) {
          busyHere.push({ day, period: span.period, teacherId: b.teacherId, room: b.room, where: b.where, subjectName: b.subjectName });
        }
      }
    }
  }

  const load = new Map<string, { perDay: Record<string, number>; week: number }>();
  for (const b of busy) {
    if (!b.teacherId) continue;
    const entry = load.get(b.teacherId) ?? { perDay: {}, week: 0 };
    entry.perDay[String(b.day)] = (entry.perDay[String(b.day)] ?? 0) + 1;
    entry.week += 1;
    load.set(b.teacherId, entry);
  }

  const ownWeeks = stored?.ownWeeks ?? [];
  return {
    week: stored?.week ?? 1,
    weeks: TIMETABLE_WEEKS.map((w) => ({ week: w, own: ownWeeks.includes(w) })),
    unit: { classId: unit.classId, className: unit.className, sectionId: unit.sectionId, sectionName: unit.sectionName, label: unit.label, academicYear: { id: unit.yearId.toString(), name: unit.yearName } },
    exists: !!stored,
    status: stored?.status ?? "draft",
    publishedAt: null,
    updatedAt: null,
    days: dayViews,
    cells: grid,
    allotments: [...allotments.values()].map((a) => ({
      subjectId: a.subjectId,
      subjectName: a.subjectName,
      subjectCode: world.subjects.get(a.subjectId)?.code ?? null,
      category: world.subjects.get(a.subjectId)?.category ?? "academic",
      periodsPerWeek: a.periodsPerWeek,
      blockSize: a.blockSize,
      teacherId: a.teacherId,
      group: a.group,
    })),
    teachers: teachers.map((t) => ({ id: t.id, name: t.name, isActive: t.isActive, offDays: t.offDays, maxPerDay: t.maxPerDay, maxPerWeek: t.maxPerWeek, subjectIds: t.subjectIds })),
    busy: busyHere,
    load: [...load].map(([teacherId, v]) => ({ teacherId, ...v })),
    issues: result.issues,
    stats: { total: result.total, filled: result.total - result.free, free: result.free, placed: Object.fromEntries(result.placed) },
    classTeacher: null,
    style: stored?.style ?? "subjects",
    helper: helper ? { id: helper.id, name: helper.name } : null,
    oneDay: [],
  };
}

/** The rule violations that stop a timetable from being kept, said as the API says every refusal. */
export function clashError(errors: Issue[]): ApiError {
  const first = errors[0];
  const message = errors.length === 1 ? first.message : `${first.message} (and ${errors.length - 1} more)`;
  return ApiError.conflict(message, "TIMETABLE_CLASHES", errors.map((e) => ({ path: e.day && e.period ? `d${e.day}p${e.period}` : "cells", message: e.message, code: e.code })));
}

/** A week's lessons as one line, to tell whether two weeks hold the same. */
const canon = (cells: { day: number; period: number; lessons: { subjectId: unknown; teacherId?: unknown; room?: string | null }[] }[]) =>
  [...cells]
    .sort((a, b) => a.day - b.day || a.period - b.period)
    .map((c) => `${c.day}.${c.period}:${c.lessons.map((l) => `${String(l.subjectId)}/${l.teacherId ? String(l.teacherId) : ""}/${l.room ?? ""}`).sort().join("+")}`)
    .join("|");

/**
 * Which weeks have a timetable of their own (2026-12-25, the owner: "khali rkha h fir bh aa rah confusion h"): a week that is stored but holds exactly
 * what Week 1 holds (both empty, say) is not shown as its own, so it has no dot and no "Same as Week 1". Week 1 is always its own.
 */
async function weeksOf(tenantId: string, unit: Unit): Promise<GridView["weeks"]> {
  const docs = await Timetable.find({ tenantId: new Types.ObjectId(tenantId), academicYearId: unit.yearId, classId: new Types.ObjectId(unit.classId), sectionId: unit.sectionId ? new Types.ObjectId(unit.sectionId) : null })
    .select("week cells")
    .lean();
  const base = canon(docs.find((d) => (d.week ?? 1) === 1)?.cells ?? []);
  return TIMETABLE_WEEKS.map((w) => {
    const doc = docs.find((d) => (d.week ?? 1) === w);
    return { week: w, own: !!doc && (w === 1 || canon(doc.cells) !== base) };
  });
}

/** What is stored of a class's timetable that the view cannot say (when it was changed and published), the unit's class teacher and which weeks are its own. */
async function stamps(tenantId: string, unit: Unit, world: World): Promise<{ publishedAt: string | null; updatedAt: string | null; classTeacher: GridView["classTeacher"]; oneDay: OneDayDto[]; weeks: GridView["weeks"] }> {
  const doc = await Timetable.findOne({ tenantId: new Types.ObjectId(tenantId), academicYearId: unit.yearId, classId: new Types.ObjectId(unit.classId), sectionId: unit.sectionId ? new Types.ObjectId(unit.sectionId) : null, week: BASE_WEEK })
    .select("publishedAt updatedAt")
    .lean();
  const head = await ClassTeacher.findOne({ tenantId: new Types.ObjectId(tenantId), academicYearId: unit.yearId, classId: new Types.ObjectId(unit.classId), sectionId: unit.sectionId ? new Types.ObjectId(unit.sectionId) : null })
    .select("teacherId")
    .lean();
  const teacher = head ? world.teachers.get(head.teacherId.toString()) : undefined;
  return { publishedAt: doc?.publishedAt ? doc.publishedAt.toISOString() : null, updatedAt: doc ? doc.updatedAt.toISOString() : null, classTeacher: teacher ? { id: teacher.id, name: teacher.name } : null, oneDay: await oneDayList(tenantId, unit, world), weeks: await weeksOf(tenantId, unit) };
}

/**
 * Clear > Only the teachers (2026-12-25): the class's subjects name no main teacher. The other weeks' documents keep who they had: a lesson of
 * theirs that followed the main teacher names them now. (A week that follows Week 1 follows its document, so it is kept or cleared with it.)
 */
async function dropMainTeachers(filter: { tenantId: Types.ObjectId; academicYearId: Types.ObjectId; classId: Types.ObjectId; sectionId: Types.ObjectId | null }, week: number, dropped: Map<string, string>) {
  const docs = await Timetable.find(filter).select("week cells").lean();
  for (const doc of docs) {
    const docWeek = doc.week === 2 || doc.week === 3 || doc.week === 4 ? doc.week : 1;
    if (docWeek === week) continue;
    let changed = false;
    const cells = doc.cells.map((c) => ({
      ...c,
      lessons: c.lessons.map((l) => {
        const main = l.teacherId ? undefined : dropped.get(l.subjectId.toString());
        if (!main) return l;
        changed = true;
        return { ...l, teacherId: new Types.ObjectId(main) };
      }),
    }));
    if (changed) await Timetable.updateOne({ _id: doc._id, tenantId: filter.tenantId }, { $set: { cells } });
  }
  await Allotment.updateMany({ ...filter, subjectId: { $in: [...dropped.keys()].map((id) => new Types.ObjectId(id)) } }, { $set: { teacherId: null } });
}

export class GridService {
  /** A class's timetable as it stands. `drafts`: the caller makes timetables; anyone else (a teacher, a parent) sees only one that has been saved. */
  static async get(tenantId: string, drafts: boolean, classId: string, sectionId: string | null, week = 1): Promise<GridView> {
    const unit = await resolveUnit(tenantId, classId, sectionId);
    const world = await loadWorld(tenantId, unit.yearId, { week });
    const stored = world.timetables.get(unitKey(unit.classId, unit.sectionId));
    if (!drafts && stored?.status !== "published") {
      throw ApiError.notFound("This timetable has not been made yet.", "TIMETABLE_NOT_PUBLISHED");
    }
    return { ...buildView(world, unit), ...(await stamps(tenantId, unit, world)) };
  }

  /**
   * Keeps a class's timetable as the person made it: every lesson in a period the class has, with a teacher who is free and comes that
   * day. Any subject of the school that is in use may be put in: one the class did not study yet joins its list (with the periods it was
   * given here, no teacher, single periods), once the whole grid has passed the checks. One request, the whole grid; what is not sent is
   * not kept (an empty grid clears it). There are no drafts: what is saved is what the class's teachers and parents see at once.
   */
  static async save(tenantId: string, userId: string, input: SaveGridInput): Promise<GridView> {
    const unit = await resolveUnit(tenantId, input.classId, input.sectionId);
    const week = input.week ?? 1;
    const world = await loadWorld(tenantId, unit.yearId, { week });
    const key = unitKey(unit.classId, unit.sectionId);
    const days = unitDays(world, unit.classId);
    if (days.length === 0) throw NO_TIMING(unit.label);
    const style = input.style ?? world.timetables.get(key)?.style ?? "subjects";
    if (input.style === "mother") await assertPrePrimary(tenantId, unit.classId);
    const allotments = new Map(world.allotments.get(key) ?? new Map<string, AllotmentInfo>());

    // The subjects put in that the class does not study yet, with how many periods each was given.
    const added = new Map<string, number>();
    for (const c of input.cells) for (const l of c.lessons) if (!allotments.has(l.subjectId)) added.set(l.subjectId, (added.get(l.subjectId) ?? 0) + 1);
    for (const [subjectId, count] of added) {
      const subject = world.subjects.get(subjectId);
      if (!subject) throw ApiError.conflict("A subject in this timetable is not one of your school's subjects.", "SUBJECT_NOT_AVAILABLE");
      if (!subject.isActive) throw ApiError.conflict(`${subject.name} is archived. Bring it back on the Subjects page first.`, "SUBJECT_NOT_AVAILABLE");
      allotments.set(subjectId, { subjectId, subjectName: subject.name, periodsPerWeek: Math.min(count, MAX_PERIODS_PER_WEEK), blockSize: 1, teacherId: null, group: null });
    }

    // Clear > Only the teachers: the subject list names nobody from here on (what it named is kept for the other weeks, below).
    const dropped = new Map<string, string>();
    if (input.clearTeachers) {
      for (const [subjectId, info] of allotments) {
        if (!info.teacherId) continue;
        dropped.set(subjectId, info.teacherId);
        allotments.set(subjectId, { ...info, teacherId: null });
      }
    }

    // What the school answered about a new teacher: the main teachers it changes are used for everything below.
    const plans = planChanges(world, allotments, input, world.timetables.get(key)?.cells ?? []);

    // A lesson names a teacher only when it is not the one the class's subject list names, so a later change of that teacher follows.
    const cells: CellIn[] = [...input.cells]
      .sort((a, b) => a.day - b.day || a.period - b.period)
      .map((c) => ({
        day: c.day,
        period: c.period,
        lessons: c.lessons.map((l) => ({ subjectId: l.subjectId, teacherId: l.teacherId && l.teacherId === allotments.get(l.subjectId)?.teacherId ? null : l.teacherId, room: l.room })),
      }));

    const errors = (await GridService.clashesIn(tenantId, unit, key, week, cells, allotments, style, world)).filter((i) => i.level === "error");
    errors.push(...(await otherWeekIssues(tenantId, unit, week, world, plans, allotments, style)));
    if (errors.length > 0) throw clashError(errors);

    const filter = { tenantId: new Types.ObjectId(tenantId), academicYearId: unit.yearId, classId: new Types.ObjectId(unit.classId), sectionId: unit.sectionId ? new Types.ObjectId(unit.sectionId) : null };
    // The class's own (Week 1) document is the one that keeps its status and style; a later week's own timetable is a document beside it.
    const where = week === 1 ? { ...filter, week: BASE_WEEK } : { ...filter, week };
    if (added.size > 0) {
      const after = world.allotments.get(key)?.size ?? 0;
      const rows = [...added.keys()].map((subjectId, i) => ({
        ...filter,
        subjectId: new Types.ObjectId(subjectId),
        periodsPerWeek: allotments.get(subjectId)!.periodsPerWeek,
        blockSize: 1,
        teacherId: null,
        group: null,
        groupKey: null,
        position: after + i,
      }));
      try {
        await Allotment.insertMany(rows, { ordered: false });
      } catch (err) {
        // Added at the same moment by another save: the class studies it, which is what was wanted.
        if (!isDuplicateKey(err)) throw err;
      }
    }
    const document = cells.map((c) => ({
      day: c.day,
      period: c.period,
      lessons: c.lessons.map((l) => ({ subjectId: new Types.ObjectId(l.subjectId), teacherId: l.teacherId ? new Types.ObjectId(l.teacherId) : null, room: l.room })),
    }));
    const stored = world.timetables.get(key);
    const hadOwn = !!stored?.ownWeeks?.includes(week);
    const previous = hadOwn ? stored!.cells : null;
    if (week > 1) {
      // The class's Week 1 document must exist (it holds the status and the style); made empty when there is none yet.
      await GridService.upsert({ ...filter, week: BASE_WEEK }, { $setOnInsert: { cells: [], style: stored?.style ?? "subjects" } });
      if (input.style) await Timetable.updateOne({ ...filter, week: BASE_WEEK }, { $set: { style: input.style } });
    }
    await GridService.upsert(where, { $set: { cells: document, style, updatedBy: new Types.ObjectId(userId) } });
    // Another class saved at the same moment may have taken the same teacher: checked once more against what is stored now (see `settleRace`).
    const raced = await GridService.settleRace(tenantId, unit, key, cells, allotments, style, week);
    if (raced.length > 0) {
      if (hadOwn || week === 1) await Timetable.updateOne(where, { $set: { cells: previous ? GridService.toDocument(previous) : [], style: stored?.style ?? "subjects" } });
      else await Timetable.deleteOne(where);
      throw clashError(raced);
    }
    if (cells.length > 0) await GridService.goLive(tenantId, userId, unit);
    await applySubjectPlans(tenantId, unit, week, plans);
    if (dropped.size > 0) await dropMainTeachers(filter, week, dropped);
    else await adoptMainTeachers(tenantId, unit);
    return GridService.reload(tenantId, unit, week);
  }

  /**
   * One period of one lesson is given to another teacher (2026-12-19: the clash list of the School timings page), in the week whose own
   * timetable holds it. It is a save of the class's week like any other, for this period only: the subject's main teacher stays, and who
   * writes its exam chapters stays as it was.
   */
  static async changeLessonTeacher(tenantId: string, userId: string, input: LessonTeacherInput): Promise<GridView> {
    const unit = await resolveUnit(tenantId, input.classId, input.sectionId);
    const world = await loadWorld(tenantId, unit.yearId, { week: input.week });
    const key = unitKey(unit.classId, unit.sectionId);
    const table = world.timetables.get(key);
    // A week with no timetable of its own follows Week 1: there is nothing of its own to change.
    const cells = input.week === 1 || table?.ownWeeks?.includes(input.week) ? (table?.cells ?? []) : [];
    const here = (c: CellIn) => c.day === input.day && c.period === input.period;
    const lesson = cells.find(here)?.lessons.find((l) => l.subjectId === input.subjectId);
    if (!lesson) throw ApiError.conflict("That lesson is not in this timetable any more.", "LESSON_GONE");
    const previous = lesson.teacherId ?? world.allotments.get(key)?.get(input.subjectId)?.teacherId ?? null;
    const writes = await Allotment.exists({
      tenantId: new Types.ObjectId(tenantId),
      academicYearId: unit.yearId,
      classId: new Types.ObjectId(unit.classId),
      sectionId: unit.sectionId ? new Types.ObjectId(unit.sectionId) : null,
      subjectId: new Types.ObjectId(input.subjectId),
      chapterWriterIds: new Types.ObjectId(input.teacherId),
    });
    return GridService.save(tenantId, userId, {
      classId: input.classId,
      sectionId: input.sectionId,
      week: input.week,
      cells: cells.map((c) => (here(c) ? { ...c, lessons: c.lessons.map((l) => (l.subjectId === input.subjectId ? { ...l, teacherId: input.teacherId } : l)) } : c)),
      changes: previous && previous !== input.teacherId ? [{ subjectId: input.subjectId, teacherId: input.teacherId, previousTeacherId: previous, scope: "period", topics: !!writes }] : [],
    });
  }

  /**
   * The checks of a save are made on what the database held a moment BEFORE the write, and there are no transactions: two classes saved at
   * the same moment with the same teacher could each pass them and both be kept (a teacher in two places, 2026-11-18). So a timetable that was
   * just written is checked once more against what is stored NOW; if the other class got there first (or at the same time), the one just written
   * is put back as it was and refused. When both land at once both may be refused: nobody is ever left in two places, and the person saves again.
   */
  static async settleRace(tenantId: string, unit: Unit, key: string, cells: CellIn[], allotments: Map<string, AllotmentInfo>, style?: TimetableStyle, week = 1): Promise<Issue[]> {
    return (await GridService.clashesIn(tenantId, unit, key, week, cells, allotments, style)).filter((i) => i.level === "error");
  }

  /**
   * What is wrong with `cells` as the class's timetable for `week`: checked against what every other class has in that week. A Week 1 timetable is
   * also the timetable of every week that has none of its own, so those weeks are checked too (an issue found there says which week it is in).
   * `world` is the world of `week` when the caller has it already; otherwise (a race check) every world is read now.
   */
  static async clashesIn(tenantId: string, unit: Unit, key: string, week: number, cells: CellIn[], allotments: Map<string, AllotmentInfo>, style?: TimetableStyle, world?: World): Promise<Issue[]> {
    const base = world ?? (await loadWorld(tenantId, unit.yearId, { week }));
    const own = base.timetables.get(key)?.ownWeeks ?? [];
    const weeks = week === 1 ? TIMETABLE_WEEKS.filter((w) => w === 1 || !own.includes(w)) : [week];
    const issues: Issue[] = [];
    const said = new Set<string>();
    const sameAs = (i: Issue) => `${i.level}|${i.code}|${i.day ?? ""}|${i.period ?? ""}|${i.message}`;
    for (const w of weeks) {
      const there = w === week ? base : await loadWorld(tenantId, unit.yearId, { week: w });
      const found = analyse({ days: unitDays(there, unit.classId), cells, allotments, teachers: there.teachers, busy: busyFrom(there, key), ...checksOf(there, key, style) }).issues;
      // What is wrong in the week saved is said as it always was; a following week says only what is NEW there (the same thing again is not repeated).
      for (const i of found) {
        if (w !== week && said.has(sameAs(i))) continue;
        said.add(sameAs(i));
        issues.push(w === week ? i : { ...i, message: `In Week ${w}, which follows Week 1: ${i.message}` });
      }
    }
    return issues;
  }

  /** A week (2 to 4) goes back to following Week 1: its own timetable is taken away, unless Week 1's would put a teacher in two places in that week. */
  static async resetWeek(tenantId: string, classId: string, sectionId: string | null, week: number): Promise<GridView> {
    if (week < 2) throw ApiError.badRequest("Week 1 is the class's own timetable: it cannot follow another week.", "WEEK_1", [{ path: "week", message: "Choose Week 2, 3 or 4" }]);
    const unit = await resolveUnit(tenantId, classId, sectionId);
    const key = unitKey(unit.classId, unit.sectionId);
    const first = await loadWorld(tenantId, unit.yearId, { week: 1 });
    const weekWorld = await loadWorld(tenantId, unit.yearId, { week });
    const cells = cellsOf(first, key);
    const errors = analyse({ days: unitDays(weekWorld, unit.classId), cells, allotments: weekWorld.allotments.get(key) ?? new Map(), teachers: weekWorld.teachers, busy: busyFrom(weekWorld, key), ...checksOf(weekWorld, key) }).issues.filter((i) => i.level === "error");
    if (errors.length > 0) throw clashError(errors.map((i) => ({ ...i, message: `Week ${week} cannot follow Week 1: ${i.message}` })));
    await Timetable.deleteOne({ tenantId: new Types.ObjectId(tenantId), academicYearId: unit.yearId, classId: new Types.ObjectId(unit.classId), sectionId: unit.sectionId ? new Types.ObjectId(unit.sectionId) : null, week });
    return GridService.reload(tenantId, unit, week);
  }

  /** Stored cells as the document keeps them (ids as ObjectIds). */
  static toDocument(cells: CellIn[]) {
    return cells.map((c) => ({
      day: c.day,
      period: c.period,
      lessons: c.lessons.map((l) => ({ subjectId: new Types.ObjectId(l.subjectId), teacherId: l.teacherId ? new Types.ObjectId(l.teacherId) : null, room: l.room })),
    }));
  }

  /** Makes a class's saved week the one teachers and parents see; the first time, the class's teachers are told. */
  static async goLive(tenantId: string, userId: string, unit: Unit): Promise<void> {
    const res = await Timetable.updateOne(
      { tenantId: new Types.ObjectId(tenantId), academicYearId: unit.yearId, classId: new Types.ObjectId(unit.classId), sectionId: unit.sectionId ? new Types.ObjectId(unit.sectionId) : null, week: BASE_WEEK, status: { $ne: "published" } },
      { $set: { status: "published", publishedAt: new Date(), publishedBy: new Types.ObjectId(userId) } }
    );
    if (res.modifiedCount > 0) Notify.timetablePublished(tenantId, userId, unit);
  }

  /**
   * The checks of every week of a saved timetable, and live if they pass (no screen asks for this since 2026-12-11: saving does it). Refused for an empty timetable and for one that has clashes (a timing
   * changed under it, a teacher given two places since it was saved).
   */
  static async publish(tenantId: string, userId: string, classId: string, sectionId: string | null, week = 1): Promise<GridView> {
    const unit = await resolveUnit(tenantId, classId, sectionId);
    const world = await loadWorld(tenantId, unit.yearId);
    const key = unitKey(unit.classId, unit.sectionId);
    const stored = world.timetables.get(key);
    if (!stored || stored.cells.length === 0) {
      throw ApiError.conflict(`${unit.label} has no lessons yet. Put some lessons in before publishing.`, "TIMETABLE_EMPTY");
    }
    // Every week is what teachers will see, so every week's timetable (its own, or Week 1's) is checked.
    const errors: Issue[] = [];
    const said = new Set<string>();
    for (const w of TIMETABLE_WEEKS) {
      const there = w === 1 ? world : await loadWorld(tenantId, unit.yearId, { week: w });
      const found = analyse({ days: unitDays(there, unit.classId), cells: cellsOf(there, key), allotments: there.allotments.get(key) ?? new Map(), teachers: there.teachers, busy: busyFrom(there, key), ...checksOf(there, key) }).issues.filter((i) => i.level === "error");
      for (const i of found) {
        const same = `${i.code}|${i.day ?? ""}|${i.period ?? ""}|${i.message}`;
        if (w !== 1 && said.has(same)) continue;
        said.add(same);
        errors.push(w === 1 ? i : { ...i, message: `In Week ${w}: ${i.message}` });
      }
    }
    if (errors.length > 0) throw clashError(errors);

    await GridService.goLive(tenantId, userId, unit);
    await adoptMainTeachers(tenantId, unit);
    return GridService.reload(tenantId, unit, week);
  }

  /** The view as it is now, read again from the database. */
  static async reload(tenantId: string, unit: Unit, week = 1): Promise<GridView> {
    const world = await loadWorld(tenantId, unit.yearId, { week });
    return { ...buildView(world, unit), ...(await stamps(tenantId, unit, world)) };
  }

  /** Creates the timetable of a unit on its first save (a race between two first saves is settled by the unique index). */
  static async upsert(filter: Record<string, unknown>, update: Record<string, unknown>): Promise<void> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        await Timetable.updateOne(filter, { ...update, $setOnInsert: { ...((update.$setOnInsert as object | undefined) ?? {}), status: "draft" } }, { upsert: true });
        return;
      } catch (err) {
        if (attempt === 1 || !(typeof err === "object" && err !== null && "code" in err && (err as { code: unknown }).code === 11000)) throw err;
      }
    }
  }
}
