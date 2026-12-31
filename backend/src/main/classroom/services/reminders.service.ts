import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { indiaNow } from "../../../utils/clock";
import { reportError } from "../../../utils/logger";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { loginsFromStaff } from "../../attendance/services/staffDays";
import { clock12 } from "../../exams/services/text";
import { Notification } from "../../notifications/models/Notification";
import { Audience } from "../../notifications/services/audience";
import { classWorkLink, diaryLink, Notify, shortDay } from "../../notifications/services/events";
import { ClassTeacher } from "../../staff/models/ClassTeacher";
import { Allotment } from "../../subjects/models/Allotment";
import { Subject } from "../../subjects/models/Subject";
import { Tenant } from "../../tenants/models/Tenant";
import { recordsOfSchool } from "../../tenants/services/schoolSides";
import { readDay, takersOf } from "../../timetable/services/arrangement.service";
import { SpecialDayService } from "../../timetable/services/specialDay.service";
import { shownUnits, type Unit } from "../../timetable/services/unit";
import { unitKey } from "../../timetable/services/world";
import { User } from "../../users/models/User";
import { DiaryEntry, Syllabus } from "../models/ClassWork";
import { ClassworkReminder, DEFAULT_REMINDER_TIME } from "../models/ClassworkReminder";
import type { ReminderInput, RemindTeacherInput } from "../schemas/classroom.schemas";
import { fromDay } from "./calendar.service";
import { isLate } from "./chapters";
import { DayDiaryService } from "./dayDiary.service";
import type { DiaryHalf } from "./diaryRules";
import type { Caller } from "./leave.service";

/** No reminder goes after this (10 PM in India): a server that comes up late does not ring anyone at night. */
const LAST_MINUTE = 22 * 60;
const SUNDAY = 7;
/** The same teacher is not asked for the same day again within this, so a button pressed twice (or by two people) rings once. */
const ASK_AGAIN_AFTER = 30 * 60_000;
const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const keyOf = (r: { classId: Types.ObjectId; sectionId?: Types.ObjectId | null }) => unitKey(r.classId.toString(), r.sectionId?.toString() ?? null);

/**
 * The school's daily class work reminders (docs/teaching-progress.md), once a day at the school's time: each teacher who has not written
 * today's diary hears which classes and subjects; and a chapter whose planned day is gone is told of once, to its teacher, the class
 * teacher and the school. The server asks `runDue` every few minutes (see `startReminders`).
 */
export class ReminderService {
  static async settings(tenantId: string) {
    const found = await ClassworkReminder.findOne({ tenantId: new Types.ObjectId(tenantId) }).lean();
    return { enabled: found?.enabled ?? true, time: found?.time ?? DEFAULT_REMINDER_TIME };
  }

  static async saveSettings(tenantId: string, input: ReminderInput) {
    await ClassworkReminder.updateOne({ tenantId: new Types.ObjectId(tenantId) }, { $set: { enabled: input.enabled, time: input.time } }, { upsert: true });
    return { enabled: input.enabled, time: input.time };
  }

  /**
   * One teacher asked now for a day's diary (Teacher Daily Report > Remind, 2026-12-30): what the report shows of theirs as "Not given" and
   * can still be written (class work any day, homework while its day is open). Refused, with the reason, when nobody would hear it.
   */
  static async remindNow(tenantId: string, caller: Caller, { teacherId, date }: RemindTeacherInput) {
    const { items } = await DayDiaryService.get(tenantId, caller, { view: "school", date });
    const owed = items.flatMap((item) => {
      if (item.teacherId !== teacherId || !item.due || !item.over || item.teacherAway) return [];
      const given = (half: DiaryHalf) => !!item.entry && (item.entry.halves[half].given || item.entry.files.some((f) => f.part === half));
      const classWork = !given("taught");
      const homework = !given("homework") && item.homeworkOpen;
      if (!classWork && !homework) return [];
      return [{ item, subject: classWork && homework ? item.subjectName : `${item.subjectName} (${classWork ? "class work" : "homework"})` }];
    });
    if (owed.length === 0) throw ApiError.conflict("Nothing is left to be written by this teacher for this day.", "DIARY_NOTHING_LEFT");

    const { teacherName, classId, sectionId } = owed[0].item;
    const name = teacherName ?? "This teacher";
    const id = new Types.ObjectId(teacherId);
    const login = (await Audience.teacherLogins(tenantId, [id]))[0] ?? (await loginsFromStaff(tenantId, [id])).get(teacherId)?.toString();
    const hears = login ? await User.findOne({ tenantId: { $in: await recordsOfSchool(new Types.ObjectId(tenantId)) }, _id: login, isActive: true }).select("role").lean() : null;
    if (!login || !hears) throw ApiError.conflict(`${name} has no login, so a reminder cannot reach them.`, "TEACHER_HAS_NO_LOGIN");
    if (login === caller.userId) throw ApiError.conflict("This is your own diary.", "OWN_DIARY");

    const today = date === indiaNow().date;
    const title = today ? "Write today's diary" : `Write the diary of ${shortDay(date)}`;
    const last = await Notification.findOne({ tenantId: new Types.ObjectId(tenantId), userId: new Types.ObjectId(login), kind: "diary.reminder", title, createdAt: { $gt: new Date(Date.now() - ASK_AGAIN_AFTER) } })
      .sort({ _id: -1 })
      .select("createdAt")
      .lean();
    if (last) {
      // India is 5:30 ahead of UTC all year.
      const at = (ms: number) => clock12((Math.floor(ms / 60_000) + 330) % (24 * 60));
      const sent = last.createdAt.getTime();
      throw ApiError.conflict(`${name} was reminded at ${at(sent)}. You can remind them again after ${at(sent + ASK_AGAIN_AFTER)}.`, "REMINDED_ALREADY");
    }

    const classes = new Map<string, string[]>();
    for (const { item, subject } of owed) classes.set(item.classLabel, [...(classes.get(item.classLabel) ?? []), subject]);
    Notify.diaryAsked(tenantId, caller.userId, login, {
      title,
      body: [...classes].map(([label, subjects]) => `${label}: ${subjects.join(", ")}`).join("; "),
      // CW & Homework is a teacher's page: a Principal who teaches writes on the class's own.
      link: hears.role === "teacher" ? diaryLink(date) : classWorkLink({ classId, sectionId }, "diary"),
    });
    return { teacherId, name };
  }

