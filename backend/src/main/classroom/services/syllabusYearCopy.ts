import { Types } from "mongoose";
import { sectionInYear } from "../../academics/services/sectionInYear";
import { Syllabus } from "../models/ClassWork";

/**
 * A new session starts with last session's syllabus and nothing done (2026-12-30, the owner): each subject of each class gets the same
 * chapters in the same order, as new records without a finished or a planned day. The old session's list stays as it was. A section's
 * list goes to the section of the same class and name; a class without sections is the same in both years. A subject that already has a
 * list in the new year keeps it, so this can run again. Targets, class work, homework and tests are not carried: they start empty.
 */
export async function copySyllabusToYear(school: Types.ObjectId, fromYearId: Types.ObjectId, toYearId: Types.ObjectId): Promise<number> {
  const [plans, goesTo] = await Promise.all([
    Syllabus.find({ tenantId: school, academicYearId: fromYearId, "chapters.0": { $exists: true } }).lean(),
    sectionInYear(school, fromYearId, toYearId),
  ]);
  const writes = plans.flatMap((p) => {
    const sectionId = goesTo(p.sectionId);
    if (sectionId === undefined) return [];
    const chapters = p.chapters.map((c) => ({ _id: new Types.ObjectId(), name: c.name, completedOn: null, plannedOn: null, lateToldOn: null }));
    return [
      {
        updateOne: {
          filter: { tenantId: school, academicYearId: toYearId, classId: p.classId, sectionId, subjectId: p.subjectId },
          update: { $setOnInsert: { chapters, updatedBy: p.updatedBy } },
          upsert: true,
        },
      },
    ];
  });
  if (writes.length === 0) return 0;
  return (await Syllabus.bulkWrite(writes)).upsertedCount;
}
