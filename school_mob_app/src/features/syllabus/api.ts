import { authedApi, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import { todayInIndia } from '@/core/utils/dates';
import type { ChapterInput, SubjectSyllabus } from './model';

export const SYLLABUS = ['syllabus'] as const;

export const syllabusApi = {
  /** Every subject the person may see, with its chapters. The days asked only matter to counts not shown here. */
  async list(): Promise<SubjectSyllabus[]> {
    const today = todayInIndia();
    const res = await authedApi.get(ApiEndpoints.progress, {
      params: { from: today, to: today },
    });
    return unwrap<{ rows: SubjectSyllabus[] }>(res.data).rows;
  },
  async save(body: {
    classId: string;
    sectionId: string | null;
    subjectId: string;
    chapters: ChapterInput[];
  }): Promise<void> {
    await authedApi.put(ApiEndpoints.syllabus, body);
  },
};
