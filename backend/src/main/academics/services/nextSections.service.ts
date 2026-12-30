import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { PromotionBatch } from "../../students/models/PromotionBatch";
import { nameKeyOf } from "../../tenants/services/tenantFactory";
import { MAX_SECTIONS_PER_CLASS } from "../constants";
import { AcademicYear, type IAcademicYear } from "../models/AcademicYear";
import { SchoolClass } from "../models/SchoolClass";
import { Section } from "../models/Section";
import { isInactive } from "../models/status";
import type { CreateSectionInput } from "../schemas/academics.schemas";
import { AcademicSettingsService } from "./academicSettings.service";
import { classInactive } from "./guards";
import { dropSection } from "./nextYearSections";
import { classGrowsTo, seatsHeldBySections } from "./seats";
import { assertDetails } from "./section.service";
import { isDuplicateKey, toSectionDto, type SectionDto } from "./shared";

type Year = Pick<IAcademicYear, "_id" | "name">;

/**
 * The sections of the year that waits, changed by hand (2026-12-29): one more for a class that grows ("Class 6 needs a C next year"), or
 * one less. The running year is not touched, and its other sections keep being copied (`AcademicYearService.nextInStep`). Whoever the
 * promotion list sends to the class is put in the sections it then has (`inStep`). Not while the list is approved: its students have their
 * places in these sections already.
 */
export class NextSectionsService {
  /** The running year and the one that waits. */
  private static async years(school: Types.ObjectId): Promise<{ running: Year; next: Year }> {
    const [running, next] = await Promise.all([
      AcademicYear.findOne({ tenantId: school, status: "active" }).select("name").lean(),
      AcademicYear.findOne({ tenantId: school, status: "pending" }).select("name").lean(),
    ]);
    if (!running || !next) throw ApiError.conflict("There's no next year yet. Make the promotion list first.", "NEXT_YEAR_NOT_WAITING");
    return { running, next };
  }

  /** The open list is about to have other sections: whoever has it on the screen looks again before they approve it. An approved one refuses. */
  private static async touchList(school: Types.ObjectId, next: Year): Promise<void> {
    const list = { tenantId: school, toAcademicYearId: next._id, openKey: "open" };
    const touched = await PromotionBatch.updateOne({ ...list, status: { $ne: "approved" } }, { $inc: { __v: 1 } });
    if (touched.matchedCount === 0 && (await PromotionBatch.exists(list))) {
      throw ApiError.conflict(`The promotion list is approved, so the sections of ${next.name} are fixed. Press Edit the list first.`, "PROMOTION_APPROVED");
    }
  }

  /** One more section for a class next year. One that was taken off comes back as it is this year. */
  static async add(tenantId: string, classId: string, input: CreateSectionInput): Promise<{ section: SectionDto; className: string; year: string }> {
    const school = new Types.ObjectId(tenantId);
    const klass = await SchoolClass.findOne({ _id: classId, tenantId: school }).select("name capacity status").lean();
    if (!klass) throw ApiError.notFound("Class not found", "CLASS_NOT_FOUND");
    if (isInactive(klass)) throw classInactive(klass.name);
    const { running, next } = await NextSectionsService.years(school);
    const nameKey = nameKeyOf(input.name);
    const there = await Section.find({ tenantId: school, classId: klass._id, academicYearId: next._id }).select("name nameKey").lean();
    const taken = there.find((s) => s.nameKey === nameKey);
    const exists = (name: string) => ApiError.conflict(`${klass.name} already has a section called "${name}" in ${next.name}.`, "SECTION_EXISTS", [{ path: "name", message: `${next.name} already has a section ${name}` }]);
    if (taken) throw exists(taken.name);
    if (there.length >= MAX_SECTIONS_PER_CLASS) throw ApiError.conflict(`A class can have up to ${MAX_SECTIONS_PER_CLASS} sections.`, "LIMIT_REACHED");

    const now = await Section.findOne({ tenantId: school, classId: klass._id, academicYearId: running._id, nameKey }).select("name capacity room").lean();
    const made = { name: now?.name ?? input.name, capacity: now ? (now.capacity ?? null) : (input.capacity ?? null), room: now ? (now.room ?? null) : (input.room ?? null) };
    if (!now) assertDetails((await AcademicSettingsService.get(tenantId)).sectionDetailsRequired, made.capacity, made.room);
    // Refused only past the most a class can have; the class's seats follow when the year begins (`settleSections`).
    classGrowsTo(klass.name, klass.capacity, await seatsHeldBySections(tenantId, classId, next._id), made.capacity);

    await NextSectionsService.touchList(school, next);
    try {
      const section = await Section.create({ tenantId: school, classId: klass._id, academicYearId: next._id, nameKey, ...made, ...(now ? {} : { onlyNext: true }) });
      if (now) await Section.updateOne({ _id: now._id, tenantId: school }, { $unset: { notNext: "" } });
      return { section: toSectionDto(section), className: klass.name, year: next.name };
    } catch (err) {
      if (isDuplicateKey(err)) throw exists(made.name);
      throw err;
    }
  }

  /** One section less for a class next year; the running year keeps it. */
  static async remove(tenantId: string, id: string): Promise<{ name: string; className: string; year: string }> {
    const school = new Types.ObjectId(tenantId);
    const section = await Section.findOne({ _id: id, tenantId: school }).select("name nameKey classId academicYearId").lean();
    if (!section) throw ApiError.notFound("Section not found", "SECTION_NOT_FOUND");
    const { running, next } = await NextSectionsService.years(school);
    if (String(section.academicYearId) !== next._id.toString()) {
      throw ApiError.conflict(`This isn't a section of ${next.name}. Change this year's sections in Classes & Sections.`, "SECTION_OTHER_YEAR");
    }
    await NextSectionsService.touchList(school, next);
    // Marked first: the copy is not made again when the two years are brought in step.
    await Section.updateOne({ tenantId: school, classId: section.classId, academicYearId: running._id, nameKey: section.nameKey }, { $set: { notNext: true } });
    await dropSection(school, section._id);
    const klass = await SchoolClass.findOne({ _id: section.classId, tenantId: school }).select("name").lean();
    return { name: section.name, className: klass?.name ?? "The class", year: next.name };
  }
}
