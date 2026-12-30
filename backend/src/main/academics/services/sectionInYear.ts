import { Types } from "mongoose";
import { Section } from "../models/Section";

/**
 * Where a section of one year goes on in another: the section of the same class and name there. Null (a class without sections) is the
 * same class in both years; undefined means that year has no such section. For what a new session takes along from the last one.
 */
export async function sectionInYear(school: Types.ObjectId, fromYearId: Types.ObjectId, toYearId: Types.ObjectId) {
  const sections = await Section.find({ tenantId: school, academicYearId: { $in: [fromYearId, toYearId] } }).select("classId academicYearId nameKey").lean();
  const nameOf = (s: { classId: Types.ObjectId; nameKey: string }) => `${s.classId.toString()}:${s.nameKey}`;
  const there = new Map(sections.filter((s) => s.academicYearId?.equals(toYearId)).map((s) => [nameOf(s), s._id]));
  const goesTo = new Map(sections.filter((s) => s.academicYearId?.equals(fromYearId)).map((s) => [s._id.toString(), there.get(nameOf(s))]));
  return (sectionId: Types.ObjectId | null): Types.ObjectId | null | undefined => (sectionId ? goesTo.get(sectionId.toString()) : null);
}
