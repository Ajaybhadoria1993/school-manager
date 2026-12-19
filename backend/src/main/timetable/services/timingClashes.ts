import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { openYearIds } from "../../subjects/services/subject.service";
import { TIMETABLE_WEEKS } from "../constants";
import { minutesToClock, overlaps } from "../time";
import { analyse, type Busy, type CellIn, type Issue } from "./checker";
import type { ScheduleRule } from "./scheduleRules";
import { busyFrom, checksOf, labelOf, loadWorld, unitDays, type StoredTimetable, type World } from "./world";

/**
 * A change of the timings must not put a teacher (or a room) in two places (2026-11-18). A timetable is checked when it is SAVED, against the
 * hours the classes had then; the hours are a separate thing that can be changed later (a class starts earlier, the usual day starts later), and
 * two lessons that did not meet can then meet. This is asked before a timing is written: every timetable of the open years (this year's and the
 * next one's) is checked under the timings as they would be, and the change is refused for the clashes it brings that were not there before.
 * A clash that was already there is not blamed on the change (that is how a timing change is allowed at all in a school with an old clash); moving
 * everything together (the winter shift) keeps every gap, so it brings none. Every week is checked (2026-12-19): a class may have a timetable of
 * its own for Week 2, 3 or 4.
 *
 * The refusal lists EVERY such clash (2026-12-19, owner: fix them there and then): both lessons with the hours they would have and, for one that
 * can be changed here, the teachers who are free at that period both as the school is now (that is what a save of the timetable is checked
 * against) and as it would be.
 */

const BUSY = new Set(["TEACHER_BUSY", "ROOM_BUSY"]);
/** More than this are not listed: they are fixed and the timings saved again, which says the rest. */
const MAX_LISTED = 40;

export interface ClashLesson {
  /** Null for a lesson of the school's other medium, which is changed there. */
  classId: string | null;
  sectionId: string | null;
  label: string;
  period: number | null;
  /** Null for a helper (and another medium): there is no lesson to give to someone else. */
  subjectId: string | null;
  subjectName: string;
  start: string;
  end: string;
  /** Null when the teacher cannot be changed here. */
  free: { id: string; name: string }[] | null;
  /** The week whose own timetable holds it (1 for one that follows Week 1): the week a change of its teacher is saved in. */
  week: number;
}

export interface TimingClash {
  code: string;
  day: number;
  /** The first week they meet in (1 to 4). */
  week: number;
  /** The academic year's name when it is not the running one (the next year, made ready), else null. */
  year: string | null;
  /** The teacher (or the room) who would be in two places. */
  who: string;
  lessons: ClashLesson[];
}

const clashesOf = (world: World, key: string): Issue[] => {
  const t = world.timetables.get(key);
  if (!t || t.cells.length === 0) return [];
  return analyse({
    days: unitDays(world, t.classId),
    cells: t.cells as CellIn[],
    allotments: world.allotments.get(key) ?? new Map(),
    teachers: world.teachers,
    busy: busyFrom(world, key),
    ...checksOf(world, key),
  }).issues.filter((i) => i.level === "error" && BUSY.has(i.code));
};

const signature = (e: { code: string; day?: number; period?: number }) => `${e.code}:${e.day}:${e.period}`;
const roomKey = (room: string) => room.trim().toLowerCase().replace(/\s+/g, " ");
const spanOf = (world: World, classId: string, day: number, period: number) => unitDays(world, classId).find((d) => d.day === day)?.periods.find((p) => p.period === period);

/** The world of each week, as the school is now and as it would be. */
type Weeks = Map<number, { now: World; then: World }>;

/** The week whose own timetable a unit follows in week `week`: that week's when it has one, else Week 1's. */
const documentWeek = (table: StoredTimetable, week: number) => (table.ownWeeks?.includes(week) ? week : 1);
/** The weeks a unit's timetable of `week` is the one followed in: Week 1's also serves every week with none of its own. */
const weeksServed = (table: StoredTimetable, week: number): number[] => (week > 1 ? [week] : TIMETABLE_WEEKS.filter((w) => w === 1 || !table.ownWeeks?.includes(w)));

/**
 * The teachers who could take this period: in use, coming that day, not already in the period, and with nothing at those hours now or then, in
 * every week the lesson is taught in (`worlds`: now and then, of each of those weeks).
 */
function freeFor(worlds: World[], key: string, timetable: StoredTimetable, day: number, period: number, subjectId: string): ClashLesson["free"] {
  const world = worlds[0];
  const allotments = world.allotments.get(key);
  const lessons = timetable.cells.find((c) => c.day === day && c.period === period)?.lessons ?? [];
  const taken = new Set(lessons.map((l) => l.teacherId ?? allotments?.get(l.subjectId)?.teacherId));
  if (timetable.style === "mother") taken.add(world.helpers.get(key));
  for (const w of worlds) {
    const span = spanOf(w, timetable.classId, day, period);
    if (!span) continue;
    for (const b of busyFrom(w, key)) if (b.teacherId && b.day === day && overlaps(b, span)) taken.add(b.teacherId);
  }
  return [...world.teachers.values()]
    .filter((t) => t.isActive && !t.offDays.includes(day) && !taken.has(t.id))
    .sort((a, b) => Number(b.subjectIds.includes(subjectId)) - Number(a.subjectIds.includes(subjectId)) || a.name.localeCompare(b.name))
    .map((t) => ({ id: t.id, name: t.name }));
}

/** Every clash found, each once: `listed` are the ones said (up to MAX_LISTED), `seen` all of them. */
interface Found {
  listed: TimingClash[];
  seen: Set<string>;
}

