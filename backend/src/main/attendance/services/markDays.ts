import { ApiError } from "../../../utils/ApiError";
import { assertInYear } from "../../classroom/services/leave.service";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import type { SetTeacherDayInput } from "../schemas/attendance.schemas";
import type { TeacherRecordDto } from "./teacher.service";

/** The days the school marks are of the running year (a leave put on days to come: not 2099). */
export async function assertMarkInYear(tenantId: string, input: Pick<SetTeacherDayInput, "date" | "toDate">): Promise<void> {
  const yearId = await AcademicYearService.activeYearId(tenantId);
  if (!yearId) return;
  assertInYear(await AcademicYear.findOne({ _id: yearId, tenantId }).select("startDate endDate").lean(), input.date, input.toDate ?? input.date);
}

/**
 * Marks each day of a leave of many days (2026-12-26), one after another. A day the person marked themselves stays theirs and is passed over;
 * any other refusal stops it. Answers the first day marked; none at all (every day a holiday, or theirs) is said so.
 */
export async function markEachDay(days: string[], mark: (date: string, done: number) => Promise<TeacherRecordDto>): Promise<TeacherRecordDto> {
  let first: TeacherRecordDto | null = null;
  let marked = 0;
  for (const date of days) {
    try {
      const done = await mark(date, marked);
      marked += 1;
      first ??= done;
    } catch (error) {
      if (error instanceof ApiError && error.code === "SELF_MARKED") continue;
      throw error;
    }
  }
  if (!first) throw ApiError.conflict("There is no working day to put on leave in these days.", "NOT_A_WORKING_DAY");
  return first;
}
