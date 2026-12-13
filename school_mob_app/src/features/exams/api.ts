import { authedApi, unwrap } from '@/core/network/apiClient';
import { toBase64 } from '@/features/classwork/api';
import type { NewPhoto } from '@/features/classwork/model';
import { ApiEndpoints } from '@/core/network/endpoints';
import type { MarksSheet, SheetRef } from './model';

export const examsApi = {
  /** One class's chapters of a paper, with the new photos: a form when there are any (backend: middleware/uploadDiary.ts). */
  async writeChapters(
    paperId: string,
    words: { classId: string; text: string; keep?: string[] },
    added: NewPhoto[],
  ): Promise<void> {
    let body: object = words;
    if (added.length > 0) {
      const form = new FormData();
      form.append('data', JSON.stringify(words));
      for (const photo of added) {
        // React Native sends a file as { uri, name, type }.
        form.append('files', photo as unknown as Blob);
      }
      body = form;
    }
    await authedApi.put(ApiEndpoints.examChapters(paperId), body, {
      headers:
        body instanceof FormData
          ? { 'Content-Type': 'multipart/form-data' }
          : undefined,
      // A few photos on a slow line.
      timeout: 120_000,
    });
  },
  /** A saved photo of a syllabus as an address an Image can show. */
  async photo(id: string, contentType: string): Promise<string> {
    const res = await authedApi.get(ApiEndpoints.chapterFile(id), {
      responseType: 'arraybuffer',
    });
    return `data:${contentType};base64,${toBase64(new Uint8Array(res.data))}`;
  },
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
