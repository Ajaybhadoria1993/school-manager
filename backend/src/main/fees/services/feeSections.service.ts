import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { DEFAULT_SECTIONS, FEE_GROUPS, type FeeGroup, type FeeSection } from "../constants";
import { FeeLayout } from "../models/FeeLayout";
import { FeeStructure } from "../models/FeeStructure";
import type { SectionsInput } from "../schemas/fees.schemas";

/** The section a fee is in: its own; else (a fee saved before sections, or whose section is gone) the first section of its group. */
export function sectionFor(item: { group: FeeGroup; sectionId?: string | null }, sections: readonly FeeSection[]): string | null {
  const ofGroup = sections.filter((s) => s.kind === item.group);
  return (ofGroup.find((s) => s.id === item.sectionId) ?? ofGroup.find((s) => s.id === item.group) ?? ofGroup[0])?.id ?? null;
}

/** The school's sections, with the usual one added for fees that have none left (a past year whose section was removed since). */
export function withMissing(sections: readonly FeeSection[], items: readonly { group: FeeGroup }[]): FeeSection[] {
  const out = [...sections];
  for (const group of FEE_GROUPS) {
    if (items.some((i) => i.group === group) && !out.some((s) => s.kind === group)) out.push({ ...DEFAULT_SECTIONS.find((s) => s.id === group)! });
  }
  return out;
}

/** The sections of the fee structure page, the school's own names for how it writes its fees (docs/fees.md). */
export class FeeSectionsService {
  static async get(tenantId: string): Promise<FeeSection[]> {
    const saved = await FeeLayout.findOne({ tenantId: new Types.ObjectId(tenantId) }).lean();
    return (saved?.sections ?? DEFAULT_SECTIONS).map((s) => ({ id: s.id, name: s.name, kind: s.kind }));
  }

  /**
   * Saves the whole list, in its order: a section keeps its id and how its fees are paid; one without an id is new. A section can be removed
   * only when no fee of the running (or the upcoming) session is in it.
   */
  static async save(tenantId: string, input: SectionsInput["sections"]): Promise<{ sections: FeeSection[] }> {
    const school = new Types.ObjectId(tenantId);
    const now = await FeeSectionsService.get(tenantId);
    const problems = input.flatMap((s, i) => {
      if (!s.id) return [];
      const current = now.find((c) => c.id === s.id);
      if (!current) return [{ path: `sections.${i}.id`, message: "That section is no longer there. Open the page again." }];
      return current.kind === s.kind ? [] : [{ path: `sections.${i}.kind`, message: "A section keeps how its fees are paid" }];
    });
    if (problems.length > 0) throw ApiError.badRequest("Validation failed", "VALIDATION_ERROR", problems);

    const next: FeeSection[] = input.map((s) => ({ id: s.id ?? (s.kind === "plan" ? "plan" : new Types.ObjectId().toString()), name: s.name, kind: s.kind }));
    const removed = now.filter((s) => s.kind !== "plan" && !next.some((n) => n.id === s.id));
    if (removed.length > 0) await FeeSectionsService.refuseInUse(school, now, removed);

    await FeeLayout.updateOne({ tenantId: school }, { $set: { sections: next }, $setOnInsert: { tenantId: school } }, { upsert: true, runValidators: true });
    return { sections: next };
  }

  private static async refuseInUse(school: Types.ObjectId, now: FeeSection[], removed: FeeSection[]): Promise<void> {
    const years = await AcademicYear.find({ tenantId: school, status: { $in: ["active", "pending"] } }).select("_id").lean();
    const held = await FeeStructure.find({ tenantId: school, academicYearId: { $in: years.map((y) => y._id) } }).select("classId items").lean();
    for (const section of removed) {
      const holding = new Set(held.filter((h) => h.items.some((i) => sectionFor(i, now) === section.id)).map((h) => h.classId.toString()));
      if (holding.size === 0) continue;
      const classes = await SchoolClass.find({ tenantId: school, _id: { $in: [...holding].map((id) => new Types.ObjectId(id)) } }).sort({ order: 1, nameKey: 1 }).select("name").lean();
      const message = `Remove the fees in ${section.name} first (${classes.map((c) => c.name).join(", ")}).`;
      throw ApiError.conflict(message, "FEE_SECTION_IN_USE", [{ path: "sections", message }]);
    }
  }
}
