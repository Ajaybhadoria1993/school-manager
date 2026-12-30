import { Types } from "mongoose";
import { sectionInYear } from "../../academics/services/sectionInYear";
import { ClassTeacher } from "../models/ClassTeacher";
import { Teacher } from "../models/Teacher";

/**
 * A new session starts with last session's class teachers, and the helper teachers of Pre-Primary (2026-12-30, the owner); the school
 * changes the ones it wants. A teacher who no longer teaches here is not taken along. A class that was already given a class teacher for
 * the new year keeps that one, so this can run again.
 */
export async function copyClassTeachersToYear(school: Types.ObjectId, fromYearId: Types.ObjectId, toYearId: Types.ObjectId): Promise<number> {
  const [posts, teachers, goesTo] = await Promise.all([
    ClassTeacher.find({ tenantId: school, academicYearId: fromYearId }).lean(),
    Teacher.find({ tenantId: school, isActive: true }).select("_id").lean(),
    sectionInYear(school, fromYearId, toYearId),
  ]);
  const here = new Set(teachers.map((t) => t._id.toString()));
  const writes = posts.flatMap((p) => {
    const sectionId = goesTo(p.sectionId);
    if (sectionId === undefined || !here.has(p.teacherId.toString())) return [];
    const helperTeacherId = p.helperTeacherId && here.has(p.helperTeacherId.toString()) ? p.helperTeacherId : null;
    return [
      {
        updateOne: {
          filter: { tenantId: school, academicYearId: toYearId, classId: p.classId, sectionId },
          update: { $setOnInsert: { teacherId: p.teacherId, helperTeacherId } },
          upsert: true,
        },
      },
    ];
  });
  if (writes.length === 0) return 0;
  return (await ClassTeacher.bulkWrite(writes)).upsertedCount;
}
