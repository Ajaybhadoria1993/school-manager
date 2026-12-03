import { Types } from "mongoose";
import { indiaNow } from "../../../utils/clock";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { sameUnit, teacherOfUser } from "../../classroom/services/access";
import { CalendarService } from "../../classroom/services/calendar.service";
import { examWeekOf, type ExamWeekDto } from "../../exams/services/days";
import { classPostsOf, type ClassPost } from "../../permissions/services/classPosts";
import { ClassTeacher } from "../../staff/models/ClassTeacher";
import { describeUnits } from "../../staff/services/classTeacher.service";
import { DAY_NAMES } from "../constants";
import { Substitution } from "../models/Substitution";
import { minutesToClock } from "../time";
import type { CellIn } from "./checker";
import { slotViews, type GridDay } from "./grid.service";
import { resolveSchedule } from "./scheduleRules";
import { SpecialDayService } from "./specialDay.service";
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
  /** The exam days of this week for the class. */
  examDays: ExamWeekDto["days"];
}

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
  const special = specials.find((s) => s.classIds.length === 0 || s.classIds.some((c) => c.toString() === unit.classId));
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
  static async get(tenantId: string, userId: string): Promise<MyClassTimetable[]> {
    const teacher = await teacherOfUser(tenantId, userId);
    const posts = teacher ? await classPostsOf(tenantId, teacher._id) : [];
    const yearId = posts.length > 0 ? await AcademicYearService.activeYearId(tenantId) : null;
    if (!yearId) return [];
    const school = new Types.ObjectId(tenantId);
    const [world, described, rows] = await Promise.all([
      loadWorld(tenantId, yearId),
      describeUnits(tenantId, posts.map((p) => ({ classId: p.classId, sectionId: p.sectionId, academicYearId: yearId, post: p.post }))),
      ClassTeacher.find({ tenantId: school, academicYearId: yearId }).select("classId sectionId teacherId helperTeacherId").lean(),
    ]);
    const named = (id: Types.ObjectId | null | undefined): Named | null => {
      const found = id ? world.teachers.get(id.toString()) : undefined;
      return found?.isActive ? { id: found.id, name: found.name } : null;
    };
    const date = indiaNow().date;
    return Promise.all(
      described.map(async (d): Promise<MyClassTimetable> => {
        const unit = { classId: d.ref.classId, sectionId: d.ref.sectionId };
        const stored = world.timetables.get(unitKey(unit.classId, unit.sectionId));
        const row = rows.find((r) => sameUnit(r, unit));
        const head = { ...unit, label: d.ref.label, post: d.post, classTeacher: named(row?.teacherId), helper: named(row?.helperTeacherId), motherWay: stored?.style === "mother" };
        if (stored?.status !== "published") return { ...head, week: null, subjects: [], today: null, examDays: [] };
        const [today, exams] = await Promise.all([todayOf(tenantId, world, unit, date), examWeekOf(tenantId, yearId, unit.classId, date)]);
        return { ...head, ...weekOfUnit(world, unit), today, examDays: exams.days };
      })
    );
  }
}
