import { Linking } from 'react-native';
import { authedApi, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import { withProgress } from '@/core/network/uploadProgress';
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
  /** Opens a saved resume in the phone's browser, by a link that works for one day. */
  openResume: async (id: string) => {
    const r = await authedApi.post(`/inquiries/people/${id}/resume/share`, {});
    await Linking.openURL(unwrap<{ url: string }>(r.data).url);
  },
  /** Closes the inquiry as admitted and points it at the student. */
  admitted: async (id: string, studentId: string) => {
    await authedApi.post(`/inquiries/${id}/admitted`, { studentId });
  },
  /** Their resume (optional), sent once they are saved. */
  saveResume: async (id: string, file: PickedResume) => {
    const form = new FormData();
    // React Native sends a file as { uri, name, type }.
    form.append('resume', {
      uri: file.uri,
      name: file.name,
      type: file.type,
    } as unknown as Blob);
    await withProgress(onUploadProgress =>
      authedApi.put(`/inquiries/people/${id}/resume`, form, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress,
        // A file on a slow line.
        timeout: 120_000,
      }),
    );
  },
};
