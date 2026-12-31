import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { indiaNow } from "../../../utils/clock";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { testsOnDaysOff } from "../../exams/services/testsOnDay";
import { Notify, shortDay } from "../../notifications/services/events";
import { SpecialDay, type ISpecialDay } from "../models/SpecialDay";
import type { SpecialDayInput } from "../schemas/timetable.schemas";
import { clockWords, minutesToClock, spanWords } from "../time";
import { slotProblems } from "./scheduleRules";

/**
 * Days with a timing of their own (2026-11-22): a PTM, a half day, the annual day, for the whole school or some classes, with the rows of those days
 * or no classes at all. One day or several in a row (2026-11-23, user: "3-4 din roj chale, jaise 3 se 6 tak": `date` to `endDate`, both included).
 * Set from today on only (days that are over keep what they had: attendance was read with them). Two that share a day never share a class. The
 * classes' parents and teachers (everyone, for the whole school) hear it when it is set, changed or taken off.
 *
 * 2026-12-04: a day may have a program (a function, a practice) beside or instead of the classes, a note for the parents and money to bring. With no
 * classes but a program the school is open (teachers come), the students' attendance is not taken. Days in a row that have begun keep the days that
 * are over: a change applies from today, a take-off ends them yesterday. The days are inside the running academic year.
 */

export interface SpecialDayDto {
  id: string;
  /** The first day. */
  date: string;
  /** The last day (the first one for a single day). */
  endDate: string;
  title: string;
  /** Empty for the whole school. */
  classIds: string[];
  classNames: string[];
  /** The rows of the day ("08:30"), empty for no classes. */
  slots: { kind: string; label: string; start: string; end: string }[];
  activity: { name: string; start: string; end: string } | null;
  note: string | null;
}

type Stored = Pick<ISpecialDay, "_id" | "date" | "endDate" | "title" | "classIds" | "slots" | "activity" | "note">;

const school = (tenantId: string | Types.ObjectId) => new Types.ObjectId(tenantId);
/** The last day of a stored special day (one saved before days in a row existed has none: it is one day). */
const lastDay = (day: Pick<ISpecialDay, "date" | "endDate">) => day.endDate ?? day.date;
/** "on 28 Nov", "from 3 Dec to 6 Dec". */
export const whenWords = (from: string, to: string) => (to === from ? `on ${shortDay(from)}` : `from ${shortDay(from)} to ${shortDay(to)}`);

/** "9:00 AM to 12:00 PM" for a day with rows, null for no classes. */
const hoursOf = (slots: readonly { start: number; end: number }[]) => (slots.length === 0 ? null : spanWords({ start: slots[0].start, end: slots[slots.length - 1].end }));

const programWords = (a: ISpecialDay["activity"]) => (a ? `${a.name} ${spanWords(a)}` : null);
const dayBefore = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** "Whole school · Classes 8:30 AM to 11:00 AM · Dance practice 11:00 AM to 2:00 PM": one line of a special day (the dashboard). */
export function specialLine(day: SpecialDayDto): string {
  const classes = day.classIds.length === 0 ? "Whole school" : day.classNames.join(", ");
  const hours = day.slots.length === 0 ? "No classes" : `Classes ${clockWords(day.slots[0].start)} to ${clockWords(day.slots[day.slots.length - 1].end)}`;
  return [classes, hours, day.activity ? `${day.activity.name} ${clockWords(day.activity.start)} to ${clockWords(day.activity.end)}` : null].filter(Boolean).join(" · ");
}

/** What is kept of what was asked, besides the days. */
const fieldsOf = (input: SpecialDayInput) => ({
  title: input.title,
  classIds: input.classIds.map((c) => new Types.ObjectId(c)),
  slots: input.slots,
  activity: input.activity ?? null,
  note: input.note || null,
  // Money to bring went to the Events tab (2026-12-07, owner): a special day saved again keeps none.
  payment: null,
});

async function classNamesOf(tenantId: string): Promise<Map<string, string>> {
  const classes = await SchoolClass.find({ tenantId: school(tenantId) }).select("name").lean();
  return new Map(classes.map((c) => [c._id.toString(), c.name]));
}

