import { Types } from "mongoose";
import { Exam } from "../main/exams/models/Exam";
import { ExamPublish } from "../main/exams/models/ExamPublish";
import { Enrolment } from "../main/students/models/Enrolment";

/**
 * Publishes an exam's results for every class (section) that has children, as the class teacher's Publish does once the marks are in (2026-12-17), but
 * without asking for the marks or telling anyone: for a test that is about something else and only needs the parents to see their child's marks.
 * `only`: just that class (section). The rule itself is tested in `exams/__tests__/examPublish.test.ts`.
 */
export async function publishAllClasses(tenantId: string, examId: string, only?: { classId: string; sectionId: string | null }): Promise<void> {
  const school = new Types.ObjectId(tenantId);
  const exam = await Exam.findOne({ _id: examId, tenantId: school }).select("academicYearId").lean();
  if (!exam) throw new Error(`No exam ${examId} to publish`);
  const seats = await Enrolment.find({ tenantId: school, academicYearId: exam.academicYearId }).select("classId sectionId").lean();
  const units = new Map(seats.map((s) => [`${s.classId}:${s.sectionId ?? ""}`, { classId: s.classId, sectionId: s.sectionId ?? null }]));
  for (const unit of [...units.values()].filter((u) => !only || (u.classId.toString() === only.classId && (u.sectionId?.toString() ?? null) === only.sectionId))) {
    await ExamPublish.updateOne(
      { tenantId: school, examId: exam._id, ...unit },
      { $set: { academicYearId: exam.academicYearId, publishedAt: new Date(), publishedBy: { userId: new Types.ObjectId(), name: "Test", role: "school_admin" }, withdrawnAt: null } },
      { upsert: true }
    );
  }
}
