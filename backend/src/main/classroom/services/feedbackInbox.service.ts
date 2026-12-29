import { Types } from "mongoose";
import { describeUnits } from "../../staff/services/classTeacher.service";
import { Student } from "../../students/models/Student";
import { fullName } from "../../students/services/shared";
import { toDto, writerOf, type FeedbackReplyDto } from "./feedback.service";
import { StudentFeedback } from "../models/StudentFeedback";

/** The notes after the one at the cursor, in the order of the list (newest first, then the larger id first): the time alone would skip notes of the same millisecond. */
const cursorOf = (query: { before?: string; beforeId?: string }) => {
  if (!query.before) return {};
  const at = new Date(query.before);
  return query.beforeId ? { $or: [{ createdAt: { $lt: at } }, { createdAt: at, _id: { $lt: new Types.ObjectId(query.beforeId) } }] } : { createdAt: { $lt: at } };
};

export interface FeedbackInboxItem {
  id: string;
  text: string;
  createdAt: string;
  /** `role`: "School admin" or "Principal" when the school wrote it. */
  author: { name: string; role: string | null };
  student: { id: string; name: string };
  /** The class (and section) the child was in when it was written. */
  classLabel: string;
  /** The subject teachers the school's note also went to, and the answers under it (2026-12-30). */
  sharedWith: string[];
  replies: FeedbackReplyDto[];
}

/**
 * The school's list of all feedback (Feedback Inbox, 2026-12-18): every note about every child, newest first, a page at a time. `before` and `beforeId` are the
 * time of the last note read; `more` says there are older ones. Only the people who run the school reach it (the route says so).
 */
export class FeedbackInboxService {
  static async list(
    tenantId: string,
    query: { before?: string; beforeId?: string; limit: number; classId?: string; by?: string },
    userId = ""
  ): Promise<{ items: FeedbackInboxItem[]; more: boolean }> {
    const school = new Types.ObjectId(tenantId);
    // Filters (2026-12-30): one class, and who wrote it (the school, or one teacher).
    const filters = {
      ...(query.classId ? { classId: new Types.ObjectId(query.classId) } : {}),
      ...(query.by === "school" ? { "author.teacherId": null } : query.by ? { "author.teacherId": new Types.ObjectId(query.by) } : {}),
    };
    const found = await StudentFeedback.find({ tenantId: school, ...filters, ...cursorOf(query) })
      .sort({ createdAt: -1, _id: -1 })
      .limit(query.limit + 1)
      .lean();
    const rows = found.slice(0, query.limit);
    const [students, units] = await Promise.all([
      Student.find({ tenantId: school, _id: { $in: rows.map((r) => r.studentId) } }).select("firstName lastName").lean(),
      describeUnits(tenantId, rows.map((r) => ({ id: r._id.toString(), classId: r.classId, sectionId: r.sectionId ?? null, academicYearId: r.academicYearId }))),
    ]);
    const nameOf = new Map(students.map((s) => [s._id.toString(), fullName(s)]));
    const labelOf = new Map(units.map((u) => [u.id, u.ref.label]));
    return {
      items: rows.map((r) => ({
        id: r._id.toString(),
        text: r.text,
        createdAt: r.createdAt.toISOString(),
        author: writerOf(r.author),
        student: { id: r.studentId.toString(), name: nameOf.get(r.studentId.toString()) ?? "A student" },
        classLabel: labelOf.get(r._id.toString()) ?? "",
        sharedWith: (r.sharedWith ?? []).map((t) => t.name),
        replies: toDto(r, userId).replies,
      })),
      more: found.length > query.limit,
    };
  }
}
