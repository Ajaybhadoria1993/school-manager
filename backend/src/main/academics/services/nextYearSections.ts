import { Types } from "mongoose";
import { TimetableCleanup } from "../../timetable/services/cleanup";
import { AcademicYear } from "../models/AcademicYear";
import { Section, type ISection } from "../models/Section";
import { seatsFollowSections } from "./seats";
import { isDuplicateKey } from "./shared";

/**
 * The next year's sections are copies of the running year's, made when the promotion list is. What happens to one of the running year happens
 * to its copy (2026-12-29): renamed, the copy has the new name; deleted, the copy goes. Without this the new year would start with both names,
 * or with a section the school had removed, students in it. Beside that the school may give the next year a section more, or one less
 * (`NextSectionsService`): `onlyNext` marks one that is not a copy, `notNext` one of the running year that is not copied.
 */
type Named = Pick<ISection, "_id" | "name" | "nameKey" | "classId" | "onlyNext">;

async function copyOf(school: Types.ObjectId, section: Pick<Named, "classId" | "nameKey">): Promise<Named | null> {
  const next = await AcademicYear.findOne({ tenantId: school, status: "pending" }).select("_id").lean();
  if (!next) return null;
  return Section.findOne({ tenantId: school, academicYearId: next._id, classId: section.classId, nameKey: section.nameKey }).select("name nameKey classId onlyNext").lean();
}

/** A section of the next year goes, with the subjects and the timetable drafted for it. */
export async function dropSection(school: Types.ObjectId, id: Types.ObjectId): Promise<void> {
  await Section.deleteOne({ _id: id, tenantId: school });
  await TimetableCleanup.forSection(school.toString(), id.toString());
}

/** `was` (a section of the running year, as it was before) has the name of `now`: so has its copy. */
export async function renameInNextYear(tenantId: string, was: Pick<Named, "classId" | "nameKey">, now: Pick<Named, "name" | "nameKey">): Promise<void> {
  const school = new Types.ObjectId(tenantId);
  const copy = await copyOf(school, was);
  if (!copy) return;
  try {
    await Section.updateOne({ _id: copy._id, tenantId: school }, { $set: { name: now.name, nameKey: now.nameKey } });
  } catch (err) {
    // The next year has one of that name already: this one is left over, and goes when the two years are brought in step.
    if (!isDuplicateKey(err)) throw err;
  }
}

/** A section of the running year was deleted: so is its copy. Who was promoted into it gets another section of the class (`PromotionService.inStep`). */
export async function removeInNextYear(tenantId: string, section: Pick<Named, "classId" | "nameKey">): Promise<void> {
  const school = new Types.ObjectId(tenantId);
  const copy = await copyOf(school, section);
  if (copy && !copy.onlyNext) await dropSection(school, copy._id);
}

/** Sections of the next year (`there`) that the running year (`from`) has none for, any more: a rename or a deletion that was cut short. */
export async function dropStraySections(school: Types.ObjectId, from: Pick<Named, "classId" | "nameKey">[], there: Named[]): Promise<void> {
  const known = new Set(from.map((s) => `${s.classId.toString()}:${s.nameKey}`));
  for (const s of there) if (!s.onlyNext && !known.has(`${s.classId.toString()}:${s.nameKey}`)) await dropSection(school, s._id);
}

/**
 * The next year has begun: a class that was given a section more or less for it has as many seats as its sections together, and the marks
 * have done their work. May run twice.
 */
export async function settleSections(school: Types.ObjectId, yearId: Types.ObjectId): Promise<void> {
  const marked = { tenantId: school, $or: [{ academicYearId: yearId, onlyNext: true }, { academicYearId: { $ne: yearId }, notNext: true }] };
  for (const classId of await Section.distinct("classId", marked)) await seatsFollowSections(school.toString(), String(classId), yearId);
  await Section.updateMany(marked, { $unset: { onlyNext: "", notNext: "" } });
}
