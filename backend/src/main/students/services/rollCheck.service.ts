import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { Section } from "../../academics/models/Section";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { seatedIn } from "../../academics/services/viewedYear";
import { Enrolment } from "../models/Enrolment";
import { Student } from "../models/Student";
import type { RollCheckQuery } from "../schemas/students.schemas";
import { fullName } from "./shared";

export interface RollCheckDto {
  /** The student who already has this roll number in the same section (the same class when it has none). */
  sameSection: { id: string; name: string } | null;
  /** Students of other classes or sections with the same number: allowed, shown so the school knows. */
  others: { id: string; name: string; className: string; sectionName: string | null }[];
}

/** Up to this many of the others are named (the rest are not needed to see the point). */
const MOST_OTHERS = 5;

/**
 * A roll number is used once in a section in a year (a class without sections: once in the class), and may repeat in another
 * class or section. While it is typed the form asks who has it: the one who clashes, and the ones of other classes who have the
 * same number (2026-12-17, the owner's rule: roll number matters for every student). Reads only; the admission and the move still
 * refuse a number that is taken. The shown year's seats (a closed year shows all who sat in it).
 */
export class RollCheckService {
  static async check(tenantId: string, query: RollCheckQuery): Promise<RollCheckDto> {
    const school = new Types.ObjectId(tenantId);
    const year = await AcademicYearService.shownYear(school);
    const klass = await SchoolClass.findOne({ _id: query.classId, tenantId: school }).select("_id").lean();
    if (!klass) throw ApiError.notFound("That class is not in your school.", "CLASS_NOT_FOUND");
    if (!year) return { sameSection: null, others: [] };

    const rows = await Enrolment.find({
      tenantId: school,
      academicYearId: year._id,
      rollNumber: query.rollNumber,
      ...seatedIn(year._id),
      ...(query.studentId ? { studentId: { $ne: new Types.ObjectId(query.studentId) } } : {}),
    })
      .select("studentId classId sectionId")
      .lean();
    if (rows.length === 0) return { sameSection: null, others: [] };

    const [students, classes, sections] = await Promise.all([
      Student.find({ tenantId: school, _id: { $in: rows.map((r) => r.studentId) } }).select("firstName lastName").lean(),
      SchoolClass.find({ tenantId: school, _id: { $in: rows.map((r) => r.classId) } }).select("name").lean(),
      Section.find({ tenantId: school, academicYearId: year._id, classId: { $in: rows.map((r) => r.classId) } }).select("name classId").lean(),
    ]);
    const nameOf = new Map(students.map((s) => [s._id.toString(), fullName(s)]));
    const className = new Map(classes.map((c) => [c._id.toString(), c.name]));
    const sectionName = new Map(sections.map((s) => [s._id.toString(), s.name]));
    const sectionsIn = (classId: Types.ObjectId) => sections.filter((s) => s.classId.equals(classId)).length;

    const same = (r: (typeof rows)[number]) => r.classId.equals(query.classId) && (r.sectionId ? r.sectionId.toString() : null) === (query.sectionId ?? null);
    const clash = rows.find(same);
    const others = rows
      .filter((r) => !same(r))
      .map((r) => ({
        id: r.studentId.toString(),
        name: nameOf.get(r.studentId.toString()) ?? "A student",
        className: className.get(r.classId.toString()) ?? "Deleted class",
        // One section is not named ("Class 5"), like everywhere.
        sectionName: r.sectionId && sectionsIn(r.classId) > 1 ? (sectionName.get(r.sectionId.toString()) ?? null) : null,
      }))
      .sort((a, b) => a.className.localeCompare(b.className, "en", { numeric: true }) || (a.sectionName ?? "").localeCompare(b.sectionName ?? "") || a.name.localeCompare(b.name))
      .slice(0, MOST_OTHERS);
    return { sameSection: clash ? { id: clash.studentId.toString(), name: nameOf.get(clash.studentId.toString()) ?? "A student" } : null, others };
  }
}
