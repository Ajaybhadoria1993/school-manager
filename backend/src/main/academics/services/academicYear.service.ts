import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { reportError } from "../../../utils/logger";
import { Tenant } from "../../tenants/models/Tenant";
import { nameKeyOf } from "../../tenants/services/tenantFactory";
import { copyTimetableToYear } from "../../timetable/services/yearCopy";
import { AcademicYear, type AcademicYearStatus, type IAcademicYear } from "../models/AcademicYear";
import { Section } from "../models/Section";
import type { AcademicYearInput, NextAcademicYearInput } from "../schemas/academicYear.schemas";
import { dropStraySections } from "./nextYearSections";
import { isDuplicateKey } from "./shared";
import { viewedYear } from "./viewedYear";

/** An academic year as it leaves the API. The days are calendar days, "2026-04-01", the way the school typed them. */
export interface AcademicYearDto {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  status: AcademicYearStatus;
  activatedAt: string | null;
}

/** What the dashboard (and any screen) needs to know about the school's session. */
export interface CurrentAcademicYear {
  /** The active year, or null when the school has none. */
  year: AcademicYearDto | null;
  /**
   * True when the school has no academic year at all, which only happens to a school approved before academic years existed:
   * its administrator names the current one once (`setUpFirst`). Nothing is guessed for it.
   */
  needsSetUp: boolean;
}

type YearLike = Pick<IAcademicYear, "_id" | "name" | "startDate" | "endDate" | "status" | "activatedAt">;

/** "2026-04-01": the calendar day of a date stored as midnight UTC. */
export const calendarDayOf = (date: Date): string => date.toISOString().slice(0, 10);

const NEXT_EXISTS = () => ApiError.conflict("Your school already has a next academic year waiting. Switch it on, or finish it first.", "NEXT_YEAR_EXISTS");

export const toAcademicYearDto = (y: YearLike): AcademicYearDto => ({
  id: y._id.toString(),
  name: y.name,
  startDate: calendarDayOf(y.startDate),
  endDate: calendarDayOf(y.endDate),
  status: y.status,
  activatedAt: y.activatedAt ? y.activatedAt.toISOString() : null,
});

const EXISTS = () =>
  ApiError.conflict("Your school already has an academic year with that name.", "ACADEMIC_YEAR_EXISTS", [
    { path: "academicYear.name", message: "Your school already has an academic year with that name" },
  ]);

/**
 * The session after this one: it starts the day after, and ends on the same day a year later (a month's last day stays a month's
 * last day), named the way schools name it ("2027-2028", or "2027" inside one calendar year). The frontend shows the same words
 * (utils/academicYear.ts, `nextYearAfter`).
 */
export function sessionAfter(running: { endDate: Date }): { name: string; startDate: Date; endDate: Date } {
  const end = running.endDate;
  const [y, m, d] = [end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()];
  const monthEnd = new Date(Date.UTC(y, m, d + 1)).getUTCDate() === 1;
  const startDate = new Date(Date.UTC(y, m, d + 1));
  const endDate = monthEnd ? new Date(Date.UTC(y + 1, m + 1, 0)) : new Date(Date.UTC(y + 1, m, d));
  const [from, to] = [startDate.getUTCFullYear(), endDate.getUTCFullYear()];
  return { name: from === to ? String(from) : `${from}-${to}`, startDate, endDate };
}

/** "31 Mar 2027", for a message. */
export const readableDay = (day: Date) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(day);

export class AcademicYearService {
  /** Every year of the school, the newest first (by the day it starts). */
  static async list(tenantId: string): Promise<AcademicYearDto[]> {
    const years = await AcademicYear.find({ tenantId: new Types.ObjectId(tenantId) }).sort({ startDate: -1, _id: -1 }).lean();
    return years.map(toAcademicYearDto);
  }

