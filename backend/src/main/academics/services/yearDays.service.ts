import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { indiaNow } from "../../../utils/clock";
import { Exam } from "../../exams/models/Exam";
import { LIVE } from "../../exams/services/live";
import { feesAfter, moveLastDay } from "../../fees/services/yearEnd";
import { SchoolEvent } from "../../schoolEvents/models/SchoolEvent";
import { Enrolment } from "../../students/models/Enrolment";
import { nameKeyOf } from "../../tenants/services/tenantFactory";
import { SpecialDay } from "../../timetable/models/SpecialDay";
import { AcademicYear, type IAcademicYear } from "../models/AcademicYear";
import { SchoolClass } from "../models/SchoolClass";
import { MAX_ACADEMIC_YEAR_DAYS, type ChangeYearInput } from "../schemas/academicYear.schemas";
import { calendarDayOf, readableDay, sessionAfter, toAcademicYearDto, type AcademicYearDto } from "./academicYear.service";
import { isDuplicateKey } from "./shared";

const DAY_MS = 24 * 60 * 60 * 1000;
const dayAfter = (day: Date) => new Date(day.getTime() + DAY_MS);
const daysOf = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / DAY_MS) + 1;
/** The next year keeps its last day when it is still about a year long: a session made a month longer takes that month from the next one. */
const [SHORTEST, LONGEST] = [183, 548];