function toDto(day: Stored, names: Map<string, string>): SpecialDayDto {
  const classIds = day.classIds.map((id) => id.toString());
  return {
    id: day._id.toString(),
    date: day.date,
    endDate: lastDay(day),
    title: day.title,
    classIds,
    classNames: classIds.map((id) => names.get(id) ?? "A class"),
    slots: day.slots.map((s) => ({ kind: s.kind, label: s.label, start: minutesToClock(s.start), end: minutesToClock(s.end) })),
    activity: day.activity ? { name: day.activity.name, start: minutesToClock(day.activity.start), end: minutesToClock(day.activity.end) } : null,
    note: day.note ?? null,
  };
}

const over = () => ApiError.conflict("These days are over: their timing stays as it was.", "SPECIAL_DAY_OVER");
/** The special days that have a day between `from` and `to` (both included). */
const overlapping = (from: string, to: string) => ({ date: { $lte: to }, $or: [{ endDate: { $gte: from } }, { endDate: { $exists: false }, date: { $gte: from } }] });

/**
 * The special day a class follows on a day, of those on it (2026-12-25, owner: any number of special days on a day): one made for the class wins
 * over one for the whole school; none, undefined. Two for the same class with different timings cannot be saved (`check`).
 */
export function specialFor<T extends { classIds: readonly { toString(): string }[] }>(specials: readonly T[], classId: string | null | undefined): T | undefined {
  return (classId ? specials.find((s) => s.classIds.some((c) => c.toString() === classId)) : undefined) ?? specials.find((s) => s.classIds.length === 0);
}

export class SpecialDayService {
  static async exists(tenantId: string, id: string): Promise<boolean> {
    return (await SpecialDay.countDocuments({ _id: new Types.ObjectId(id), tenantId: school(tenantId) })) > 0;
  }

  /** The special days of the year being looked at, by their first day. */
  static async list(tenantId: string): Promise<{ items: SpecialDayDto[] }> {
    const yearId = await AcademicYearService.shownYearId(tenantId);
    if (!yearId) return { items: [] };
    const [days, names] = await Promise.all([SpecialDay.find({ tenantId: school(tenantId), academicYearId: yearId }).sort({ date: 1, createdAt: 1 }).lean(), classNamesOf(tenantId)]);
    return { items: days.map((d) => toDto(d, names)) };
  }

  /** The special days with a day between `from` and `to` (any year), as they are shown: the calendar and the dashboard. */
  static async range(tenantId: string, from: string, to: string): Promise<SpecialDayDto[]> {
    const [days, names] = await Promise.all([SpecialDay.find({ tenantId: school(tenantId), ...overlapping(from, to) }).sort({ date: 1, createdAt: 1 }).lean(), classNamesOf(tenantId)]);
    return days.map((d) => toDto(d, names));
  }

  /** Today's and the coming ones for a family: the whole school's and their child's class's. */
  static async comingFor(tenantId: string, classId: string | null): Promise<SpecialDayDto[]> {
    const all = await SpecialDayService.range(tenantId, indiaNow().date, "9999-12-31");
    return all.filter((d) => d.classIds.length === 0 || (!!classId && d.classIds.includes(classId)));
  }

  /**
   * The special days with a day between `from` and `to` (for the days the attendance and the arrangement page read), any year, each with its last day
   * filled in. `on(day, date)` says whether one is in force on a date.
   */
  static async between(tenantId: string | Types.ObjectId, from: string, to: string): Promise<{ date: string; endDate: string; classIds: Types.ObjectId[]; slots: ISpecialDay["slots"]; title: string; activity: ISpecialDay["activity"] }[]> {
    const days = await SpecialDay.find({ tenantId: school(tenantId), ...overlapping(from, to) })
      .select("date endDate classIds slots title activity")
      .lean();
    return days.map((d) => ({ date: d.date, endDate: lastDay(d), classIds: d.classIds, slots: d.slots, title: d.title, activity: d.activity ?? null }));
  }

