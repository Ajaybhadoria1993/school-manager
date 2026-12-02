import { ApiError } from "../../../utils/ApiError";
import { MAX_CLASS_CAPACITY } from "../constants";
import { SchoolClass } from "../models/SchoolClass";
import { Section } from "../models/Section";

/**
 * How the seats of a class and of its sections fit together (2026-11-30, the owner's rules). A class with no sections has its own seats
 * (SchoolClass.capacity). A class with sections has as many seats as they do together: its seats follow them when one is added, changed
 * or deleted, so a new section is never refused for want of seats. With a section that has no seats of its own (when the school made them
 * optional) the class only grows, to hold the others. The class cannot be lowered below what its sections hold. The rules are kept here.
 */

/** The seats the sections of one class hold in one academic year, leaving out the section being changed. */
export async function seatsHeldBySections(
  tenantId: string,
  classId: string,
  academicYearId: unknown,
  exceptSectionId?: string
): Promise<number> {
  const sections = await Section.find({ tenantId, classId, academicYearId }).select("capacity").lean();
  return sections.filter((s) => s._id.toString() !== exceptSectionId).reduce((sum, s) => sum + (s.capacity ?? 0), 0);
}

/**
 * The seats the class must grow to so that a section of `sectionSeats` fits beside the others; null when it already fits (or either has no
 * seats). Refused only past the most a class can have at all.
 */
export function classGrowsTo(className: string, classSeats: number | null | undefined, heldByOthers: number, sectionSeats: number | null | undefined): number | null {
  if (classSeats == null || sectionSeats == null || heldByOthers + sectionSeats <= classSeats) return null;
  const wanted = heldByOthers + sectionSeats;
  if (wanted > MAX_CLASS_CAPACITY) {
    throw ApiError.badRequest(`${className} would need ${wanted} seats: a class can have at most ${MAX_CLASS_CAPACITY}.`, "CLASS_SEATS_TOO_MANY", [
      { path: "capacity", message: `At most ${MAX_CLASS_CAPACITY - heldByOthers} seats for this section` },
    ]);
  }
  return wanted;
}

/**
 * Called after a section is added, changed or deleted: the class's seats become its sections' seats added up, when every one of them has
 * its seats. A class left with no section keeps what it had (its own box changes it again).
 */
export async function seatsFollowSections(tenantId: string, classId: string, academicYearId: unknown): Promise<void> {
  const sections = await Section.find({ tenantId, classId, academicYearId }).select("capacity").lean();
  if (sections.length === 0 || sections.some((s) => s.capacity == null)) return;
  await SchoolClass.updateOne({ _id: classId, tenantId }, { $set: { capacity: sections.reduce((sum, s) => sum + (s.capacity ?? 0), 0) } });
}

/** A class cannot be given fewer seats than its sections already hold. */
export function assertClassHolds(className: string, classSeats: number, heldBySections: number): void {
  if (classSeats >= heldBySections) return;
  throw ApiError.badRequest(
    `The sections of ${className} already hold ${heldBySections} seats, so the class needs at least ${heldBySections}. Lower the seats of its sections first.`,
    "CLASS_SEATS_BELOW_SECTIONS",
    [{ path: "capacity", message: `At least ${heldBySections} seats, as its sections hold` }]
  );
}

/**
 * A place (a section, or a class that has no sections) cannot be given fewer seats than the students already in it: it would be over its
 * own limit the moment it was saved. Students who left do not count.
 */
export function assertSeatsHold(name: string, seats: number, students: number, code: "CLASS_SEATS_BELOW_STUDENTS" | "SECTION_SEATS_BELOW_STUDENTS"): void {
  if (seats >= students) return;
  const are = `${students} ${students === 1 ? "student is" : "students are"} in it`;
  throw ApiError.badRequest(`${name} has ${students} student${students === 1 ? "" : "s"}, so its seats cannot be ${seats}. It needs at least ${students}.`, code, [
    { path: "capacity", message: `At least ${students} seats, as ${are}` },
  ]);
}