  /** Every running school whose time has come today and has not had today's reminders. One school's failure does not stop the others. */
  static async runDue(): Promise<void> {
    const { date, minutes } = indiaNow();
    if (minutes >= LAST_MINUTE) return;
    const schools = await Tenant.find({ approvalStatus: "approved", isActive: true }).select("_id parentTenantId").lean();
    const open = new Set(schools.map((s) => s._id.toString()));
    for (const school of schools) {
      // A medium of a school that is switched off is off too.
      if (school.parentTenantId && !open.has(school.parentTenantId.toString())) continue;
      const tenantId = school._id.toString();
      try {
        const choice = await ReminderService.settings(tenantId);
        if (minutes < minutesOf(choice.time) || !(await ReminderService.claim(school._id, date))) continue;
        if (choice.enabled) await ReminderService.diary(tenantId, date);
        await ReminderService.behind(tenantId, date);
      } catch (err) {
        reportError(err, { source: "reminders", tenantId });
      }
    }
  }

  /** Takes today for this school; false when it was taken already (by an earlier run, or another server at the same moment). */
  private static async claim(tenantId: Types.ObjectId, date: string): Promise<boolean> {
    try {
      const done = await ClassworkReminder.updateOne({ tenantId, lastRunOn: { $ne: date } }, { $set: { lastRunOn: date } }, { upsert: true });
      return done.modifiedCount + done.upsertedCount > 0;
    } catch (err) {
      // The school's record exists with today on it: the insert the upsert tried meets the unique index.
      if ((err as { code?: number }).code === 11000) return false;
      throw err;
    }
  }

  /**
   * Today's diary still to be written, told to each subject's teacher. A class with a published timetable: the subjects it has today (and who
   * takes them). Without one: every subject with a teacher, except on a Sunday. Nobody on a holiday, and not a teacher who is away.
   */
  private static async diary(tenantId: string, date: string) {
    const units = await shownUnits(tenantId);
    if (units.length === 0) return;
    const school = new Types.ObjectId(tenantId);
    const [day, specials, written] = await Promise.all([
      readDay(tenantId, date, units[0].yearId),
      SpecialDayService.between(tenantId, date, date),
      DiaryEntry.find({ tenantId: school, date: fromDay(date) }).select("classId sectionId subjectId").lean(),
    ]);
    if (day.holiday) return;
    const takerOf = takersOf(day);
    const done = new Set(written.map((e) => `${keyOf(e)}:${e.subjectId.toString()}`));
    const closed = (classId: string) => specials.some((s) => s.slots.length === 0 && s.classIds.some((c) => c.toString() === classId));

    // teacher id -> unit (in the school's order) -> the subjects still to be written
    const owed = new Map<string, Map<Unit, Set<string>>>();
    for (const unit of units) {
      const key = unitKey(unit.classId, unit.sectionId);
      // A class that is closed, or writing a full exam, has no class work to remind of.
      if (closed(unit.classId) || day.exams.has(unit.classId)) continue;
      const timetabled = day.world.timetables.get(key)?.status === "published";
      const today: { teacherId: string | null; subjectId: string }[] = timetabled
        ? day.lessons.filter((l) => unitKey(l.classId, l.sectionId) === key).map((l) => ({ teacherId: takerOf(l), subjectId: l.subjectId }))
        : day.weekday === SUNDAY
          ? []
          : [...(day.world.allotments.get(key)?.values() ?? [])];
      for (const lesson of today) {
        const teacher = lesson.teacherId ? day.world.teachers.get(lesson.teacherId) : undefined;
        if (!teacher?.isActive || teacher.offDays.includes(day.weekday) || done.has(`${key}:${lesson.subjectId}`)) continue;
        const mark = day.mark.get(teacher.id);
        if (mark === "absent" || mark === "leave" || (mark !== "present" && day.leave.has(teacher.id))) continue;
        const mine = owed.get(teacher.id) ?? new Map<Unit, Set<string>>();
        const subjects = mine.get(unit) ?? new Set<string>();
        subjects.add(day.world.subjects.get(lesson.subjectId)?.name ?? "A subject");
        mine.set(unit, subjects);
        owed.set(teacher.id, mine);
      }
    }
    Notify.diaryReminder(
      tenantId,
      date,
      [...owed].map(([teacherId, mine]) => ({
        teacherId,
        classes: [...mine].map(([unit, subjects]) => ({ unit, subjects: [...subjects].sort((a, b) => a.localeCompare(b)) })),
      }))
    );
  }