  /**
   * The school's next session, waiting (`pending`) until the school switches it on: its own name and days, which must start after the
   * running year ends. By default the sections of the running year are copied into it (name, seats, room) as a starting point, because
   * students are promoted into sections of the next year; nothing else changes and the running year is not touched. One next year at a
   * time (the database refuses a second one too).
   */
  static async createNext(tenantId: string, input: NextAcademicYearInput): Promise<AcademicYearDto & { sectionsCopied: number; timetablesCopied: number; allotmentsCopied: number }> {
    const school = new Types.ObjectId(tenantId);
    const running = await AcademicYear.findOne({ tenantId: school, status: "active" }).lean();
    if (!running) throw ApiError.conflict("Your school has no running academic year yet.", "NO_ACTIVE_YEAR");
    if (await AcademicYear.exists({ tenantId: school, status: "pending" })) throw NEXT_EXISTS();
    if (input.startDate.getTime() <= running.endDate.getTime()) {
      const message = `The next year must start after the running year ends (${readableDay(running.endDate)})`;
      throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "startDate", message }]);
    }
    let year: IAcademicYear;
    try {
      year = await AcademicYear.create({
        tenantId: school,
        name: input.name,
        nameKey: nameKeyOf(input.name),
        startDate: input.startDate,
        endDate: input.endDate,
        status: "pending",
        source: "school",
      });
    } catch (err) {
      if (isDuplicateKey(err)) {
        // The name is taken, or someone made the next year at the same moment: the first is the likelier, the second says the same thing.
        throw (await AcademicYear.exists({ tenantId: school, nameKey: nameKeyOf(input.name) })) ? EXISTS() : NEXT_EXISTS();
      }
      throw err;
    }
    let sectionsCopied = 0;
    const sectionMap = new Map<string, string>();
    if (input.copySections) {
      const sections = await Section.find({ tenantId: school, academicYearId: running._id, notNext: { $ne: true } }).lean();
      if (sections.length > 0) {
        const made = await Section.insertMany(
          sections.map((s) => ({ tenantId: school, classId: s.classId, academicYearId: year._id, name: s.name, nameKey: s.nameKey, capacity: s.capacity ?? null, room: s.room ?? null }))
        );
        sectionsCopied = sections.length;
        // Each old section and its copy (same class, same name), for what is copied after them.
        for (const old of sections) {
          const copy = made.find((m) => m.classId.equals(old.classId) && m.nameKey === old.nameKey);
          if (copy) sectionMap.set(old._id.toString(), copy._id.toString());
        }
      }
    }
    // What each class studies and its timetable, as a starting point for the next year (drafts; nothing of the running year changes).
    const copied = input.copyTimetable ? await copyTimetableToYear(tenantId, running._id, year._id, sectionMap) : { allotments: 0, timetables: 0 };
    return { ...toAcademicYearDto(year), sectionsCopied, timetablesCopied: copied.timetables, allotmentsCopied: copied.allotments };
  }

  /**
   * The next session without anyone making it (2026-12-04): the one that waits, or a new one on the same days a year on. Its
   * sections are brought in step with the running year's every time, so one added since is there too.
   */
  static async ensureNext(tenantId: string): Promise<{ running: IAcademicYear; next: IAcademicYear; sectionMap: Map<string, string> }> {
    const school = new Types.ObjectId(tenantId);
    const running = await AcademicYear.findOne({ tenantId: school, status: "active" }).lean();
    if (!running) throw ApiError.conflict("Your school has no running academic year yet.", "NO_ACTIVE_YEAR");
    let next = await AcademicYear.findOne({ tenantId: school, status: "pending" }).lean();
    if (!next) {
      const after = sessionAfter(running);
      const taken = await AcademicYear.exists({ tenantId: school, nameKey: nameKeyOf(after.name) });
      try {
        await AcademicYearService.createNext(tenantId, { ...after, name: taken ? `${after.name} (2)` : after.name, copySections: false, copyTimetable: false });
      } catch (err) {
        // Made by another request at the same moment: that one is the next year.
        if (!(err instanceof ApiError && err.code === "NEXT_YEAR_EXISTS")) throw err;
      }
      next = await AcademicYear.findOne({ tenantId: school, status: "pending" }).lean();
      if (!next) throw NEXT_EXISTS();
    }
    return { running, next, sectionMap: await AcademicYearService.copySections(school, running._id, next._id) };
  }

  /**
   * The running year's sections changed: the year that waits (if one does) has the same at once, so a promotion list shows it. A failure is
   * told and changes nothing for the caller: the year's end brings the two in step again (`ensureNext`).
   */
  static async nextInStep(tenantId: string): Promise<void> {
    const school = new Types.ObjectId(tenantId);
    try {
      const next = await AcademicYear.findOne({ tenantId: school, status: "pending" }).select("_id").lean();
      const running = next && (await AcademicYearService.activeYearId(school));
      if (next && running) await AcademicYearService.copySections(school, running, next._id);
    } catch (err) {
      reportError(err, { source: "nextYearSections", tenantId });
    }
  }

  /**
   * Gives the next year every section of the running year that it does not have (same class, same name), with its seats and room;
   * one it has already takes the seats and room as they are now, and one the running year does not have any more goes. One taken off the
   * next year by hand is not made again (`notNext`). Answers old section id -> the one in the next year.
   */
  private static async copySections(school: Types.ObjectId, fromYearId: Types.ObjectId, toYearId: Types.ObjectId): Promise<Map<string, string>> {
    const [from, there] = await Promise.all([
      Section.find({ tenantId: school, academicYearId: fromYearId, notNext: { $ne: true } }).lean(),
      Section.find({ tenantId: school, academicYearId: toYearId }).lean(),
    ]);
    const map = new Map<string, string>();
    for (const old of from) {
      const seats = { capacity: old.capacity ?? null, room: old.room ?? null };
      let copy = there.find((s) => s.classId.equals(old.classId) && s.nameKey === old.nameKey)?._id;
      if (copy) await Section.updateOne({ _id: copy, tenantId: school }, { $set: seats });
      else {
        try {
          copy = (await Section.create({ tenantId: school, classId: old.classId, academicYearId: toYearId, name: old.name, nameKey: old.nameKey, ...seats }))._id;
        } catch (err) {
          if (!isDuplicateKey(err)) throw err;
          copy = (await Section.findOne({ tenantId: school, academicYearId: toYearId, classId: old.classId, nameKey: old.nameKey }).select("_id").lean())?._id;
        }
      }
      if (copy) map.set(old._id.toString(), copy.toString());
    }
    await dropStraySections(school, from, there);
    return map;
  }

  /** The year the school named in its sign-up form (whatever its state), or null. */
  static async onboardingYear(tenantId: string | Types.ObjectId): Promise<IAcademicYear | null> {
    return AcademicYear.findOne({ tenantId: new Types.ObjectId(tenantId), source: "onboarding" }).lean();
  }

  /**
   * Saves the year from the sign-up form while the form can still be edited: the first save creates it (pending), every later
   * save (a retry, a resubmission after a rejection) updates the same record. There is one per school, enforced by a unique
   * index, so two saves at the same moment cannot make two: the loser of the race finds the winner's record and updates it.
   */
  static async saveOnboardingYear(tenantId: string | Types.ObjectId, input: AcademicYearInput): Promise<IAcademicYear> {
    const school = new Types.ObjectId(tenantId);
    const set = { name: input.name, nameKey: nameKeyOf(input.name), startDate: input.startDate, endDate: input.endDate };
    for (let attempt = 1; ; attempt += 1) {
      try {
        const year = await AcademicYear.findOneAndUpdate(
          { tenantId: school, source: "onboarding", status: "pending" },
          { $set: set },
          { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
        );
        return year;
      } catch (err) {
        if (!isDuplicateKey(err)) throw err;
        // Lost the race to insert: the other save's record exists now, so updating it is what is left to do.
        if (attempt === 1) continue;
        throw EXISTS();
      }
    }
  }

  /**
   * The id of the school's RUNNING year, or null (a school approved before academic years existed, until it sets one up). What a change
   * is made in, and what the year-end work (promotion, switching a year on) is about: never a year that is only being looked at.
   */
  static async activeYearId(tenantId: string | Types.ObjectId): Promise<Types.ObjectId | null> {
    const active = await AcademicYear.findOne({ tenantId: new Types.ObjectId(tenantId), status: "active" }).select("_id").lean();
    return active?._id ?? null;
  }

  /**
   * The year a READ is about: the closed year the caller is looking at (see viewedYear.ts), otherwise the running year. Every screen that
   * can show a past year (students, classes, attendance, exams) reads its year here; a change keeps using `activeYearId`.
   */
  static async shownYearId(tenantId: string | Types.ObjectId): Promise<Types.ObjectId | null> {
    return viewedYear()?.yearId ?? AcademicYearService.activeYearId(tenantId);
  }

  /** The same as `shownYearId`, as the year's record (its name and days). */
  static async shownYear(tenantId: string | Types.ObjectId): Promise<Pick<IAcademicYear, "_id" | "name" | "startDate" | "endDate" | "status"> | null> {
    const school = new Types.ObjectId(tenantId);
    const view = viewedYear();
    return AcademicYear.findOne(view ? { _id: view.yearId, tenantId: school } : { tenantId: school, status: "active" })
      .select("_id name startDate endDate status")
      .lean();
  }

  /**
   * The school was approved: the year from its sign-up form becomes its active year. Safe to run again (a retried approval, the
   * repair in `current`): a school that already has an active year keeps it, and the database refuses a second active year even
   * when two of these run at once. Returns the active year, or null when the school never named one (it signed up before
   * academic years existed).
   */
  static async activateOnboardingYear(tenantId: string | Types.ObjectId): Promise<IAcademicYear | null> {
    const school = new Types.ObjectId(tenantId);
    let active = await AcademicYear.findOne({ tenantId: school, status: "active" }).lean();
    if (!active) {
      try {
        active = await AcademicYear.findOneAndUpdate(
          { tenantId: school, source: "onboarding", status: "pending" },
          { $set: { status: "active", activatedAt: new Date() } },
          { new: true }
        ).lean();
      } catch (err) {
        if (!isDuplicateKey(err)) throw err;
        // Another request switched a year on at the same moment: that one is the active year.
        active = await AcademicYear.findOne({ tenantId: school, status: "active" }).lean();
      }
    }
    if (active) await AcademicYearService.adoptYearlessSections(school, active._id);
    return active;
  }

  /**
   * Sections made before the school had any academic year belong to the session that was running then, which is the year
   * that becomes active first. They are given that year once, here; a section that already has a year is never moved.
   */
  static async adoptYearlessSections(tenantId: Types.ObjectId, yearId: Types.ObjectId): Promise<void> {
    await Section.updateMany({ tenantId, academicYearId: null }, { $set: { academicYearId: yearId } });
  }

  /**
   * The server went down in the middle of the year's switch: the old year is closed and the next one is not on yet, so the school has no
   * year at all. The next one is switched on here (what is left of the switch is done by `YearActivationService.recover`). Null for a
   * school that is not in that state. Safe to run twice at once: the database allows one active year.
   */
  static async resumeSwitch(school: Types.ObjectId): Promise<IAcademicYear | null> {
    if (await AcademicYear.exists({ tenantId: school, status: "active" })) return null;
    const closed = await AcademicYear.findOne({ tenantId: school, status: "closed" }).sort({ endDate: -1 }).select("endDate").lean();
    if (!closed) return null;
    try {
      return await AcademicYear.findOneAndUpdate(
        { tenantId: school, status: "pending", source: "school", startDate: { $gt: closed.endDate } },
        { $set: { status: "active", activatedAt: new Date() } },
        { new: true }
      ).lean();
    } catch (err) {
      if (!isDuplicateKey(err)) throw err;
      return AcademicYear.findOne({ tenantId: school, status: "active" }).lean();
    }
  }

  /**
   * The school's active year, for the dashboard and every screen that shows the session. An approved school whose sign-up
   * year was not switched on (the approval's own attempt failed) gets it switched on here, and so does one whose switch to the next year
   * was cut short; a pending or rejected school never does, because this checks the approval first.
   */
  static async current(tenantId: string): Promise<CurrentAcademicYear> {
    const school = new Types.ObjectId(tenantId);
    let active: YearLike | null = await AcademicYear.findOne({ tenantId: school, status: "active" }).lean();
    if (!active) {
      const tenant = await Tenant.findById(school).select("approvalStatus").lean();
      if (tenant?.approvalStatus === "approved") active = (await AcademicYearService.resumeSwitch(school)) ?? (await AcademicYearService.activateOnboardingYear(school));
    }
    if (active) return { year: toAcademicYearDto(active), needsSetUp: false };
    return { year: null, needsSetUp: !(await AcademicYear.exists({ tenantId: school })) };
  }

  /**
   * For a school that has no academic year at all (it was approved before academic years existed): its administrator names
   * the session that is running now, and it becomes the active year. Only once: a school with any year is refused, and two
   * requests at the same moment cannot both succeed (one active year per school, enforced by the database).
   */
  static async setUpFirst(tenantId: string, input: AcademicYearInput): Promise<AcademicYearDto> {
    const school = new Types.ObjectId(tenantId);
    const taken = () => ApiError.conflict("Your school already has an academic year.", "ACADEMIC_YEAR_EXISTS");
    if (await AcademicYear.exists({ tenantId: school })) throw taken();
    try {
      const year = await AcademicYear.create({
        tenantId: school,
        name: input.name,
        nameKey: nameKeyOf(input.name),
        startDate: input.startDate,
        endDate: input.endDate,
        status: "active",
        source: "school",
        activatedAt: new Date(),
      });
      await AcademicYearService.adoptYearlessSections(school, year._id);
      return toAcademicYearDto(year);
    } catch (err) {
      if (isDuplicateKey(err)) throw taken();
      throw err;
    }
  }
}
