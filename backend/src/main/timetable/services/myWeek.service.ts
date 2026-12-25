import { Types } from "mongoose";
import { indiaNow } from "../../../utils/clock";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { teacherOfUser } from "../../classroom/services/access";
import { describeUnits } from "../../staff/services/classTeacher.service";
import { DAY_NAMES, type SlotKind } from "../constants";
import { minutesToClock } from "../time";
import { readDay } from "./arrangement.service";
import { slotViews } from "./grid.service";
import { FUTURE_CLASS, periodsOf, resolveSchedule, type Slot } from "./scheduleRules";
import { SpecialDayService } from "./specialDay.service";
import { TeacherTimingService, type Span } from "./teacherTiming.service";
import { shownLabelOf, unitDays, unitKey, type World } from "./world";

/** A lesson of the teacher's in a period. `helper`: they are the class's helper then. */
export interface MyLesson {
  classId: string;
  sectionId: string | null;
  label: string;
  subjectName: string;
  start: string;
  end: string;
  helper?: true;
  /** Today: put on them by the school because this teacher is away. */
  inPlaceOf?: string;
  /** Today: the school put this teacher in for it, as they are away. */
  takenBy?: string;
  /** That date the class writes this exam, so the period is not held. */
  exam?: string;
}

/** A class of the teacher's that writes a full exam on the date: when to come and the papers. */
export interface MyExamClass {
  classId: string;
  sectionId: string | null;
  label: string;
  names: string[];
  startTime: string;
  endTime: string;
  reportTime: string | null;
  papers: { subject: string; startTime: string; endTime: string }[];
}

/** The teacher's exam duty on the date. */
export interface MyDayDuty {
  examId: string;
  examName: string;
  room: string;
  startTime: string;
  endTime: string;
  reportTime: string | null;
  with: string[];
}

/** A row of the teacher's day: a period (with no lesson, they are free) or a break. */
export interface MyRow {
  kind: SlotKind;
  label: string;
  start: string;
  end: string;
  period: number | null;
  lessons: MyLesson[];
}

type Hours = { start: string; end: string };
const hoursOf = (span: Span | null): { hours?: Hours } => (span ? { hours: { start: minutesToClock(span.start), end: minutesToClock(span.end) } } : {});

export interface MyWeek {
  /** `off`: a weekday the teacher does not come. */
  days: { day: number; name: string; off: boolean; rows: MyRow[]; hours?: Hours }[];
  /** `hours`: when this teacher comes and leaves, sent only when their department keeps a teacher timing of its own. */
  today: { date: string; day: number; holiday: string | null; off: boolean; rows: MyRow[]; exams: MyExamClass[]; duties: MyDayDuty[]; hours?: Hours };
  /** Every class they have a subject (or a helper's place) in; `published` false: its periods are not shown until the school publishes it. */
  classes: { classId: string; sectionId: string | null; label: string; subjects: string[]; periods: number; published: boolean }[];
}

type Timed = Omit<MyLesson, "start" | "end"> & { start: number; end: number; period: number };

const overlaps = (a: { start: number; end: number }, b: { start: number; end: number }) => a.start < b.end && b.start < a.end;
const shown = ({ period: _period, start, end, ...lesson }: Timed): MyLesson => ({ ...lesson, start: minutesToClock(start), end: minutesToClock(end) });

/**
 * The rows of a day with the teacher's lessons in them; a lesson at a time the day's rows do not have gets a row of its own. `hours`: when the
 * teacher is at school, if not the whole day; a row outside them is left out unless they have a lesson in it.
 *
 * `moved`: lessons of a class whose times that day are its own (a special day for some classes): each is said once, at its time, and a period of
 * the day it runs into is not shown as free.
 */
