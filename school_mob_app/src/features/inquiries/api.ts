import { Linking } from 'react-native';
import { authedApi, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import { withProgress } from '@/core/network/uploadProgress';
import type { PickedResume } from '@/core/device/resume';
import type { ClassItem } from '@/features/students/model';
import type { InquiryInput } from './model';

export interface SavedInquiry {
  id: string;
  number: string;
  childName: string;
  parentName: string;
  mobile: string;
}

/** A family's inquiry as its Change screen starts (GET /inquiries/:id). */
export interface InquiryToChange extends SavedInquiry {
  email: string | null;
  session: string | null;
  source: string;
  notes: string | null;
  nextFollowUp: string | null;
  children: {
    id: string;
    name: string;
    dob: string | null;
    gender: string | null;
    classId: string | null;
    previousSchool: string | null;
    admittedStudentId: string | null;
  }[];
}

/** What the thank-you is called in the question before it goes. */
export const THANKS = "A thank-you with the inquiry's details";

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
  add: async (body: InquiryInput) =>
    unwrap<SavedInquiry>((await authedApi.post('/inquiries', body)).data),
  /** The children of this number who already study here (a brother or a sister), as the number is typed: a POST, the number stays out of the address. */
  studyingHere: async (mobile: string) =>
    unwrap<{ children: { name: string; className: string | null }[] }>(
      (await authedApi.post('/inquiries/family', { mobile })).data,
    ).children,
  one: async (id: string) =>
    unwrap<InquiryToChange>((await authedApi.get(`/inquiries/${id}`)).data),
  /** Only what changed; the children go as the whole list when one of them did. */
  change: async (id: string, body: Record<string, unknown>) =>
    unwrap<SavedInquiry>((await authedApi.put(`/inquiries/${id}`, body)).data),
  /** A teacher, a staff member or anyone else who came. */
  addPerson: async (body: Record<string, string>) =>
    unwrap<{ id: string; name: string; mobile: string }>(
      (await authedApi.post('/inquiries/people', body)).data,
    ),
  /** The thank-you on WhatsApp, a family's or another person's: the number it went to. */
  thank: async (id: string, person = false): Promise<string> => {
    const path = person ? `/inquiries/people/${id}` : `/inquiries/${id}`;
    const r = await authedApi.post(`${path}/whatsapp`, {});
    return unwrap<{ mobile: string }>(r.data).mobile;
  },
  /** Opens a saved resume in the phone's browser, by a link that works for one day. */
  openResume: async (id: string) => {
    const r = await authedApi.post(`/inquiries/people/${id}/resume/share`, {});
    await Linking.openURL(unwrap<{ url: string }>(r.data).url);
  },
  /** That child of the inquiry is admitted and points at the student; the inquiry closes once every child is. */
  admitted: async (id: string, studentId: string, childId?: string) => {
    await authedApi.post(`/inquiries/${id}/admitted`, {
      studentId,
      ...(childId ? { childId } : {}),
    });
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
