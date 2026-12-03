import { Types } from "mongoose";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { ClassTeacher } from "../../staff/models/ClassTeacher";
import { Timetable } from "../../timetable/models/Timetable";

/** The posts a teacher can hold in one class, each with its own list on the Permissions page. */
export type ClassPost = "class_teacher" | "mother_teacher" | "helper_teacher";

export interface PostUnit {
  classId: Types.ObjectId;
  sectionId: Types.ObjectId | null;
  post: ClassPost;
}

const keyOf = (r: { classId: Types.ObjectId; sectionId?: Types.ObjectId | null }) => `${r.classId.toString()}:${r.sectionId?.toString() ?? ""}`;

/**
 * The classes (or sections) this teacher holds a post in, this year: the class teacher (called the Mother teacher where the class's week is
 * kept the Mother teacher way) or the helper teacher.
 */
export async function classPostsOf(tenantId: string, teacherId: Types.ObjectId): Promise<PostUnit[]> {
  const yearId = await AcademicYearService.activeYearId(tenantId);
  if (!yearId) return [];
  const school = new Types.ObjectId(tenantId);
  const rows = await ClassTeacher.find({ tenantId: school, academicYearId: yearId, $or: [{ teacherId }, { helperTeacherId: teacherId }] })
    .select("classId sectionId teacherId")
    .lean();
  const heads = rows.filter((r) => r.teacherId.equals(teacherId));
  const motherWeeks =
    heads.length === 0
      ? []
      : await Timetable.find({ tenantId: school, academicYearId: yearId, style: "mother", $or: heads.map((r) => ({ classId: r.classId, sectionId: r.sectionId ?? null })) })
          .select("classId sectionId")
          .lean();
  const mother = new Set(motherWeeks.map(keyOf));
  return rows.map((r) => ({
    classId: r.classId,
    sectionId: r.sectionId ?? null,
    post: !r.teacherId.equals(teacherId) ? "helper_teacher" : mother.has(keyOf(r)) ? "mother_teacher" : "class_teacher",
  }));
}
