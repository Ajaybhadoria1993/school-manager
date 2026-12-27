import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { indiaNow } from "../../../utils/clock";
import { Notify } from "../../notifications/services/events";
import { Substitution } from "../models/Substitution";
import type { OneDayInput } from "../schemas/timetable.schemas";
import { overlaps, spanWords, weekOfDate } from "../time";
import { freeFor, readDay, type Day } from "./arrangement.service";
import { GridService, type GridView } from "./grid.service";
import { adoptMainTeachers } from "./mainTeacher";
import { resolveUnit, type Unit } from "./unit";
import { labelOf } from "./world";

/** "4 Jan" of "2027-01-04". */
const dayMonth = (date: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));

/**
 * Why a teacher cannot take a lesson on that day, in words that name where they are (2026-12-25, the owner: "class ka naam aaye"), and the one-day
 * change of another class that holds them then, when that is the reason (it can be taken back to free them).
 */
function whyBusy(day: Day, lesson: { start: number; end: number }, teacherId: string, exceptSub: string | null): { reason: string; subId: string | null } {
  const name = day.world.teachers.get(teacherId)?.name ?? "This teacher";
  const t = day.world.teachers.get(teacherId);
  if (!t || !t.isActive) return { reason: `${name} is no longer teaching here`, subId: null };
  if (t.offDays.includes(day.weekday)) return { reason: `${name} does not come on that day`, subId: null };
  const mark = day.mark.get(teacherId);
  if (mark === "absent" || mark === "leave" || (mark !== "present" && day.leave.has(teacherId))) return { reason: `${name} is on leave that day`, subId: null };
  const own = day.lessons.find((l) => l.teacherId === teacherId && overlaps(l, lesson));
  if (own) return { reason: `${name} is teaching ${own.label} (${own.subjectName}) then`, subId: null };
  for (const s of day.subs) {
    if (s._id.toString() === exceptSub || s.substituteTeacherId.toString() !== teacherId) continue;
    const span = day.periodsFor(s.classId.toString()).get(s.period);
    if (!span || !overlaps(span, lesson)) continue;
    const other = day.lessons.find((l) => l.classId === s.classId.toString() && (l.sectionId ?? null) === (s.sectionId?.toString() ?? null) && l.period === s.period);
    const label = other?.label ?? "another class";
    const subject = day.world.subjects.get(s.subjectId.toString())?.name ?? other?.subjectName ?? "a subject";
    return { reason: `${name} is taking ${label} (${subject}) then, for that day only`, subId: s.planned ? s._id.toString() : null };
  }
  if (day.world.outsideBusy.some((b) => b.teacherId === teacherId && b.day === day.weekday && overlaps(b, lesson))) return { reason: `${name} is teaching on the school's other medium then`, subId: null };
  if (day.duties.some((d) => d.teacherIds.includes(teacherId) && overlaps(d, lesson))) return { reason: `${name} is on exam duty then`, subId: null };
  return { reason: `${name} is not free then`, subId: null };
}

/**
 * One period of one date given to another teacher from the class timetable (2026-12-10, the owner: "agar sirf aaj k liye to aaj ki date k liye
 * assign kro, fir topic nhi likh paye"). The week stays as it is. It is kept beside the arrangements (`Substitution`, marked `planned`), so the
 * teachers' days and the class's today show it, and the new teacher writes that day's class work and homework of the subject, nothing else.
 */
/** A one-day change written by `set`: its id, its date, and the teacher the date had before (null: none, it was made). */
export interface OneDayWritten {
  id: string;
  date: string;
  before: string | null;
}

