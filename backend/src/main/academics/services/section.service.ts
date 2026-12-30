import type { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import type { Actor } from "../../students/services/actor";
import { moveSectionStudents } from "../../students/services/sectionMove";
import { nameKeyOf } from "../../tenants/services/tenantFactory";
import { TimetableCleanup } from "../../timetable/services/cleanup";
import { MAX_SECTIONS_PER_CLASS } from "../constants";
import { SchoolClass } from "../models/SchoolClass";
import { Section } from "../models/Section";
import { isInactive } from "../models/status";
import type { CreateSectionInput, UpdateSectionInput } from "../schemas/academics.schemas";
import { AcademicSettingsService } from "./academicSettings.service";
import { AcademicYearService } from "./academicYear.service";
import { classInactive } from "./guards";
import { assertSeatsHold, classGrowsTo, seatsFollowSections, seatsHeldBySections } from "./seats";
import { removeInNextYear, renameInNextYear } from "./nextYearSections";
import { isDuplicateKey, toSectionDto, type SectionDto } from "./shared";
import { studentCountsBySection, studentsInClassItself } from "./usage";

const NOT_FOUND = () => ApiError.notFound("Section not found", "SECTION_NOT_FOUND");
const EXISTS = (name: string) => ApiError.conflict(`This class already has a section called "${name}".`, "SECTION_EXISTS");

/**
 * A section must have its seats and its room when the school has not made them optional (Tenant.settings, see
 * AcademicSettingsService). The browser checks this too, for a message before anything is sent, but this is the rule: a request
 * that comes from anywhere else is refused the same way. The answer lists each missing box by name ({ path, message }), like every
 * other validation error, so a form can show it under the right box.
 */
export function assertDetails(required: boolean, capacity: number | null, room: string | null): void {
  if (!required) return;
  const missing: { path: string; message: string }[] = [];
  if (capacity === null) missing.push({ path: "capacity", message: "Enter the seats" });
  if (room === null) missing.push({ path: "room", message: "Enter the room" });
  if (missing.length > 0) {
    throw ApiError.badRequest("A section needs its seats and its room.", "SECTION_DETAILS_REQUIRED", missing);
  }
}

/**
 * A section belongs to one academic year, and only the current year's sections can be changed or deleted: a section of a past (or
 * future) year is that year's record (its students, its attendance), not something to edit from this year's screen.
 */
async function assertCurrentYear(tenantId: string, sectionYear: { toString(): string } | null | undefined): Promise<void> {
  const current = await AcademicYearService.activeYearId(tenantId);
  if ((sectionYear?.toString() ?? null) !== (current?.toString() ?? null)) {
    throw ApiError.conflict("This section belongs to another academic year and cannot be changed from the current one.", "SECTION_OTHER_YEAR");
  }
}

export class SectionService {
  static async create(tenantId: string, classId: string, input: CreateSectionInput): Promise<SectionDto> {
    const klass = await SchoolClass.findOne({ _id: classId, tenantId }).select("name capacity status").lean();
    if (!klass) throw ApiError.notFound("Class not found", "CLASS_NOT_FOUND");
    if (isInactive(klass)) throw classInactive(klass.name);
    assertDetails((await AcademicSettingsService.get(tenantId)).sectionDetailsRequired, input.capacity ?? null, input.room ?? null);
    // A new section is for the school's current session; the limit and the "already exists" check are per session too.
    const academicYearId = await AcademicYearService.activeYearId(tenantId);
    // A section that does not fit beside the others makes the class's seats grow (written below, once nothing else can refuse the section).
    const growsTo = classGrowsTo(klass.name, klass.capacity, await seatsHeldBySections(tenantId, classId, academicYearId), input.capacity);
    const existing = await Section.countDocuments({ tenantId, classId, academicYearId });
    if (existing >= MAX_SECTIONS_PER_CLASS) {
      throw ApiError.conflict(`A class can have up to ${MAX_SECTIONS_PER_CLASS} sections.`, "LIMIT_REACHED");
    }
    // The FIRST section of a class that has students sitting in the class itself would leave them in no section: the class is divided
    // instead, which makes the sections and shares those students out between them (divide.service.ts).
    if (existing === 0) {
      const inClass = await studentsInClassItself(tenantId, classId);
      if (inClass > 0) {
        throw ApiError.conflict(
          `${klass.name} has ${inClass} student${inClass === 1 ? "" : "s"} who ${inClass === 1 ? "is" : "are"} not in a section. Divide the class into sections instead: the students are shared out between them.`,
          "CLASS_HAS_UNSECTIONED_STUDENTS",
          [{ path: "classId", message: `${inClass} ${inClass === 1 ? "student is" : "students are"} not in a section`, enrolled: inClass }]
        );
      }
    }
    // The class's seats grow first and are put back when the section cannot be made (no transactions: check, write, undo).
    if (growsTo !== null) await SchoolClass.updateOne({ _id: classId, tenantId }, { $set: { capacity: growsTo } });
    try {
      const section = await Section.create({
        tenantId,
        classId,
        academicYearId,
        name: input.name,
        nameKey: nameKeyOf(input.name),
        capacity: input.capacity ?? null,
        room: input.room ?? null,
      });
      await seatsFollowSections(tenantId, classId, academicYearId);
      await AcademicYearService.nextInStep(tenantId);
      return toSectionDto(section);
    } catch (err) {
      if (growsTo !== null) await SchoolClass.updateOne({ _id: classId, tenantId }, { $set: { capacity: klass.capacity } });
      if (isDuplicateKey(err)) throw EXISTS(input.name);
      throw err;
    }
  }

  static async update(tenantId: string, actor: Actor, id: string, input: UpdateSectionInput): Promise<SectionDto> {
    // The section as it will be after this change must have what the school requires; a section that never had its seats or
    // room (made before the rule, or in bulk with its class) is completed the first time it is changed.
    const current = await Section.findOne({ _id: id, tenantId }).select("name nameKey capacity room academicYearId classId").lean();
    if (!current) throw NOT_FOUND();
    const klass = await SchoolClass.findOne({ _id: current.classId, tenantId }).select("name capacity status").lean();
    if (klass && isInactive(klass)) throw classInactive(klass.name);
    await assertCurrentYear(tenantId, current.academicYearId);
    assertDetails(
      (await AcademicSettingsService.get(tenantId)).sectionDetailsRequired,
      input.capacity !== undefined ? input.capacity : (current.capacity ?? null),
      input.room !== undefined ? input.room : (current.room ?? null)
    );
    // New seats must hold the students already in the section, and the class grows if they no longer fit beside the other sections; a
    // change of anything else never trips this (a section that was filled past its seats "anyway" can still change its room).
    // `move`: the students chosen leave for another section first, so the new seats only have to hold the rest.
    let growsTo: number | null = null;
    let move: { target: { _id: Types.ObjectId; name: string; capacity?: number | null }; only: string[] } | null = null;
    if (input.capacity != null && klass) {
      const students = (await studentCountsBySection(tenantId, [id])).get(id) ?? 0;
      if (input.move) {
        const target =
          input.move.to === id ? null : await Section.findOne({ _id: input.move.to, tenantId, classId: current.classId, academicYearId: current.academicYearId }).select("name capacity").lean();
        if (!target || !current.academicYearId) {
          throw ApiError.badRequest("Choose another section of this class.", "SECTION_TARGET_INVALID", [{ path: "move", message: "Choose another section of this class" }]);
        }
        move = { target, only: [...new Set(input.move.studentIds)] };
      }
      // A class's only section is the class itself: it is named without a section.
      const alone = (await Section.countDocuments({ tenantId, classId: current.classId, academicYearId: current.academicYearId })) === 1;
      assertSeatsHold(alone ? klass.name : `${klass.name} - ${current.name}`, input.capacity, students - (move?.only.length ?? 0), "SECTION_SEATS_BELOW_STUDENTS");
      growsTo = classGrowsTo(klass.name, klass.capacity, await seatsHeldBySections(tenantId, current.classId.toString(), current.academicYearId, id), input.capacity);
    }

    const changes: Record<string, unknown> = {};
    if (input.name !== undefined) Object.assign(changes, { name: input.name, nameKey: nameKeyOf(input.name) });
    if (input.capacity !== undefined) changes.capacity = input.capacity;
    if (input.room !== undefined) changes.room = input.room;

    const moved =
      move && current.academicYearId
        ? await moveSectionStudents(
            tenantId,
            actor,
            { classId: current.classId, className: klass?.name ?? "", academicYearId: current.academicYearId },
            { _id: current._id, name: current.name },
            move.target,
            { only: move.only, reason: `Seats of section ${current.name} reduced` }
          )
        : null;
    // The class grows first and is put back when the section cannot be saved.
    if (growsTo !== null) await SchoolClass.updateOne({ _id: current.classId, tenantId }, { $set: { capacity: growsTo } });
    try {
      const section = await Section.findOneAndUpdate({ _id: id, tenantId }, { $set: changes }, { new: true });
      if (!section) throw NOT_FOUND();
      // The next year's copy of it is the same section: it takes the new name too, so a promotion list made before still says where.
      if (section.nameKey !== current.nameKey || section.name !== current.name) await renameInNextYear(tenantId, current, section);
      if (input.capacity !== undefined) await seatsFollowSections(tenantId, current.classId.toString(), current.academicYearId);
      if (input.capacity !== undefined || input.room !== undefined) await AcademicYearService.nextInStep(tenantId);
      return toSectionDto(section);
    } catch (err) {
      if (growsTo !== null) await SchoolClass.updateOne({ _id: current.classId, tenantId }, { $set: { capacity: klass?.capacity } });
      await moved?.undo();
      if (isDuplicateKey(err)) throw EXISTS(input.name ?? "");
      throw err;
    }
  }

  /**
   * A section with students is deleted only together with moving them: `moveTo` names another section of the class, which takes them all
   * (students/services/sectionMove.ts). Without it such a section stays (the students module reports them, see usage.ts).
   */
  static async remove(tenantId: string, actor: Actor, id: string, moveTo?: string): Promise<{ moved: number }> {
    const section = await Section.findOne({ _id: id, tenantId }).select("name nameKey academicYearId classId").lean();
    if (!section) throw NOT_FOUND();
    const klass = await SchoolClass.findOne({ _id: section.classId, tenantId }).select("name status").lean();
    if (klass && isInactive(klass)) throw classInactive(klass.name);
    await assertCurrentYear(tenantId, section.academicYearId);

    const students = (await studentCountsBySection(tenantId, [id])).get(id) ?? 0;
    if (students > 0 && !moveTo) {
      throw ApiError.conflict(
        `This section has ${students} student${students === 1 ? "" : "s"}. Move them to another section first.`,
        "SECTION_HAS_STUDENTS",
        [{ path: "moveTo", message: "Choose the section they move to", enrolled: students }]
      );
    }

    let moved: Awaited<ReturnType<typeof moveSectionStudents>> | null = null;
    if (moveTo) {
      const target =
        moveTo === id ? null : await Section.findOne({ _id: moveTo, tenantId, classId: section.classId, academicYearId: section.academicYearId }).select("name capacity").lean();
      if (!target || !section.academicYearId) {
        throw ApiError.badRequest("Choose another section of this class.", "SECTION_TARGET_INVALID", [{ path: "moveTo", message: "Choose another section of this class" }]);
      }
      moved = await moveSectionStudents(
        tenantId,
        actor,
        { classId: section.classId, className: klass?.name ?? "", academicYearId: section.academicYearId },
        { _id: section._id, name: section.name },
        target
      );
    }
    try {
      await Section.deleteOne({ _id: id, tenantId });
    } catch (err) {
      await moved?.undo();
      throw err;
    }
    // Its copy in the next year goes with it: a promotion list that sends students there sends them to another section of the class.
    await removeInNextYear(tenantId, section);
    await seatsFollowSections(tenantId, section.classId.toString(), section.academicYearId);
    // What it studied and its timetable go with it.
    await TimetableCleanup.forSection(tenantId, id);
    return { moved: moved?.moved ?? 0 };
  }
}
