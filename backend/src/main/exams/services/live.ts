import type { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { Exam } from "../models/Exam";

/**
 * An exam is never deleted (2026-12-04): the school makes it inactive. It keeps its papers, marks, rooms and duties, and until it is active
 * again only the school's Exam page reads it. Every other read of exams asks for LIVE ones (a missing field is live too).
 */
export const LIVE = { inactiveAt: null } as const;

export const EXAM_INACTIVE = () => ApiError.conflict("This exam is inactive. Make it active first.", "EXAM_INACTIVE");

/** The inactive exams of the school, for the reads that start from papers. */
export async function inactiveExamIds(school: Types.ObjectId): Promise<Types.ObjectId[]> {
  const rows = await Exam.find({ tenantId: school, inactiveAt: { $ne: null } }).select("_id").lean();
  return rows.map((e) => e._id);
}