  /** The chapters that have just become late, told once: to the subject's teacher, the class teacher, and the school. */
  private static async behind(tenantId: string, date: string) {
    const school = new Types.ObjectId(tenantId);
    const yearId = await AcademicYearService.activeYearId(tenantId);
    if (!yearId) return;
    const plans = await Syllabus.find({
      tenantId: school,
      academicYearId: yearId,
      chapters: { $elemMatch: { plannedOn: { $lt: fromDay(date) }, completedOn: null, lateToldOn: null } },
    }).lean();
    if (plans.length === 0) return;
    const [units, allotments, heads, subjects] = await Promise.all([
      shownUnits(tenantId),
      Allotment.find({ tenantId: school, academicYearId: yearId }).select("classId sectionId subjectId teacherId").lean(),
      ClassTeacher.find({ tenantId: school, academicYearId: yearId }).select("classId sectionId teacherId").lean(),
      Subject.find({ tenantId: school, _id: { $in: plans.map((p) => p.subjectId) } }).select("name").lean(),
    ]);
    const place = new Map(units.map((u, order) => [unitKey(u.classId, u.sectionId), { order, label: u.label }]));
    const subjectName = new Map(subjects.map((s) => [s._id.toString(), s.name]));

    const found = plans.flatMap((plan) => {
      const key = keyOf(plan);
      const at = place.get(key);
      const allotment = allotments.find((a) => keyOf(a) === key && a.subjectId.equals(plan.subjectId));
      // A class the school no longer runs, or a subject it no longer studies, is nobody's to hurry.
      if (!at || !allotment) return [];
      const late = plan.chapters.filter((c) => isLate(c, date) && !c.lateToldOn);
      if (late.length === 0) return [];
      const head = heads.find((h) => keyOf(h) === key)?.teacherId ?? null;
      const subject = subjectName.get(plan.subjectId.toString()) ?? "A subject";
      const teacherIds = [allotment.teacherId, head].flatMap((id) => (id ? [id.toString()] : []));
      const unit = { classId: plan.classId.toString(), sectionId: plan.sectionId?.toString() ?? null };
      return [{ plan, order: at.order, subject, chapters: late, label: `${at.label} ${subject}`, teacherIds, unit }];
    });
    if (found.length === 0) return;
    found.sort((a, b) => a.order - b.order || a.subject.localeCompare(b.subject));

    for (const item of found) {
      await Syllabus.updateOne(
        { _id: item.plan._id, tenantId: school },
        { $set: { "chapters.$[late].lateToldOn": fromDay(date) } },
        { arrayFilters: [{ "late._id": { $in: item.chapters.map((c) => c._id) } }] }
      );
    }
    Notify.syllabusBehind(
      tenantId,
      found.flatMap((item) => item.chapters.map((c) => ({ line: `${item.label}: ${c.name}`, teacherIds: item.teacherIds, unit: item.unit })))
    );
  }
}

/** Looks every few minutes for schools whose reminder time has come. Returns how to stop. */
export function startReminders(everyMs = 5 * 60_000): () => void {
  let running = false;
  const tick = () => {
    if (running) return;
    running = true;
    ReminderService.runDue()
      .catch((err) => reportError(err, { source: "reminders" }))
      .finally(() => (running = false));
  };
  const timer = setInterval(tick, everyMs);
  timer.unref();
  tick();
  return () => clearInterval(timer);
}