export class OneDayService {
  static async set(tenantId: string, actorId: string, input: OneDayInput): Promise<GridView & { written: OneDayWritten[] }> {
    const today = indiaNow().date;
    // Several dates at once (2026-12-26, the owner: "sirf 28 ke saath multiple date bhi choose kar paun"): every date is checked before any is written.
    const dates = [...new Set(input.dates ?? (input.date ? [input.date] : []))].sort();
    const many = dates.length > 1;
    if (dates.some((d) => d < today)) throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: input.dates ? "dates" : "date", message: "Choose today or a day to come" }]);
    const unit = await resolveUnit(tenantId, input.classId, input.sectionId);
    const plans: { date: string; day: Day; lesson: Day["lessons"][number] & { teacherId: string }; sub: Day["subs"][number] | undefined; before: string | null }[] = [];
    for (const date of dates) {
      const on = many ? ` on ${dayMonth(date)}` : "";
      const day = await readDay(tenantId, date, unit.yearId);
      const lesson = day.lessons.find((l) => l.classId === unit.classId && l.sectionId === unit.sectionId && l.period === input.period && l.subjectId === input.subjectId);
      if (!lesson) throw ApiError.conflict(`${unit.label} has no such period ${many ? `on ${dayMonth(date)}` : "on that day"}. The timetable must be saved and the day must have school.`, "NO_LESSON");
      if (!lesson.teacherId) throw ApiError.conflict(`This period has no teacher yet${on}. Choose the teacher of the period itself.`, "NO_TEACHER");
      if (input.teacherId === lesson.teacherId) throw ApiError.conflict(`This is already the teacher of this period${on}.`, "SAME_TEACHER");
      const sub = day.subs.find((s) => s.classId.toString() === unit.classId && (s.sectionId?.toString() ?? null) === unit.sectionId && s.period === input.period && s.absentTeacherId.toString() === lesson.teacherId);
      const before = sub?.substituteTeacherId.toString() ?? null;
      if (before !== input.teacherId && !freeFor(day, lesson, sub ? sub._id.toString() : null).some((t) => t.id === input.teacherId)) {
        // Where they are, by name (2026-12-25): the other class's one-day change, when that is it, can be taken back from the window.
        const why = whyBusy(day, lesson, input.teacherId, sub ? sub._id.toString() : null);
        throw ApiError.conflict(`On ${dayMonth(date)}, ${why.reason} (${spanWords(lesson)}).`, "TEACHER_NOT_FREE", [{ path: "teacherId", message: why.reason, ...(why.subId ? { oneDayId: why.subId } : {}) }]);
      }
      plans.push({ date, day, lesson: lesson as Day["lessons"][number] & { teacherId: string }, sub, before });
    }

    // Then written; a date that fails takes back the ones written before it (no transactions).
    const written: { filter: Record<string, unknown>; before: string | null; id: string; date: string }[] = [];
    try {
      for (const { date, lesson, before } of plans) {
        const filter = {
          tenantId: new Types.ObjectId(tenantId),
          date,
          classId: new Types.ObjectId(unit.classId),
          sectionId: unit.sectionId ? new Types.ObjectId(unit.sectionId) : null,
          period: input.period,
          absentTeacherId: new Types.ObjectId(lesson.teacherId),
        };
        const doc = await Substitution.findOneAndUpdate(
          filter,
          { $set: { substituteTeacherId: new Types.ObjectId(input.teacherId), subjectId: new Types.ObjectId(lesson.subjectId), planned: true, handedBackAt: null }, $setOnInsert: { academicYearId: unit.yearId } },
          { upsert: true, new: true }
        );
        written.push({ filter, before, id: doc!._id.toString(), date });
      }
    } catch (err) {
      for (const w of written) {
        if (w.before) await Substitution.updateOne(w.filter, { $set: { substituteTeacherId: new Types.ObjectId(w.before) } });
        else await Substitution.deleteOne(w.filter);
      }
      throw err;
    }
    await adoptMainTeachers(tenantId, unit);
    for (const { date, day, lesson, before } of plans) {
      if (before === input.teacherId) continue;
      const facts = {
        date,
        today: date === today,
        label: lesson.label,
        period: lesson.period,
        hours: spanWords(lesson),
        subjectName: lesson.subjectName,
        absentName: day.world.teachers.get(lesson.teacherId)?.name ?? "the teacher",
      };
      Notify.substitute(tenantId, actorId, "added", { ...facts, teacherId: input.teacherId });
      if (before) Notify.substitute(tenantId, actorId, "removed", { ...facts, teacherId: before });
    }
    // What was written (2026-12-26): a page that saves more after this can take it back if that fails (`before`: the teacher the date had).
    const grid = await GridService.reload(tenantId, unit, weekOfDate(dates[0]));
    return { ...grid, written: written.filter((w) => w.before !== input.teacherId).map(({ id, date, before }) => ({ id, date, before })) };
  }

  static async remove(tenantId: string, actorId: string, id: string): Promise<GridView> {
    const school = new Types.ObjectId(tenantId);
    const sub = await Substitution.findOne({ tenantId: school, _id: new Types.ObjectId(id), planned: true }).lean();
    if (!sub) throw ApiError.notFound("This one-day change was not found.", "ONE_DAY_NOT_FOUND");
    const today = indiaNow().date;
    if (sub.date < today) throw ApiError.conflict("That day is over.", "DAY_OVER");
    const unit = await resolveUnit(tenantId, sub.classId.toString(), sub.sectionId?.toString() ?? null);
    await OneDayService.takeAway(tenantId, actorId, unit, sub);
    return GridService.reload(tenantId, unit, weekOfDate(sub.date));
  }

  /**
   * Reset timetable (2026-12-25, the owner: "ek din ke liye bhi kisi ko change kiya to wo bhi hat jayega"): the class's one-day changes of today and the
   * days to come that fall in these weeks of the month are taken away, and their teachers are told. How many were taken away.
   */
  static async removeInWeeks(tenantId: string, actorId: string, unit: Unit, weeks: readonly number[]): Promise<number> {
    const subs = await Substitution.find({
      tenantId: new Types.ObjectId(tenantId),
      academicYearId: unit.yearId,
      classId: new Types.ObjectId(unit.classId),
      sectionId: unit.sectionId ? new Types.ObjectId(unit.sectionId) : null,
      planned: true,
      date: { $gte: indiaNow().date },
    }).lean();
    const gone = subs.filter((s) => weeks.includes(weekOfDate(s.date)));
    for (const sub of gone) await OneDayService.takeAway(tenantId, actorId, unit, sub);
    return gone.length;
  }

  /** One one-day change is taken away and its teacher told. */
  private static async takeAway(tenantId: string, actorId: string, unit: Unit, sub: { _id: Types.ObjectId; date: string; academicYearId: Types.ObjectId; period: number; substituteTeacherId: Types.ObjectId; subjectId: Types.ObjectId; absentTeacherId: Types.ObjectId }): Promise<void> {
    const today = indiaNow().date;
    await Substitution.deleteOne({ tenantId: new Types.ObjectId(tenantId), _id: sub._id });

    const day = await readDay(tenantId, sub.date, sub.academicYearId);
    const span = day.periodsFor(unit.classId).get(sub.period);
    Notify.substitute(tenantId, actorId, "removed", {
      teacherId: sub.substituteTeacherId.toString(),
      date: sub.date,
      today: sub.date === today,
      label: labelOf(day.world, unit.classId, unit.sectionId),
      period: sub.period,
      hours: span ? spanWords(span) : "",
      subjectName: day.world.subjects.get(sub.subjectId.toString())?.name ?? "A subject",
      absentName: day.world.teachers.get(sub.absentTeacherId.toString())?.name ?? "the teacher",
    });
  }
}