interface Where {
  yearId: string;
  year: string | null;
  running: boolean;
  weeks: Weeks;
  week: number;
}

/** The lessons one clash is between: this class's and each one it would meet, added to `found` once however many sides (and weeks) report it. */
function collect(found: Found, at: Where, key: string, issue: Issue): void {
  const { now, then } = at.weeks.get(at.week)!;
  const timetable = then.timetables.get(key)!;
  const { day, period } = issue;
  if (!day || !period) return;
  const span = spanOf(then, timetable.classId, day, period);
  const lessons = timetable.cells.find((c) => c.day === day && c.period === period)?.lessons ?? [];
  if (!span) return;
  const room = issue.code === "ROOM_BUSY" ? lessons.find((l) => l.subjectId === issue.subjectId)?.room : null;
  const meets = (b: Busy) => b.day === day && overlaps(b, span) && (room ? !!b.room && roomKey(b.room) === roomKey(room) : b.teacherId === issue.teacherId);
  const who = room ?? now.teachers.get(issue.teacherId ?? "")?.name ?? "A teacher";

  const lesson = (classId: string | null, sectionId: string | null, label: string, period: number | null, subjectId: string | null, subjectName: string, start: number, end: number) => {
    const unit = classId ? `${classId}:${sectionId ?? "-"}` : null;
    const table = unit ? then.timetables.get(unit) : undefined;
    const week = table ? documentWeek(table, at.week) : 1;
    // A class with no sections is changed in the running year only (that is where its timetable is saved).
    const changeable = issue.code === "TEACHER_BUSY" && !!unit && !!table && !!period && !!subjectId && (!!sectionId || at.running);
    const free = () => freeFor(weeksServed(table!, week).flatMap((w) => [at.weeks.get(w)!.now, at.weeks.get(w)!.then]), unit!, at.weeks.get(week)!.then.timetables.get(unit!)!, day, period!, subjectId!);
    return { classId, sectionId, label, period, subjectId, subjectName, start: minutesToClock(start), end: minutesToClock(end), week, free: changeable ? free : null };
  };
  const mine = lesson(
    timetable.classId,
    timetable.sectionId,
    labelOf(now, timetable.classId, timetable.sectionId),
    period,
    issue.subjectId ?? null,
    issue.subjectId ? (now.subjects.get(issue.subjectId)?.name ?? "A subject") : "Helper",
    span.start,
    span.end
  );
  const idOf = (l: { label: string; period: number | null; subjectId: string | null; week: number }) => `${l.label}|${l.period}|${l.subjectId}|${l.week}`;
  for (const b of busyFrom(then, key).filter(meets)) {
    const other = lesson(b.at?.classId ?? null, b.at?.sectionId ?? null, b.where, b.at?.period ?? null, b.at?.subjectId ?? null, b.subjectName, b.start, b.end);
    const pair = `${at.yearId}|${day}|${who}|${[idOf(mine), idOf(other)].sort().join("~")}`;
    if (found.seen.has(pair)) continue;
    found.seen.add(pair);
    if (found.listed.length >= MAX_LISTED) continue;
    // The free teachers are worked out only for the clashes that are listed.
    found.listed.push({ code: issue.code, day, week: at.week, year: at.year, who, lessons: [mine, other].map((l) => ({ ...l, free: l.free ? l.free() : null })) });
  }
}

export async function assertNoNewClashes(tenantId: string, proposed: ScheduleRule[]): Promise<void> {
  const found: Found = { listed: [], seen: new Set() };
  let first: string | null = null;
  let firstCode = "";
  for (const yearId of await openYearIds(tenantId)) {
    const base = await loadWorld(tenantId, yearId);
    const weeks: Weeks = new Map();
    for (const week of TIMETABLE_WEEKS) {
      const now = week === 1 ? base : await loadWorld(tenantId, yearId, { week });
      weeks.set(week, { now, then: { ...now, rules: proposed } });
    }
    if ([...weeks.values()].every((w) => [...w.now.timetables.values()].every((t) => t.cells.length === 0))) continue;
    const year = await AcademicYear.findOne({ _id: yearId, tenantId: new Types.ObjectId(tenantId) }).select("name status").lean();
    const running = year?.status === "active";
    for (const week of TIMETABLE_WEEKS) {
      const { now, then } = weeks.get(week)!;
      for (const [key, t] of now.timetables) {
        if (t.cells.length === 0) continue;
        const known = new Set(clashesOf(now, key).map(signature));
        const added = clashesOf(then, key).filter((e) => !known.has(signature(e)));
        if (added.length === 0) continue;
        if (!first) {
          first = `${week > 1 ? `In Week ${week}: ` : ""}${labelOf(now, t.classId, t.sectionId)}: ${added[0].message}`;
          firstCode = added[0].code;
        }
        const at: Where = { yearId: yearId.toString(), year: running ? null : (year?.name ?? null), running, weeks, week };
        for (const issue of added) collect(found, at, key, issue);
      }
    }
  }
  if (!first) return;
  const list = [...found.listed].sort((a, b) => a.week - b.week || a.day - b.day || a.lessons[0].start.localeCompare(b.lessons[0].start));
  throw ApiError.conflict(`This change would put a teacher in two places at the same time. ${first}. Change that timetable first, or keep these hours.`, "TIMETABLE_CLASHES", [
    { path: "timings", message: first, code: firstCode, total: found.seen.size },
    ...list.map((clash) => ({ path: "clash", message: `${clash.who}: ${clash.lessons.map((l) => l.label).join(" and ")}`, code: clash.code, clash })),
  ]);
}