  /** Which classes a special day keeps from classes in these days: asked with a class (and a date), the day's name or null. */
  static async noClasses(tenantId: string | Types.ObjectId, from: string, to: string = from): Promise<(classId: string, date?: string) => string | null> {
    const closed = (await SpecialDayService.between(tenantId, from, to)).filter((d) => d.slots.length === 0);
    return (classId, date = from) => closed.find((d) => d.date <= date && d.endDate >= date && (d.classIds.length === 0 || d.classIds.some((c) => c.toString() === classId)))?.title ?? null;
  }

  static async create(tenantId: string, actorId: string, input: SpecialDayInput): Promise<SpecialDayDto> {
    const yearId = await AcademicYearService.activeYearId(tenantId);
    if (!yearId) throw ApiError.conflict("Your school has no running academic year yet.", "NO_ACTIVE_YEAR");
    const endDate = input.endDate ?? input.date;
    if (input.date < indiaNow().date) throw notAhead();
    await SpecialDayService.assertInYear(tenantId, yearId, input.date, endDate);
    const names = await SpecialDayService.check(tenantId, input, input.date, endDate, null);
    const made = await SpecialDay.create({ ...fieldsOf(input), tenantId, academicYearId: yearId, date: input.date, endDate });
    SpecialDayService.tell(tenantId, actorId, "added", made, names, yearId);
    if (input.slots.length === 0) testsOnDaysOff(tenantId, actorId, input.date, endDate);
    return toDto(made, names);
  }

