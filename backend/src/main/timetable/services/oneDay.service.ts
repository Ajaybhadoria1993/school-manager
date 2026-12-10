import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { indiaNow } from "../../../utils/clock";
import { Notify } from "../../notifications/services/events";
import { Substitution } from "../models/Substitution";
import type { OneDayInput } from "../schemas/timetable.schemas";
import { minutesToClock, weekOfDate } from "../time";
import { freeFor, readDay } from "./arrangement.service";
import { GridService, type GridView } from "./grid.service";
import { adoptMainTeachers } from "./mainTeacher";
import { resolveUnit } from "./unit";
import { labelOf } from "./world";

/**
 * One period of one date given to another teacher from the class timetable (2026-12-10, the owner: "agar sirf aaj k liye to aaj ki date k liye
 * assign kro, fir topic nhi likh paye"). The week stays as it is. It is kept beside the arrangements (`Substitution`, marked `planned`), so the
 * teachers' days and the class's today show it, and the new teacher writes that day's class work and homework of the subject, nothing else.
 */
export class OneDayService {
  static async set(tenantId: string, actorId: string, input: OneDayInput): Promise<GridView> {
    const today = indiaNow().date;
    if (input.date < today) throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "date", message: "Choose today or a day to come" }]);
    const unit = await resolveUnit(tenantId, input.classId, input.sectionId);
    const day = await readDay(tenantId, input.date, unit.yearId);
    const lesson = day.lessons.find((l) => l.classId === unit.classId && l.sectionId === unit.sectionId && l.period === input.period && l.subjectId === input.subjectId);
    if (!lesson) throw ApiError.conflict(`${unit.label} has no such lesson on that day. The timetable must be published and the day must have school.`, "NO_LESSON");
    if (!lesson.teacherId) throw ApiError.conflict("This lesson has no teacher yet. Choose the teacher of the period itself.", "NO_TEACHER");
    if (input.teacherId === lesson.teacherId) throw ApiError.conflict("This is already the teacher of the lesson.", "SAME_TEACHER");

    const sub = day.subs.find((s) => s.classId.toString() === unit.classId && (s.sectionId?.toString() ?? null) === unit.sectionId && s.period === input.period && s.absentTeacherId.toString() === lesson.teacherId);
    const before = sub?.substituteTeacherId.toString() ?? null;
    if (before !== input.teacherId && !freeFor(day, lesson, sub ? sub._id.toString() : null).some((t) => t.id === input.teacherId)) {
      throw ApiError.conflict(`${day.world.teachers.get(input.teacherId)?.name ?? "This teacher"} is not free from ${minutesToClock(lesson.start)} to ${minutesToClock(lesson.end)} that day.`, "TEACHER_NOT_FREE");
    }
    await Substitution.findOneAndUpdate(
      {
        tenantId: new Types.ObjectId(tenantId),
        date: input.date,
        classId: new Types.ObjectId(unit.classId),
        sectionId: unit.sectionId ? new Types.ObjectId(unit.sectionId) : null,
        period: input.period,
        absentTeacherId: new Types.ObjectId(lesson.teacherId),
      },
      { $set: { substituteTeacherId: new Types.ObjectId(input.teacherId), subjectId: new Types.ObjectId(lesson.subjectId), planned: true, handedBackAt: null }, $setOnInsert: { academicYearId: unit.yearId } },
      { upsert: true }
    );
    await adoptMainTeachers(tenantId, unit);
    if (before !== input.teacherId) {
      const facts = {
        date: input.date,
        today: input.date === today,
        label: lesson.label,
        period: lesson.period,
        hours: `${minutesToClock(lesson.start)} to ${minutesToClock(lesson.end)}`,
        subjectName: lesson.subjectName,
        absentName: day.world.teachers.get(lesson.teacherId)?.name ?? "the teacher",
      };
      Notify.substitute(tenantId, actorId, "added", { ...facts, teacherId: input.teacherId });
      if (before) Notify.substitute(tenantId, actorId, "removed", { ...facts, teacherId: before });
    }
    return GridService.reload(tenantId, unit, weekOfDate(input.date));
  }

  static async remove(tenantId: string, actorId: string, id: string): Promise<GridView> {
    const school = new Types.ObjectId(tenantId);
    const sub = await Substitution.findOne({ tenantId: school, _id: new Types.ObjectId(id), planned: true }).lean();
    if (!sub) throw ApiError.notFound("This one-day change was not found.", "ONE_DAY_NOT_FOUND");
    const today = indiaNow().date;
    if (sub.date < today) throw ApiError.conflict("That day is over.", "DAY_OVER");
    const unit = await resolveUnit(tenantId, sub.classId.toString(), sub.sectionId?.toString() ?? null);
    await Substitution.deleteOne({ tenantId: school, _id: sub._id });

    const day = await readDay(tenantId, sub.date, sub.academicYearId);
    const span = day.periodsFor(unit.classId).get(sub.period);
    Notify.substitute(tenantId, actorId, "removed", {
      teacherId: sub.substituteTeacherId.toString(),
      date: sub.date,
      today: sub.date === today,
      label: labelOf(day.world, unit.classId, unit.sectionId),
      period: sub.period,
      hours: span ? `${minutesToClock(span.start)} to ${minutesToClock(span.end)}` : "",
      subjectName: day.world.subjects.get(sub.subjectId.toString())?.name ?? "A subject",
      absentName: day.world.teachers.get(sub.absentTeacherId.toString())?.name ?? "the teacher",
    });
    return GridService.reload(tenantId, unit, weekOfDate(sub.date));
  }
}
