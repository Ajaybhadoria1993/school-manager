import { authedApi, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import type { MarksSheet, SheetRef } from './model';

export const examsApi = {
  async sheet(ref: SheetRef): Promise<MarksSheet> {
    const res = await authedApi.get(ApiEndpoints.examMarks(ref.paperId), {
      params: { classId: ref.classId, sectionId: ref.sectionId ?? 'none' },
    });
    return unwrap<MarksSheet>(res.data);
  },
  /** Every child once: the marks, or absent. */
  async save(
    ref: SheetRef,
    maxMarks: number,
    marks: { studentId: string; marks: number | null; absent: boolean }[],
  ): Promise<MarksSheet> {
    const res = await authedApi.put(ApiEndpoints.examMarks(ref.paperId), {
      classId: ref.classId,
      sectionId: ref.sectionId,
      maxMarks,
      marks,
    });
    return unwrap<MarksSheet>(res.data);
  },
};
