import { authedApi, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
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
};
