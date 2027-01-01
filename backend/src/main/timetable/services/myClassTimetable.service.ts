import { Types } from "mongoose";
import { indiaNow } from "../../../utils/clock";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { sameUnit, teacherOfUser } from "../../classroom/services/access";
import { CalendarService } from "../../classroom/services/calendar.service";
import { examWeekOf, weekOf, type ExamWeekDto } from "../../exams/services/days";
import { classPostsOf, type ClassPost } from "../../permissions/services/classPosts";
import { ClassTeacher } from "../../staff/models/ClassTeacher";
import { describeUnits } from "../../staff/services/classTeacher.service";
import { DAY_NAMES } from "../constants";
import { Substitution } from "../models/Substitution";
import { minutesToClock, weekOfDate } from "../time";
import type { CellIn } from "./checker";
import { classLeaves, type ClassLeavePeriod } from "./classLeaves";
import { slotViews, type GridDay } from "./grid.service";
import { resolveSchedule } from "./scheduleRules";
import { SpecialDayService, specialFor } from "./specialDay.service";
import { loadWorld, unitKey, type World } from "./world";

interface Named {
  id: string;
  name: string;
}

export interface TodayLesson {
  period: number;
  subjectId: string;
  subjectName: string;
  teacherId: string | null;
  teacherName: string | null;
  /** Who the school put in because that teacher is away; `until`: the teacher came back and took the rest of the period from then. */
  substitute?: { name: string; until: string | null };
}

export interface MyClassTimetable {
  classId: string;
  sectionId: string | null;
  label: string;
  post: ClassPost;
  classTeacher: Named | null;
  helper: Named | null;
  motherWay: boolean;
  /** The class's week, with only the teachers it names; null until the school publishes it. */
  week: { days: GridDay[]; cells: CellIn[]; allotments: { subjectId: string; subjectName: string; teacherId: string | null }[]; teachers: Named[] } | null;
  /** What the class studies: who teaches each subject, how many periods of the week it has and on which days. */
  subjects: { subjectId: string; name: string; teacherName: string | null; periods: number; days: number[] }[];
  /** `off`: why there are no classes today. `special`: the name of today's own timing (a PTM, a half day). */
  today: { date: string; day: number; off: string | null; special: string | null; slots: GridDay["slots"]; lessons: TodayLesson[] } | null;
  /** The exam days of the week asked for, for the class. */
  examDays: ExamWeekDto["days"];
  /** The week asked for (Monday to Sunday): `today` is only there for the one that holds today. */
  weekFrom: string;
  weekTo: string;
  /** The days of that week with no classes for this class: a holiday, or a special day that keeps the class at home. */
  offDays: { date: string; day: number; title: string }[];
  /** The periods of that week whose teacher is on leave (2026-12-31), and who was put in. */
  leaves: ClassLeavePeriod[];
}

const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

type Unit = { classId: string; sectionId: string | null };

/** The class's week as it is published: its days, lessons, subjects and the teachers those name. */
function weekOfUnit(world: World, unit: Unit): Pick<MyClassTimetable, "week" | "subjects"> {
  const key = unitKey(unit.classId, unit.sectionId);
  const allotments = [...(world.allotments.get(key)?.values() ?? [])];
  const days: GridDay[] = [];
  for (let day = 1; day <= 7; day += 1) {
    const schedule = resolveSchedule(world.rules, unit.classId, day);
    if (schedule) days.push({ day, name: DAY_NAMES[day], slots: slotViews(schedule.slots) });
  }
  // A lesson left in a period the day no longer has is not part of the week.
  const cells = (world.timetables.get(key)?.cells ?? []).filter((c) => days.some((d) => d.day === c.day && d.slots.some((s) => s.period === c.period)));
  const teacherOf = teacherLookup(world, key);

  const subjects = allotments.map((a) => {
    const placed = cells.filter((c) => c.lessons.some((l) => l.subjectId === a.subjectId));
    const named = placed.flatMap((c) => c.lessons.filter((l) => l.subjectId === a.subjectId).map(teacherOf));
    // Whoever has it in the week (a Mother teacher takes what the subject list gives another); before it is placed, the list's teacher.
    const ids = [...new Set(placed.length > 0 ? named : [a.teacherId])];
    const names = ids.flatMap((id) => world.teachers.get(id ?? "")?.name ?? []);
    return { subjectId: a.subjectId, name: a.subjectName, teacherName: names.length > 0 ? names.join(", ") : null, periods: placed.length, days: [...new Set(placed.map((c) => c.day))].sort((x, y) => x - y) };
  });

  const ids = new Set<string>([...allotments.map((a) => a.teacherId), ...cells.flatMap((c) => c.lessons.map(teacherOf))].filter((id): id is string => !!id));
  const teachers = [...ids].flatMap((id) => {
    const found = world.teachers.get(id);
    return found ? [{ id, name: found.name }] : [];
  });
  return { week: { days, cells, allotments: allotments.map((a) => ({ subjectId: a.subjectId, subjectName: a.subjectName, teacherId: a.teacherId })), teachers }, subjects };
}

/** A lesson's teacher: the one it names, or the one the class's subject list names. */
const teacherLookup = (world: World, key: string) => (lesson: { subjectId: string; teacherId: string | null }) => lesson.teacherId ?? world.allotments.get(key)?.get(lesson.subjectId)?.teacherId ?? null;