const invalid = (path: "name" | "endDate", message: string) => ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path, message }]);
const TAKEN = () => ApiError.conflict("Your school already has an academic year with that name.", "ACADEMIC_YEAR_EXISTS", [{ path: "name", message: "Your school already has an academic year with that name" }]);
const CHANGED = () => ApiError.conflict("The academic year changed while you were saving. Reload and try again.", "ACADEMIC_YEAR_CHANGED");
const and = (parts: string[]) => (parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`);

/**
 * The name and the last day of a year, changed after it was made (2026-12-29): a wrong day was typed, or the session is made longer. The
 * next year begins by itself the day after the running one ends, so a wrong day would take the whole school there. The year that waits
 * follows: it starts the day after. Of a year that is over only the name can be changed.
 */
export class YearDaysService {
  static async change(tenantId: string, id: string, input: ChangeYearInput): Promise<{ year: AcademicYearDto; message: string }> {
    const school = new Types.ObjectId(tenantId);
    const year = await AcademicYear.findOne({ _id: id, tenantId: school }).lean();
    if (!year) throw ApiError.notFound("That academic year is not in your school.", "ACADEMIC_YEAR_NOT_FOUND");
    const endDate = input.endDate && input.endDate.getTime() !== year.endDate.getTime() ? input.endDate : null;
    const name = input.name && input.name !== year.name ? input.name : null;
    if (name && (await AcademicYear.exists({ tenantId: school, nameKey: nameKeyOf(name), _id: { $ne: year._id } }))) throw TAKEN();
    const set: Partial<IAcademicYear> = name ? { name, nameKey: nameKeyOf(name) } : {};

    if (!endDate) {
      if (name) await YearDaysService.write(school, year, set);
      const now = { ...year, ...set };
      return { year: toAcademicYearDto(now), message: name ? `The year is now called ${now.name}` : "Nothing changed" };
    }

    if (year.status === "closed") throw ApiError.conflict(`${year.name} is over, so you can only change its name.`, "ACADEMIC_YEAR_CLOSED");
    if (endDate <= year.startDate) throw invalid("endDate", `The last day must be after the first day (${readableDay(year.startDate)})`);
    if (daysOf(year.startDate, endDate) - 1 > MAX_ACADEMIC_YEAR_DAYS) throw invalid("endDate", "An academic year can be at most two years long");
    const now = { ...year, ...set, endDate };
    const ends = `${now.name} now ends on ${readableDay(endDate)}`;
    if (year.status === "pending") {
      await YearDaysService.write(school, year, { ...set, endDate });
      return { year: toAcademicYearDto(now), message: ends };
    }

    if (calendarDayOf(endDate) < indiaNow().date) throw invalid("endDate", "The last day cannot be before today");
    if (endDate < year.endDate) await YearDaysService.assertNothingAfter(school, year._id, endDate);
    const next = await AcademicYear.findOne({ tenantId: school, status: "pending" }).lean();
    const moved = next && (await YearDaysService.follow(school, year, next, endDate));

    // The fees first: they may be moved twice, so a save that stopped half way is simply pressed again.
    await moveLastDay(school, year._id, year.endDate, endDate);
    // At no moment do the two years overlap: made longer, the next one is moved out of the way first (and back when this one cannot be saved).
    const writeNext = (from: IAcademicYear, to: Partial<IAcademicYear>) => YearDaysService.writeNext(school, from, to);
    if (endDate > year.endDate && next && moved) {
      await writeNext(next, moved);
      try {
        await YearDaysService.write(school, year, { ...set, endDate });
      } catch (err) {
        await writeNext({ ...next, ...moved }, { name: next.name, nameKey: next.nameKey, startDate: next.startDate, endDate: next.endDate });
        throw err;
      }
    } else {
      await YearDaysService.write(school, year, { ...set, endDate });
      if (next && moved) await writeNext(next, moved);
    }
    const after = next && { ...next, ...moved };
    return { year: toAcademicYearDto(now), message: after ? `${ends}, and ${after.name} starts on ${readableDay(after.startDate)}` : ends };
  }

  /** Written only on the year as it was read: two people who change it at once do not undo each other, nor does one change a year that just ended. */
  private static async write(school: Types.ObjectId, year: IAcademicYear, set: Partial<IAcademicYear>): Promise<void> {
    try {
      const { matchedCount } = await AcademicYear.updateOne({ _id: year._id, tenantId: school, status: year.status, name: year.name, endDate: year.endDate }, { $set: set });
      if (matchedCount === 0) throw CHANGED();
    } catch (err) {
      if (isDuplicateKey(err)) throw TAKEN();
      throw err;
    }
  }

  /** The year that waits on its new days, with the places an approved promotion list made in it (they begin with the year). */
  private static async writeNext(school: Types.ObjectId, next: IAcademicYear, set: Partial<IAcademicYear>): Promise<void> {
    await AcademicYear.updateOne({ _id: next._id, tenantId: school, status: "pending" }, { $set: set });
    if (set.startDate) await Enrolment.updateMany({ tenantId: school, academicYearId: next._id, enrolledAt: next.startDate }, { $set: { enrolledAt: set.startDate } });
  }

  /**
   * What changes on the year that waits when the running one ends on `endDate`: it starts the day after (a gap the school left on purpose
   * stays, while there is one). Its last day stays, unless that leaves far less or far more than a year (a wrong year was typed): then it
   * is a year long, and has the usual name when it had the usual name before. Null: nothing changes.
   */
  private static async follow(school: Types.ObjectId, running: IAcademicYear, next: IAcademicYear, endDate: Date): Promise<Partial<IAcademicYear> | null> {
    const follows = next.startDate.getTime() === dayAfter(running.endDate).getTime() || next.startDate <= endDate;
    const startDate = follows ? dayAfter(endDate) : next.startDate;
    const length = daysOf(startDate, next.endDate);
    if (length >= SHORTEST && length <= LONGEST) return follows ? { startDate } : null;
    const after = sessionAfter({ endDate: dayBefore(startDate) });
    const usual = nameKeyOf(sessionAfter(running).name) === next.nameKey && !(await AcademicYear.exists({ tenantId: school, nameKey: nameKeyOf(after.name), _id: { $ne: next._id } }));
    return { startDate, endDate: after.endDate, ...(usual ? { name: after.name, nameKey: nameKeyOf(after.name) } : {}) };
  }

  /** A year is not made shorter while something of it lies after the new last day: it would be lost from sight in the year that is over. */
  private static async assertNothingAfter(school: Types.ObjectId, yearId: Types.ObjectId, endDate: Date): Promise<void> {
    const day = calendarDayOf(endDate);
    const inYear = { tenantId: school, academicYearId: yearId };
    const [exams, events, specials, fees] = await Promise.all([
      Exam.find({ ...LIVE, ...inYear, endDate: { $gt: endDate } }).select("name endDate").sort({ endDate: 1 }).lean(),
      SchoolEvent.find({ ...inYear, endDate: { $gt: day } }).select("title endDate").sort({ endDate: 1 }).lean(),
      SpecialDay.find({ ...inYear, $or: [{ date: { $gt: day } }, { endDate: { $gt: day } }] }).select("title date endDate").sort({ date: 1 }).lean(),
      feesAfter(school, yearId, endDate),
    ]);
    const until = (text: string) => readableDay(new Date(`${text}T00:00:00.000Z`));
    const things = [
      ...exams.map((e) => `${e.name} (till ${readableDay(e.endDate)})`),
      ...events.map((e) => `${e.title} (${until(e.endDate)})`),
      ...specials.map((d) => `${d.title} (${until(d.endDate ?? d.date)})`),
    ];
    if (fees.length > 0) {
      const classes = await SchoolClass.find({ tenantId: school, _id: { $in: fees.map((f) => f.classId) } }).sort({ order: 1, _id: 1 }).select("name").lean();
      const last = new Date(Math.max(...fees.map((f) => f.until.getTime())));
      const named = classes.slice(0, 2).map((c) => c.name);
      const more = classes.length - named.length;
      things.push(`fee dates of ${and([...named, ...(more > 0 ? [`${more} more ${more === 1 ? "class" : "classes"}`] : [])])} (till ${readableDay(last)})`);
    }
    if (things.length === 0) return;
    const more = things.length - 4;
    const said = more > 1 ? [...things.slice(0, 4), `${more} more`] : things;
    throw ApiError.conflict(`Still planned after ${readableDay(endDate)}: ${and(said)}. Change those dates first.`, "YEAR_DAYS_IN_USE", [{ path: "endDate", message: `Something is still planned after ${readableDay(endDate)}` }]);
  }
}

const dayBefore = (day: Date) => new Date(day.getTime() - DAY_MS);