function rowsOf(slots: readonly Slot[], lessons: Timed[], hours: Span | null, moved: ReadonlySet<Timed> = new Set()): MyRow[] {
  const placed = new Set<Timed>();
  const rows: MyRow[] = slotViews(slots).map((view, i) => {
    const here = view.kind === "period" ? lessons.filter((l) => (moved.has(l) ? l.start === slots[i].start && l.end === slots[i].end : overlaps(l, slots[i]))) : [];
    for (const l of here) placed.add(l);
    return { ...view, lessons: here.map(shown) };
  });
  const apart = [...moved].filter((l) => !placed.has(l));
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    if (rows[i].lessons.length > 0) continue;
    const taken = rows[i].kind === "period" && apart.some((l) => overlaps(l, slots[i]));
    if (taken || (hours && !overlaps(slots[i], hours))) rows.splice(i, 1);
  }
  for (const l of lessons) {
    if (!placed.has(l)) rows.push({ kind: "period", label: `Period ${l.period}`, start: minutesToClock(l.start), end: minutesToClock(l.end), period: null, lessons: [shown(l)] });
  }
  return rows.sort((a, b) => a.start.localeCompare(b.start));
}

/** The day the teacher's free periods are counted in: the school's own day, or (when it has none) the longest day of a class they take. */
function baseDay(world: World, weekday: number, lessons: { classId: string }[]): readonly Slot[] {
  const school = resolveSchedule(world.rules, FUTURE_CLASS, weekday);
  if (school) return school.slots;
  const theirs = lessons.flatMap((l) => resolveSchedule(world.rules, l.classId, weekday) ?? []);
  return theirs.sort((a, b) => periodsOf(b).length - periodsOf(a).length)[0]?.slots ?? [];
}

/** Whether this teacher is the helper of the class in a week kept the Mother teacher way (a helper is there whenever it has a lesson). */
const helps = (world: World, key: string, me: string) => world.timetables.get(key)?.style === "mother" && world.helpers.get(key) === me;

/** The teacher's lessons of a weekday in the published weeks, at each class's usual times. */
function lessonsOn(world: World, weekday: number, me: string): Timed[] {
  const found: Timed[] = [];
  for (const [key, timetable] of world.timetables) {
    if (timetable.status !== "published") continue;
    const periods = new Map(unitDays(world, timetable.classId).find((d) => d.day === weekday)?.periods.map((p) => [p.period, p]) ?? []);
    for (const cell of timetable.cells) {
      const span = periods.get(cell.period);
      if (cell.day !== weekday || !span) continue;
      for (const lesson of cell.lessons) {
        const own = (lesson.teacherId ?? world.allotments.get(key)?.get(lesson.subjectId)?.teacherId ?? null) === me;
        if (!own && !helps(world, key, me)) continue;
        found.push({
          classId: timetable.classId,
          sectionId: timetable.sectionId,
          label: shownLabelOf(world, timetable.classId, timetable.sectionId),
          subjectName: world.subjects.get(lesson.subjectId)?.name ?? "A subject",
          period: cell.period,
          start: span.start,
          end: span.end,
          ...(own ? {} : { helper: true as const }),
        });
      }
    }
  }
  return found.sort((a, b) => a.start - b.start || a.label.localeCompare(b.label));
}

/** Today's lessons: at today's times (a special day's), with the ones the school put on them and who takes theirs. */
function lessonsToday(day: Awaited<ReturnType<typeof readDay>>, me: string): Timed[] {
  const name = (id: Types.ObjectId) => day.world.teachers.get(id.toString())?.name ?? "A teacher";
  const found: Timed[] = [];
  for (const l of day.usual) {
    const key = unitKey(l.classId, l.sectionId);
    // The class writes an exam that date: the period is shown as not held, and nobody is put in for it.
    const exam = day.exams.get(l.classId);
    const same = (exam ? [] : day.subs).filter((s) => s.classId.toString() === l.classId && (s.sectionId?.toString() ?? null) === l.sectionId && s.period === l.period && s.absentTeacherId.toString() === l.teacherId);
    const put = same.find((s) => s.substituteTeacherId.toString() === me);
    const own = l.teacherId === me;
    if (!own && !put && !helps(day.world, key, me)) continue;
    const taker = own ? same[0] : undefined;
    found.push({
      classId: l.classId,
      sectionId: l.sectionId,
      label: shownLabelOf(day.world, l.classId, l.sectionId),
      subjectName: l.subjectName,
      period: l.period,
      start: l.start,
      end: l.end,
      ...(!own && !put ? { helper: true as const } : {}),
      ...(put ? { inPlaceOf: name(put.absentTeacherId) } : {}),
      ...(taker ? { takenBy: name(taker.substituteTeacherId) } : {}),
      ...(exam ? { exam: exam.names.join(" and ") } : {}),
    });
  }
  return found;
}

