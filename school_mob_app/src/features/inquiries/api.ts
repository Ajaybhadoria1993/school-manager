import { authedApi, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import type { PickedResume } from '@/core/device/resume';
import type { ClassItem } from '@/features/students/model';

export interface SavedInquiry {
  id: string;
  number: string;
  childName: string;
}

export const inquiryApi = {
  /** The classes a family may ask for (the list stays usable without them: the class is then left out). */
  classes: async (): Promise<ClassItem[]> => {
    try {
      const r = await authedApi.get(ApiEndpoints.classStructure);
      return unwrap<{ classes: ClassItem[] }>(r.data).classes;
    } catch {
      return [];
    }
  },
  add: async (body: Record<string, string>) =>
    unwrap<SavedInquiry>((await authedApi.post('/inquiries', body)).data),
  /** A teacher, a staff member or anyone else who came. */
  addPerson: async (body: Record<string, string>) =>
    unwrap<{ id: string; name: string }>(
      (await authedApi.post('/inquiries/people', body)).data,
    ),
  /** Their resume (optional), sent once they are saved. */
  saveResume: async (id: string, file: PickedResume) => {
    const form = new FormData();
    // React Native sends a file as { uri, name, type }.
    form.append('resume', {
      uri: file.uri,
      name: file.name,
      type: file.type,
    } as unknown as Blob);
    await authedApi.put(`/inquiries/people/${id}/resume`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      // A file on a slow line.
      timeout: 120_000,
    });
  },
};