  static async update(tenantId: string, actorId: string, id: string, input: SpecialDayInput): Promise<SpecialDayDto> {
    const before = await SpecialDay.findOne({ _id: new Types.ObjectId(id), tenantId: school(tenantId) }).lean();
    if (!before) throw ApiError.notFound("Special day not found", "SPECIAL_DAY_NOT_FOUND");
    const today = indiaNow().date;
    if (lastDay(before) < today) throw over();
    // Days in a row that have begun keep their first day; anything else starts from today on.
    if (input.date < today && input.date !== before.date) throw notAhead();
    const endDate = input.endDate ?? input.date;
    if (endDate < today) throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "endDate", message: "Choose today or a day to come" }]);
    // Some of its days are over: they stay as they were, and what is asked now holds from today (a record of its own).
    const begun = before.date < today;
    const date = input.date < today ? today : input.date;
    await SpecialDayService.assertInYear(tenantId, before.academicYearId, date, endDate);
    const names = await SpecialDayService.check(tenantId, input, date, endDate, id);
    let after: Stored | null;
    if (begun) {
      after = await SpecialDay.create({ ...fieldsOf(input), tenantId, academicYearId: before.academicYearId, date, endDate });
      await SpecialDay.updateOne({ _id: before._id, tenantId: school(tenantId) }, { $set: { endDate: dayBefore(today) } });
    } else {
      after = await SpecialDay.findOneAndUpdate({ _id: before._id, tenantId: school(tenantId) }, { $set: { ...fieldsOf(input), date, endDate } }, { new: true }).lean();
    }
    if (!after) throw ApiError.notFound("Special day not found", "SPECIAL_DAY_NOT_FOUND");
    SpecialDayService.tell(tenantId, actorId, "changed", after, names, before.academicYearId);
    const wasOff = (day: string, classId: string) =>
      before.slots.length === 0 && before.date <= day && lastDay(before) >= day && (before.classIds.length === 0 || before.classIds.some((c) => c.toString() === classId));
    if (input.slots.length === 0) testsOnDaysOff(tenantId, actorId, date, endDate, wasOff);
    return toDto(after, names);
  }

  static async remove(tenantId: string, actorId: string, id: string): Promise<void> {
    const day = await SpecialDay.findOne({ _id: new Types.ObjectId(id), tenantId: school(tenantId) }).lean();
    if (!day) throw ApiError.notFound("Special day not found", "SPECIAL_DAY_NOT_FOUND");
    const today = indiaNow().date;
    if (lastDay(day) < today) throw over();
    // The days that are over stay (attendance was read with them); the rest is taken off.
    const begun = day.date < today;
    if (begun) await SpecialDay.updateOne({ _id: day._id, tenantId: school(tenantId) }, { $set: { endDate: dayBefore(today) } });
    else await SpecialDay.deleteOne({ _id: day._id, tenantId: school(tenantId) });
    const gone = begun ? { date: today, endDate: lastDay(day), title: day.title, classIds: day.classIds, slots: day.slots } : day;
    SpecialDayService.tell(tenantId, actorId, "removed", gone, await classNamesOf(tenantId), day.academicYearId);
  }

  private static async assertInYear(tenantId: string, yearId: Types.ObjectId, from: string, to: string) {
    const year = await AcademicYear.findOne({ _id: yearId, tenantId: school(tenantId) }).select("startDate endDate").lean();
    if (!year) return;
    const first = year.startDate.toISOString().slice(0, 10);
    const last = year.endDate.toISOString().slice(0, 10);
    const path = from < first || from > last ? "date" : to > last ? "endDate" : null;
    if (!path) return;
    const say = (d: Date) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(d);
    throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path, message: `Choose a date inside the running academic year (${say(year.startDate)} to ${say(year.endDate)})` }]);
  }

  /**
   * Everything checked before anything is written: the school's own classes, rows the server would take for a timing, and no class with two special
   * days on one day. Answers the names of the school's classes.
   */
  private static async check(tenantId: string, input: SpecialDayInput, date: string, endDate: string, selfId: string | null): Promise<Map<string, string>> {
    const names = await classNamesOf(tenantId);
    if (input.classIds.some((id) => !names.has(id))) throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "classIds", message: "Choose the school's own classes" }]);
    if (input.slots.length > 0) {
      const problems = slotProblems(input.slots).map((p) => ({ path: p.path, message: p.message }));
      if (problems.length > 0) throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", problems);
    }
    const others = await SpecialDay.find({ tenantId: school(tenantId), ...overlapping(date, endDate), ...(selfId ? { _id: { $ne: new Types.ObjectId(selfId) } } : {}) })
      .select("title date endDate classIds slots")
      .lean();
    // Any number of special days on a day (2026-12-25, owner); a class's own wins over the whole school's (`specialFor`). Refused only when two
    // would give the same classes (both the whole school, or a class named in both) different timings that day: which would it follow?
    const rowsKey = (slots: readonly { kind: string; start: number; end: number }[]) => slots.map((s) => `${s.kind}|${s.start}|${s.end}`).join();
    for (const other of others) {
      if (rowsKey(other.slots) === rowsKey(input.slots)) continue;
      const theirs = other.classIds.map((c) => c.toString());
      const when = whenWords(other.date, lastDay(other));
      if (theirs.length === 0 && input.classIds.length === 0) throw ApiError.conflict(`The whole school already has a timing ${when}: ${other.title}.`, "SPECIAL_DAY_CLASH");
      const shared = input.classIds.find((c) => theirs.includes(c));
      if (shared) throw ApiError.conflict(`${names.get(shared) ?? "A class"} already has a timing ${when}: ${other.title}.`, "SPECIAL_DAY_CLASH");
    }
    return names;
  }

  private static tell(tenantId: string, actorId: string, change: "added" | "changed" | "removed", day: Pick<ISpecialDay, "date" | "endDate" | "title" | "classIds" | "slots" | "activity" | "note">, names: Map<string, string>, yearId: Types.ObjectId) {
    const classes = day.classIds.length === 0 ? null : day.classIds.map((c) => ({ id: c.toString(), name: names.get(c.toString()) ?? "A class" }));
    Notify.specialDay(tenantId, actorId, change, { title: day.title, date: day.date, when: whenWords(day.date, lastDay(day)), hours: hoursOf(day.slots), more: [programWords(day.activity), day.note ?? null].filter((x): x is string => Boolean(x)), classes, yearId });
  }
}

const notAhead = () => ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "date", message: "Choose today or a day to come" }]);
