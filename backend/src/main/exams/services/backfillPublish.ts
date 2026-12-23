import { Types } from "mongoose";
import { ALL_TENANTS } from "../../tenants/plugins/tenantScope";
import { ExamMark } from "../models/ExamMark";
import { ExamPublish } from "../models/ExamPublish";

/** The "person" a backfilled record names: the school itself, since no teacher pressed Publish. All zeros, so it is never a real user. */
const SCHOOL = { userId: new Types.ObjectId("000000000000000000000000"), name: "School", role: "system" } as const;

/**
 * Before the publishing rule (2026-12-17) a parent saw every mark the moment it was entered. From then on a class's marks reach the parents only once its class
 * teacher publishes, and an exam with no record reads "not published": on the day of the update every parent would lose the marks they saw the day before.
 * The owner chose (2026-12-18) to keep them: this gives every class (section) that already has a mark in an exam a published record, as of when its marks were last
 * entered. Nobody is told (the parents could already see them), and it is meant to be run once, when the rule goes live (`npm run migrate:exam-publish`).
 *
 * **Run it only before 2026-12-22's send-to-parent-app rule is live.** A school that has a class published child by child is skipped, but a class with marks and no record
 * would otherwise be opened to every parent. Safe to run again before that: a class that already has a record, published or taken back by its class teacher, is left exactly as it is. A class with no mark yet gets none,
 * so its first marks follow the new rule. Works on every school at once, as a migration does (each write still names its school).
 */
export async function backfillPublishedExams(): Promise<{ created: number }> {
  const classes = await ExamMark.aggregate<{ _id: { tenantId: Types.ObjectId; academicYearId: Types.ObjectId; examId: Types.ObjectId; classId: Types.ObjectId; sectionId: Types.ObjectId | null }; last: Date }>([
    { $group: { _id: { tenantId: "$tenantId", academicYearId: "$academicYearId", examId: "$examId", classId: "$classId", sectionId: { $ifNull: ["$sectionId", null] } }, last: { $max: "$updatedAt" } } },
  ]).option(ALL_TENANTS);
  // Never on a school that already sends results child by child (2026-12-22): a record made now has no `byChild`, so it would open the class to every parent.
  const sendingByChild = new Set((await ExamPublish.find({ byChild: true }).distinct("tenantId").setOptions(ALL_TENANTS)).map(String));
  const old = classes.filter(({ _id: c }) => !sendingByChild.has(c.tenantId.toString()));
  if (old.length === 0) return { created: 0 };

  // One upsert each: `$setOnInsert` writes only where there is no record, so an existing one (even one taken back) is never touched.
  const done = await ExamPublish.bulkWrite(
    old.map(({ _id: c, last }) => ({
      updateOne: {
        filter: { tenantId: c.tenantId, examId: c.examId, classId: c.classId, sectionId: c.sectionId },
        update: { $setOnInsert: { academicYearId: c.academicYearId, publishedAt: last, publishedBy: SCHOOL, withdrawnAt: null } },
        upsert: true,
      },
    }))
  );
  return { created: done.upsertedCount };
}
