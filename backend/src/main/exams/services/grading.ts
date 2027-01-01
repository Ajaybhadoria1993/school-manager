import type { MarksEntry } from "../../documents/constants";
import { DocumentSettingsService } from "../../documents/services/settings.service";

/**
 * The school's own grades as marks entry uses them (2026-12-22, the owner: the school admin decides what each grade means and what teachers fill).
 * One scale for a school: the one its report cards and marksheets are graded by.
 */
export interface IGradeRange {
  name: string;
  from: number;
  to: number;
}

/** What a grade is kept out of in a paper that is only given as a grade: with the middle of its range, pass or not can be said. It is shown nowhere and added to nothing. */
export const GRADE_OUT_OF = 100;

export async function gradingOf(tenantId: string): Promise<{ grades: IGradeRange[]; entry: MarksEntry }> {
  const { gradeBands, marksEntry } = await DocumentSettingsService.get(tenantId);
  // Best first; a grade runs up to the one above it, the best up to 100.
  const sorted = [...gradeBands].sort((a, b) => b.min - a.min);
  return { entry: marksEntry, grades: sorted.map((b, i) => ({ name: b.grade, from: b.min, to: i === 0 ? 100 : sorted[i - 1].min - 1 })) };
}
