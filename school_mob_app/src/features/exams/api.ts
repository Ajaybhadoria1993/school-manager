import { authedApi, unwrap } from '@/core/network/apiClient';
import { withProgress } from '@/core/network/uploadProgress';
import { toBase64 } from '@/features/classwork/api';
import type { NewPhoto } from '@/features/classwork/model';
import { ApiEndpoints } from '@/core/network/endpoints';
import type { ClassMarksheets } from './marksheetPage';
import type {
  ClassReportCards,
  GradeRange,
  SentMarks,
  MarksSheet,
  ReportState,
  SheetRef,
} from './model';

export const examsApi = {
  /** One class's chapters of a paper, with the new photos: a form when there are any (backend: middleware/uploadDiary.ts). */
  async writeChapters(
    paperId: string,
    words: { classId: string; text: string; keep?: string[] },
    added: NewPhoto[],
  ): Promise<void> {
    if (added.length === 0) {
      await authedApi.put(ApiEndpoints.examChapters(paperId), words);
      return;
    }
    const form = new FormData();
    form.append('data', JSON.stringify(words));
    for (const photo of added) {
      // React Native sends a file as { uri, name, type }.
      form.append('files', photo as unknown as Blob);
    }
    await withProgress(onUploadProgress =>
      authedApi.put(ApiEndpoints.examChapters(paperId), form, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress,
        // A few photos on a slow line.
        timeout: 120_000,
      }),
    );
  },
  /** A saved photo of a syllabus as an address an Image can show. */
  async photo(id: string, contentType: string): Promise<string> {
    const res = await authedApi.get(ApiEndpoints.chapterFile(id), {
      responseType: 'arraybuffer',
    });
    return `data:${contentType};base64,${toBase64(new Uint8Array(res.data))}`;
  },
  /** Every child's report card of one class (section), with where its publishing stands. */
  async reportCards(
    examId: string,
    ref: { classId: string; sectionId: string | null },
  ): Promise<ClassReportCards> {
    const res = await authedApi.get(ApiEndpoints.examReportCards(examId), {
      params: { classId: ref.classId, sectionId: ref.sectionId ?? 'none' },
    });
    return unwrap<ClassReportCards>(res.data);
  },
  /** The parents see the class's marks and report cards from now on (`on`), or no longer. */
  async setPublished(
    examId: string,
    ref: { classId: string; sectionId: string | null },
    on: boolean,
  ): Promise<ReportState> {
    const res = await authedApi.post(ApiEndpoints.examPublish(examId, on), {
      classId: ref.classId,
      sectionId: ref.sectionId,
    });
    return unwrap<ReportState>(res.data);
  },
  /** The class teacher's remark on one child's card; empty takes it away. Answers the line as saved. */
  async saveRemark(
    examId: string,
    ref: { classId: string; sectionId: string | null },
    studentId: string,
    remark: string,
  ): Promise<{ remark: string | null }> {
    const res = await authedApi.put(ApiEndpoints.examRemarks(examId), {
      classId: ref.classId,
      sectionId: ref.sectionId,
      studentId,
      remark,
    });
    return unwrap<{ remark: string | null }>(res.data);
  },
  async sheet(ref: SheetRef): Promise<MarksSheet> {
    const res = await authedApi.get(ApiEndpoints.examMarks(ref.paperId), {
      params: { classId: ref.classId, sectionId: ref.sectionId ?? 'none' },
    });
    return unwrap<MarksSheet>(res.data);
  },
  async saveGradeScale(grades: GradeRange[]): Promise<void> {
    await authedApi.put(ApiEndpoints.gradeScale, { grades });
  },
  /** The marksheets of one class (section), on the school's template. */
  async marksheets(ref: {
    classId: string;
    sectionId: string | null;
  }): Promise<ClassMarksheets> {
    const res = await authedApi.get(ApiEndpoints.classMarksheets, {
      params: { classId: ref.classId, sectionId: ref.sectionId ?? 'none' },
    });
    return unwrap<ClassMarksheets>(res.data);
  },
  /** Every child once: the marks, a grade, the lines, or absent. */
  async save(
    ref: SheetRef,
    maxMarks: number,
    marks: SentMarks[],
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
