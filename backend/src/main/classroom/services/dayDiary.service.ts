import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { indiaNow } from "../../../utils/clock";
import { Teacher } from "../../staff/models/Teacher";
import { Allotment } from "../../subjects/models/Allotment";
import { readDay, takersOf } from "../../timetable/services/arrangement.service";
import { SpecialDayService } from "../../timetable/services/specialDay.service";
import { minutesToClock } from "../../timetable/time";
import { sectionedName, shownUnits } from "../../timetable/services/unit";
import { unitKey } from "../../timetable/services/world";
import { User } from "../../users/models/User";
import { DiaryEntry, Syllabus, type IDiaryEntry } from "../models/ClassWork";
import { DiaryFile } from "../models/DiaryFile";
import type { DayDiaryQuery } from "../schemas/classroom.schemas";
import { diaryFilesOf, diaryKey } from "./diaryFiles";
import { classTeacherUnits, helperUnits, NO_ACCESS, teacherOfUser, teachesIn, timetableTeaching, worksOnAllClasses } from "./access";
import { fromDay } from "./calendar.service";
import { chapterDto } from "./chapters";
import { diaryOpenOn, entryDto, firstGiven, homeworkState, type DiaryHalf } from "./diaryRules";
import type { Caller } from "./leave.service";

const SUNDAY = 7;
const HALVES: readonly DiaryHalf[] = ["taught", "homework"];
const keyOf = (r: { classId: unknown; sectionId?: unknown }) => unitKey(String(r.classId), r.sectionId ? String(r.sectionId) : null);

/**
 * Who wrote each half of a day's diaries, when it is not the teacher it is asked of: two teachers of one subject share its one diary, so the
 * school sees under each of them whose words they are (2026-12-30). A half from before its giver was kept goes by the entry's own name.
 */
async function writersOf(tenantId: Types.ObjectId, ofDay: Record<string, unknown>, entries: IDiaryEntry[]) {
  if (entries.length === 0) return () => null;
  const photos = await DiaryFile.find({ ...ofDay, tenantId }).select("classId sectionId subjectId part uploadedBy").lean();
  const photosOf = new Map<string, { id: string; part: string; by: string | null }[]>();
  for (const p of photos) photosOf.set(diaryKey(p), [...(photosOf.get(diaryKey(p)) ?? []), { id: p._id.toString(), part: p.part, by: p.uploadedBy?.toString() ?? null }]);
  const giver = new Map(entries.map((e) => [e._id.toString(), Object.fromEntries(HALVES.map((h) => [h, firstGiven(e, h, photosOf.get(diaryKey(e)) ?? [])])) as Record<DiaryHalf, ReturnType<typeof firstGiven>>]));
  const logins = [...new Set([...giver.values()].flatMap((g) => HALVES.flatMap((h) => g[h]?.by ?? [])))].map((id) => new Types.ObjectId(id));
  const [teachers, users] = await Promise.all([
    Teacher.find({ tenantId, userId: { $in: logins } }).select("name userId").lean(),
    User.find({ _id: { $in: logins } }).select("name").lean(),
  ]);
  const teacherOf = new Map(teachers.map((t) => [t.userId!.toString(), { id: t._id.toString(), name: t.name }]));
  const nameOf = new Map(users.map((u) => [u._id.toString(), u.name]));
  return (e: IDiaryEntry, half: DiaryHalf, asked: { id: string | null; name: string | null }): string | null => {
    const given = giver.get(e._id.toString())?.[half];
    if (!given) return null;
    const teacher = given.by ? teacherOf.get(given.by) : undefined;
    if (teacher) return teacher.id === asked.id ? null : teacher.name;
    const name = (given.by && nameOf.get(given.by)) || e.writtenBy.name;
    return name === asked.name ? null : name;
  };
}

/**
 * One day's class work and homework (docs/teaching-progress.md), three ways: `mine` (what the teacher teaches, to write), `class` (every
 * subject of the class they are the class teacher or helper of) and `school` (every class). It reads the class diary and writes nothing: the
 * diary stays the one record.
 *
 * A subject is `due` on a day when the class's published timetable has it then; a class with no published timetable has every subject with a
 * teacher on a weekday. Nothing is due on a holiday, or of a class writing a full exam that day. A subject that is not due is kept (its diary may still be written).
 *
 * A subject two teachers take that day (2026-12-30, the owner) is one diary, for both and for the parents. `school` has it once under each of
 * them, with that teacher's own periods, and who wrote it when it was the other; `mine` has the teacher's own periods.
 */