/**
 * What a teacher has in one class or section: the subjects given to them there and, once its week is published, their periods in it.
 * `asHelper` counts the lessons they are there for as the helper too (their own week); left out, only what they teach themselves.
 */
export function taughtIn(world: World, key: string, me: string, asHelper = false) {
  const timetable = world.timetables.get(key);
  const published = timetable?.status === "published";
  const subjects = new Set<string>();
  let periods = 0;
  if (published) {
    for (const cell of timetable.cells) {
      for (const lesson of cell.lessons) {
        const own = (lesson.teacherId ?? world.allotments.get(key)?.get(lesson.subjectId)?.teacherId ?? null) === me;
        if (!own && !(asHelper && helps(world, key, me))) continue;
        subjects.add(world.subjects.get(lesson.subjectId)?.name ?? "A subject");
        periods += 1;
      }
    }
  }
  // What the subject list gives them, placed or not (in a Mother teacher week the lessons alone say who takes what).
  if (!(published && timetable.style === "mother")) for (const a of world.allotments.get(key)?.values() ?? []) if (a.teacherId === me) subjects.add(a.subjectName);
  return { subjects: [...subjects].sort((a, b) => a.localeCompare(b)), periods, published };
}

/** Every class or section that has a subject list or a week. */
export const taughtUnits = (world: World) =>
  [...new Set([...world.allotments.keys(), ...world.timetables.keys()])].map((key) => {
    const [classId, section] = key.split(":");
    return { key, classId, sectionId: section === "-" ? null : section };
  });

/** The classes whose departments decide this teacher's hours: the ones they teach, help in or are the class teacher of. */
function theirClasses(world: World, me: string, heads: { classId: string }[]): string[] {
  const taught = taughtUnits(world).filter((u) => taughtIn(world, u.key, me, true).subjects.length > 0 || world.helpers.get(u.key) === me);
  return [...new Set([...taught, ...heads].map((u) => u.classId))];
}

/** The classes this teacher has anything in, in the school's class order, with what they teach there. */
async function classesOf(tenantId: string, world: World, yearId: Types.ObjectId, me: string): Promise<MyWeek["classes"]> {
  const found = taughtUnits(world).flatMap(({ key, classId, sectionId }) => {
    const mine = taughtIn(world, key, me, true);
    if (mine.subjects.length === 0) return [];
    return [{ classId: new Types.ObjectId(classId), sectionId: sectionId ? new Types.ObjectId(sectionId) : null, academicYearId: yearId, mine }];
  });
  const described = await describeUnits(tenantId, found);
  return described.map((d) => ({ classId: d.ref.classId, sectionId: d.ref.sectionId, label: d.ref.label, ...d.mine }));
}

const weekdayOfDate = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() || 7;

/** The classes of theirs that write a full exam that date: the ones they have a period in, and the ones they are class teacher or helper of. */
function examClassesOf(day: Awaited<ReturnType<typeof readDay>>, lessons: Timed[], me: string): MyExamClass[] {
  const units = new Map<string, { classId: string; sectionId: string | null }>();
  const add = (classId: string, sectionId: string | null) => {
    if (day.exams.has(classId)) units.set(unitKey(classId, sectionId), { classId, sectionId });
  };
  for (const l of lessons) add(l.classId, l.sectionId);
  for (const u of day.heads.get(me) ?? []) add(u.classId, u.sectionId);
  for (const [key, helper] of day.world.helpers) {
    const [classId, section] = key.split(":");
    if (helper === me) add(classId, section === "-" ? null : section);
  }
  return [...units.values()]
    .map(({ classId, sectionId }) => {
      const exam = day.exams.get(classId)!;
      return {
        classId,
        sectionId,
        label: shownLabelOf(day.world, classId, sectionId),
        names: exam.names,
        startTime: minutesToClock(exam.start),
        endTime: minutesToClock(exam.end),
        reportTime: exam.reportAt === null ? null : minutesToClock(exam.reportAt),
        papers: exam.papers.map((p) => ({ subject: day.world.subjects.get(p.subjectId)?.name ?? "A subject", startTime: minutesToClock(p.start), endTime: minutesToClock(p.end) })),
      };
    })
    .sort((a, b) => a.startTime.localeCompare(b.startTime) || a.label.localeCompare(b.label, undefined, { numeric: true }));
}

