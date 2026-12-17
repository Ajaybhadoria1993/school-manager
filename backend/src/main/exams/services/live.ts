import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { Exam } from "../models/Exam";

/**
 * An exam is never deleted (2026-12-04): the school makes it inactive. It keeps its papers, marks, rooms and duties, and until it is active
 * again only the school's Exam page reads it. Every other read of exams asks for LIVE ones (a missing field is live too).
 * A paper is never deleted either (2026-12-17): it is made inactive the same way (`ExamPaper.inactiveAt`), keeps its marks, chapters and photos,
 * and every read of papers asks for LIVE ones too, except the school's Exam page, which lists the inactive ones to bring back.
 */
export const LIVE = { inactiveAt: null } as const;

export const EXAM_INACTIVE = () => ApiError.conflict("This exam is inactive. Make it active first.", "EXAM_INACTIVE");

/**
 * A year that is over is never written to (the same answer as the year view's, `middleware/yearView.ts`): a change to an exam, its papers, rooms,
 * duties, marks or chapters that names it by its id alone, with no year header, is refused as well. Reads are not.
 */
export async function refuseClosedYear(tenantId: string | Types.ObjectId, yearId: Types.ObjectId): Promise<void> {
  const year = await AcademicYear.findOne({ _id: yearId, tenantId: new Types.ObjectId(String(tenantId)) }).select("name status").lean();
  if (year?.status === "closed") throw ApiError.conflict(`${year.name} is over, so it can only be looked at. Go back to the running year to change anything.`, "YEAR_READ_ONLY");
}

/** The inactive exams of the school, for the reads that start from papers. */
export async function inactiveExamIds(school: Types.ObjectId): Promise<Types.ObjectId[]> {
  const rows = await Exam.find({ tenantId: school, inactiveAt: { $ne: null } }).select("_id").lean();
  return rows.map((e) => e._id);
}