export class DayDiaryService {
  static async get(tenantId: string, caller: Caller, { view, date }: DayDiaryQuery) {
    // `school` is the school's own (and its allowed staff's); the other two are a teacher's.
    if (view === "school" && !worksOnAllClasses(caller, "progress.view")) throw NO_ACCESS();
    if (view !== "school" && caller.role !== "teacher") throw ApiError.forbidden("This is a teacher's page.", "NOT_A_TEACHER");

    const empty = { date, holiday: null as string | null, items: [] };
    const units = await shownUnits(tenantId);
    if (units.length === 0) return empty;
    const school = new Types.ObjectId(tenantId);
    const yearId = units[0].yearId;

    const teacher = view === "school" ? null : await teacherOfUser(tenantId, caller.userId);
    if (view !== "school" && !teacher) return empty;
    const me = teacher?._id.toString() ?? null;
    const [heads, helps] = teacher ? await Promise.all([classTeacherUnits(tenantId, teacher._id), helperUnits(tenantId, teacher._id)]) : [[], []];
    // The subjects the published timetable puts the teacher on count as theirs, as the class's list does (access.ts timetableTeaching).
    const named = teacher ? await timetableTeaching(tenantId, teacher._id) : [];
    const headOf = new Set(heads.map(keyOf));
    const helperOf = new Set(helps.map(keyOf));

    const [day, specials, allotments] = await Promise.all([
      readDay(tenantId, date, yearId),
      SpecialDayService.between(tenantId, date, date),
      Allotment.find({ tenantId: school, academicYearId: yearId }).select("classId sectionId subjectId teacherId").lean(),
    ]);

    const sectionCount = new Map<string, number>();
    for (const u of units) sectionCount.set(u.classId, (sectionCount.get(u.classId) ?? 0) + 1);
    const place = new Map(units.map((u, order) => [keyOf(u), { order, classId: u.classId, sectionId: u.sectionId, label: sectionedName(u.className, u.sectionName, sectionCount.get(u.classId)!) }]));
    const closed = (classId: string) => specials.some((s) => s.slots.length === 0 && s.classIds.some((c) => c.toString() === classId));

    /** The day's lessons of each class's subject. */
    const lessonsOf = new Map<string, typeof day.lessons>();
    for (const l of day.lessons) {
      const key = `${unitKey(l.classId, l.sectionId)}:${l.subjectId}`;
      lessonsOf.set(key, [...(lessonsOf.get(key) ?? []), l]);
    }

    const away = (teacherId: string | null): "absent" | "leave" | null => {
      if (!teacherId) return null;
      const mark = day.mark.get(teacherId);
      if (mark === "absent" || mark === "leave") return mark;
      return mark !== "present" && day.leave.has(teacherId) ? "leave" : null;
    };

    /** The subjects given to someone for this one date from the class timetable: "unit:subject" to the teacher. */
    const forTheDay = new Map(day.subs.filter((s) => s.planned).map((s) => [`${keyOf(s)}:${s.subjectId.toString()}`, s.substituteTeacherId.toString()]));

    const takerOf = takersOf(day);
    const teachesIt = (a: { classId: Types.ObjectId; sectionId?: Types.ObjectId | null; subjectId: Types.ObjectId }) => teachesIn(named, { classId: a.classId, sectionId: a.sectionId ?? null }, a.subjectId);
    const found = allotments.flatMap((a) => {
      const unit = keyOf(a);
      const at = place.get(unit);
      // A class or section the school no longer runs is left out.
      if (!at) return [];
      const subjectId = a.subjectId.toString();
      const lessons = lessonsOf.get(`${unit}:${subjectId}`) ?? [];
      const allotted = a.teacherId?.toString() ?? null;
      const takers = lessons.flatMap((l) => (l.teacherId ? [l.teacherId] : []));
      // Who takes it that day (a Mother teacher week names the teacher lesson by lesson); else whose subject it is.
      const mineToday = !!me && forTheDay.get(`${unit}:${subjectId}`) === me;
      const teacherId = mineToday ? me : ((me && takers.includes(me) ? me : takers[0]) ?? allotted);
      const taught = teachesIt(a) || mineToday;
      // The class teacher only reads the subjects of others (2026-12-10).
      // Not on a day the teacher was absent or on leave: the diary refuses it (work.service.ts).
      const canWrite = view !== "school" && (allotted === me || taught) && !away(me);
      if (view === "mine" && !(allotted === me || taught || (teacherId === me && canWrite))) return [];
      if (view === "class" && !(headOf.has(unit) || helperOf.has(unit))) return [];

      const timetabled = day.world.timetables.get(unit)?.status === "published";
      // A class writing a full exam that day has no lesson, so nothing is expected of it.
      const due = !day.holiday && !closed(at.classId) && !day.exams.has(at.classId) && (timetabled ? lessons.length > 0 : day.weekday !== SUNDAY && !!allotted);
      const row = { at, unit, subjectId, teacherId, due, canWrite, lessons };
      if (view === "mine") {
        const own = lessons.filter((l) => takerOf(l) === me);
        return [own.length > 0 ? { ...row, lessons: own } : row];
      }
      if (view === "class" || lessons.length === 0) return [row];
      return [...new Set(lessons.map(takerOf))].map((taker) => ({ ...row, teacherId: taker, lessons: lessons.filter((l) => takerOf(l) === taker) }));
    });

    const classIds = [...new Set(found.map((f) => f.at.classId))].map((id) => new Types.ObjectId(id));
    const ofDay = { tenantId: school, academicYearId: yearId, date: fromDay(date), classId: { $in: classIds } };
    const [entries, plans, files, openFor] = await Promise.all([
      found.length === 0 ? [] : DiaryEntry.find(ofDay).lean(),
      found.length === 0 ? [] : Syllabus.find({ tenantId: school, academicYearId: yearId, classId: { $in: classIds } }).lean(),
      diaryFilesOf(ofDay, caller.userId),
      // Open until the next school day (services/diaryRules.ts).
      diaryOpenOn(tenantId, date),
    ]);
    const writer = view === "school" ? await writersOf(school, ofDay, entries) : () => null;
    const entryOf = new Map(entries.map((e) => [`${keyOf(e)}:${e.subjectId.toString()}`, e]));
    const chaptersOf = new Map(plans.map((p) => [`${keyOf(p)}:${p.subjectId.toString()}`, p.chapters]));
    const subjectName = (id: string) => day.world.subjects.get(id)?.name ?? "A subject";

    const now = indiaNow();
    const items = found
      .map((f) => {
        const key = `${f.unit}:${f.subjectId}`;
        const e = entryOf.get(key);
        const teacherName = f.teacherId ? (day.world.teachers.get(f.teacherId)?.name ?? null) : null;
        const entry = e ? entryDto(e, files.get(diaryKey(e)) ?? [], caller.userId) : null;
        const by = (half: DiaryHalf) => {
          const name = e ? writer(e, half, { id: f.teacherId, name: teacherName }) : null;
          return name ? { by: name } : {};
        };
        const times = f.lessons.map((l) => ({ start: minutesToClock(l.start), end: minutesToClock(l.end) })).sort((a, b) => a.start.localeCompare(b.start));
        return {
          order: f.at.order,
          classId: f.at.classId,
          sectionId: f.at.sectionId,
          classLabel: f.at.label,
          subjectId: f.subjectId,
          subjectName: subjectName(f.subjectId),
          teacherId: f.teacherId,
          teacherName,
          teacherAway: away(f.teacherId),
          times,
          due: f.due,
          // Not written yet is a mistake only once their last period of the subject that day has ended (QA 2026-12-12): before that it is just not yet.
          over: date < now.date || (date === now.date && f.lessons.length > 0 && f.lessons.every((l) => l.end <= now.minutes)),
          canWrite: f.canWrite,
          chapters: (chaptersOf.get(key) ?? []).map(chapterDto),
          entry: entry && { ...entry, halves: { taught: { ...entry.halves.taught, ...by("taught") }, homework: { ...entry.halves.homework, ...by("homework") } } },
          ...homeworkState(openFor(f.at.classId)),
        };
      })
      .sort((a, b) => {
        // A teacher's own day runs by the clock; a class's and the school's by class, then by the clock.
        const byTime = (a.times[0]?.start ?? "99:99").localeCompare(b.times[0]?.start ?? "99:99");
        const byClass = a.order - b.order;
        const first = view === "mine" ? byTime || byClass : byClass || byTime;
        return first || a.subjectName.localeCompare(b.subjectName);
      })
      .map(({ order: _order, ...item }) => item);

    return { date, holiday: day.holiday, items };
  }
}