/** Today in the class: its periods (a special day's own, if today is one), who has each, and who was put in for a teacher who is away. */
async function todayOf(tenantId: string, world: World, unit: Unit, date: string): Promise<NonNullable<MyClassTimetable["today"]>> {
  const school = new Types.ObjectId(tenantId);
  const key = unitKey(unit.classId, unit.sectionId);
  const day = new Date(`${date}T00:00:00Z`).getUTCDay() || 7;
  const [holidays, specials, subs] = await Promise.all([
    CalendarService.holidaysBetween(school, date, date),
    SpecialDayService.between(tenantId, date, date),
    Substitution.find({ tenantId: school, date, classId: new Types.ObjectId(unit.classId), sectionId: unit.sectionId ? new Types.ObjectId(unit.sectionId) : null }).lean(),
  ]);
  const special = specialFor(specials, unit.classId);
  const rows = special ? special.slots : resolveSchedule(world.rules, unit.classId, day)?.slots;
  const off = holidays[0]?.title ?? (special && special.slots.length === 0 ? special.title : rows ? null : "No classes today");
  if (off || !rows) return { date, day, off, special: null, slots: [], lessons: [] };

  const slots = slotViews(rows);
  const teacherOf = teacherLookup(world, key);
  const lessons = (world.timetables.get(key)?.cells ?? [])
    .filter((c) => c.day === day && slots.some((s) => s.period === c.period))
    .sort((a, b) => a.period - b.period)
    .flatMap((cell) =>
      cell.lessons.map((lesson): TodayLesson => {
        const teacherId = teacherOf(lesson);
        const sub = subs.find((s) => s.period === cell.period && s.absentTeacherId.toString() === teacherId);
        const put = sub ? world.teachers.get(sub.substituteTeacherId.toString()) : undefined;
        return {
          period: cell.period,
          subjectId: lesson.subjectId,
          subjectName: world.subjects.get(lesson.subjectId)?.name ?? "A subject",
          teacherId,
          teacherName: world.teachers.get(teacherId ?? "")?.name ?? null,
          ...(sub && put ? { substitute: { name: put.name, until: sub.handedBackAt == null ? null : minutesToClock(sub.handedBackAt) } } : {}),
        };
      })
    );
  return { date, day, off: null, special: special?.title ?? null, slots, lessons };
}

/**
 * My class's timetable (2026-12-03): for a class teacher, a Mother teacher or a helper teacher, the week of each class they hold the post in:
 * what is studied, when, with whom, and who is taking each period today. Like every teacher they see a published timetable only.
 */
export class MyClassTimetableService {
  /** `offset`: 0 is this week, 1 the next, -1 the one before. The lessons are the same every week; what changes is its exams, holidays and special days. */
  static async get(tenantId: string, userId: string, offset = 0): Promise<MyClassTimetable[]> {
    const teacher = await teacherOfUser(tenantId, userId);
    const posts = teacher ? await classPostsOf(tenantId, teacher._id) : [];
    const yearId = posts.length > 0 ? await AcademicYearService.activeYearId(tenantId) : null;
    if (!yearId) return [];
    const school = new Types.ObjectId(tenantId);
    const todayDate = indiaNow().date;
    const date = offset === 0 ? todayDate : addDays(todayDate, 7 * offset);
    const [world, described, rows] = await Promise.all([
      // The week shown is the week of that date: a class may have its own timetable for Week 2, 3 and 4.
      loadWorld(tenantId, yearId, { week: weekOfDate(date) }),
      describeUnits(tenantId, posts.map((p) => ({ classId: p.classId, sectionId: p.sectionId, academicYearId: yearId, post: p.post }))),
      ClassTeacher.find({ tenantId: school, academicYearId: yearId }).select("classId sectionId teacherId helperTeacherId").lean(),
    ]);
    const named = (id: Types.ObjectId | null | undefined): Named | null => {
      const found = id ? world.teachers.get(id.toString()) : undefined;
      return found?.isActive ? { id: found.id, name: found.name } : null;
    };
    const { from: weekFrom, to: weekTo } = weekOf(date);
    const [holidays, noClasses] = await Promise.all([CalendarService.holidaysBetween(school, weekFrom, weekTo), SpecialDayService.noClasses(tenantId, weekFrom, weekTo)]);
    const offDaysOf = (classId: string) =>
      Array.from({ length: 7 }, (_, i) => addDays(weekFrom, i)).flatMap((d) => {
        const title = holidays.find((h) => h.startDate <= d && h.endDate >= d)?.title ?? noClasses(classId, d);
        return title ? [{ date: d, day: new Date(`${d}T00:00:00Z`).getUTCDay() || 7, title }] : [];
      });
    return Promise.all(
      described.map(async (d): Promise<MyClassTimetable> => {
        const unit = { classId: d.ref.classId, sectionId: d.ref.sectionId };
        const stored = world.timetables.get(unitKey(unit.classId, unit.sectionId));
        const row = rows.find((r) => sameUnit(r, unit));
        const head = { ...unit, label: d.ref.label, post: d.post, classTeacher: named(row?.teacherId), helper: named(row?.helperTeacherId), motherWay: stored?.style === "mother" };
        const weekHead = { weekFrom, weekTo };
        if (stored?.status !== "published") return { ...head, ...weekHead, week: null, subjects: [], today: null, examDays: [], offDays: [], leaves: [] };
        const [today, exams, leaves] = await Promise.all([offset === 0 ? todayOf(tenantId, world, unit, date) : Promise.resolve(null), examWeekOf(tenantId, yearId, unit.classId, date), classLeaves(tenantId, { ...unit, yearId }, world, { from: weekFrom, to: weekTo })]);
        return { ...head, ...weekHead, ...weekOfUnit(world, unit), today, examDays: exams.days, offDays: offDaysOf(unit.classId), leaves: leaves.periods };
      })
    );
  }
}