const dutiesOf = (day: Awaited<ReturnType<typeof readDay>>, me: string): MyDayDuty[] =>
  day.duties
    .filter((d) => d.teacherIds.includes(me))
    .map((d) => ({
      examId: d.examId,
      examName: d.examName,
      room: d.room,
      startTime: minutesToClock(d.start),
      endTime: minutesToClock(d.end),
      reportTime: d.reportAt === null ? null : minutesToClock(d.reportAt),
      with: d.teacherIds.filter((id) => id !== me).map((id) => day.world.teachers.get(id)?.name ?? "A teacher"),
    }));

/** One date as the teacher has it: that day's arrangement and times (a special day's), no rows on a holiday, and the day's exams and duty. */
async function dayFor(tenantId: string, date: string, yearId: Types.ObjectId, me: string) {
  const weekday = weekdayOfDate(date);
  const [day, specials] = await Promise.all([readDay(tenantId, date, yearId), SpecialDayService.between(tenantId, date, date)]);
  const { world } = day;
  const offDays = world.teachers.get(me)?.offDays ?? [];
  // A special day of the whole school has its own rows; one for some classes changes only their lessons' times.
  const special = specials.find((s) => s.classIds.length === 0);
  const lessons = lessonsToday(day, me);
  const slots = day.holiday ? [] : (special?.slots ?? baseDay(world, weekday, lessons));
  const hours = await TeacherTimingService.hoursOf(tenantId, world.rules, theirClasses(world, me, day.heads.get(me) ?? []));
  // A special day of the whole school has its own rows, which stand as they are.
  const mine = day.holiday || special ? null : hours(weekday);
  // The lessons of a class that keeps its own times today (a special day for some classes).
  // Also on a whole-school special day: a class's own special day wins over it (2026-12-25).
  const moved = new Set(lessons.filter((l) => specials.some((s) => s.classIds.some((c) => c.toString() === l.classId))));
  const shape: MyWeek["today"] = {
    date,
    day: weekday,
    holiday: day.holiday,
    off: offDays.includes(weekday),
    rows: day.holiday ? [] : rowsOf(slots, lessons, mine, moved),
    ...hoursOf(mine),
    exams: examClassesOf(day, lessons, me),
    duties: dutiesOf(day, me),
  };
  return { world, offDays, shape, hours };
}

/**
 * A teacher's own periods (2026-12-03): which class and subject they teach at what time, day by day, and the periods they are free; today with
 * the school's arrangement. Like every teacher they see published timetables only.
 */
export class MyWeekService {
  /** One day of their periods, any date (the arrows on their home). */
  static async day(tenantId: string, userId: string, date: string): Promise<MyWeek["today"]> {
    const teacher = await teacherOfUser(tenantId, userId);
    const yearId = teacher ? await AcademicYearService.activeYearId(tenantId) : null;
    if (!teacher || !yearId) return { date, day: weekdayOfDate(date), holiday: null, off: false, rows: [], exams: [], duties: [] };
    return (await dayFor(tenantId, date, yearId, teacher._id.toString())).shape;
  }

  static async get(tenantId: string, userId: string): Promise<MyWeek> {
    const teacher = await teacherOfUser(tenantId, userId);
    const yearId = teacher ? await AcademicYearService.activeYearId(tenantId) : null;
    const { date } = indiaNow();
    if (!teacher || !yearId) return { days: [], today: { date, day: weekdayOfDate(date), holiday: null, off: false, rows: [], exams: [], duties: [] }, classes: [] };
    const me = teacher._id.toString();
    const { world, offDays, shape: today, hours } = await dayFor(tenantId, date, yearId, me);

    const days: MyWeek["days"] = [];
    for (let d = 1; d <= 7; d += 1) {
      const lessons = lessonsOn(world, d, me);
      const slots = baseDay(world, d, lessons);
      if (slots.length === 0) continue;
      const mine = hours(d);
      days.push({ day: d, name: DAY_NAMES[d], off: offDays.includes(d), rows: rowsOf(slots, lessons, mine), ...hoursOf(mine) });
    }

    return { days, today, classes: await classesOf(tenantId, world, yearId, me) };
  }
}
